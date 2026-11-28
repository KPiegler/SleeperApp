// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectorState } from '../director/types';
import { STINGER_MATCHUP_EXTRA_MS, TRANSITION_TIMING, useShowTransition, type TransitionStyle } from './useShowTransition';

const director = (view: DirectorState['view'], matchupId: number, reason = ''): DirectorState => ({
  mode: 'auto',
  view,
  matchupId,
  reasonByMatchup: { [matchupId]: reason },
  upNext: [],
  pinnedUntil: null,
  viewReason: null,
  inactive: [],
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(style: TransitionStyle) {
  return renderHook(({ state }) => useShowTransition(state, style), { initialProps: { state: director('spotlight', 1) } });
}

describe('useShowTransition', () => {
  it('holds the old matchup until the stinger covers the screen, then swaps and clears the overlay', () => {
    const { result, rerender } = setup('stinger');
    rerender({ state: director('spotlight', 2) });
    expect(result.current.shown.matchupId).toBe(1);
    expect(result.current.transition).toMatchObject({ style: 'stinger', target: { view: 'spotlight', matchupId: 2 } });
    act(() => vi.advanceTimersByTime(TRANSITION_TIMING.stinger.coverMs));
    expect(result.current.shown.matchupId).toBe(2);
    act(() => vi.advanceTimersByTime(TRANSITION_TIMING.stinger.totalMs - TRANSITION_TIMING.stinger.coverMs));
    // Matchup-Wechsel: Namen + "vs" stehen länger als beim Ansichtswechsel.
    expect(result.current.transition).not.toBeNull();
    act(() => vi.advanceTimersByTime(STINGER_MATCHUP_EXTRA_MS));
    expect(result.current.transition).toBeNull();
  });

  it('keeps the stinger short for view changes', () => {
    const { result, rerender } = setup('stinger');
    rerender({ state: director('conference', 1) });
    expect(result.current.transition?.totalMs).toBe(TRANSITION_TIMING.stinger.totalMs);
    act(() => vi.advanceTimersByTime(TRANSITION_TIMING.stinger.totalMs));
    expect(result.current.transition).toBeNull();
  });

  it('also runs for view changes (Spotlight → Konferenz)', () => {
    const { result, rerender } = setup('sweep');
    rerender({ state: director('conference', 1) });
    expect(result.current.shown.view).toBe('spotlight');
    expect(result.current.transition?.target.view).toBe('conference');
    act(() => vi.advanceTimersByTime(TRANSITION_TIMING.sweep.coverMs));
    expect(result.current.shown.view).toBe('conference');
  });

  it('passes data updates of the same view straight through without a transition', () => {
    const { result, rerender } = setup('stinger');
    rerender({ state: director('spotlight', 1, 'Touchdown Kelce') });
    expect(result.current.transition).toBeNull();
    expect(result.current.shown.reasonByMatchup[1]).toBe('Touchdown Kelce');
  });

  it('swaps immediately with the crossfade style', () => {
    const { result, rerender } = setup('fade');
    rerender({ state: director('ticker', 1) });
    expect(result.current.shown.view).toBe('ticker');
    expect(result.current.transition).toBeNull();
  });
});
