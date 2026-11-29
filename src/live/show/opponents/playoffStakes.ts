import type { BaseStanding } from '../../events/standings';

/** Was das letzte Hauptrunden-Spiel für die Playoffs bedeutet. */
export type PlayoffStake = 'clinched' | 'winAndIn' | 'needsHelp' | 'eliminated';
/** Dasselbe für die Freilose (Top-Seeds überspringen Runde 1). */
export type ByeStake = 'clinched' | 'winForBye' | 'possible' | 'none';

export interface TeamStakes {
  playoffs: PlayoffStake;
  bye: ByeStake;
}

/**
 * Punktevorsprung, ab dem ein Gleichstand bei Siegen als entschieden gilt: eine Woche verschiebt die
 * Season-Punkte selten um mehr. Darunter bleibt der Tiebreak offen, die Show behauptet nichts Falsches.
 */
const SAFE_POINTS_LEAD = 100;

/** Freilose im Bracket: Auffüllen bis zur nächsten Zweierpotenz (6 Teams → 2). */
export function playoffByeCount(playoffTeams: number): number {
  if (playoffTeams < 2) return 0;
  return 2 ** Math.ceil(Math.log2(playoffTeams)) - playoffTeams;
}

const score = (row: BaseStanding) => row.wins + row.ties / 2;

/**
 * Anzahl Teams, die in einem Ausgang vor `rosterId` landen: sicher (`worst`, offene Tiebreaks gegen das Team)
 * oder bestenfalls (`best`, offene Tiebreaks für das Team).
 */
function teamsAbove(rosterId: number, scores: Map<number, number>, pointsFor: Map<number, number>, mode: 'worst' | 'best'): number {
  const own = scores.get(rosterId) ?? 0;
  const ownPoints = pointsFor.get(rosterId) ?? 0;
  let above = 0;
  for (const [other, otherScore] of scores) {
    if (other === rosterId) continue;
    if (otherScore > own) above += 1;
    else if (otherScore === own) {
      const lead = ownPoints - (pointsFor.get(other) ?? 0);
      if (mode === 'worst' ? lead < SAFE_POINTS_LEAD : lead <= -SAFE_POINTS_LEAD) above += 1;
    }
  }
  return above;
}

/**
 * Lage jedes Teams vor dem letzten Hauptrunden-Spieltag: alle Sieg/Niederlage-Ausgänge der Paarungen
 * durchspielen (2^n, n ≤ 8), Tabelle nach Siegen, Punkte nur als sicherer Tiebreak (siehe SAFE_POINTS_LEAD).
 */
export function computeFinalWeekStakes(base: BaseStanding[], pairings: Array<[number, number]>, playoffTeams: number): Map<number, TeamStakes> {
  const byes = playoffByeCount(playoffTeams);
  const pointsFor = new Map(base.map((row) => [row.rosterId, row.pointsFor]));
  const outcomes: Array<{ scores: Map<number, number>; winners: Set<number> }> = [];
  for (let mask = 0; mask < 2 ** pairings.length; mask += 1) {
    const scores = new Map(base.map((row) => [row.rosterId, score(row)]));
    const winners = new Set<number>();
    pairings.forEach(([first, second], index) => {
      const winner = mask & (1 << index) ? second : first;
      winners.add(winner);
      scores.set(winner, (scores.get(winner) ?? 0) + 1);
    });
    outcomes.push({ scores, winners });
  }

  const classify = (rosterId: number, spots: number) => {
    const guaranteed = (outcome: (typeof outcomes)[number]) => teamsAbove(rosterId, outcome.scores, pointsFor, 'worst') < spots;
    const possible = (outcome: (typeof outcomes)[number]) => teamsAbove(rosterId, outcome.scores, pointsFor, 'best') < spots;
    const plays = pairings.some((pair) => pair.includes(rosterId));
    const withWin = plays ? outcomes.filter((outcome) => outcome.winners.has(rosterId)) : outcomes;
    return {
      always: outcomes.every(guaranteed),
      never: !outcomes.some(possible),
      winSuffices: withWin.every(guaranteed),
    };
  };

  const stakes = new Map<number, TeamStakes>();
  for (const row of base) {
    const playoff = classify(row.rosterId, playoffTeams);
    const bye = byes > 0 ? classify(row.rosterId, byes) : null;
    stakes.set(row.rosterId, {
      playoffs: playoff.always ? 'clinched' : playoff.never ? 'eliminated' : playoff.winSuffices ? 'winAndIn' : 'needsHelp',
      bye: !bye || bye.never ? 'none' : bye.always ? 'clinched' : bye.winSuffices ? 'winForBye' : 'possible',
    });
  }
  return stakes;
}
