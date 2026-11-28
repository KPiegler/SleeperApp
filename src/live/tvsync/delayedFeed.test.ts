import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EspnPlay, EspnScoreboard, EspnSummary } from '../../api/espn';
import type { SleeperMatchup } from '../../api/types';
import type { FeedChange, LiveFeed } from '../feed/types';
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
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return { base, state, push: (change: FeedChange) => listeners.forEach((listener) => listener(change)) };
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
function delayed(base: LiveFeed, clock = new TvClock(initialTvClockState(DELAY_MS, Date.now())), persistence?: BufferPersistence) {
  const feed = createDelayedFeed({ base, clock, liveWeek: LIVE_WEEK, scope: 'L1:2026:13', revealAfterSnapMs: () => REVEAL_MS, persistence });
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
