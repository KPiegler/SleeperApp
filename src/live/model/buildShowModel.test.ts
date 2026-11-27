import { describe, expect, it } from 'vitest';
import { buildGameInfoByTeam, buildShowModel, computeLeverage } from './buildShowModel';
import type { EspnScoreboard } from '../../api/espn';
import type { SnapshotSide } from '../events/snapshot';
import type { SleeperLeague, Team } from '../../api/types';

const scoreboard: EspnScoreboard = {
  week: { number: 14 },
  events: [
    {
      id: 'e1',
      date: '2026-12-13T18:00Z',
      status: { displayClock: '4:12', period: 3, type: { state: 'in' } },
      competitions: [
        {
          competitors: [
            { id: '12', homeAway: 'home', score: '21', team: { abbreviation: 'KC' } },
            { id: '28', homeAway: 'away', score: '17', team: { abbreviation: 'WSH' } },
          ],
          situation: { isRedZone: true, possession: '28', downDistanceText: '1st & Goal at KC 4' },
          broadcasts: [{ names: ['CBS'] }],
        },
      ],
    },
  ],
};

function side(partial: Partial<SnapshotSide> & { rosterId: number }): SnapshotSide {
  return {
    points: 0,
    starters: [],
    bench: [],
    playerPoints: {},
    projectedMean: 0,
    projectedVariance: 0,
    winProbability: 0.5,
    finished: false,
    started: true,
    ...partial,
  };
}

describe('buildGameInfoByTeam', () => {
  it('maps ESPN abbreviations to Sleeper and marks only the team with the ball in the red zone', () => {
    const info = buildGameInfoByTeam(scoreboard);
    expect(info.get('WAS')).toMatchObject({ state: 'in', label: 'Q3 4:12', redZone: '1st & Goal at KC 4' });
    expect(info.get('KC')?.redZone).toBeNull();
  });
});

describe('computeLeverage', () => {
  it('picks the remaining player whose performance swings the win probability most', () => {
    const mine = side({ rosterId: 1, points: 90, starters: ['done1', 'rb'], playerPoints: { done1: 90, rb: 0 }, projectedMean: 105, projectedVariance: 36 });
    const theirs = side({ rosterId: 2, points: 104, projectedMean: 104, projectedVariance: 0 });
    const leverage = computeLeverage(mine, theirs, new Map([['rb', { mean: 15, variance: 36 }]]), { done1: 'done', rb: 'pre' }, () => 'Bijan Robinson');
    expect(leverage).toMatchObject({ playerId: 'rb', rosterId: 1, threshold: 21 });
    expect(leverage!.highPct).toBeGreaterThan(0.8);
    expect(leverage!.lowPct).toBeLessThan(0.3);
  });

  it('ignores finished players', () => {
    const mine = side({ rosterId: 1, starters: ['rb'], playerPoints: { rb: 10 }, projectedMean: 10 });
    const theirs = side({ rosterId: 2, projectedMean: 12 });
    expect(computeLeverage(mine, theirs, new Map([['rb', { mean: 15, variance: 36 }]]), { rb: 'done' }, () => '')).toBeNull();
  });
});

describe('buildShowModel', () => {
  const league = { name: 'Knightmare League', season: '2026', avatar: null, settings: { playoff_teams: 6 } } as unknown as SleeperLeague;
  const teams = [
    { rosterId: 1, ownerId: 'u1', teamName: 'Knights', ownerName: 'Lisa', avatarUrl: 'team.png', starters: [], players: [] },
    { rosterId: 2, ownerId: 'u2', teamName: 'Raiders', ownerName: 'Max', avatarUrl: null, starters: [], players: [] },
  ] as unknown as Team[];

  it('flags players who just scored and builds games with league starter counts', () => {
    const players = {
      kelce: { first_name: 'Travis', last_name: 'Kelce', position: 'TE', team: 'KC', espn_id: '15847' },
      def: { first_name: 'Washington', last_name: 'Commanders', position: 'DEF', team: 'WAS', espn_id: null },
    } as never;
    const snapshotAt = (kelcePoints: number) => ({
      at: 0,
      matchups: [
        {
          matchupId: 1,
          sides: [
            side({ rosterId: 1, points: kelcePoints, starters: ['kelce'], playerPoints: { kelce: kelcePoints } }),
            side({ rosterId: 2, points: 5, starters: ['def'], playerPoints: { def: 5 } }),
          ] as [SnapshotSide, SnapshotSide],
        },
      ],
      playerStatus: { kelce: 'live' as const, def: 'live' as const },
    });
    const model = buildShowModel({
      league,
      week: 14,
      teams,
      usersById: new Map([['u1', { user_id: 'u1', display_name: 'Lisa', avatar: 'abc', metadata: null }]]),
      players,
      snapshot: snapshotAt(14),
      previousSnapshot: snapshotAt(6),
      scoreboard,
      weekStats: {},
      projections: new Map(),
      baseStandings: [{ rosterId: 1, wins: 7, losses: 6, ties: 0, pointsFor: 1500 }],
      liveStandings: [],
      recentEvents: [],
      status: { source: 'sim', lastUpdated: 0, stale: false, now: 0 },
      showLeverage: true,
    });
    const [knights, raiders] = model.matchups[0].sides;
    expect(knights.starters[0]).toMatchObject({ justScored: true, gameClock: 'Q3 4:12', headshotUrl: expect.stringContaining('15847') });
    expect(knights).toMatchObject({ ownerPhotoUrl: 'https://sleepercdn.com/avatars/thumbs/abc', record: '7-6' });
    expect(raiders?.starters[0]).toMatchObject({ redZone: '1st & Goal at KC 4', headshotUrl: expect.stringContaining('wsh') });
    expect(model.games[0]).toMatchObject({ home: { abbr: 'KC', score: 21 }, away: { abbr: 'WAS', score: 17 }, possession: 'WAS', broadcast: 'CBS', leagueStarters: 2 });
  });
});
