import { describe, expect, it } from 'vitest';
import { grownSideLayout, SPOTLIGHT_DENSITY_METRICS, spotlightDensity, WIDGET_METRICS, widgetSideLayout } from './showDensity';

describe('widgetSideLayout (Konferenz widget, one team)', () => {
  it('gives every on-field player a row when there is room', () => {
    expect(widgetSideLayout(4, 6, 360)).toEqual({ rowCount: 4 });
  });

  it('never cuts anyone: overflowing on-field players become lines, and everything fits the budget', () => {
    for (let onField = 0; onField <= 10; onField += 1) {
      const lines = 10 - onField;
      const { rowCount } = widgetSideLayout(onField, lines, 330);
      expect(rowCount).toBeLessThanOrEqual(onField);
      const height = rowCount * WIDGET_METRICS.row + (onField - rowCount + lines) * WIDGET_METRICS.line + WIDGET_METRICS.overhead;
      expect(height).toBeLessThanOrEqual(330);
    }
  });

  it('keeps all rows at the peak sketch load (7 live, 5 on the field) in a 1080p widget (measured list height 365)', () => {
    expect(widgetSideLayout(5, 5, 365)).toEqual({ rowCount: 5 });
  });
});

describe('spotlightDensity', () => {
  it('keeps big rows with projection on a normal Sunday (5 live per side) at 1080p', () => {
    expect(spotlightDensity([{ live: 5, idle: 0, rest: 5 }, { live: 5, idle: 0, rest: 5 }], 600)).toBe('roomy');
  });

  it('counts sideline players as the smaller idle row (H6)', () => {
    expect(spotlightDensity([{ live: 4, idle: 3, rest: 3 }, { live: 4, idle: 3, rest: 3 }], 600)).toBe('roomy');
  });

  it('follows the busier column', () => {
    expect(spotlightDensity([{ live: 1, idle: 0, rest: 9 }, { live: 8, idle: 0, rest: 2 }], 600)).toBe('compact');
  });

  it('fits ten live players per side', () => {
    expect(spotlightDensity([{ live: 10, idle: 0, rest: 0 }, { live: 10, idle: 0, rest: 0 }], 580)).toBe('tight');
    expect(10 * SPOTLIGHT_DENSITY_METRICS.tight.row).toBeLessThanOrEqual(580);
  });
});

describe('grownSideLayout (sketch-v16)', () => {
  it('room for everything: all on-field players detailed, sideline as rows', () => {
    expect(grownSideLayout(3, 2, 4, 700)).toEqual({ detailedCount: 3, idleRowCount: 2 });
  });

  it('tight: sideline rows drop to lines first, then detailed rows', () => {
    expect(grownSideLayout(3, 2, 4, 3 * 58 + 4 * 26 + 2 * 26 + 14)).toEqual({ detailedCount: 3, idleRowCount: 0 });
    // 1 × 58 + (2 + 2 + 4) × 26 + 14 = 280
    expect(grownSideLayout(3, 2, 4, 290)).toEqual({ detailedCount: 1, idleRowCount: 0 });
  });
});
