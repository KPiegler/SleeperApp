import type { LiveSnapshot } from './snapshot';

export interface BaseStanding {
  rosterId: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
}

export interface LiveStanding extends BaseStanding {
  seed: number;
  /** Ergebnis des laufenden Matchups, wenn es jetzt endet: true = Sieg, false = Niederlage, null = offen/spielfrei. */
  winningNow: boolean | null;
}

/**
 * Tabelle "wenn es jetzt endet": Stand vor dem Spieltag plus aktueller Zwischenstand jedes
 * Matchups als Ergebnis. Sortierung wie Sleepers Standard: Siege, dann Punkte.
 */
export function computeLiveStandings(base: BaseStanding[], snapshot: LiveSnapshot | null): LiveStanding[] {
  const rows = new Map<number, LiveStanding>(base.map((b) => [b.rosterId, { ...b, seed: 0, winningNow: null }]));

  for (const matchup of snapshot?.matchups ?? []) {
    const [sideA, sideB] = matchup.sides;
    const rowA = rows.get(sideA.rosterId);
    if (rowA) rowA.pointsFor += sideA.points;
    if (!sideB) continue;
    const rowB = rows.get(sideB.rosterId);
    if (rowB) rowB.pointsFor += sideB.points;
    if (!sideA.started && !sideB.started) continue;
    if (sideA.points === sideB.points) {
      if (rowA) rowA.ties += 1;
      if (rowB) rowB.ties += 1;
      continue;
    }
    const aWins = sideA.points > sideB.points;
    if (rowA) {
      rowA[aWins ? 'wins' : 'losses'] += 1;
      rowA.winningNow = aWins;
    }
    if (rowB) {
      rowB[aWins ? 'losses' : 'wins'] += 1;
      rowB.winningNow = !aWins;
    }
  }

  const sorted = [...rows.values()].sort(
    (a, b) => b.wins + b.ties / 2 - (a.wins + a.ties / 2) || b.pointsFor - a.pointsFor,
  );
  sorted.forEach((row, index) => (row.seed = index + 1));
  return sorted;
}
