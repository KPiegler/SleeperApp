// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SETTINGS_STORAGE_KEY,
  exportSettingsOverrides,
  getParam,
  getSettings,
  importSettingsOverrides,
  isEnabled,
  reloadSettingsFromStorage,
  resetAll,
  resetFeature,
  setEnabled,
  setParam,
  subscribe,
  useFeature,
  useFeatureSettings,
} from './store';

function storedJson(): unknown {
  const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

beforeEach(() => {
  localStorage.clear();
  reloadSettingsFromStorage();
});

describe('defaults', () => {
  it('uses registry defaults when nothing is stored', () => {
    expect(isEnabled('touchdown')).toBe(true);
    expect(isEnabled('simulation')).toBe(false);
    expect(getParam<number>('touchdown', 'durationSec')).toBe(6);
    expect(getParam<number[]>('playerMilestone', 'thresholds')).toEqual([20, 30, 40]);
    expect(getParam<string>('simulation', 'lineups')).toBe('asPlayed');
  });

  it('throws for an unknown param key', () => {
    expect(() => getParam('touchdown', 'nope')).toThrow();
  });
});

describe('mutations', () => {
  it('persists enabled overrides and drops them when back to default', () => {
    setEnabled('touchdown', false);
    expect(isEnabled('touchdown')).toBe(false);
    expect(storedJson()).toEqual({ version: 1, features: { touchdown: { enabled: false } } });

    setEnabled('touchdown', true);
    expect(storedJson()).toEqual({ version: 1, features: {} });
  });

  it('clamps numbers to min/max and stores only overrides', () => {
    setParam('touchdown', 'durationSec', 99);
    expect(getParam('touchdown', 'durationSec')).toBe(12);
    setParam('touchdown', 'durationSec', 1);
    expect(getParam('touchdown', 'durationSec')).toBe(3);
    expect(storedJson()).toEqual({ version: 1, features: { touchdown: { params: { durationSec: 3 } } } });
  });

  it('normalises number lists (finite, unique, sorted)', () => {
    setParam('playerMilestone', 'thresholds', [40, 25, Number.NaN, 25, 10]);
    expect(getParam('playerMilestone', 'thresholds')).toEqual([10, 25, 40]);
  });

  it('ignores values with the wrong type or unknown select options', () => {
    setParam('simulation', 'lineups', 'bogus');
    setParam('touchdown', 'durationSec', 'abc' as unknown as number);
    expect(getParam('simulation', 'lineups')).toBe('asPlayed');
    expect(getParam('touchdown', 'durationSec')).toBe(6);
  });

  it('resets a single feature and everything', () => {
    setEnabled('touchdown', false);
    setParam('bigPlay', 'minYards', 30);
    resetFeature('touchdown');
    expect(isEnabled('touchdown')).toBe(true);
    expect(getParam('bigPlay', 'minYards')).toBe(30);
    resetAll();
    expect(getParam('bigPlay', 'minYards')).toBe(20);
    expect(storedJson()).toEqual({ version: 1, features: {} });
  });

  it('notifies subscribers and returns a new snapshot only on change', () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const before = getSettings();
    expect(getSettings()).toBe(before);
    setEnabled('touchdown', false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getSettings()).not.toBe(before);
    unsubscribe();
    setEnabled('touchdown', true);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('robust loading', () => {
  it('falls back to defaults on corrupted JSON', () => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, '{not json');
    reloadSettingsFromStorage();
    expect(isEnabled('touchdown')).toBe(true);
  });

  it('ignores unknown ids, unknown keys and wrong types; clamps numbers', () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        features: {
          ghost: { enabled: true },
          touchdown: { enabled: 'yes', params: { durationSec: 500, extra: 1 } },
          bigPlay: { enabled: false, params: { minYards: 'far' } },
          playerMilestone: { params: { thresholds: [30, 'x', 15] } },
          simulation: null,
        },
      }),
    );
    reloadSettingsFromStorage();
    expect(isEnabled('touchdown')).toBe(true);
    expect(getParam('touchdown', 'durationSec')).toBe(12);
    expect(isEnabled('bigPlay')).toBe(false);
    expect(getParam('bigPlay', 'minYards')).toBe(20);
    expect(getParam('playerMilestone', 'thresholds')).toEqual([15, 30]);
    expect(exportSettingsOverrides()).toEqual({
      touchdown: { params: { durationSec: 12 } },
      bigPlay: { enabled: false },
      playerMilestone: { params: { thresholds: [15, 30] } },
    });
  });

  it('treats non-object payloads (arrays, numbers, null) as empty', () => {
    for (const raw of ['[]', '42', 'null', '"str"', JSON.stringify({ features: [] })]) {
      localStorage.setItem(SETTINGS_STORAGE_KEY, raw);
      reloadSettingsFromStorage();
      expect(exportSettingsOverrides()).toEqual({});
    }
  });
});

describe('import/export of overrides', () => {
  it('replaces all overrides with sanitised input and reports the number of features', () => {
    setEnabled('bigPlay', false);
    const count = importSettingsOverrides({ touchdown: { enabled: false }, ghost: { enabled: true } });
    expect(count).toBe(1);
    expect(isEnabled('bigPlay')).toBe(true);
    expect(isEnabled('touchdown')).toBe(false);
    expect(storedJson()).toEqual({ version: 1, features: { touchdown: { enabled: false } } });
  });
});

describe('cross-tab sync', () => {
  it('reloads when another tab writes the settings key', () => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, features: { touchdown: { enabled: false } } }));
    window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_STORAGE_KEY }));
    expect(isEnabled('touchdown')).toBe(false);
  });
});

describe('hooks', () => {
  it('useFeature reflects and updates state', () => {
    const { result } = renderHook(() => useFeature('touchdown'));
    expect(result.current.enabled).toBe(true);
    expect(result.current.params.durationSec).toBe(6);
    act(() => result.current.setParam('durationSec', 8));
    expect(result.current.params.durationSec).toBe(8);
    act(() => result.current.setEnabled(false));
    expect(result.current.enabled).toBe(false);
  });

  it('useFeatureSettings returns the whole state', () => {
    const { result } = renderHook(() => useFeatureSettings());
    expect(result.current.simulation.enabled).toBe(false);
    act(() => setEnabled('simulation', true));
    expect(result.current.simulation.enabled).toBe(true);
  });
});
