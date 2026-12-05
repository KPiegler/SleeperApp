import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLivePlay, parseLiveStat } from '../../api/sleeperSocket';
import type { SleeperLivePlay, SleeperLiveSocket, SleeperLiveStat } from '../../api/sleeperSocket';
import type { SleeperMatchup } from '../../api/types';
import { computeFantasyPoints } from '../../lib/scoring';
import { createSocketFeed } from '../feed/socketFeed';
import type { LiveFeed } from '../feed/types';
import { createDelayedFeed } from './delayedFeed';
import type { DelayedFeed } from './delayedFeed';
import { METCALF_TOUCHDOWN } from './fixtures/metcalfTouchdown';
import { TvClock, initialTvClockState } from './tvClock';

const METCALF = '5846';
const SCORING = { rec: 1, rec_yd: 0.1, rec_td: 6 };
/** Gemessene TV-Verzögerung des Owners (29.11.2026). */
const TV_DELAY_MS = 47_000;
const REVEAL_MS = 10_000;
const { snapAt, baseline, frames } = METCALF_TOUCHDOWN;
const pointsBefore = computeFantasyPoints(baseline[METCALF], SCORING);
const pointsWithTouchdown = 10.7;

/** Spielt die Mitschrift über den echten Parser in die Socket-Schnittstelle ein (Fake-Uhr = Eingangszeit). */
function replaySocket(): SleeperLiveSocket {
  const statListeners = new Set<(stat: SleeperLiveStat) => void>();
  const playListeners = new Set<(play: SleeperLivePlay) => void>();
  for (const frame of frames) {
    setTimeout(() => {
      if (frame.topic === 'score:nfl' && frame.event === 'stat_updated') {
        const stat = parseLiveStat(frame.payload, Date.now());
        if (stat) statListeners.forEach((listener) => listener(stat));
      } else if (frame.topic === 'score:nfl:genius') {
        const play = parseLivePlay(frame.payload);
        if (play) playListeners.forEach((listener) => listener(play));
      }
    }, frame.at - Date.now());
  }
  return {
    status: () => 'live',
    onStatus: () => () => {},
    onStat: (listener) => (statListeners.add(listener), () => statListeners.delete(listener)),
    onActivity: () => () => {},
    onPlay: (listener) => (playListeners.add(listener), () => playListeners.delete(listener)),
    close: () => {},
  };
}

const restMatchups: SleeperMatchup[] = [
  { roster_id: 1, matchup_id: 1, points: pointsBefore, players: [METCALF], starters: [METCALF], players_points: { [METCALF]: pointsBefore } },
];
const rest: LiveFeed = {
  kind: 'live',
  now: () => Date.now(),
  timeScale: () => 1,
  pollIntervals: { sleeperMs: 15_000, espnMs: 20_000 },
  getMatchups: async () => restMatchups,
  getWeekStats: async () => ({ ...baseline }),
  getProjections: async () => [],
  getScoreboard: async () => ({ week: { number: 12 }, events: [] }),
  getSummary: async () => ({}),
};

let feed: DelayedFeed | null = null;
afterEach(() => {
  feed?.close();
  feed = null;
  vi.useRealTimers();
});

/** Wann (Echtzeit nach dem Snap) die Show Metcalfs TD-Punkte und den TD-Stat zum ersten Mal zeigt. */
async function firstShown(releasePointsWithPlay: boolean): Promise<{ pointsAfterSnapMs: number; statAfterSnapMs: number }> {
  vi.useFakeTimers({ now: frames[0].at - 1_000 });
  const socketFeed = createSocketFeed({ base: rest, socket: replaySocket(), season: '2026', scoring: SCORING });
  feed = createDelayedFeed({
    base: socketFeed,
    clock: new TvClock(initialTvClockState(TV_DELAY_MS, Date.now())),
    liveWeek: { season: '2026', week: 12 },
    scope: 'L1:2026:12',
    revealAfterSnapMs: () => REVEAL_MS,
    releasePointsWithPlay: () => releasePointsWithPlay,
  });
  void feed.getMatchups('L1', 12).catch(() => {});
  void feed.getWeekStats('2026', 12).catch(() => {});
  await vi.advanceTimersByTimeAsync(TV_DELAY_MS + 2_000);

  let pointsAt: number | null = null;
  let statAt: number | null = null;
  while (Date.now() < snapAt + 150_000 && (pointsAt === null || statAt === null)) {
    await vi.advanceTimersByTimeAsync(250);
    const [matchup] = await feed.getMatchups('L1', 12);
    const stats = await feed.getWeekStats('2026', 12);
    if (pointsAt === null && matchup.players_points?.[METCALF] === pointsWithTouchdown) {
      expect(matchup.points).toBe(pointsWithTouchdown);
      pointsAt = Date.now();
    }
    if (statAt === null && stats[METCALF]?.rec_td === 1) statAt = Date.now();
  }
  if (pointsAt === null || statAt === null) throw new Error('Touchdown wurde nie gezeigt.');
  return { pointsAfterSnapMs: pointsAt - snapAt, statAfterSnapMs: statAt - snapAt };
}

describe('TV-Sync: points together with their play (replay of the real Metcalf touchdown, DEN@PIT 27 Nov 2026)', () => {
  it('shows points and TD stat when the TV has shown the play: 47 s delay + 10 s reveal after the snap, never earlier', async () => {
    const shown = await firstShown(true);
    for (const afterSnapMs of [shown.pointsAfterSnapMs, shown.statAfterSnapMs]) {
      expect(afterSnapMs).toBeGreaterThanOrEqual(TV_DELAY_MS + REVEAL_MS);
      expect(afterSnapMs).toBeLessThanOrEqual(TV_DELAY_MS + REVEAL_MS + 1_000);
    }
  });

  it('without the setting they follow the arrival time: about 20 s after the alert', async () => {
    const shown = await firstShown(false);
    // Stat kam 29,4 s nach dem Snap, dazu Bündelung und Abruf, dann die TV-Verzögerung.
    expect(shown.pointsAfterSnapMs).toBeGreaterThanOrEqual(29_400 + TV_DELAY_MS);
    expect(shown.pointsAfterSnapMs).toBeLessThanOrEqual(29_400 + TV_DELAY_MS + 3_000);
  });
});
