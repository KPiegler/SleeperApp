// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLatchedPerKey } from './hooks';

/**
 * Bug: das TD-Foto fehlte manchmal im Takeover, in der Zeile war es da. Der TD zieht die Regie auf sein
 * Matchup; der Wechsel kommt erst nach `coverMs`, also nachdem das Insert steht (oder Auto springt
 * mitten im Insert weg). `heroPlayerId` kippte dadurch mitten im Insert, die Shared-Layout-ID des Fotos
 * wechselte den Träger und Motion blendete das Hero-Foto auf 0.
 */
describe('useLatchedPerKey', () => {
  it('keeps the value from the first render of an insert while that insert stays on screen', () => {
    const { result, rerender } = renderHook(({ insertId, heroPlayerId }) => useLatchedPerKey(insertId, heroPlayerId), {
      initialProps: { insertId: 'td-1' as string | null, heroPlayerId: null as string | null },
    });
    expect(result.current).toBeNull();
    // Spotlight hat inzwischen auf das TD-Matchup gewechselt: der Hero darf seine Identität nicht mehr ändern.
    rerender({ insertId: 'td-1', heroPlayerId: 'p1' });
    expect(result.current).toBeNull();
  });

  it('takes the current value when the next insert starts', () => {
    const { result, rerender } = renderHook(({ insertId, heroPlayerId }) => useLatchedPerKey(insertId, heroPlayerId), {
      initialProps: { insertId: 'td-1' as string | null, heroPlayerId: 'p1' as string | null },
    });
    rerender({ insertId: 'td-1', heroPlayerId: null });
    expect(result.current).toBe('p1');
    rerender({ insertId: 'td-2', heroPlayerId: 'p2' });
    expect(result.current).toBe('p2');
    rerender({ insertId: null, heroPlayerId: null });
    expect(result.current).toBeNull();
  });
});
