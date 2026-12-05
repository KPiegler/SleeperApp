import { describe, expect, it, vi } from 'vitest';
import { MAX_DELAY_MS, TvClock, initialTvClockState } from './tvClock';

function setup(delayMs = 60_000, start = 1_000_000) {
  let real = start;
  const onChange = vi.fn();
  const clock = new TvClock(initialTvClockState(delayMs, real), () => real, onChange);
  return {
    clock,
    onChange,
    advance: (ms: number) => {
      real += ms;
    },
    real: () => real,
  };
}

describe('TvClock', () => {
  it('runs the configured delay behind real time', () => {
    const { clock, advance, real } = setup(60_000);
    expect(clock.now()).toBe(real() - 60_000);
    advance(5_000);
    expect(clock.now()).toBe(real() - 60_000);
    expect(clock.snapshot()).toMatchObject({ behindMs: 60_000, targetDelayMs: 60_000, holding: false, paused: false });
  });

  it('never runs backwards when the delay grows: it holds until the TV has caught up', () => {
    const { clock, advance, real } = setup(60_000);
    const before = clock.now();
    clock.setDelay(70_000);
    expect(clock.now()).toBe(before);
    expect(clock.snapshot().holding).toBe(true);
    advance(9_000);
    expect(clock.now()).toBe(before);
    advance(2_000);
    expect(clock.now()).toBe(real() - 70_000);
    expect(clock.snapshot().holding).toBe(false);
  });

  it('jumps forward when the delay shrinks', () => {
    const { clock, real } = setup(60_000);
    clock.setDelay(30_000);
    expect(clock.now()).toBe(real() - 30_000);
  });

  it('freezes on pause and grows the delay by the pause length on resume', () => {
    const { clock, advance, real } = setup(60_000);
    clock.pause();
    const frozen = clock.now();
    advance(45_000);
    expect(clock.now()).toBe(frozen);
    expect(clock.snapshot()).toMatchObject({ paused: true, behindMs: 105_000 });
    clock.resume();
    expect(clock.now()).toBe(frozen);
    advance(1_000);
    expect(clock.now()).toBe(frozen + 1_000);
    expect(clock.getState().delayMs).toBe(105_000);
    expect(real() - clock.now()).toBe(105_000);
  });

  it('nudges relative to the target and clamps to the allowed range', () => {
    const { clock } = setup(2_000);
    clock.nudge(-5_000);
    expect(clock.getState().delayMs).toBe(0);
    clock.setDelay(MAX_DELAY_MS + 99_000);
    expect(clock.getState().delayMs).toBe(MAX_DELAY_MS);
    clock.setDelay(40_000);
    clock.nudge(1_000);
    expect(clock.getState().delayMs).toBe(41_000);
  });

  it('remembers the calibration and jumps back to it', () => {
    const { clock, advance } = setup(0);
    clock.applyCalibration(63_400);
    expect(clock.getState()).toMatchObject({ delayMs: 63_400, calibratedDelayMs: 63_400 });
    clock.pause();
    advance(20_000);
    clock.resume();
    expect(clock.getState().delayMs).toBe(83_400);
    clock.jumpToCalibrated();
    expect(clock.getState().delayMs).toBe(63_400);
  });

  it('reports every change for persistence and to subscribers', () => {
    const { clock, onChange } = setup(60_000);
    const listener = vi.fn();
    const unsubscribe = clock.subscribe(listener);
    clock.togglePause();
    clock.togglePause();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls[0][0]).toMatchObject({ paused: true });
    unsubscribe();
    clock.nudge(1_000);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('restores a persisted paused state at the same TV moment', () => {
    const { clock, advance } = setup(60_000);
    clock.pause();
    const frozen = clock.now();
    advance(30_000);
    let real = 5_000_000;
    const restored = new TvClock(clock.getState(), () => real);
    expect(restored.now()).toBe(frozen);
    restored.resume();
    real += 1_000;
    expect(restored.now()).toBe(frozen + 1_000);
  });
});
