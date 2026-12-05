import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BUFFER_MAX_AGE_MS, clearBuffer, loadBuffer, saveBuffer } from './bufferStore';
import type { SerializedBuffer } from './bufferStore';

const buffer: SerializedBuffer = {
  scoreboards: { '13:2026:2': [{ asOf: 100, value: { week: { number: 13 }, events: [] } }] },
  matchups: { 'L1:13': [{ asOf: 100, value: [] }] },
  weekStats: { '2026:13': { baseAsOf: 100, base: { allen: { pts: 6 } }, changes: [] } },
};

beforeEach(() => clearBuffer());

describe('bufferStore', () => {
  it('round-trips the buffer of the current game day', async () => {
    await saveBuffer('L1:2026:13', buffer, 1_000);
    expect(await loadBuffer('L1:2026:13', 2_000)).toEqual(buffer);
  });

  it('ignores a buffer of another game day or one that is too old', async () => {
    await saveBuffer('L1:2026:13', buffer, 1_000);
    expect(await loadBuffer('L1:2026:14', 2_000)).toBeNull();
    expect(await loadBuffer('L1:2026:13', 1_000 + BUFFER_MAX_AGE_MS + 1)).toBeNull();
  });

  it('keeps only one buffer: a new game day replaces the old one', async () => {
    await saveBuffer('L1:2026:13', buffer, 1_000);
    await saveBuffer('L1:2026:14', { scoreboards: {}, matchups: {}, weekStats: {} }, 1_500);
    expect(await loadBuffer('L1:2026:13', 2_000)).toBeNull();
    expect(await loadBuffer('L1:2026:14', 2_000)).toEqual({ scoreboards: {}, matchups: {}, weekStats: {} });
  });
});
