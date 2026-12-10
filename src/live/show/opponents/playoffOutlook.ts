import type { ShowModel } from '../model';
import { liveWeekFrom, type LiveWeek } from '../../playoffs/playoffLive';
import { computeFinalWeekScenarios, type TeamScenarios } from '../../playoffs/playoffStakes';

/** Playoff-Lage am letzten Hauptrunden-Spieltag: exakte Wege (beendete Matchups fix) + Live-Stand der Woche. */
export interface PlayoffOutlook {
  pairings: Array<[number, number]>;
  scenarios: Map<number, TeamScenarios>;
  week: LiveWeek;
}

export function finalWeekPairings(model: ShowModel): Array<[number, number]> {
  return model.matchups.flatMap((matchup): Array<[number, number]> => (matchup.sides[1] ? [[matchup.sides[0].rosterId, matchup.sides[1].rosterId]] : []));
}

// Die Wege ändern sich nur, wenn ein Matchup endet: einmal rechnen je Stand der beendeten Matchups.
let cache: { base: ShowModel['baseStandings']; key: string; scenarios: Map<number, TeamScenarios> } | null = null;

export function playoffOutlook(model: ShowModel): PlayoffOutlook | null {
  if (!model.finalRegularWeek || model.baseStandings.length === 0) return null;
  const pairings = finalWeekPairings(model);
  const points = new Map<number, number>();
  const finished = new Set<number>();
  for (const matchup of model.matchups) {
    for (const side of matchup.sides) {
      if (!side) continue;
      points.set(side.rosterId, side.points);
      if (matchup.finished) finished.add(side.rosterId);
    }
  }
  const finalPoints = new Map([...finished].map((rosterId) => [rosterId, points.get(rosterId) ?? 0]));
  const key = JSON.stringify([pairings, [...finalPoints]]);
  if (cache?.base !== model.baseStandings || cache.key !== key) {
    cache = { base: model.baseStandings, key, scenarios: computeFinalWeekScenarios(model.baseStandings, pairings, model.playoffTeams, finalPoints) };
  }
  return { pairings, scenarios: cache.scenarios, week: liveWeekFrom(model.baseStandings, pairings, points, finished) };
}
