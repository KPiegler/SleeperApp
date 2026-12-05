import type { EspnPlay, EspnScoreboard, EspnSummary } from '../../api/espn';
import type { DelayedFeed } from './delayedFeed';
import { TvClock, initialTvClockState } from './tvClock';

const PREVIEW_DELAY_MS = 63_000;

/**
 * TV-Sync-Attrappe für `/live-show/preview?tv=…` (Screenshots, Design-Abnahme): gemessene 63 s,
 * zwei laufende Spiele und Snaps rund um die TV-Zeit, damit die Karte „Gleich im TV“ erscheint.
 */
export function createPreviewTv(realNow = Date.now()): DelayedFeed {
  const tvTime = realNow - PREVIEW_DELAY_MS;
  const play = (id: string, snapAt: number, clock: string, situation: string, typeText = 'Rush'): EspnPlay => ({
    id,
    type: { text: typeText },
    text: id,
    wallclock: new Date(snapAt).toISOString(),
    period: { number: 2 },
    clock: { displayValue: clock },
    start: { downDistanceText: situation },
  });
  const summary: EspnSummary = {
    drives: {
      current: {
        plays: [play('p1', tvTime - 25_000, '7:58', '1st & 10 at CHI 40'), play('p2', tvTime + 12_000, '7:42', '2nd & 4 at CHI 34', 'Pass Reception')],
      },
    },
  };
  const game = (id: string, away: string, home: string) => ({
    id,
    status: { type: { state: 'in' as const } },
    competitions: [{ competitors: [{ homeAway: 'home' as const, team: { abbreviation: home } }, { homeAway: 'away' as const, team: { abbreviation: away } }] }],
  });
  const scoreboard: EspnScoreboard = { week: { number: 13 }, events: [game('g1', 'DET', 'CHI'), game('g2', 'KC', 'BUF')] };
  const clock = new TvClock({ ...initialTvClockState(PREVIEW_DELAY_MS, realNow), calibratedDelayMs: PREVIEW_DELAY_MS });

  return {
    kind: 'live',
    clock,
    now: () => clock.now(),
    timeScale: () => 1,
    pollIntervals: { sleeperMs: 15_000, espnMs: 20_000 },
    getMatchups: async () => [],
    getWeekStats: async () => ({}),
    getProjections: async () => [],
    getScoreboard: async () => scoreboard,
    getSummary: async () => summary,
    status: () => ({ waiting: false, waitingRemainingMs: null }),
    onStatus: () => () => {},
    latestScoreboard: () => scoreboard,
    latestSummary: (eventId) => (eventId === 'g1' ? summary : null),
    trackGame: async () => {},
    close: () => {},
  };
}
