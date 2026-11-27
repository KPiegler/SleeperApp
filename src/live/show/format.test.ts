// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { resetAll, setParam } from '../settings/store';
import { fantasyAccent, matchupAccents, TEAM_PALETTES } from './format';

afterEach(() => resetAll());

describe('team palettes', () => {
  it('keeps the current colours by default', () => {
    expect(fantasyAccent(1)).toBe('#6366f1');
    expect(fantasyAccent(2)).toBe('#f97316');
  });

  it('switches every team colour when another palette is chosen in the settings', () => {
    setParam('teamPalette', 'palette', 'stadium');
    expect(fantasyAccent(1)).toBe(TEAM_PALETTES.stadium.colors[0]);
    expect(fantasyAccent(2)).toBe(TEAM_PALETTES.stadium.colors[1]);
  });

  it('offers at least 10 distinct colours per palette, so two sides of a matchup never share one', () => {
    for (const palette of Object.values(TEAM_PALETTES)) {
      expect(new Set(palette.colors).size).toBeGreaterThanOrEqual(10);
    }
    setParam('teamPalette', 'palette', 'retro');
    const [first, second] = matchupAccents(1, 1 + TEAM_PALETTES.retro.colors.length);
    expect(first).not.toBe(second);
  });
});
