import { describe, expect, it } from 'vitest';
import type { ShowStandingRow } from './model';
import { detectSeedChange, formatSeedMove, PLAYOFF_TABLE_COOLDOWN_MS, shouldShowSeedChange } from './playoffChange';

function standings(order: number[]): ShowStandingRow[] {
  return order.map((rosterId, index) => ({
    rosterId,
    teamName: `Team ${rosterId}`,
    avatarUrl: null,
    wins: 8,
    losses: 5,
    ties: 0,
    pointsFor: 1500,
    seed: index + 1,
    seedDelta: 0,
    inPlayoffs: index < 2,
    winningNow: null,
  }));
}

describe('detectSeedChange', () => {
  it('ignores the first standings (nothing to compare against)', () => {
    expect(detectSeedChange(null, standings([1, 2, 3, 4]), 2)).toBeNull();
  });

  it('ignores an unchanged order, even when other fields change', () => {
    const next = standings([1, 2, 3, 4]).map((row) => ({ ...row, pointsFor: 1600 }));
    expect(detectSeedChange(standings([1, 2, 3, 4]), next, 2)).toBeNull();
  });

  it('ignores a different set of teams (league or week switch)', () => {
    expect(detectSeedChange(standings([1, 2, 3, 4]), standings([1, 2, 3, 5]), 2)).toBeNull();
    expect(detectSeedChange(standings([1, 2, 3]), standings([1, 2, 3, 4]), 2)).toBeNull();
  });

  it('reports climbers and fallers with the number of places', () => {
    const change = detectSeedChange(standings([1, 2, 3, 4]), standings([1, 4, 2, 3]), 2);
    expect(change).toEqual({
      previousOrder: [1, 2, 3, 4],
      nextOrder: [1, 4, 2, 3],
      moves: { 4: 2, 2: -1, 3: -1 },
      crossesPlayoffLine: true,
    });
  });

  it('knows whether a swap stays on one side of the playoff line', () => {
    expect(detectSeedChange(standings([1, 2, 3, 4]), standings([1, 2, 4, 3]), 2)?.crossesPlayoffLine).toBe(false);
  });

  it('sorts by seed, not by array position', () => {
    const shuffled = standings([1, 2, 3]).reverse();
    expect(detectSeedChange(standings([1, 2, 3]), shuffled, 2)).toBeNull();
  });
});

describe('shouldShowSeedChange', () => {
  const change = detectSeedChange(standings([1, 2]), standings([2, 1]), 1);

  it('shows the first change right away', () => {
    expect(shouldShowSeedChange(change, null, 1_000)).toBe(true);
  });

  it('waits for the cooldown before the next big table', () => {
    expect(shouldShowSeedChange(change, 1_000, 1_000 + PLAYOFF_TABLE_COOLDOWN_MS - 1)).toBe(false);
    expect(shouldShowSeedChange(change, 1_000, 1_000 + PLAYOFF_TABLE_COOLDOWN_MS)).toBe(true);
  });

  it('never shows without a change', () => {
    expect(shouldShowSeedChange(null, null, 1_000)).toBe(false);
  });
});

describe('formatSeedMove', () => {
  it('uses singular and plural', () => {
    expect(formatSeedMove(2)).toBe('▲ 2 Plätze');
    expect(formatSeedMove(-1)).toBe('▼ 1 Platz');
  });
});

describe('shouldShowSeedChange with a custom cooldown', () => {
  it('shows every change when the cooldown is 0 (preview)', () => {
    const change = detectSeedChange(standings([1, 2]), standings([2, 1]), 1);
    expect(shouldShowSeedChange(change, 1_000, 1_000, 0)).toBe(true);
  });
});
