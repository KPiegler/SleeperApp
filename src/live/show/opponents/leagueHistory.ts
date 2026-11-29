import { sleeper } from '../../../api/sleeper';
import type { SleeperMatchup } from '../../../api/types';

/** Eine Saison der Liga: abgeschlossene Hauptrunden-Wochen und wem welcher Roster gehörte. */
export interface HistorySeason {
  season: string;
  /** Roster-ID → Owner-Schlüssel; Roster-IDs können sich zwischen Saisons ändern, Owner nicht. */
  ownerByRoster: Map<number, string>;
  weeks: number[];
  matchupsByWeek: Map<number, SleeperMatchup[]>;
}

/** Alle Saisons der `previous_league_id`-Kette, älteste zuerst; `current` = die Saison der Show. */
export interface LeagueHistory {
  seasons: HistorySeason[];
  current: HistorySeason;
}

/** Ein Duell zweier Owner, Punkte in der Reihenfolge der Anfrage. */
export interface DuelGame {
  season: string;
  week: number;
  points: [number, number];
}

export function ownerKey(rosterId: number, ownerId: string | null | undefined): string {
  return ownerId ?? `roster-${rosterId}`;
}

/** Alle gespielten Duelle zweier Owner über alle Saisons, chronologisch. */
export function duelsBetween(history: LeagueHistory, ownerA: string, ownerB: string): DuelGame[] {
  const duels: DuelGame[] = [];
  for (const season of history.seasons) {
    for (const week of season.weeks) {
      const byMatchup = new Map<number, SleeperMatchup[]>();
      for (const entry of season.matchupsByWeek.get(week) ?? []) {
        if (entry.matchup_id == null) continue;
        byMatchup.set(entry.matchup_id, [...(byMatchup.get(entry.matchup_id) ?? []), entry]);
      }
      for (const pair of byMatchup.values()) {
        if (pair.length !== 2 || (pair[0].points === 0 && pair[1].points === 0)) continue;
        const entryA = pair.find((entry) => season.ownerByRoster.get(entry.roster_id) === ownerA);
        const entryB = pair.find((entry) => season.ownerByRoster.get(entry.roster_id) === ownerB);
        if (entryA && entryB && entryA !== entryB) duels.push({ season: season.season, week, points: [entryA.points, entryB.points] });
      }
    }
  }
  return duels;
}

async function loadSeason(leagueId: string, weeks: number[] | null): Promise<HistorySeason> {
  const [league, rosters] = await Promise.all([sleeper.getLeague(leagueId), sleeper.getRosters(leagueId)]);
  const lastRegularWeek = Math.max(0, (league.settings?.playoff_week_start ?? 15) - 1);
  const seasonWeeks = weeks ?? Array.from({ length: lastRegularWeek }, (_, index) => index + 1);
  const matchups = await Promise.all(seasonWeeks.map((week) => sleeper.getMatchups(leagueId, week)));
  return {
    season: league.season,
    ownerByRoster: new Map(rosters.map((roster) => [roster.roster_id, ownerKey(roster.roster_id, roster.owner_id)])),
    weeks: seasonWeeks,
    matchupsByWeek: new Map(seasonWeeks.map((week, index) => [week, matchups[index]])),
  };
}

const cache = new Map<string, Promise<LeagueHistory>>();

/**
 * Lädt die Historie für den Opponent-View: die aktuelle Saison bis `currentWeeks`, ältere Saisons komplett
 * (Hauptrunde). Einmal je Liga und Wochenstand; eine fehlgeschlagene ältere Saison fällt einfach weg.
 */
export function loadLeagueHistory(currentLeagueId: string, olderLeagueIds: string[], currentWeeks: number[]): Promise<LeagueHistory> {
  const key = `${currentLeagueId}:${olderLeagueIds.join(',')}:${currentWeeks.join(',')}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const request = (async () => {
    const [current, ...older] = await Promise.all([
      loadSeason(currentLeagueId, currentWeeks),
      ...olderLeagueIds.map((leagueId) => loadSeason(leagueId, null).catch(() => null)),
    ]);
    const seasons = [...older.filter((season): season is HistorySeason => season != null), current].sort((first, second) =>
      first.season.localeCompare(second.season),
    );
    return { seasons, current };
  })();
  request.catch(() => cache.delete(key));
  cache.set(key, request);
  return request;
}
