import type { ShowModel } from '../model';
import { liveWeekFrom, type LiveWeek } from '../../playoffs/playoffLive';
import { computeFinalWeekScenarios, pairingsOf, type TeamScenarios } from '../../playoffs/playoffStakes';

/** Playoff-Lage am letzten Hauptrunden-Spieltag: exakte Wege (beendete Matchups fix) + Live-Stand der Woche. */
export interface PlayoffOutlook {
  pairings: Array<[number, number]>;
  /** Gleiche Referenz, solange sich die beendeten Matchups nicht ändern (für Memos und Kontext). */
  scenarios: Map<number, TeamScenarios>;
  week: LiveWeek;
}

export const finalWeekPairings = (model: ShowModel) => pairingsOf(model.matchups);

// Die Wege ändern sich nur, wenn ein Matchup endet: je Tabelle (Vorschau und Live getrennt) und Stand der beendeten Matchups.
const cache = new WeakMap<ShowModel['baseStandings'], { key: string; scenarios: Map<number, TeamScenarios> }>();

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
  const key = JSON.stringify([pairings, [...finalPoints], model.playoffTeams]);
  let entry = cache.get(model.baseStandings);
  if (entry?.key !== key) {
    entry = { key, scenarios: computeFinalWeekScenarios(model.baseStandings, pairings, model.playoffTeams, finalPoints) };
    cache.set(model.baseStandings, entry);
  }
  return { pairings, scenarios: entry.scenarios, week: liveWeekFrom(model.baseStandings, pairings, points, finished) };
}
