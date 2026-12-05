import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EspnPlay, EspnScoreboard, EspnSummary } from '../../api/espn';
import type { SleeperMatchup } from '../../api/types';
import type { FeedChange, LiveFeed, StatOrigin } from '../feed/types';
import type { BufferPersistence, SerializedBuffer } from './bufferStore';
import { createDelayedFeed } from './delayedFeed';
import type { DelayedFeed } from './delayedFeed';
import { TvClock, initialTvClockState } from './tvClock';

const T0 = Date.parse('2026-11-29T18:00:00Z');
const DELAY_MS = 60_000;
const REVEAL_MS = 10_000;
const LIVE_WEEK = { season: '2026', week: 13 };
const BOARD_PARAMS = { week: 13, year: '2026', seasontype: 2 as const };

const play = (id: string, snapAt: number): EspnPlay => ({ id, type: { text: 'Pass Reception' }, text: `play ${id}`, wallclock: new Date(snapAt).toISOString() });

function fakeBase() {
  const state = { points: 0, summary: { drives: { current: { plays: [] as EspnPlay[] } } } as EspnSummary };
  const listeners = new Set<(change: FeedChange) => void>();
  const origins = new Map<string, StatOrigin>();
  const matchups = (): SleeperMatchup[] => [
    { roster_id: 1, matchup_id: 1, points: state.points, players: ['p1'], starters: ['p1'], players_points: { p1: state.points } },
  ];
  const board = (): EspnScoreboard => ({
    week: { number: 13 },
    events: [{ id: 'g1', status: { type: { state: 'in' } }, competitions: [{ competitors: [{ team: { abbreviation: 'DET' }, score: String(state.points) }] }] }],
  });
  const base: LiveFeed = {
    kind: 'live',
    now: () => Date.now(),
    timeScale: () => 1,
    pollIntervals: { sleeperMs: 15_000, espnMs: 20_000 },
    getMatchups: vi.fn(async () => matchups()),
    getWeekStats: vi.fn(async () => ({ p1: { pts: state.points } })),
    getProjections: vi.fn(async () => []),
    getScoreboard: vi.fn(async () => board()),
    getSummary: vi.fn(async () => state.summary),
    statOrigins: () => origins,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return { base, state, origins, push: (change: FeedChange) => listeners.forEach((listener) => listener(change)) };
}

function memoryPersistence(): BufferPersistence & { stored: { scope: string; buffer: SerializedBuffer; savedAt: number } | null } {
  const persistence = {
    stored: null as { scope: string; buffer: SerializedBuffer; savedAt: number } | null,
    async load(scope: string) {
      return persistence.stored?.scope === scope ? structuredClone(persistence.stored.buffer) : null;
    },
    async save(scope: string, buffer: SerializedBuffer, savedAt: number) {
      persistence.stored = { scope, buffer: structuredClone(buffer), savedAt };
    },
  };
  return persistence;
}

const feeds: DelayedFeed[] = [];
function delayed(
  base: LiveFeed,
  clock = new TvClock(initialTvClockState(DELAY_MS, Date.now())),
  persistence?: BufferPersistence,
  releasePointsWithPlay = true,
) {
  const feed = createDelayedFeed({
    base,
    clock,
    liveWeek: LIVE_WEEK,
    scope: 'L1:2026:13',
    revealAfterSnapMs: () => REVEAL_MS,
    releasePointsWithPlay: () => releasePointsWithPlay,
    persistence,
  });
  feeds.push(feed);
  return feed;
}

/** Hängt an einer Promise, ohne die Fake-Uhr zu blockieren. */
function track<T>(promise: Promise<T>) {
  const result: { value?: T; error?: unknown; settled: boolean } = { settled: false };
  promise.then(
    (value) => Object.assign(result, { value, settled: true }),
    (error: unknown) => Object.assign(result, { error, settled: true }),
  );
  return result;
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  feeds.splice(0).forEach((feed) => feed.close());
  vi.useRealTimers();
});

describe('createDelayedFeed', () => {
  it('cold start: waits until the TV reaches the first buffered state, then shows it delayed', async () => {
    const { base, state } = fakeBase();
    const feed = delayed(base);
    const first = track(feed.getMatchups('L1', 13));
    await vi.advanceTimersByTimeAsync(20_000);
    state.points = 10;
    expect(first.settled).toBe(false);
    expect(feed.status().waiting).toBe(true);
    expect(feed.status().waitingRemainingMs).toBeGreaterThan(30_000);

    await vi.advanceTimersByTimeAsync(41_000);
    expect(first.value?.[0].points).toBe(0);
    expect(feed.status().waiting).toBe(false);

    // Live sind es seit T0+30 s 10 Punkte - im TV (60 s später) erst ab T0+90 s.
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(0);
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(10);
  });

  it('reload: continues from the stored buffer instead of showing the newer live state', async () => {
    const { base, state } = fakeBase();
    const persistence = memoryPersistence();
    const clockState = initialTvClockState(DELAY_MS, Date.now());
    const firstFeed = delayed(base, new TvClock(clockState), persistence);
    void firstFeed.getMatchups('L1', 13).catch(() => {});
    await vi.advanceTimersByTimeAsync(30_000);
    firstFeed.close();
    expect(persistence.stored).not.toBeNull();

    state.points = 25;
    await vi.advanceTimersByTimeAsync(40_000);
    const reloaded = delayed(base, new TvClock(clockState), persistence);
    const afterReload = track(reloaded.getMatchups('L1', 13));
    await vi.advanceTimersByTimeAsync(0);
    expect(afterReload.value?.[0].points).toBe(0);
  });

  it('reveals a play exactly when the TV has shown it and announces it', async () => {
    const { base, state } = fakeBase();
    const feed = delayed(base);
    const changes: FeedChange[] = [];
    feed.subscribe?.((change) => changes.push(change));
    state.summary = { drives: { current: { plays: [play('td', T0 + 5_000)] } } };
    await vi.advanceTimersByTimeAsync(8_000);

    // TV-Zeit = T0 + 8 s - 60 s: der Snap um T0 + 5 s läuft im TV erst bei T0 + 65 s, aufgelöst bei T0 + 75 s.
    expect((await feed.getSummary('g1')).drives?.current).toBeUndefined();
    await vi.advanceTimersByTimeAsync(66_000);
    expect((await feed.getSummary('g1')).drives?.current).toBeUndefined();
    changes.length = 0;
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await feed.getSummary('g1')).drives?.current?.plays.map((p) => p.id)).toEqual(['td']);
    expect(changes).toContain('plays');
    expect(feed.latestSummary('g1')?.drives?.current?.plays).toHaveLength(1);
  });

  it('holds the show while paused and continues from the same moment', async () => {
    const { base, state } = fakeBase();
    const clock = new TvClock(initialTvClockState(0, Date.now()));
    const feed = delayed(base, clock);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(0);
    clock.pause();
    state.points = 6;
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(0);
    expect(feed.timeScale()).toBe(0);
    // Weiter nach 30 s Pause: Verzögerung jetzt 30 s, der Stand von T0 + 15 s ist bei T0 + 45 s dran.
    clock.resume();
    expect(clock.getState().delayMs).toBe(30_000);
    await vi.advanceTimersByTimeAsync(14_000);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(6);
  });

  it('records pushes from the base feed immediately and releases them after the delay', async () => {
    const { base, state, push } = fakeBase();
    const clock = new TvClock(initialTvClockState(5_000, Date.now()));
    const feed = delayed(base, clock);
    const changes: FeedChange[] = [];
    feed.subscribe?.((change) => changes.push(change));
    void feed.getMatchups('L1', 13).catch(() => {});
    await vi.advanceTimersByTimeAsync(6_000);
    changes.length = 0;
    state.points = 8;
    push('stats');
    await vi.advanceTimersByTimeAsync(4_000);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(0);
    expect(changes).not.toContain('stats');
    await vi.advanceTimersByTimeAsync(1_500);
    expect((await feed.getMatchups('L1', 13))[0].points).toBe(8);
    expect(changes).toContain('stats');
  });

  describe('points together with their play', () => {
    /** Snap bei T0+61 s, Sleeper liefert die Punkte `statLagMs` später; die Quelle nennt den Spielzug dazu. */
    async function touchdown(options: { statLagMs: number; playKnown?: boolean; releasePointsWithPlay?: boolean }) {
      const { base, state, origins, push } = fakeBase();
      const feed = delayed(base, undefined, undefined, options.releasePointsWithPlay ?? true);
      const changes: FeedChange[] = [];
      feed.subscribe?.((change) => changes.push(change));
      void feed.getMatchups('L1', 13).catch(() => {});
      void feed.getWeekStats('2026', 13).catch(() => {});
      await vi.advanceTimersByTimeAsync(61_000);
      const snapAt = Date.now();
      await vi.advanceTimersByTimeAsync(options.statLagMs);
      state.points = 7;
      origins.set('p1', { receivedAt: Date.now(), playStartedAt: options.playKnown === false ? null : snapAt });
      push('stats');
      await vi.advanceTimersByTimeAsync(0);
      changes.length = 0;
      const pointsAfter = async (sinceSnapMs: number) => {
        await vi.advanceTimersByTimeAsync(snapAt + sinceSnapMs - Date.now());
        return { points: (await feed.getMatchups('L1', 13))[0].players_points?.p1, total: (await feed.getMatchups('L1', 13))[0].points, stats: (await feed.getWeekStats('2026', 13)).p1 };
      };
      return { pointsAfter, changes };
    }

    it('shows the points when the TV has shown the play (snap + delay + reveal), not when Sleeper delivered them', async () => {
      const { pointsAfter, changes } = await touchdown({ statLagMs: 30_000 });
      // TV zeigt den Snap bei +60 s, der Spielzug gilt bei +70 s als gezeigt; nach Eingang wären es +90 s.
      expect(await pointsAfter(69_000)).toEqual({ points: 0, total: 0, stats: { pts: 0 } });
      expect(changes).not.toContain('stats');
      expect(await pointsAfter(71_000)).toEqual({ points: 7, total: 7, stats: { pts: 7 } });
      expect(changes).toContain('stats');
      expect(await pointsAfter(95_000)).toEqual({ points: 7, total: 7, stats: { pts: 7 } });
    });

    it('shows points that arrive after the TV has shown the play right away instead of one more delay later', async () => {
      const { pointsAfter } = await touchdown({ statLagMs: 80_000 });
      expect((await pointsAfter(81_000)).points).toBe(7);
    });

    it('ignores a push that changes neither points nor stats (snap counts tick with every play)', async () => {
      const { base, origins, push } = fakeBase();
      const feed = delayed(base);
      const changes: FeedChange[] = [];
      feed.subscribe?.((change) => changes.push(change));
      void feed.getMatchups('L1', 13).catch(() => {});
      void feed.getWeekStats('2026', 13).catch(() => {});
      await vi.advanceTimersByTimeAsync(61_000);
      const before = await feed.getMatchups('L1', 13);
      changes.length = 0;
      origins.set('p1', { receivedAt: Date.now(), playStartedAt: Date.now() - 80_000 });
      push('stats');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(changes).not.toContain('stats');
      expect(await feed.getMatchups('L1', 13)).toBe(before);
    });

    it('keeps the arrival time when the source names no play', async () => {
      const { pointsAfter } = await touchdown({ statLagMs: 30_000, playKnown: false });
      expect((await pointsAfter(89_000)).points).toBe(0);
      expect((await pointsAfter(91_000)).points).toBe(7);
    });

    it('keeps the arrival time when the setting is off', async () => {
      const { pointsAfter } = await touchdown({ statLagMs: 30_000, releasePointsWithPlay: false });
      expect((await pointsAfter(89_000)).points).toBe(0);
      expect((await pointsAfter(91_000)).points).toBe(7);
    });
  });

  it('passes earlier weeks, projections and other seasons straight through', async () => {
    const { base } = fakeBase();
    const feed = delayed(base);
    await feed.getMatchups('L1', 12);
    await feed.getWeekStats('2026', 12);
    await feed.getProjections('2026', 13);
    await feed.getScoreboard({ ...BOARD_PARAMS, week: 12 });
    expect(base.getMatchups).toHaveBeenCalledWith('L1', 12);
    expect(base.getWeekStats).toHaveBeenCalledWith('2026', 12);
    expect(base.getProjections).toHaveBeenCalledWith('2026', 13);
  });

  it('delays scoreboard and week stats the same way', async () => {
    const { base, state } = fakeBase();
    const feed = delayed(base, new TvClock(initialTvClockState(10_000, Date.now())));
    const board = track(feed.getScoreboard(BOARD_PARAMS));
    const stats = track(feed.getWeekStats('2026', 13));
    await vi.advanceTimersByTimeAsync(5_000);
    state.points = 3;
    expect(board.settled || stats.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(board.value?.events[0].competitions[0].competitors[0].score).toBe('0');
    expect(stats.value).toEqual({ p1: { pts: 0 } });
    expect(feed.latestScoreboard()?.events[0].id).toBe('g1');
  });

  it('close rejects waiting requests and stops polling', async () => {
    const { base } = fakeBase();
    const feed = delayed(base);
    const waiting = track(feed.getMatchups('L1', 13));
    await vi.advanceTimersByTimeAsync(1_000);
    feed.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(waiting.error).toBeInstanceOf(Error);
    const calls = vi.mocked(base.getMatchups).mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(vi.mocked(base.getMatchups).mock.calls.length).toBe(calls);
  });
});
