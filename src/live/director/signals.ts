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
