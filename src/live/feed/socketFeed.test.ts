import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SleeperLivePlay, SleeperLiveSocket, SleeperLiveStat, SleeperSocketStatus } from '../../api/sleeperSocket';
import type { SleeperMatchup, WeekStats } from '../../api/types';
import { createSocketFeed } from './socketFeed';
import type { LiveFeed } from './types';

const SCORING = { rec: 1, rec_yd: 0.1, rec_td: 6 };

function createFakeSocket() {
  const statListeners = new Set<(stat: SleeperLiveStat) => void>();
  const activityListeners = new Set<() => void>();
  const playListeners = new Set<(play: SleeperLivePlay) => void>();
  const statusListeners = new Set<() => void>();
  let status: SleeperSocketStatus = 'live';
  const socket: SleeperLiveSocket = {
    status: () => status,
    onStatus: (listener) => (statusListeners.add(listener), () => statusListeners.delete(listener)),
    onStat: (listener) => (statListeners.add(listener), () => statListeners.delete(listener)),
    onActivity: (listener) => (activityListeners.add(listener), () => activityListeners.delete(listener)),
    onPlay: (listener) => (playListeners.add(listener), () => playListeners.delete(listener)),
    close: vi.fn(),
  };
  return {
    socket,
    pushStat: (stat: Partial<SleeperLiveStat> & { playerId: string; stats: Record<string, number> }) =>
      statListeners.forEach((listener) =>
        listener({ season: '2026', seasonType: 'regular', week: 13, gameId: 'g1', lastModified: Date.now(), ...stat }),
      ),
    pushActivity: () => activityListeners.forEach((listener) => listener()),
    pushPlay: (play: SleeperLivePlay) => playListeners.forEach((listener) => listener(play)),
    setStatus: (next: SleeperSocketStatus) => {
      status = next;
      statusListeners.forEach((listener) => listener());
    },
  };
}

const restMatchups: SleeperMatchup[] = [
  { roster_id: 1, matchup_id: 1, points: 15, players: ['wr1', 'te1', 'bench1'], starters: ['wr1', 'te1'], players_points: { wr1: 10, te1: 5, bench1: 2 } },
  { roster_id: 2, matchup_id: 1, points: 7, players: ['rb2'], starters: ['rb2'], players_points: { rb2: 7 } },
];
const restStats: WeekStats = { wr1: { rec: 5, rec_yd: 50 }, te1: { rec: 5 } };

function createBase(): LiveFeed & { getMatchups: ReturnType<typeof vi.fn>; getWeekStats: ReturnType<typeof vi.fn> } {
  return {
    kind: 'live',
    now: () => Date.now(),
    timeScale: () => 1,
    pollIntervals: { sleeperMs: 15_000, espnMs: 20_000 },
    getMatchups: vi.fn(async () => restMatchups),
    getWeekStats: vi.fn(async () => restStats),
    getProjections: async () => [],
    getScoreboard: async () => ({ week: { number: 13 }, events: [] }),
    getSummary: async () => ({}),
  };
}

describe('createSocketFeed', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-11-29T18:30:00Z') }));
  afterEach(() => vi.useRealTimers());

  it('passes REST data through unchanged while no push has arrived', async () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    expect(await feed.getMatchups('L1', 13)).toBe(restMatchups);
    expect(await feed.getWeekStats('2026', 13)).toBe(restStats);
  });

  it('overlays pushed stats and recomputes player points and the starter total', async () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    fake.pushStat({ playerId: 'wr1', stats: { rec: 6, rec_yd: 75, rec_td: 1 } });

    const stats = await feed.getWeekStats('2026', 13);
    expect(stats.wr1).toEqual({ rec: 6, rec_yd: 75, rec_td: 1 });
    expect(stats.te1).toEqual({ rec: 5 });

    const [home, away] = await feed.getMatchups('L1', 13);
    expect(home.players_points).toEqual({ wr1: 19.5, te1: 5, bench1: 2 });
    expect(home.points).toBe(24.5);
    expect(away).toBe(restMatchups[1]);
  });

  it('ignores pushes for another season or week and older out-of-order records', async () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    fake.pushStat({ playerId: 'wr1', stats: { rec: 9 }, season: '2025' });
    fake.pushStat({ playerId: 'wr1', stats: { rec: 9 }, week: 12 });
    fake.pushStat({ playerId: 'te1', stats: { rec: 7 }, lastModified: 2_000 });
    fake.pushStat({ playerId: 'te1', stats: { rec: 6 }, lastModified: 1_000 });

    const stats = await feed.getWeekStats('2026', 13);
    expect(stats.wr1).toEqual({ rec: 5, rec_yd: 50 });
    expect(stats.te1).toEqual({ rec: 7 });
  });

  it('falls back to REST once a push is older than the longest REST cache time', async () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    fake.pushStat({ playerId: 'wr1', stats: { rec: 9 } });
    vi.advanceTimersByTime(10 * 60 * 1000 + 1);
    expect((await feed.getWeekStats('2026', 13)).wr1).toEqual({ rec: 5, rec_yd: 50 });
  });

  it('drops the overlay after a reconnect, because pushes may have been missed in the gap', async () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    fake.pushStat({ playerId: 'wr1', stats: { rec: 9 } });
    fake.setStatus('connecting');
    fake.setStatus('live');
    expect((await feed.getWeekStats('2026', 13)).wr1).toEqual({ rec: 5, rec_yd: 50 });
  });

  describe('statOrigins (TV-Sync releases points together with their play)', () => {
    const setup = () => {
      const fake = createFakeSocket();
      const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
      return { fake, feed };
    };

    it('ties a stat push to the latest play of its game that had started when the push arrived', () => {
      const { fake, feed } = setup();
      const now = Date.now();
      fake.pushPlay({ playId: '1:g1', gameId: 'g1', startedAt: now - 70_000 });
      fake.pushPlay({ playId: '2:g1', gameId: 'g1', startedAt: now - 29_000 });
      fake.pushPlay({ playId: '9:g2', gameId: 'g2', startedAt: now - 5_000 });
      fake.pushStat({ playerId: 'wr1', stats: { rec: 6, rec_td: 1 } });
      expect(feed.statOrigins?.(13).get('wr1')).toEqual({ receivedAt: now, playStartedAt: now - 29_000 });
    });

    it('follows a corrected start time of a play', () => {
      const { fake, feed } = setup();
      const now = Date.now();
      fake.pushPlay({ playId: '2:g1', gameId: 'g1', startedAt: now - 40_000 });
      fake.pushPlay({ playId: '2:g1', gameId: 'g1', startedAt: now - 20_000 });
      fake.pushStat({ playerId: 'wr1', stats: { rec: 6 } });
      expect(feed.statOrigins?.(13).get('wr1')?.playStartedAt).toBe(now - 20_000);
    });

    it('does not use a play announced after the push: its points cannot come from a play that has not run yet', async () => {
      const { fake, feed } = setup();
      const now = Date.now();
      fake.pushPlay({ playId: '2:g1', gameId: 'g1', startedAt: now - 29_000 });
      fake.pushStat({ playerId: 'wr1', stats: { rec: 6 } });
      await vi.advanceTimersByTimeAsync(2_000);
      fake.pushPlay({ playId: '3:g1', gameId: 'g1', startedAt: now - 1_000 });
      expect(feed.statOrigins?.(13).get('wr1')?.playStartedAt).toBe(now - 29_000);
    });

    it('names no play when the game has none, the last one is older than 90 s, or the push carries no game', () => {
      const { fake, feed } = setup();
      const now = Date.now();
      fake.pushStat({ playerId: 'wr1', stats: { rec: 6 } });
      fake.pushPlay({ playId: '1:g1', gameId: 'g1', startedAt: now - 91_000 });
      fake.pushStat({ playerId: 'te1', stats: { rec: 6 } });
      fake.pushPlay({ playId: '2:g1', gameId: 'g1', startedAt: now - 10_000 });
      fake.pushStat({ playerId: 'rb2', gameId: null, stats: { rec: 1 } });
      const origins = feed.statOrigins?.(13);
      expect(origins?.get('wr1')).toEqual({ receivedAt: now, playStartedAt: null });
      expect(origins?.get('te1')?.playStartedAt).toBeNull();
      expect(origins?.get('rb2')?.playStartedAt).toBeNull();
    });

    it('forgets plays after a reconnect, because plays may have been missed in the gap', () => {
      const { fake, feed } = setup();
      const now = Date.now();
      fake.pushPlay({ playId: '2:g1', gameId: 'g1', startedAt: now - 29_000 });
      fake.setStatus('offline');
      fake.setStatus('live');
      fake.pushStat({ playerId: 'wr1', stats: { rec: 6 } });
      expect(feed.statOrigins?.(13).get('wr1')?.playStartedAt).toBeNull();
    });
  });

  it('notifies subscribers batched: stats after 1 s, plays after 5 s', () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    const listener = vi.fn();
    feed.subscribe?.(listener);
    fake.pushStat({ playerId: 'wr1', stats: { rec: 6 } });
    fake.pushStat({ playerId: 'te1', stats: { rec: 6 } });
    fake.pushActivity();
    fake.pushActivity();
    vi.advanceTimersByTime(1_000);
    expect(listener.mock.calls).toEqual([['stats']]);
    vi.advanceTimersByTime(4_000);
    expect(listener.mock.calls).toEqual([['stats'], ['plays']]);
  });

  it('serves push-triggered reads from the last REST answer instead of hitting Sleeper every second', async () => {
    const fake = createFakeSocket();
    const base = createBase();
    const feed = createSocketFeed({ base, socket: fake.socket, season: '2026', scoring: SCORING });
    await feed.getMatchups('L1', 13);
    await feed.getMatchups('L1', 13);
    expect(base.getMatchups).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    await feed.getMatchups('L1', 13);
    expect(base.getMatchups).toHaveBeenCalledTimes(2);
  });

  it('close() stops notifications and closes the socket', () => {
    const fake = createFakeSocket();
    const feed = createSocketFeed({ base: createBase(), socket: fake.socket, season: '2026', scoring: SCORING });
    const listener = vi.fn();
    feed.subscribe?.(listener);
    fake.pushStat({ playerId: 'wr1', stats: { rec: 6 } });
    feed.close();
    vi.advanceTimersByTime(5_000);
    expect(listener).not.toHaveBeenCalled();
    expect(fake.socket.close).toHaveBeenCalled();
  });
});
