import { composeMoment, momentKey, touchdownPlayers, type AlertMoment } from './moments';
import { isSamePassPlay } from './touchdownPlay';
import type { LiveEvent, LiveEventOf } from './types';

export interface MomentQueueOptions {
  /** Mindestpause zwischen zwei Einblendungen (Echtzeit), außer bei direkter Übergabe. */
  minGapMs: number;
  /** Momente, die länger warten, werden verworfen (z.B. Rückstau nach Laptop-Schlaf). */
  maxWaitMs: number;
  /** Mehr wartende Momente: die unwichtigsten landen nur noch in der Timeline. */
  maxWaiting: number;
  maxChips: number;
  /** Zeitfenster, in dem Ereignisse desselben Matchups zu einem Moment gehören. */
  windowMs: number;
  /** Aus = jedes Ereignis ist ein eigener Moment (Verhalten vor den smarten Alerts). */
  smart: boolean;
}

/** So lange gehören Socket-TD und ESPN-TD desselben Spielers zusammen (ESPN-Verzug, vgl. STALE_PLAY_MS). */
export const TOUCHDOWN_PAIR_MS = 3 * 60 * 1000;
const HISTORY_LIMIT = 200;

type Touchdown = LiveEventOf<'touchdown'>;

interface TouchdownRecord {
  players: Set<string>;
  at: number;
  momentId: string;
  sources: Set<'stat' | 'play'>;
  /** Socket-TDs des Moments (für Passer + Fänger desselben Plays, auch über Matchups hinweg). */
  statEvents: Touchdown[];
}

/**
 * Warteschlange für Einblendungen auf Moment-Ebene: nichts überschreibt einen laufenden Moment, Folge-
 * Ereignisse reichern ihn an (neue Revision), wichtigere Momente kommen zuerst, Duplikate werden ignoriert.
 * Zeiten sind Echtzeit-ms. Die Timeline (history) enthält immer jedes einzelne Ereignis.
 */
export class MomentQueue {
  private queue: AlertMoment[] = [];
  private active: AlertMoment | null = null;
  private lastFinishedAt = -Infinity;
  private readonly seen = new Set<string>();
  private readonly log: LiveEvent[] = [];
  private touchdowns: TouchdownRecord[] = [];

  constructor(private options: MomentQueueOptions) {}

  configure(partial: Partial<MomentQueueOptions>): void {
    this.options = { ...this.options, ...partial };
  }

  enqueue(events: LiveEvent[], now: number): void {
    for (const event of events) {
      if (this.seen.has(event.id)) continue;
      this.seen.add(event.id);
      this.log.unshift(event);
      this.place(event, now);
    }
    this.log.splice(HISTORY_LIMIT);
    this.queue.sort((first, second) => second.headline.priority - first.headline.priority || first.openedAt - second.openedAt);
    // Überzählige Momente: nur noch Timeline (stehen schon im Log).
    this.queue.splice(this.options.maxWaiting);
  }

  private place(event: LiveEvent, now: number): void {
    const { smart, windowMs, maxChips } = this.options;
    if (smart && event.type === 'touchdown') {
      const pair = this.pairTouchdown(event, now);
      if (pair === 'drop') return;
      if (pair) {
        this.addTo(pair, event);
        return;
      }
    }
    const key = smart ? momentKey(event) : `solo:${event.id}`;
    const open = (moment: AlertMoment | null): moment is AlertMoment => moment != null && smart && moment.key === key && now - moment.openedAt <= windowMs;
    const target = open(this.active) ? this.active : this.queue.find(open);
    if (target) {
      this.addTo(target, event);
      if (event.type === 'touchdown') this.rememberTouchdown(event, target.id, now);
      return;
    }
    const { headline, chips } = composeMoment([event], maxChips);
    this.queue.push({ id: event.id, key, headline, chips, members: [event], openedAt: now, revision: 0, upgradedFrom: null });
    if (smart && event.type === 'touchdown') this.rememberTouchdown(event, event.id, now);
  }

  /** Gegenstück (andere Quelle, gleicher Spieler, kurz davor): in dessen Moment, oder nur Timeline, wenn der vorbei ist. */
  private pairTouchdown(event: Touchdown, now: number): AlertMoment | 'drop' | null {
    const source = event.source ?? 'play';
    this.touchdowns = this.touchdowns.filter((record) => now - record.at <= TOUCHDOWN_PAIR_MS);
    const players = touchdownPlayers(event);
    const duplicate = this.touchdowns.find((candidate) => !candidate.sources.has(source) && players.some((id) => candidate.players.has(id)));
    // Passer- und Fänger-Zähler desselben Plays: ein Insert, auch wenn die beiden in verschiedenen Matchups spielen.
    const partner = duplicate ? undefined : this.touchdowns.find((candidate) => candidate.statEvents.some((other) => isSamePassPlay(other, event)));
    const record = duplicate ?? partner;
    if (!record) return null;
    const moment = [this.active, ...this.queue].find((candidate) => candidate?.id === record.momentId);
    // Partner-Insert schon vorbei: kein Duplikat, also eigener Moment statt verschlucken.
    if (!moment && partner) return null;
    record.sources.add(source);
    players.forEach((id) => record.players.add(id));
    if (source === 'stat') record.statEvents.push(event);
    return moment ?? 'drop';
  }

  private rememberTouchdown(event: Touchdown, momentId: string, now: number): void {
    this.touchdowns.push({ players: new Set(touchdownPlayers(event)), at: now, momentId, sources: new Set([event.source ?? 'play']), statEvents: event.source === 'stat' ? [event] : [] });
  }

  private addTo(moment: AlertMoment, event: LiveEvent): void {
    const members = [...moment.members, event];
    const { headline, chips } = composeMoment(members, this.options.maxChips);
    const next: AlertMoment = {
      ...moment,
      headline,
      chips,
      members,
      revision: moment.revision + 1,
      upgradedFrom: headline.id !== moment.headline.id ? moment.headline : moment.upgradedFrom,
    };
    if (this.active === moment) this.active = next;
    else this.queue[this.queue.indexOf(moment)] = next;
  }

  /** Nächster Moment, falls gerade keiner läuft und die Mindestpause vorbei ist (handoff: direkt anschließen). */
  next(now: number, { handoff = false }: { handoff?: boolean } = {}): AlertMoment | null {
    if (this.active) return null;
    if (!handoff && now - this.lastFinishedAt < this.options.minGapMs) return null;
    this.queue = this.queue.filter((moment) => now - moment.openedAt <= this.options.maxWaitMs);
    const upcoming = this.queue.shift();
    if (!upcoming) return null;
    this.active = upcoming;
    return upcoming;
  }

  finishActive(now: number): void {
    this.active = null;
    this.lastFinishedAt = now;
  }

  getActive(): AlertMoment | null {
    return this.active;
  }

  pending(): AlertMoment[] {
    return [...this.queue];
  }

  /** Alle bisher erkannten Ereignisse, neueste zuerst (für Timeline und Recap). */
  history(): LiveEvent[] {
    return [...this.log];
  }

  /** Markiert Ereignisse als bereits gesehen (z.B. nach Reload aus dem gespeicherten Zustand). */
  markSeen(ids: Iterable<string>): void {
    for (const id of ids) this.seen.add(id);
  }

  restoreHistory(events: LiveEvent[]): void {
    for (const event of events) {
      this.seen.add(event.id);
      this.log.push(event);
    }
    this.log.splice(HISTORY_LIMIT);
  }

  reset(): void {
    this.queue = [];
    this.active = null;
    this.lastFinishedAt = -Infinity;
    this.touchdowns = [];
    this.seen.clear();
    this.log.splice(0);
  }
}
