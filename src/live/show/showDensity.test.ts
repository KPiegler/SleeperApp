import { describe, expect, it } from 'vitest';
import { CARD_DENSITY_METRICS, conferenceCardLayout, SPOTLIGHT_DENSITY_METRICS, SPOTLIGHT_LIST_BUDGET, spotlightDensity } from './showDensity';

describe('conferenceCardLayout', () => {
  it('stays roomy for a quiet card', () => {
    expect(conferenceCardLayout(2, 5)).toEqual({ density: 'roomy', chipCount: 2 });
  });

  it('gets denser as more players need a line', () => {
    expect(conferenceCardLayout(3, 13).density).toBe('compact');
    expect(conferenceCardLayout(3, 17).density).toBe('tight');
  });

  it('fits 20 starters at every live count without dropping anyone', () => {
    const tight = CARD_DENSITY_METRICS.tight;
    for (let live = 0; live <= 20; live += 1) {
      const layout = conferenceCardLayout(live, 20 - live);
      const metrics = CARD_DENSITY_METRICS[layout.density];
      const lines = 20 - layout.chipCount;
      expect(34 + layout.chipCount * metrics.chip + lines * metrics.line).toBeLessThanOrEqual(metrics.budget);
      expect(layout.chipCount).toBeLessThanOrEqual(live);
      if (layout.chipCount < live) expect(layout.density).toBe('tight');
      expect(tight.budget).toBeGreaterThan(0);
    }
  });

  it('keeps every live player as a chip while they still fit', () => {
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
  it('stays roomy for a typical lineup', () => {
    expect(spotlightDensity([{ live: 3, rest: 7 }, { live: 4, rest: 6 }])).toBe('roomy');
  });

  it('follows the busier column', () => {
    expect(spotlightDensity([{ live: 1, rest: 9 }, { live: 7, rest: 3 }])).toBe('compact');
  });

  it('fits ten live players per side', () => {
    expect(spotlightDensity([{ live: 10, rest: 0 }, { live: 10, rest: 0 }])).toBe('tight');
    expect(10 * SPOTLIGHT_DENSITY_METRICS.tight.row).toBeLessThanOrEqual(SPOTLIGHT_LIST_BUDGET);
  });
});
