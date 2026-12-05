import { describe, expect, it } from 'vitest';
import { nextExpiry, POINTS_DELTA_HOLD_MS, trackPointsDeltas, visibleDeltas } from './pointsDelta';

const player = (playerId: string, points: number) => ({ playerId, points });

describe('trackPointsDeltas', () => {
  it('shows nothing on the first observation: no change seen yet', () => {
    const state = trackPointsDeltas(new Map(), [player('a', 12.4)], 1000);
    expect(visibleDeltas(state, 1000).size).toBe(0);
  });

  it('shows a gain and a loss with their amounts', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10), player('b', 8)], 0);
    const second = trackPointsDeltas(first, [player('a', 16), player('b', 6)], 1000);
    expect(visibleDeltas(second, 1000)).toEqual(new Map([['a', 6], ['b', -2]]));
  });

  it('ignores float noise below one hundredth', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10)], 0);
    const second = trackPointsDeltas(first, [player('a', 10.004)], 1000);
    expect(visibleDeltas(second, 1000).size).toBe(0);
  });

  it('hides the delta once the hold time is over', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10)], 0);
    const second = trackPointsDeltas(first, [player('a', 11)], 1000);
    expect(visibleDeltas(second, 1000 + POINTS_DELTA_HOLD_MS - 1).get('a')).toBe(1);
    expect(visibleDeltas(second, 1000 + POINTS_DELTA_HOLD_MS).size).toBe(0);
  });

  it('keeps the delta when a poll arrives without a change', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10)], 0);
    const second = trackPointsDeltas(first, [player('a', 16)], 1000);
    const third = trackPointsDeltas(second, [player('a', 16)], 2000);
    expect(visibleDeltas(third, 2000).get('a')).toBe(6);
  });

  it('adds up changes that land while the delta is still shown and restarts the hold', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10)], 0);
    const second = trackPointsDeltas(first, [player('a', 16)], 1000);
    const third = trackPointsDeltas(second, [player('a', 17)], 3000);
    expect(visibleDeltas(third, 3000 + POINTS_DELTA_HOLD_MS - 1).get('a')).toBe(7);
  });

  it('starts fresh after the previous delta expired', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10)], 0);
    const second = trackPointsDeltas(first, [player('a', 16)], 1000);
    const later = 1000 + POINTS_DELTA_HOLD_MS + 500;
    const third = trackPointsDeltas(second, [player('a', 17)], later);
    expect(visibleDeltas(third, later).get('a')).toBe(1);
  });

  it('removes a change that adds up to zero (stat correction back and forth)', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10)], 0);
    const second = trackPointsDeltas(first, [player('a', 12)], 1000);
    const third = trackPointsDeltas(second, [player('a', 10)], 2000);
    expect(visibleDeltas(third, 2000).size).toBe(0);
  });
});

describe('nextExpiry', () => {
  it('returns the earliest moment a shown delta disappears, null when none is shown', () => {
    const first = trackPointsDeltas(new Map(), [player('a', 10), player('b', 5)], 0);
    expect(nextExpiry(first, 0)).toBeNull();
    const second = trackPointsDeltas(first, [player('a', 11), player('b', 5)], 1000);
    const third = trackPointsDeltas(second, [player('a', 11), player('b', 7)], 2000);
    expect(nextExpiry(third, 2000)).toBe(1000 + POINTS_DELTA_HOLD_MS);
  });
});
