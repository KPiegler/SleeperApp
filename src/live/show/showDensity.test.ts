import { describe, expect, it } from 'vitest';
import {
  CARD_DENSITY_METRICS,
  cardPlayersHeight,
  conferenceCardLayout,
  SPOTLIGHT_DENSITY_METRICS,
  spotlightDensity,
} from './showDensity';

describe('conferenceCardLayout', () => {
  it('stays roomy for a quiet card', () => {
    expect(conferenceCardLayout(2, 5)).toEqual({ density: 'roomy', chipCount: 2 });
  });

  it('drops columns before it goes to two-column lines', () => {
    expect(conferenceCardLayout(3, 13).density).toBe('compact');
    expect(conferenceCardLayout(3, 17).density).toBe('tight');
  });

  it('fits 20 starters at every live count without dropping anyone', () => {
    for (let live = 0; live <= 20; live += 1) {
      const layout = conferenceCardLayout(live, 20 - live);
      expect(cardPlayersHeight(layout.chipCount, 20 - layout.chipCount, layout.density)).toBeLessThanOrEqual(
        CARD_DENSITY_METRICS[layout.density].budget,
      );
      expect(layout.chipCount).toBeLessThanOrEqual(live);
      if (layout.chipCount < live) expect(layout.density).toBe('tight');
    }
  });

  it('keeps every live player as a chip on a normal Sunday card', () => {
    expect(conferenceCardLayout(6, 14)).toEqual({ density: 'tight', chipCount: 6 });
  });

  it('falls back to lines for the overflow when almost everyone is live', () => {
    const layout = conferenceCardLayout(18, 2);
    expect(layout.density).toBe('tight');
    expect(layout.chipCount).toBeGreaterThan(0);
    expect(layout.chipCount).toBeLessThan(18);
  });
});

describe('spotlightDensity', () => {
  it('keeps big rows with projection on a normal Sunday (5 live per side) at 1080p', () => {
    expect(spotlightDensity([{ live: 5, rest: 5 }, { live: 5, rest: 5 }], 600)).toBe('roomy');
  });

  it('follows the busier column', () => {
    expect(spotlightDensity([{ live: 1, rest: 9 }, { live: 8, rest: 2 }], 600)).toBe('compact');
  });

  it('fits ten live players per side', () => {
    expect(spotlightDensity([{ live: 10, rest: 0 }, { live: 10, rest: 0 }], 580)).toBe('tight');
    expect(10 * SPOTLIGHT_DENSITY_METRICS.tight.row).toBeLessThanOrEqual(580);
  });
});
