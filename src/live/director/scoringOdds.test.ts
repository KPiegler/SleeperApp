import { describe, expect, it } from 'vitest';
import { defenseOddsSoon, driveOdds, fieldGoalMake, scoreSoon, yardBucket } from './scoringOdds';

describe('yardBucket', () => {
  it('maps yards to the research buckets, clamping the edges', () => {
    expect(yardBucket(1)).toBe('1-5');
    expect(yardBucket(5)).toBe('1-5');
    expect(yardBucket(6)).toBe('6-10');
    expect(yardBucket(20)).toBe('11-20');
    expect(yardBucket(50)).toBe('36-50');
    expect(yardBucket(99)).toBe('76-99');
    expect(yardBucket(0)).toBe('1-5');
    expect(yardBucket(120)).toBe('76-99');
  });
});

describe('driveOdds', () => {
  const neutral = { period: 1, clockSeconds: 600, scoreDiff: 0 };

  it('uses the 1st-down table on 1st & 10 (nflverse 2018-2025)', () => {
    expect(driveOdds({ ...neutral, yardsToEndzone: 30, down: 1, distance: 10, goalToGo: false })).toEqual({ touchdown: 0.48, fieldGoal: 0.338 });
  });

  it('uses the goal-to-go table: 1st & Goal at the 1 is a 91% touchdown', () => {
    expect(driveOdds({ ...neutral, yardsToEndzone: 1, down: 1, distance: 1, goalToGo: true }).touchdown).toBeCloseTo(0.907, 3);
  });

  it('3rd & long roughly halves the touchdown chance against 1st down', () => {
    const first = driveOdds({ ...neutral, yardsToEndzone: 30, down: 1, distance: 10, goalToGo: false });
    const thirdLong = driveOdds({ ...neutral, yardsToEndzone: 30, down: 3, distance: 12, goalToGo: false });
    expect(thirdLong.touchdown).toBeLessThan(first.touchdown * 0.4);
  });

  it('falls back to the nearest distance group when a cell has too few plays', () => {
    // 1st & 2 at the 30 does not exist in the table (null) -> nearest group in the row.
    expect(driveOdds({ ...neutral, yardsToEndzone: 30, down: 1, distance: 2, goalToGo: false })).toEqual({ touchdown: 0.48, fieldGoal: 0.338 });
  });

  it('last minute of Q2 shifts towards field goals', () => {
    const odds = driveOdds({ yardsToEndzone: 30, down: 1, distance: 10, goalToGo: false, period: 2, clockSeconds: 40, scoreDiff: 0 });
    expect(odds.fieldGoal).toBeGreaterThan(odds.touchdown);
  });

  it('late Q4: a leading offense rarely scores a touchdown, a trailing one does', () => {
    const late = { yardsToEndzone: 45, down: 1, distance: 10, goalToGo: false, period: 4, clockSeconds: 200 };
    expect(driveOdds({ ...late, scoreDiff: 10 }).touchdown).toBeLessThan(0.1);
    expect(driveOdds({ ...late, scoreDiff: -4 }).touchdown).toBeGreaterThan(0.3);
  });

  it('unknown down counts as 1st down', () => {
    expect(driveOdds({ ...neutral, yardsToEndzone: 30, down: null, distance: null, goalToGo: false })).toEqual({ touchdown: 0.48, fieldGoal: 0.338 });
  });
});

describe('scoreSoon', () => {
  it('is very high inside the 5 and near zero beyond midfield', () => {
    expect(scoreSoon(3, 2)).toBeGreaterThan(0.85);
    expect(scoreSoon(70, 1)).toBeLessThan(0.03);
  });
});

describe('fieldGoalMake', () => {
  it('uses kick distance = yards to endzone + 17', () => {
    expect(fieldGoalMake(10)).toBeCloseTo(0.978, 3); // 27-yard kick
    expect(fieldGoalMake(25)).toBeCloseTo(0.839, 3); // 42-yard kick
    expect(fieldGoalMake(60)).toBe(0); // 77-yard kick: out of range
  });
});

describe('defenseOddsSoon', () => {
  it('is small in general and higher with the offense pinned at its own goal line', () => {
    const midfield = defenseOddsSoon(50);
    const pinned = defenseOddsSoon(99);
    expect(midfield).toBeGreaterThan(0.04);
    expect(midfield).toBeLessThan(0.08);
    expect(pinned).toBeGreaterThan(midfield + 0.1);
  });
});
