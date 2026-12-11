import { describe, expect, it } from 'vitest';
import type { ShowGame, ShowGameSituation, ShowMatchup, ShowPlayer, ShowSide } from '../show/model';
import { matchupTension } from './tension';

function situation(partial: Partial<ShowGameSituation> = {}): ShowGameSituation {
  return { phase: 'play', period: 2, clockSeconds: 600, possession: 'KC', yardsToEndzone: 55, down: 1, distance: 10, goalToGo: false, offenseScoreDiff: 0, ...partial };
}

function game(eventId: string, home: string, away: string, partial: Partial<ShowGameSituation> = {}): ShowGame {
  return {
    eventId,
    home: { abbr: home, score: 0 },
    away: { abbr: away, score: 0 },
    state: 'in',
    label: '',
    kickoff: null,
    possession: null,
    redZone: false,
    downDistance: null,
    broadcast: null,
    leagueStarters: 0,
    situation: situation(partial),
  };
}

function player(playerId: string, nflTeam: string, position: string, partial: Partial<ShowPlayer> = {}): ShowPlayer {
  return {
    playerId,
    name: `Player ${playerId}`,
    shortName: playerId,
    position,
    nflTeam,
    points: 0,
    projection: 10,
    status: 'live',
    redZone: null,
    statLine: null,
    gameClock: null,
    headshotUrl: null,
    headshotFallbackUrl: null,
    onField: null,
    justScored: false,
    pace: null,
    number: null,
    ...partial,
  };
}

function side(rosterId: number, starters: ShowPlayer[], partial: Partial<ShowSide> = {}): ShowSide {
  return {
    rosterId,
    teamName: `Team ${rosterId}`,
    ownerName: '',
    avatarUrl: null,
    ownerPhotoUrl: null,
    points: 50,
    projected: 100,
    winProbability: 0.5,
    playersLeft: { pre: 0, live: starters.length, done: 0 },
    starters,
    record: '',
    liveSeed: 3,
    ...partial,
  };
}

function matchup(matchupId: number, home: ShowPlayer[], away: ShowPlayer[], partial: Partial<ShowMatchup> = {}): ShowMatchup {
  return { matchupId, sides: [side(1, home), side(2, away)], closeness: 0.9, livePlayers: home.length + away.length, finished: false, leverage: null, ...partial };
}

const games = [game('kc-buf', 'KC', 'BUF'), game('dal-phi', 'DAL', 'PHI', { possession: 'PHI' }), game('nyg-was', 'NYG', 'WAS', { possession: 'NYG' })];

describe('matchupTension', () => {
  it('a matchup whose live players are mostly off the field (own defense up) is low (owner)', () => {
    const offField = matchup(1, [player('a', 'BUF', 'WR'), player('b', 'BUF', 'RB'), player('c', 'DAL', 'WR')], [player('d', 'DAL', 'TE')]);
    const onField = matchup(2, [player('e', 'KC', 'WR'), player('f', 'KC', 'RB'), player('g', 'PHI', 'WR')], [player('h', 'PHI', 'TE')]);
    const low = matchupTension(offField, games, 6);
    const high = matchupTension(onField, games, 6);
    expect(high.tension).toBeGreaterThan(low.tension * 4);
    expect(low).toMatchObject({ canScore: false, driver: 'Gegner hat den Ball' });
  });

  it('a goal-line drive beats a midfield drive and is flagged as imminent with a cut-in label', () => {
    const goalLine = [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 2, goalToGo: true, distance: 2 })];
    const midfield = [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 55 })];
    const kelce = matchup(1, [player('kelce', 'KC', 'TE', { name: 'Travis Kelce' })], [player('x', 'DAL', 'WR')]);
    const near = matchupTension(kelce, goalLine, 6);
    const far = matchupTension(kelce, midfield, 6);
    expect(near.tension).toBeGreaterThan(far.tension * 3);
    expect(near.imminent).toEqual({ key: 'kc-buf:2:KC', label: '1st & Goal Kelce' });
    expect(near.driver).toBe('1st & Goal Kelce');
    expect(far.imminent).toBeNull();
  });

  it('a kicker only matters in field-goal range', () => {
    const inRange = matchupTension(matchup(1, [player('k', 'KC', 'K', { name: 'Harrison Butker' })], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 18, down: 3, distance: 8 })], 6);
    const outOfRange = matchupTension(matchup(1, [player('k', 'KC', 'K')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 75 })], 6);
    expect(inRange.tension).toBeGreaterThan(10);
    expect(inRange.driver).toBe('FG-Reichweite Butker');
    expect(outOfRange.tension).toBeLessThan(1);
  });

  it('a defense is live when the opponent has the ball, more so with the opponent pinned at its goal line', () => {
    const pinned = matchupTension(matchup(1, [player('def', 'BUF', 'DEF')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 99 })], 6);
    const normal = matchupTension(matchup(1, [player('def', 'BUF', 'DEF')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 50 })], 6);
    const ownBall = matchupTension(matchup(1, [player('def', 'KC', 'DEF')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 50 })], 6);
    expect(pinned.tension).toBeGreaterThan(normal.tension * 2);
    expect(normal.tension).toBeGreaterThan(ownBall.tension);
  });

  it('paused games (timeout, halftime) count as nobody able to score', () => {
    const paused = [game('kc-buf', 'KC', 'BUF', { phase: 'break', yardsToEndzone: 3, goalToGo: true })];
    const result = matchupTension(matchup(1, [player('a', 'KC', 'WR')], [player('b', 'KC', 'RB')]), paused, 6);
    expect(result.canScore).toBe(false);
    expect(result.tension).toBe(0);
    expect(result.driver).toBe('Pause');
    expect(result.imminent).toBeNull();
  });

  it('crunch time: same drive in the last 5 minutes of Q4 is worth more, and says so', () => {
    const roster = matchup(1, [player('a', 'KC', 'WR')], [player('b', 'DAL', 'WR')]);
    const normal = matchupTension(roster, [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 30, offenseScoreDiff: -3 })], 6);
    const crunch = matchupTension(roster, [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 30, period: 4, clockSeconds: 108, offenseScoreDiff: -3 })], 6);
    expect(crunch.tension).toBeGreaterThan(normal.tension * 1.3);
    expect(crunch.driver).toBe('Crunchtime · Q4 1:48');
  });

  it('overtime gets the biggest boost', () => {
    const roster = matchup(1, [player('a', 'KC', 'WR')], []);
    const crunch = matchupTension(roster, [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 30, period: 4, clockSeconds: 100 })], 6);
    const overtime = matchupTension(roster, [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 30, period: 5, clockSeconds: 500 })], 6);
    expect(overtime.tension).toBeGreaterThan(crunch.tension);
    expect(overtime.driver).toBe('Overtime');
  });

  it('a duel (both sides in the same NFL game) and a stack (QB + WR of one team on the field) raise tension', () => {
    const plain = matchupTension(matchup(1, [player('a', 'KC', 'WR')], [player('b', 'PHI', 'WR')]), games, 6);
    const duel = matchupTension(matchup(1, [player('a', 'KC', 'WR')], [player('b', 'KC', 'RB')]), games, 6);
    const stack = matchupTension(matchup(1, [player('a', 'KC', 'WR'), player('q', 'KC', 'QB')], [player('b', 'PHI', 'WR')]), games, 6);
    const twoUnrelated = matchupTension(matchup(1, [player('a', 'KC', 'WR'), player('q', 'NYG', 'QB')], [player('b', 'PHI', 'WR')]), games, 6);
    expect(duel.tension).toBeGreaterThan(plain.tension);
    expect(stack.tension).toBeGreaterThan(twoUnrelated.tension);
  });

  it('a decided matchup drops, a close one and playoff stakes lift it', () => {
    const roster = [player('a', 'KC', 'WR')];
    const close = matchupTension(matchup(1, roster, [], { closeness: 1 }), games, 6);
    const decided = matchupTension({ ...matchup(1, roster, [], { closeness: 0.02 }), sides: [side(1, roster, { winProbability: 0.99 }), side(2, [], { winProbability: 0.01 })] }, games, 6);
    const bubble = matchupTension({ ...matchup(1, roster, [], { closeness: 1 }), sides: [side(1, roster, { liveSeed: 6 }), side(2, [])] }, games, 6);
    expect(decided.tension).toBeLessThan(close.tension * 0.1);
    expect(bubble.tension).toBeGreaterThan(close.tension);
  });

  it('the leverage player having the ball raises tension', () => {
    const roster = [player('a', 'KC', 'WR'), player('b', 'PHI', 'WR')];
    const without = matchupTension(matchup(1, roster, []), games, 6);
    const withLeverage = matchupTension(matchup(1, roster, [], { leverage: { playerId: 'a', name: 'A', rosterId: 1, highPct: 0.8, lowPct: 0.3, threshold: 12 } }), games, 6);
    expect(withLeverage.tension).toBeGreaterThan(without.tension);
  });

  it('can score only with a real scoring chance: a lone defense at midfield or a kicker out of range does not count (owner)', () => {
    const defenseMidfield = matchupTension(matchup(1, [player('def', 'BUF', 'DEF'), player('a', 'BUF', 'WR')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 50 })], 6);
    const defensePinned = matchupTension(matchup(1, [player('def', 'BUF', 'DEF')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 99 })], 6);
    const kickerOutOfRange = matchupTension(matchup(1, [player('k', 'KC', 'K')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 75 })], 6);
    const offenseWithBall = matchupTension(matchup(1, [player('a', 'KC', 'WR')], []), [game('kc-buf', 'KC', 'BUF', { yardsToEndzone: 75 })], 6);
    expect(defenseMidfield.canScore).toBe(false);
    expect(defensePinned.canScore).toBe(true);
    expect(kickerOutOfRange.canScore).toBe(false);
    expect(offenseWithBall.canScore).toBe(true);
  });

  it('explains inactive matchups: halftime, pause, opponent has the ball', () => {
    const roster = matchup(1, [player('a', 'BUF', 'WR')], []);
    expect(matchupTension(roster, [game('kc-buf', 'KC', 'BUF', { phase: 'halftime' })], 6).driver).toBe('Halbzeit');
    expect(matchupTension(roster, [game('kc-buf', 'KC', 'BUF', { phase: 'break' })], 6).driver).toBe('Pause');
    expect(matchupTension(roster, games, 6)).toMatchObject({ canScore: false, driver: 'Gegner hat den Ball' });
  });

  it('finished matchups and matchups without live players have no tension', () => {
    expect(matchupTension(matchup(1, [player('a', 'KC', 'WR')], [], { finished: true }), games, 6).tension).toBe(0);
    expect(matchupTension(matchup(1, [player('a', 'KC', 'WR', { status: 'done' })], []), games, 6)).toMatchObject({ tension: 0, canScore: false, driver: null });
  });
});
