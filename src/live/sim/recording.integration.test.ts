import { describe, expect, it } from 'vitest';
import { sleeper } from '../../api/sleeper';
import { espn } from '../../api/espn';
import { buildRecording } from './recording';
import { createSimFeed } from './simFeed';
import { SimClock } from './simClock';
import { realFeed } from '../feed/realFeed';
import type { PlayerLite } from '../../api/types';

/**
 * Baut eine echte Aufzeichnung aus den öffentlichen APIs (Netzwerk nötig) - nur mit
 * `LIVE_API=1 npm test`, damit die normale Test-Suite offline und schnell bleibt.
 */
const LEAGUE_ID = '1381214374626099200';
const SOURCE_WEEK = 11;

describe.skipIf(!import.meta.env.LIVE_API)('recording from real APIs', () => {
  it(
    'replays week 11 and ends with exactly the real Sleeper scores',
    async () => {
      const league = await sleeper.getLeague(LEAGUE_ID);
      const allPlayers = await sleeper.getAllPlayers();
      const players: Record<string, PlayerLite> = {};
      for (const [id, p] of Object.entries(allPlayers)) {
        players[id] = {
          first_name: p.first_name ?? '',
          last_name: p.last_name ?? '',
          position: p.position ?? null,
          team: p.team ?? null,
          fantasy_positions: p.fantasy_positions ?? null,
          status: p.status ?? null,
          injury_status: p.injury_status ?? null,
          number: p.number ?? null,
          age: p.age ?? null,
          search_rank: p.search_rank ?? null,
          espn_id: p.espn_id ?? null,
        };
      }

      const recording = await buildRecording({
        leagueId: LEAGUE_ID,
        season: league.season,
        sourceWeek: SOURCE_WEEK,
        displayWeek: SOURCE_WEEK,
        players,
        scoring: league.scoring_settings,
        sources: {
          getScoreboard: (week) => espn.getScoreboard({ week, year: league.season, seasontype: 2 }),
          getSummary: (id) => espn.getSummary(id),
          getMatchups: (week) => sleeper.getMatchups(LEAGUE_ID, week),
          getWeekStats: (week) => sleeper.getWeekStats(league.season, week),
          getProjections: (week) => sleeper.getProjections(league.season, week),
        },
      });

      expect(recording.games.length).toBeGreaterThanOrEqual(12);
      for (const game of recording.games) {
        expect(game.plays.length).toBeGreaterThan(100);
        expect(game.plays.every((p) => Number.isFinite(p.wallclock))).toBe(true);
      }

      const realMatchups = await sleeper.getMatchups(LEAGUE_ID, SOURCE_WEEK);
      const clock = new SimClock(recording.end, { start: recording.start, end: recording.end }, { paused: true });
      const simMatchups = await createSimFeed(recording, clock, realFeed).getMatchups(LEAGUE_ID, SOURCE_WEEK);
      for (const real of realMatchups) {
        const sim = simMatchups.find((m) => m.roster_id === real.roster_id);
        expect(sim?.points).toBeCloseTo(real.points, 1);
      }

      const midday = new SimClock(recording.start + (recording.end - recording.start) / 2, recording, { paused: true });
      const midMatchups = await createSimFeed(recording, midday, realFeed).getMatchups(LEAGUE_ID, SOURCE_WEEK);
      const matchedPlayers = Object.values(recording.players).filter((t) => t.steps.length > 2).length;
      console.info(
        `games=${recording.games.length} players=${Object.keys(recording.players).length} playByPlayMatched=${matchedPlayers}`,
        'midday points:',
        midMatchups.map((m) => m.points.toFixed(1)).join(' '),
      );
    },
    120_000,
  );
});
