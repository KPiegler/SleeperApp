import type { SleeperMatchup, SleeperTransaction } from '../../api/types';
import { computeFunFacts } from '../../lib/funFacts';
import type { FormerOwner, SeasonRecords } from '../events/detectors';
import type { BaseStanding } from '../events/standings';

export interface SeasonContext {
  baseStandings: BaseStanding[];
  seasonRecords: SeasonRecords;
  formerOwners: Map<string, FormerOwner>;
  isFinalRegularWeek: boolean;
}

/**
 * Liga-Kontext für den angezeigten Spieltag, ausschließlich aus Wochen DAVOR berechnet - damit
 * stimmen Tabelle, Rekorde und Ex-Spieler auch beim Abspielen einer vergangenen Woche.
 */
export function computeSeasonContext({
  displayWeek,
  playoffWeekStart,
  rosterIds,
  matchupsByWeek,
  transactions,
}: {
  displayWeek: number;
  playoffWeekStart: number;
  rosterIds: number[];
  matchupsByWeek: Map<number, SleeperMatchup[]>;
  transactions: Array<SleeperTransaction & { week: number }>;
}): SeasonContext {
  const earlierWeeks = [...matchupsByWeek.keys()].filter((w) => w < displayWeek).sort((a, b) => a - b);

  const standings = new Map<number, BaseStanding>(rosterIds.map((id) => [id, { rosterId: id, wins: 0, losses: 0, ties: 0, pointsFor: 0 }]));
  for (const week of earlierWeeks) {
    const byMatchup = new Map<number, SleeperMatchup[]>();
    for (const m of matchupsByWeek.get(week) ?? []) {
      const row = standings.get(m.roster_id);
      if (row) row.pointsFor += m.points ?? 0;
      if (m.matchup_id == null) continue;
      byMatchup.set(m.matchup_id, [...(byMatchup.get(m.matchup_id) ?? []), m]);
    }
    for (const [sideA, sideB] of byMatchup.values()) {
      if (!sideB || (sideA.points === 0 && sideB.points === 0)) continue;
      const rowA = standings.get(sideA.roster_id);
      const rowB = standings.get(sideB.roster_id);
      if (sideA.points === sideB.points) {
        if (rowA) rowA.ties += 1;
        if (rowB) rowB.ties += 1;
      } else {
        const aWon = sideA.points > sideB.points;
        if (rowA) rowA[aWon ? 'wins' : 'losses'] += 1;
        if (rowB) rowB[aWon ? 'losses' : 'wins'] += 1;
      }
    }
  }

  const facts = computeFunFacts(earlierWeeks, matchupsByWeek);
  const seasonRecords: SeasonRecords = {
    teamHigh: facts.highestTeamWeek
      ? { value: facts.highestTeamWeek.points, rosterId: facts.highestTeamWeek.rosterId, week: facts.highestTeamWeek.week }
      : null,
    playerHigh: facts.topPlayerPerformance
      ? { value: facts.topPlayerPerformance.points, playerId: facts.topPlayerPerformance.playerId, week: facts.topPlayerPerformance.week }
      : null,
  };

  const formerOwners = new Map<string, FormerOwner>();
  const relevant = transactions
    .filter((t) => t.status === 'complete' && t.week < displayWeek)
    .sort((a, b) => a.created - b.created);
  for (const t of relevant) {
    for (const [playerId, rosterId] of Object.entries(t.drops ?? {})) {
      formerOwners.set(playerId, { rosterId, how: t.type === 'trade' ? 'traded' : 'dropped', week: t.week });
    }
  }

  return {
    baseStandings: [...standings.values()],
    seasonRecords,
    formerOwners,
    isFinalRegularWeek: displayWeek === playoffWeekStart - 1,
  };
}
