import { describe, expect, it } from 'vitest';
import { identityHost, layoutIds } from './identity';

describe('identityHost', () => {
  it('gives the focused matchup to the spotlight', () => {
    expect(identityHost(3, 'spotlight', 3)).toBe('spotlight');
  });

  it('gives every matchup to its card during the Konferenz, so any card can morph into the spotlight', () => {
    expect(identityHost(3, 'conference', 3)).toBe('card');
    expect(identityHost(2, 'conference', 3)).toBe('card');
    expect(identityHost(2, 'conference', null)).toBe('card');
  });

  it('leaves the other matchups in the rail while the spotlight runs', () => {
    expect(identityHost(2, 'spotlight', 3)).toBe('rail');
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
