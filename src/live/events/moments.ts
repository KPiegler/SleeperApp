import type { LiveEvent, LiveEventOf } from './types';

/**
 * Smarte Alerts: Ereignisse, die zum selben Moment gehören (ein Play löst TD, Führungswechsel,
 * Meilenstein … aus), werden zu EINER Einblendung: das wichtigste Ereignis ist die Schlagzeile, der Rest
 * erscheint als Chips darauf, Überflüssiges fällt weg. Rein und testbar; Zeitfenster und Warteschlange
 * stehen in queue.ts. Entscheidungen: .scratch/alert-engine/DECISIONS.md (Owner 2026-11-28).
 */

export interface AlertMoment {
  /** ID des ersten Ereignisses; bleibt über alle Revisionen gleich. */
  id: string;
  key: string;
  headline: LiveEvent;
  /** Zusatzinfos auf der laufenden Einblendung, wichtigste zuerst (höchstens maxChips). */
  chips: LiveEvent[];
  /** Alle Ereignisse des Moments in Ankunftsreihenfolge, auch weggefallene. */
  members: LiveEvent[];
  /** Echtzeit-ms, zu der der Moment begann (Fenster). */
  openedAt: number;
  /** Steigt bei jeder Änderung (Chip dazu, Upgrade, Anreicherung). */
  revision: number;
  /** Bisherige Schlagzeile, wenn ein wichtigeres Ereignis übernommen hat (Demote-Morph). */
  upgradedFrom: LiveEvent | null;
}

/** Gruppierung: je Matchup; Playoff-Wechsel ligaweit; Bank-Check und Ereignisse ohne Matchup stehen allein. */
export function momentKey(event: LiveEvent): string {
  if (event.type === 'playoffRace') return 'playoff';
  if (event.type === 'benchShame' || event.matchupId === null) return `solo:${event.id}`;
  return `matchup:${event.matchupId}`;
}

type Touchdown = LiveEventOf<'touchdown'>;

export function touchdownPlayers(event: Touchdown): string[] {
  return event.involvedPlayerIds?.length ? event.involvedPlayerIds : event.playerId ? [event.playerId] : [];
}

/**
 * Socket-TD (sofort) und ESPN-TD (mit Spielzug-Text) desselben Plays sind ein Ereignis: erste ID und
 * Zeit bleiben (kein Upgrade-Sprung), Inhalt kommt vom Play-by-play, sobald es da ist.
 */
function mergeTouchdowns(events: LiveEvent[]): LiveEvent[] {
  const groups: Touchdown[][] = [];
  for (const event of events) {
    if (event.type !== 'touchdown') continue;
    const players = new Set(touchdownPlayers(event));
    const linked = groups.filter((group) => group.some((other) => touchdownPlayers(other).some((id) => players.has(id))));
    const merged = [...linked.flat(), event];
    for (const group of linked) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  const replacement = new Map<string, LiveEvent | null>();
  for (const group of groups) {
    const [first] = group;
    const play = group.find((event) => (event.source ?? 'play') === 'play');
    const involved = [...new Set(group.flatMap(touchdownPlayers))];
    const merged: Touchdown = play ? { ...play, id: first.id, occurredAt: first.occurredAt, involvedPlayerIds: involved } : { ...first, involvedPlayerIds: involved };
    // Zwei Socket-TDs (Passer + Fänger) ohne Play-by-play: noch nicht verknüpfbar, bleiben getrennt.
    if (!play && group.length > 1) continue;
    group.forEach((event, index) => replacement.set(event.id, index === 0 ? merged : null));
  }
  return events.flatMap((event) => {
    if (!replacement.has(event.id)) return [event];
    const merged = replacement.get(event.id);
    return merged ? [merged] : [];
  });
}

/** Was ein anderes Ereignis im selben Moment überflüssig macht. */
function isSubsumed(event: LiveEvent, all: LiveEvent[]): boolean {
  const has = (type: LiveEvent['type']) => all.some((other) => other.type === type);
  switch (event.type) {
    case 'winProbSwing':
      return has('leadChange') || has('matchupDecided') || has('matchupFinal');
    case 'leadChange':
    case 'matchupDecided':
      return has('matchupFinal');
    case 'playerMilestone':
      return all.some((other) => other.type === 'seasonRecord' && other.record === 'playerHigh' && other.playerId === event.playerId);
    case 'teamMilestone':
      return all.some((other) => other.type === 'seasonRecord' && other.record === 'teamHigh' && other.rosterIds[0] === event.rosterIds[0]);
    default:
      return false;
  }
}

const byImportance = (first: LiveEvent, second: LiveEvent) => second.priority - first.priority || first.occurredAt - second.occurredAt;

/** Schlagzeile + Chips eines Moments. Playoff-Momente zeigen alle Wechsel in einer Tabelle, daher ohne Chips. */
export function composeMoment(members: LiveEvent[], maxChips: number): { headline: LiveEvent; chips: LiveEvent[] } {
  const merged = mergeTouchdowns(members);
  const kept = merged.filter((event) => !isSubsumed(event, merged));
  const ranked = [...(kept.length ? kept : merged)].sort(byImportance);
  const [headline, ...rest] = ranked;
  if (headline.type === 'playoffRace') return { headline, chips: [] };
  return { headline, chips: rest.slice(0, maxChips) };
}
