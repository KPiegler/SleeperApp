import { sleeper } from '../../api/sleeper';
import { espn } from '../../api/espn';
import type { LiveFeed } from './types';

const SLEEPER_POLL_INTERVAL_MS = 15_000;
const ESPN_POLL_INTERVAL_MS = 20_000;

export const realFeed: LiveFeed = {
  kind: 'live',
  now: () => Date.now(),
  timeScale: () => 1,
  pollIntervals: { sleeperMs: SLEEPER_POLL_INTERVAL_MS, espnMs: ESPN_POLL_INTERVAL_MS },
  getMatchups: (leagueId, week) => sleeper.getMatchups(leagueId, week),
  getWeekStats: (season, week) => sleeper.getWeekStats(season, week),
  getProjections: (season, week) => sleeper.getProjections(season, week),
  getScoreboard: (params) => espn.getScoreboard(params),
  getSummary: (eventId) => espn.getSummary(eventId),
};
