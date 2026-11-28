// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { TvClock, initialTvClockState } from './tvClock';
import { TV_CLOCK_STORAGE_KEY, loadTvClockState, saveTvClockState } from './tvClockStore';

const HOUR = 60 * 60 * 1000;

beforeEach(() => localStorage.clear());

describe('tvClockStore', () => {
  it('starts with the fallback delay when nothing is stored', () => {
    expect(loadTvClockState(45_000, 1_000)).toEqual(initialTvClockState(45_000, 1_000));
  });

  it('round-trips the full state so a reload continues at the same TV moment', () => {
    let real = 10_000_000;
    const clock = new TvClock(initialTvClockState(60_000, real), () => real, (state) => saveTvClockState(state, real));
    clock.applyCalibration(72_000);
    clock.pause();
    const frozen = clock.now();
    real += 5_000;

    const restored = new TvClock(loadTvClockState(45_000, real), () => real);
    expect(restored.now()).toBe(frozen);
    expect(restored.getState()).toMatchObject({ paused: true, calibratedDelayMs: 72_000 });
  });

  it('keeps only the measured delay after a long break (new evening)', () => {
    const state = { ...initialTvClockState(90_000, 0), paused: true, floorMs: 123, calibratedDelayMs: 80_000 };
    saveTvClockState(state, 0);
    const loaded = loadTvClockState(45_000, 7 * HOUR);
    expect(loaded).toMatchObject({ delayMs: 80_000, paused: false, floorMs: 0, calibratedDelayMs: 80_000 });
  });

  it('ignores corrupt or invalid data', () => {
    localStorage.setItem(TV_CLOCK_STORAGE_KEY, '{not json');
    expect(loadTvClockState(45_000, 1)).toEqual(initialTvClockState(45_000, 1));
    localStorage.setItem(TV_CLOCK_STORAGE_KEY, JSON.stringify({ savedAt: 1, state: { delayMs: -5 } }));
    expect(loadTvClockState(45_000, 1)).toEqual(initialTvClockState(45_000, 1));
  });
});
