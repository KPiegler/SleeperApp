import { describe, expect, it } from 'vitest';
import { gameElapsed, projectionPace } from './projectionPace';

describe('gameElapsed', () => {
  it('turns quarter and clock into the share of regulation played', () => {
    expect(gameElapsed(1, 15 * 60)).toBe(0);
    expect(gameElapsed(2, 0)).toBe(0.5);
    expect(gameElapsed(3, 7.5 * 60)).toBe(0.625);
  });

  it('caps overtime at the full game and returns null without a clock', () => {
    expect(gameElapsed(5, 300)).toBe(1);
    expect(gameElapsed(null, 300)).toBeNull();
    expect(gameElapsed(2, null)).toBeNull();
  });
});

describe('projectionPace', () => {
  it('is ahead when clearly above the projected pace so far', () => {
    expect(projectionPace({ points: 12, projection: 16, elapsed: 0.5 })).toBe('ahead');
  });

  it('is behind when clearly below the projected pace so far', () => {
    expect(projectionPace({ points: 3, projection: 16, elapsed: 0.5 })).toBe('behind');
  });

  it('stays neutral close to pace', () => {
    expect(projectionPace({ points: 8.5, projection: 16, elapsed: 0.5 })).toBeNull();
  });

  it('ignores small absolute gaps (kickers, low projections)', () => {
    expect(projectionPace({ points: 3, projection: 4, elapsed: 0.5 })).toBeNull();
  });

  it('says nothing early in the game: too noisy', () => {
    expect(projectionPace({ points: 0, projection: 20, elapsed: 0.1 })).toBeNull();
  });

  it('compares a finished game with the full projection', () => {
    expect(projectionPace({ points: 25, projection: 15, elapsed: 1 })).toBe('ahead');
    expect(projectionPace({ points: 6, projection: 15, elapsed: 1 })).toBe('behind');
  });

  it('says nothing without projection or game progress', () => {
    expect(projectionPace({ points: 10, projection: null, elapsed: 0.5 })).toBeNull();
    expect(projectionPace({ points: 10, projection: 0, elapsed: 0.5 })).toBeNull();
    expect(projectionPace({ points: 10, projection: 12, elapsed: null })).toBeNull();
  });
});
