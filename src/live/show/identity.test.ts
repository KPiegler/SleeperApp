import { describe, expect, it } from 'vitest';
import { identityHost, layoutIds } from './identity';

describe('identityHost', () => {
  it('gives the focused matchup to the spotlight', () => {
    expect(identityHost(3, 'spotlight', 3)).toBe('spotlight');
  });

  it('gives the focused matchup to its card during the Konferenz', () => {
    expect(identityHost(3, 'conference', 3)).toBe('card');
  });

  it('leaves every other matchup in the rail, in both views', () => {
    expect(identityHost(2, 'spotlight', 3)).toBe('rail');
    expect(identityHost(2, 'conference', 3)).toBe('rail');
    expect(identityHost(2, 'spotlight', null)).toBe('rail');
  });
});

describe('layoutIds', () => {
  it('names shared elements per matchup, team and player', () => {
    expect(layoutIds.score(1, 7)).toBe('matchup-1-score-7');
    expect(layoutIds.avatar(7)).toBe('team-7-avatar');
    expect(layoutIds.playerPhoto('15847')).toBe('player-15847-photo');
    expect(layoutIds.seed(4)).toBe('seed-4');
  });
});
