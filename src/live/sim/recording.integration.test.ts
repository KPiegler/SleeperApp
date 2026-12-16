import { describe, expect, it } from 'vitest';
import { sleeper } from '../../api/sleeper';
import { espn } from '../../api/espn';
import { buildRecording } from './recording';
import { pointsAt } from './pointsTimeline';
import { createSimFeed } from './simFeed';
import { SimClock } from './simClock';
import { realFeed } from '../feed/realFeed';
import type { PlayerLite, Team } from '../../api/types';
import { runAlertReport } from './report';
import { computeSeasonContext } from '../season/seasonContext';
import { getParam, isEnabled } from '../settings/store';
import { computeFantasyPoints } from '../../lib/scoring';
import { applyPositionVarianceFloor, buildProjections, meanVariance, playerWeeklyPoints } from '../../lib/winProbability';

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
      // Mahomes' drei TD-Pässe (KC–ARI, ESPN 401873067): Punkte müssen genau dort springen, nicht nur auf Scrambles.
      const mahomes = recording.players['4046'];
      if (mahomes) {
        for (const at of ['2026-11-22T18:10:07Z', '2026-11-22T19:05:37Z', '2026-11-22T20:10:13Z'].map(Date.parse)) {
          expect(pointsAt(mahomes, at) - pointsAt(mahomes, at - 1)).toBeGreaterThan(3);
        }
      }
      // Rodgers hat in Sleeper heute kein Team; sein 20-Yd-TD-Pass (PIT, ESPN 401873076) muss trotzdem zählen.
      expect(recording.players['96']?.touchdowns).toContainEqual({ t: Date.parse('2026-11-22T21:00:50Z'), stat: 'pass_td' });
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

      // Alert-Report: wie viele Einblendungen hätte die Show an diesem echten Spieltag erzeugt?
      const [rosters, users] = await Promise.all([sleeper.getRosters(LEAGUE_ID), sleeper.getUsers(LEAGUE_ID)]);
      const teams = rosters.map((r) => {
        const user = users.find((u) => u.user_id === r.owner_id);
        return { rosterId: r.roster_id, teamName: user?.metadata?.team_name || user?.display_name || `Team ${r.roster_id}` } as Team;
      });
      const earlierWeeks = Array.from({ length: SOURCE_WEEK - 1 }, (_, i) => i + 1);
      const [matchupWeeks, transactionWeeks, statsWeeks, projectionList] = await Promise.all([
        Promise.all(earlierWeeks.map(async (w) => [w, await sleeper.getMatchups(LEAGUE_ID, w)] as const)),
        Promise.all(Array.from({ length: SOURCE_WEEK }, (_, i) => i + 1).map(async (w) => (await sleeper.getTransactions(LEAGUE_ID, w)).map((t) => ({ ...t, week: w })))),
        Promise.all(earlierWeeks.map((w) => sleeper.getWeekStats(league.season, w))),
        sleeper.getProjections(league.season, SOURCE_WEEK),
      ]);
      const seasonContext = computeSeasonContext({
        displayWeek: SOURCE_WEEK,
        playoffWeekStart: league.settings.playoff_week_start ?? 15,
        rosterIds: teams.map((t) => t.rosterId),
        matchupsByWeek: new Map(matchupWeeks),
        transactions: transactionWeeks.flat(),
      });
      const seasonStats = new Map(Object.keys(recording.players).map((id) => [id, meanVariance(playerWeeklyPoints(id, statsWeeks, league.scoring_settings))]));
      const positions = new Map(Object.keys(recording.players).map((id) => [id, players[id]?.position]));
      const projectedPoints = new Map(projectionList.map((p) => [p.player_id, computeFantasyPoints(p.stats ?? undefined, league.scoring_settings)]));
      const projections = buildProjections(applyPositionVarianceFloor(seasonStats, positions), projectedPoints);

      const report = await runAlertReport({
        recording,
        league,
        teams,
        players,
        projections,
        seasonContext,
        settings: { isEnabled, getParam: <T,>(id: never, key: string) => getParam(id, key) as unknown as T },
        fallback: realFeed,
      });
      console.info('ALERT REPORT total', report.total, 'inserts (smart alerts)', report.inserts, JSON.stringify(report.byType));
      // Smarte Alerts: ein Play mit Folgen ergibt eine Einblendung statt mehrerer.
      expect(report.inserts).toBeLessThan(report.total);
      console.info('by hour', report.byHour.map((h) => `${h.label}:${h.count}`).join('  '));
      console.info('peak 10 min', report.peak?.label, report.peak?.count);
      console.info('sample', report.events.slice(0, 12).map((e) => `${e.type}: ${e.headline} | ${e.detail}`).join('\n'));
      expect(report.byType.touchdown ?? 0).toBeGreaterThan(0);
      expect(report.byType.matchupFinal).toBe(realMatchups.length / 2);
    },
    120_000,
  );
});
