import { describe, expect, it } from 'vitest';
import { createMockShowModel, swapSeeds } from './mockModel';

describe('swapSeeds', () => {
  it('keeps the table plausible: no team with fewer wins above a team with more', () => {
    const swapped = swapSeeds(createMockShowModel().standings, 5, 7).slice().sort((left, right) => left.seed - right.seed);
    for (let index = 1; index < swapped.length; index += 1) {
      expect(swapped[index - 1].wins).toBeGreaterThanOrEqual(swapped[index].wins);
    }
  });
});
