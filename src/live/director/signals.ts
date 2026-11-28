import { momentKey } from '../events/moments';
import type { LiveEvent, LiveEventType } from '../events/types';
import type { ShowModel } from '../show/model';
import type { DirectorMatchup, DirectorSignal } from './director';
import { lastName, matchupTension } from './tension';

/** Wie stark ein Ereignis ein Matchup ins Spotlight zieht (ab 30 darf es zwischenschalten). */
const WEIGHTS: Partial<Record<LiveEventType, number>> = {
  touchdown: 40,
  seasonRecord: 35,
  leadChange: 30,
  winProbSwing: 25,
  playoffRace: 20,
  exPlayer: 15,
  playerMilestone: 15,
  bigPlay: 12,
  teamMilestone: 10,
  matchupDecided: 10,
  benchShame: 5,
};

const BIG_PLAY_LABELS = { INT: 'Interception', FUMBLE_LOST: 'Fumble', LONG_PLAY: 'Big Play' } as const;

/** Live-Ereignis → Signal für die Konferenz-Regie (null, wenn es kein Matchup betrifft oder nicht zählt). */
export function eventToSignal(event: LiveEvent, now: number, playerName: (id: string) => string): DirectorSignal | null {
  const weight = WEIGHTS[event.type];
  if (event.matchupId === null || weight === undefined) return null;
  const player = event.playerId ? lastName(playerName(event.playerId)) : '';
  const label = (() => {
    switch (event.type) {
      case 'touchdown':
        return `Touchdown ${player}`.trim();
      case 'playerMilestone':
        return `${event.threshold} Pkt. ${player}`.trim();
      case 'teamMilestone':
        return `${event.threshold}+ Punkte`;
      case 'bigPlay':
        return `${BIG_PLAY_LABELS[event.kind]} ${player}`.trim();
      case 'leadChange':
        return 'Führungswechsel';
      case 'winProbSwing':
        return 'Siegchance-Swing';
      case 'exPlayer':
        return 'Der Ex hat getroffen';
      case 'matchupDecided':
        return 'Vorentscheidung';
      case 'seasonRecord':
        return 'Saisonrekord';
      case 'playoffRace':
        return 'Playoff-Rennen';
      case 'benchShame':
        return 'Bank-Check';
      default:
        return event.headline;
    }
  })();
  return { matchupId: event.matchupId, at: now, weight, label };
}

/**
 * Smarte Alerts: ein Moment (TD + Führungswechsel + Meilenstein …) heizt sein Matchup nur einmal auf,
 * mit dem Gewicht seines stärksten Ereignisses; ein stärkeres Ereignis später im Moment legt nur die
 * Differenz drauf. Gruppierung wie die Insert-Warteschlange (momentKey + Zeitfenster); Fenster 0 = jedes Ereignis zählt.
 */
export class MomentSignals {
  private moments = new Map<string, { openedAt: number; weight: number }>();

  take(events: LiveEvent[], now: number, playerName: (id: string) => string, windowMs: number): DirectorSignal[] {
    const signals: DirectorSignal[] = [];
    for (const event of events) {
      const signal = eventToSignal(event, now, playerName);
      if (!signal) continue;
      if (windowMs <= 0) {
        signals.push(signal);
        continue;
      }
      const key = momentKey(event);
      const open = this.moments.get(key);
      if (!open || now - open.openedAt > windowMs) {
        this.moments.set(key, { openedAt: now, weight: signal.weight });
        signals.push(signal);
      } else if (signal.weight > open.weight) {
        signals.push({ ...signal, weight: signal.weight - open.weight });
        open.weight = signal.weight;
      }
    }
    return signals;
  }

  reset(): void {
    this.moments.clear();
  }
}

export function toDirectorMatchups(model: ShowModel): DirectorMatchup[] {
  return model.matchups.map((m) => {
    const tension = matchupTension(m, model.games, model.playoffTeams);
    const liveTeams = m.sides.flatMap((side) => side?.starters ?? []).filter((player) => player.status === 'live').map((player) => player.nflTeam);
    const gameOf = (team: string | null) => model.games.find((game) => game.home.abbr === team || game.away.abbr === team);
    return {
      matchupId: m.matchupId,
      closeness: m.closeness,
      livePlayers: m.livePlayers,
      finished: m.finished,
      margin: Math.abs((m.sides[0]?.points ?? 0) - (m.sides[1]?.points ?? 0)),
      tension: tension.tension,
      canScore: tension.canScore,
      halftime: liveTeams.length > 0 && liveTeams.every((team) => gameOf(team)?.situation.phase === 'halftime'),
      driver: tension.driver,
      imminent: tension.imminent,
    };
  });
}
