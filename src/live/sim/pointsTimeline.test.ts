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
      { id: 'mahomes', firstName: 'Patrick', lastName: 'Mahomes II' },
      { id: 'kelce', firstName: 'Travis', lastName: 'Kelce' },
      { id: 'butker', firstName: 'Harrison', lastName: 'Butker' },
    ];
    const mahomes = buildPlayerTimeline({ playerId: 'mahomes', finalPoints: 24.96, game: kcGame, candidates: kcCandidates });
    const beforeTd = pointsAt(mahomes, 5_999);
    // 4 rushing yards (0.4) followed by an 8-yard passing TD (4.32).
    expect(beforeTd).toBeCloseTo(24.96 * 0.4 / 4.72);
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
