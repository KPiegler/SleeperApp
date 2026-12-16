import { describe, expect, it } from 'vitest';
import { buildPlayerTimeline, pointsAt } from './pointsTimeline';
import type { RecordedGame, RecordedPlay } from './recording';

function play(partial: Partial<RecordedPlay> & { sequence: number; wallclock: number; text: string }): RecordedPlay {
  return {
    id: String(partial.sequence),
    period: 1,
    clock: '15:00',
    typeText: 'Rush',
    statYardage: null,
    homeScore: 0,
    awayScore: 0,
    scoringPlay: false,
    scoringText: null,
    driveIndex: 0,
    possessionTeamId: null,
    yardsToEndzone: null,
    downDistanceText: null,
    ...partial,
  };
}

const game: RecordedGame = {
  eventId: 'g1',
  kickoff: 1_000,
  end: 10_000,
  home: { id: '1', abbreviation: 'KC', espnAbbreviation: 'KC' },
  away: { id: '2', abbreviation: 'BUF', espnAbbreviation: 'BUF' },
  broadcasts: [],
  plays: [
    play({ sequence: 1, wallclock: 2_000, text: 'J.Cook right end to KC 40 for 10 yards', statYardage: 10 }),
    play({ sequence: 2, wallclock: 3_000, text: 'J.Allen pass short left to K.Coleman for 5 yards', typeText: 'Pass Reception', statYardage: 5 }),
    play({ sequence: 3, wallclock: 6_000, text: 'J.Cook 30 Yd Rush (T.Bass Kick)', typeText: 'Rushing Touchdown', statYardage: 30, scoringPlay: true }),
  ],
};

const candidates = [
  { id: 'cook', firstName: 'James', lastName: 'Cook' },
  { id: 'coleman', firstName: 'Keon', lastName: 'Coleman' },
];

describe('buildPlayerTimeline', () => {
  it('ends exactly at the real final points', () => {
    const timeline = buildPlayerTimeline({ playerId: 'cook', finalPoints: 17.5, game, candidates });
    expect(pointsAt(timeline, game.end + 1)).toBeCloseTo(17.5);
  });

  it('is zero before kickoff and only rises on the player\'s own plays', () => {
    const timeline = buildPlayerTimeline({ playerId: 'cook', finalPoints: 17.5, game, candidates });
    expect(pointsAt(timeline, 500)).toBe(0);
    const afterFirstRun = pointsAt(timeline, 2_500);
    expect(afterFirstRun).toBeGreaterThan(0);
    expect(pointsAt(timeline, 3_500)).toBeCloseTo(afterFirstRun);
    expect(pointsAt(timeline, 6_000)).toBeCloseTo(17.5);
  });

  it('credits passer and receiver on a touchdown pass that names both (sim week 11: Mahomes TD alert, points did not move)', () => {
    // Echtes Play aus KC–ARI (ESPN 401873067306) plus ein Scramble, auf dem Mahomes allein genannt ist.
    const kcGame: RecordedGame = {
      ...game,
      plays: [
        play({ sequence: 1, wallclock: 2_000, text: '(Shotgun) P.Mahomes scrambles left end to KC 30 for 4 yards (A.Hooker).', statYardage: 4 }),
        play({
          sequence: 2,
          wallclock: 6_000,
          text: '(Shotgun) P.Mahomes pass short middle to T.Kelce for 8 yards, TOUCHDOWN. H.Butker extra point is GOOD, Center-J.Winchester, Holder-M.Araiza.',
          typeText: 'Passing Touchdown',
          statYardage: 8,
          scoringPlay: true,
        }),
      ],
    };
    const kcCandidates = [
      { id: 'mahomes', firstName: 'Patrick', lastName: 'Mahomes' },
      { id: 'kelce', firstName: 'Travis', lastName: 'Kelce' },
      { id: 'butker', firstName: 'Harrison', lastName: 'Butker' },
    ];
    const mahomes = buildPlayerTimeline({ playerId: 'mahomes', finalPoints: 24.96, game: kcGame, candidates: kcCandidates });
    const beforeTd = pointsAt(mahomes, 5_999);
    expect(pointsAt(mahomes, 6_000) - beforeTd).toBeGreaterThan(beforeTd * 3);
    const kelce = buildPlayerTimeline({ playerId: 'kelce', finalPoints: 14.8, game: kcGame, candidates: kcCandidates });
    expect(pointsAt(kelce, 5_999)).toBe(0);
    expect(pointsAt(kelce, 6_000)).toBeCloseTo(14.8);
  });

  it('weights a touchdown far more than a short gain', () => {
    const timeline = buildPlayerTimeline({ playerId: 'cook', finalPoints: 17.5, game, candidates });
    const beforeTd = pointsAt(timeline, 5_999);
    expect(17.5 - beforeTd).toBeGreaterThan(beforeTd * 3);
  });

  it('spreads points linearly over the game when no play names the player (kicker, defense)', () => {
    const timeline = buildPlayerTimeline({ playerId: 'def', finalPoints: 9, game, candidates });
    expect(pointsAt(timeline, game.kickoff)).toBe(0);
    expect(pointsAt(timeline, (game.kickoff + game.end) / 2)).toBeGreaterThan(2);
    expect(pointsAt(timeline, (game.kickoff + game.end) / 2)).toBeLessThan(7);
    expect(pointsAt(timeline, game.end)).toBeCloseTo(9);
  });

  it('keeps players without a game at their final points from the start (bye/unknown)', () => {
    const timeline = buildPlayerTimeline({ playerId: 'x', finalPoints: 0, game: null, candidates });
    expect(pointsAt(timeline, 0)).toBe(0);
    expect(timeline.eventId).toBeNull();
  });
});

describe('buildPlayerTimeline: touchdowns at their real plays', () => {
  // Echte ESPN-Formulierungen; KC spielt zu Hause.
  const tdGame: RecordedGame = {
    ...game,
    plays: [
      play({ sequence: 1, wallclock: 2_000, text: 'x', scoringPlay: true, homeScore: 7, scoringText: 'Travis Kelce 8 Yd pass from Patrick Mahomes (Harrison Butker Kick)' }),
      play({ sequence: 2, wallclock: 3_000, text: 'x', scoringPlay: true, homeScore: 10, scoringText: 'Harrison Butker 45 Yd Field Goal' }),
      play({ sequence: 3, wallclock: 4_000, text: 'x', scoringPlay: true, homeScore: 10, awayScore: 7, scoringText: 'James Cook III 1 Yd Rush (Tyler Bass Kick)' }),
      play({ sequence: 4, wallclock: 5_000, text: 'x', scoringPlay: true, homeScore: 10, awayScore: 14, scoringText: 'Taron Johnson 73 Yd Interception Return (Tyler Bass Kick)' }),
      play({ sequence: 5, wallclock: 6_000, text: 'x', scoringPlay: true, homeScore: 17, awayScore: 14, scoringText: 'Nikko Remigio 86 Yd Kickoff Return (Harrison Butker Kick)' }),
    ],
  };
  const people = [
    { id: 'mahomes', firstName: 'Patrick', lastName: 'Mahomes' },
    { id: 'kelce', firstName: 'Travis', lastName: 'Kelce' },
    { id: 'cook', firstName: 'James', lastName: 'Cook III' },
    { id: 'butker', firstName: 'Harrison', lastName: 'Butker' },
    { id: 'KC', firstName: 'Kansas City', lastName: 'Chiefs' },
    { id: 'BUF', firstName: 'Buffalo', lastName: 'Bills' },
  ];
  const touchdowns = (playerId: string) => buildPlayerTimeline({ playerId, finalPoints: 10, game: tdGame, candidates: people }).touchdowns;

  it('credits passer, receiver and rusher, also with a name suffix; a field goal is none', () => {
    expect(touchdowns('mahomes')).toEqual([{ t: 2_000, stat: 'pass_td' }]);
    expect(touchdowns('kelce')).toEqual([{ t: 2_000, stat: 'rec_td' }]);
    expect(touchdowns('cook')).toEqual([{ t: 4_000, stat: 'rush_td' }]);
    expect(touchdowns('butker')).toEqual([]);
  });

  it('also when only ESPN adds the suffix ("Joe Milton III", Sleeper: "Joe Milton")', () => {
    const miltonGame = { ...tdGame, plays: [play({ sequence: 1, wallclock: 2_000, text: 'x', scoringPlay: true, homeScore: 7, scoringText: 'CeeDee Lamb 8 Yd pass from Joe Milton III (Brandon Aubrey Kick)' })] };
    const timeline = buildPlayerTimeline({ playerId: 'milton', finalPoints: 10, game: miltonGame, candidates: [{ id: 'milton', firstName: 'Joe', lastName: 'Milton' }] });
    expect(timeline.touchdowns).toEqual([{ t: 2_000, stat: 'pass_td' }]);
  });

  it('matches the ESPN spelling when Sleeper differs ("KC Concepcion", Sleeper: "KC Concepcion Jr.")', () => {
    const concepcionGame = { ...tdGame, plays: [play({ sequence: 1, wallclock: 2_000, text: 'x', scoringPlay: true, homeScore: 7, scoringText: 'KC Concepcion 66 Yd pass from Shedeur Sanders (Andre Szmyt Kick)' })] };
    const candidates = [{ id: 'kc', firstName: 'KC', lastName: 'Concepcion Jr.' }];
    const timeline = (espnName?: string | null) => buildPlayerTimeline({ playerId: 'kc', finalPoints: 10, game: concepcionGame, candidates, espnName }).touchdowns;
    expect(timeline()).toEqual([]);
    expect(timeline('KC Concepcion')).toEqual([{ t: 2_000, stat: 'rec_td' }]);
    expect(timeline(null)).toEqual([]);
  });

  it('credits returns to the defense of the team that scored', () => {
    expect(touchdowns('BUF')).toEqual([{ t: 5_000, stat: 'def_td' }]);
    expect(touchdowns('KC')).toEqual([{ t: 6_000, stat: 'def_st_td' }, { t: 6_000, stat: 'st_td' }]);
  });
});

describe('ESPN touchdowns with full play descriptions', () => {
  const candidates = [
    { id: 'gibbs', firstName: 'Jahmyr', lastName: 'Gibbs' },
    { id: 'purdy', firstName: 'Brock', lastName: 'Purdy' },
    { id: 'evans', firstName: 'Mike', lastName: 'Evans' },
    { id: 'samuel', firstName: 'Deebo', lastName: 'Samuel Sr.' },
  ];
  const rush = '(No Huddle) J.Gibbs up the middle for 1 yard, TOUCHDOWN. J.Bates extra point is GOOD.';
  const lateral = 'Brock Purdy complete pass to Mike Evans for 2 yards, lateral to Deebo Samuel for 80 yards (Eddy Pineiro Kick)';
  const plays = [
    play({ sequence: 1, wallclock: 2_000, text: rush, scoringText: rush, scoringPlay: true, typeText: 'Rushing Touchdown' }),
    play({ sequence: 2, wallclock: 3_000, text: 'B.Purdy pass to M.Evans. Lateral to D.Samuel, TOUCHDOWN.',
      scoringText: lateral, scoringPlay: true, typeText: 'Passing Touchdown' }),
    play({ sequence: 3, wallclock: 4_000, text: rush, scoringText: rush, scoringPlay: false, typeText: 'No Play' }),
  ];
  const touchdowns = (playerId: string, roster = candidates) =>
    buildPlayerTimeline({ playerId, finalPoints: 10, game: { ...game, plays }, candidates: roster }).touchdowns;

  it('only credits a unique abbreviated rusher on a rushing TD', () => {
    expect(touchdowns('gibbs')).toEqual([{ t: 2_000, stat: 'rush_td' }]);
    expect(touchdowns('gibbs', [...candidates, { id: 'other', firstName: 'Joe', lastName: 'Gibbs' }])).toEqual([]);
  });

  it('credits the passer and final lateral recipient, leaving the initial receiver out', () => {
    expect(touchdowns('purdy')).toEqual([{ t: 3_000, stat: 'pass_td' }]);
    expect(touchdowns('samuel')).toEqual([{ t: 3_000, stat: 'rec_td' }]);
    expect(touchdowns('evans')).toEqual([]);
  });
});
