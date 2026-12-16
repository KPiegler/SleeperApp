import { describe, expect, it } from 'vitest';
import { ev } from './fixtures';
import { touchdownKind } from '../../lib/bigPlays';
import { isSamePassPlay, mergePlays, playFromEspn, playFromStat } from './touchdownPlay';
import type { LiveEventOf } from './types';

// Echte ESPN-Formulierungen (NFL 2025, Wochen 1–11), siehe .scratch/watchparty/design/sketch-v18-td-story.html.
describe('touchdownKind (ESPN play type text)', () => {
  it('maps every touchdown type ESPN uses', () => {
    expect(touchdownKind('Passing Touchdown', true)).toBe('pass');
    expect(touchdownKind('Rushing Touchdown', true)).toBe('rush');
    expect(touchdownKind('Interception Return Touchdown', true)).toBe('interceptionReturn');
    expect(touchdownKind('Fumble Return Touchdown', true)).toBe('fumbleReturn');
    expect(touchdownKind('Sack Opp Fumble Recovery', true)).toBe('fumbleReturn');
    expect(touchdownKind('Kickoff Return Touchdown', true)).toBe('kickReturn');
    expect(touchdownKind('Punt Return Touchdown', true)).toBe('puntReturn');
    expect(touchdownKind('Blocked Punt Touchdown', true)).toBe('blockedKick');
  });

  it('is not a touchdown: field goal, safety, a return or fumble recovery that did not score', () => {
    expect(touchdownKind('Pass Interception Return', false)).toBeNull();
    expect(touchdownKind('Field Goal Good', true)).toBeNull();
    expect(touchdownKind('Safety', true)).toBeNull();
    expect(touchdownKind('Sack Opp Fumble Recovery', false)).toBeNull();
  });
});

describe('playFromEspn', () => {
  it('pass: yards and start line from the play', () => {
    expect(playFromEspn({ rawType: 'Passing Touchdown', scoringPlay: true, statYardage: 22, startYardsToEndzone: 22, scoringTeam: 'NYJ' })).toEqual({
      kind: 'pass',
      yards: 22,
      fromYardsToEndzone: 22,
    });
  });

  it('return touchdowns: the return length is the run, credited to the scoring defense', () => {
    expect(playFromEspn({ rawType: 'Interception Return Touchdown', scoringPlay: true, statYardage: 73, startYardsToEndzone: 35, scoringTeam: 'PIT' })).toEqual({
      kind: 'interceptionReturn',
      yards: 73,
      fromYardsToEndzone: 73,
      defenseTeam: 'PIT',
    });
    expect(playFromEspn({ rawType: 'Kickoff Return Touchdown', scoringPlay: true, statYardage: 90, startYardsToEndzone: null, scoringTeam: 'WAS' })?.fromYardsToEndzone).toBe(90);
  });

  it('nothing for plays that are no touchdown', () => {
    expect(playFromEspn({ rawType: 'Field Goal Good', scoringPlay: true, statYardage: 44, startYardsToEndzone: 26, scoringTeam: 'WAS' })).toBeNull();
  });
});

describe('playFromStat (Sleeper socket counter)', () => {
  it('pass_td = passer, rec_td = receiver, rush_td = rusher; yards = the matching yardage that came with it', () => {
    expect(playFromStat('pass_td', 'mahomes', { pass_yd: 200 }, { pass_yd: 222, pass_td: 1 })).toEqual({ kind: 'pass', passerId: 'mahomes', yards: 22, fromYardsToEndzone: 22 });
    expect(playFromStat('rec_td', 'kelce', { rec_yd: 30 }, { rec_yd: 34, rec_td: 1 })).toEqual({ kind: 'pass', receiverId: 'kelce', yards: 4, fromYardsToEndzone: 4 });
    expect(playFromStat('rush_td', 'henry', {}, { rush_yd: 1, rush_td: 1 })).toEqual({ kind: 'rush', rusherId: 'henry', yards: 1, fromYardsToEndzone: 1 });
  });

  it('defense and special teams: kind only, the play-by-play adds the details', () => {
    expect(playFromStat('def_td', 'PIT', {}, { def_td: 1 })).toEqual({ kind: 'defense', yards: null, fromYardsToEndzone: null, defenseTeam: 'PIT' });
    expect(playFromStat('st_td', 'DAL', {}, { st_td: 1 })).toEqual({ kind: 'specialTeams', yards: null, fromYardsToEndzone: null, defenseTeam: 'DAL' });
  });
});

const statTd = (id: string, playerId: string, stat: 'pass_td' | 'rec_td' | 'rush_td', extra: Partial<LiveEventOf<'touchdown'>> = {}) =>
  ev.touchdown(id, playerId, { source: 'stat', stat, nflTeam: 'KC', occurredAt: 1_000, ...extra }) as LiveEventOf<'touchdown'>;

describe('isSamePassPlay', () => {
  it('passer and receiver counters of the same NFL team at the same moment are one play', () => {
    expect(isSamePassPlay(statTd('a', 'mahomes', 'pass_td'), statTd('b', 'kelce', 'rec_td', { occurredAt: 6_000 }))).toBe(true);
  });

  it('not when the team differs, both are the same role, a run is involved, or the counters are far apart', () => {
    expect(isSamePassPlay(statTd('a', 'mahomes', 'pass_td'), statTd('b', 'kelce', 'rec_td', { nflTeam: 'BUF' }))).toBe(false);
    expect(isSamePassPlay(statTd('a', 'kelce', 'rec_td'), statTd('b', 'rice', 'rec_td'))).toBe(false);
    expect(isSamePassPlay(statTd('a', 'mahomes', 'pass_td'), statTd('b', 'pacheco', 'rush_td'))).toBe(false);
    expect(isSamePassPlay(statTd('a', 'mahomes', 'pass_td'), statTd('b', 'kelce', 'rec_td', { occurredAt: 90_000 }))).toBe(false);
  });
});

describe('mergePlays', () => {
  it('joins passer and receiver; the play-by-play wins over socket guesses for kind and yards', () => {
    const merged = mergePlays([
      { kind: 'pass', passerId: 'mahomes', yards: 30, fromYardsToEndzone: 30 },
      { kind: 'pass', receiverId: 'kelce', yards: 4, fromYardsToEndzone: 4 },
    ]);
    expect(merged).toMatchObject({ kind: 'pass', passerId: 'mahomes', receiverId: 'kelce' });
    const withEspn = mergePlays([
      { kind: 'defense', yards: null, fromYardsToEndzone: null, defenseTeam: 'PIT' },
      { kind: 'interceptionReturn', yards: 73, fromYardsToEndzone: 73, defenseTeam: 'PIT' },
    ]);
    expect(withEspn).toEqual({ kind: 'interceptionReturn', yards: 73, fromYardsToEndzone: 73, defenseTeam: 'PIT' });
  });
});
