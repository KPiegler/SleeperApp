// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { clearGameDay, loadGameDay, saveGameDay } from './gameDayStore';
import { createEngineState } from '../events/detectors';

const key = { source: 'live' as const, leagueId: 'L', season: '2026', week: 14 };

beforeEach(() => localStorage.clear());

describe('gameDayStore', () => {
  it('restores engine memory, seen plays and history after a reload', () => {
    const engine = createEngineState();
    engine.fired.add('pm:kelce:20');
    engine.flips[1] = 2;
    saveGameDay(key, { engine, seenPlayIds: new Set(['g1:5']), baselinedEvents: new Set(['g1']), history: [] }, 1_000);

    const restored = loadGameDay(key, 2_000);
    expect(restored?.engine.fired.has('pm:kelce:20')).toBe(true);
    expect(restored?.engine.flips[1]).toBe(2);
    expect(restored?.seenPlayIds.has('g1:5')).toBe(true);
    expect(restored?.baselinedEvents.has('g1')).toBe(true);
  });

  it('keeps live and simulation state apart and ignores stale or corrupt data', () => {
    saveGameDay(key, { engine: createEngineState(), seenPlayIds: new Set(), baselinedEvents: new Set(), history: [] }, 0);
    expect(loadGameDay({ ...key, source: 'sim' }, 1)).toBeNull();
    expect(loadGameDay(key, 3 * 24 * 60 * 60 * 1000)).toBeNull();
    localStorage.setItem([...Object.keys(localStorage)][0], '{nope');
    expect(loadGameDay(key, 1)).toBeNull();
  });

  it('can be cleared (simulation restart)', () => {
    saveGameDay(key, { engine: createEngineState(), seenPlayIds: new Set(['x']), baselinedEvents: new Set(), history: [] }, 0);
    clearGameDay(key);
    expect(loadGameDay(key, 1)).toBeNull();
  });
});
