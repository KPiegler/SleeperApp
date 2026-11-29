import type { SleeperMatchup } from '../../../api/types';
import type { HistorySeason, LeagueHistory } from './leagueHistory';

const TEAM_COUNT = 10;

/** Jeder gegen jeden (Kreis-Methode): Runde → Paare von Roster-IDs. */
function roundRobin(round: number): Array<[number, number]> {
  const others = Array.from({ length: TEAM_COUNT - 1 }, (_, index) => index + 2);
  const rotated = others.map((_, index) => others[(index + round) % others.length]);
  const ring = [1, ...rotated];
  return Array.from({ length: TEAM_COUNT / 2 }, (_, index) => [ring[index], ring[TEAM_COUNT - 1 - index]]);
}

/** Deterministischer Zufall, damit die Vorschau bei jedem Laden gleich aussieht. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

type Override = (season: string, week: number, rosterA: number, rosterB: number) => [number, number] | null;

function buildSeason(season: string, weeks: number, random: () => number, override: Override): HistorySeason {
  const matchupsByWeek = new Map<number, SleeperMatchup[]>();
  for (let week = 1; week <= weeks; week += 1) {
    const entries = roundRobin(week).flatMap(([rosterA, rosterB], matchupIndex) => {
      const points = override(season, week, rosterA, rosterB) ?? [85 + random() * 60, 85 + random() * 60];
      return [rosterA, rosterB].map((rosterId, sideIndex): SleeperMatchup => {
        const total = Math.round(points[sideIndex] * 100) / 100;
        const bench = Math.round(random() * (rosterId === 2 ? 34 : 18) * 100) / 100;
        return {
          roster_id: rosterId,
          matchup_id: matchupIndex + 1,
          points: total,
          starters: [`s${rosterId}`],
          players: [`s${rosterId}`, `b${rosterId}`],
          players_points: { [`s${rosterId}`]: total, [`b${rosterId}`]: bench },
        };
      });
    });
    matchupsByWeek.set(week, entries);
  }
  return {
    season,
    ownerByRoster: new Map(Array.from({ length: TEAM_COUNT }, (_, index) => [index + 1, `mock-owner-${index + 1}`])),
    weeks: Array.from({ length: weeks }, (_, index) => index + 1),
    matchupsByWeek,
  };
}

/**
 * Historie zum Mock-Spieltag (Knightmare League, Week 14): fünf volle Saisons plus 2026 bis Week 13.
 * Gesetzt: Julian dominiert Lisa und schlug sie zuletzt knapp (Revanche), Tobi vs Mareike ausgeglichen (Erzrivalen),
 * Kevin mit Saison-Höchstwert.
 */
export function createMockLeagueHistory(): LeagueHistory {
  const random = seeded(14);
  let tobiTurn = 0;
  const override: Override = (season, week, rosterA, rosterB) => {
    const pairOf = (first: number, second: number) => (rosterA === first && rosterB === second) || (rosterA === second && rosterB === first);
    const oriented = (first: number, points: [number, number]): [number, number] => (rosterA === first ? points : [points[1], points[0]]);
    if (pairOf(1, 2)) return oriented(1, season === '2026' && week >= 6 ? [131.4, 128.1] : [124.6, 108.2]);
    if (pairOf(3, 4)) {
      tobiTurn += 1;
      return oriented(3, tobiTurn % 2 ? [118.2, 109.6] : [104.3, 112.9]);
    }
    if (season === '2026' && week === 9 && (rosterA === 5 || rosterB === 5)) return oriented(5, [168.3, 112.4]);
    return null;
  };
  const seasons = [...['2021', '2022', '2023', '2024', '2025'].map((season) => buildSeason(season, 14, random, override)), buildSeason('2026', 13, random, override)];
  return { seasons, current: seasons[seasons.length - 1] };
}
