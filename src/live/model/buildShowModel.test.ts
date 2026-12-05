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

  it('records per team whether it has the ball (H6), and nothing outside a live game', () => {
    const info = buildGameInfoByTeam(scoreboard);
    expect(info.get('WAS')?.possession).toBe('own');
    expect(info.get('KC')?.possession).toBe('opponent');
    const final = { ...scoreboard, events: [{ ...scoreboard.events[0], status: { type: { state: 'post' as const } } }] };
    expect(buildGameInfoByTeam(final).get('KC')?.possession).toBeNull();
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

  function buildModel(projections = new Map<string, { mean: number; variance: number }>()) {
    const players = {
      kelce: { first_name: 'Travis', last_name: 'Kelce', position: 'TE', team: 'KC', espn_id: '15847' },
      def: { first_name: 'Washington', last_name: 'Commanders', position: 'DEF', team: 'WAS', espn_id: null },
      qb: { first_name: 'Jayden', last_name: 'Daniels', position: 'QB', team: 'WAS', espn_id: '4426348' },
      kcdef: { first_name: 'Kansas City', last_name: 'Chiefs', position: 'DEF', team: 'KC', espn_id: null },
      bench: { first_name: 'Joe', last_name: 'Burrow', position: 'QB', team: 'CIN', espn_id: '3915511' },
    } as never;
    const snapshotAt = (kelcePoints: number) => ({
      at: 0,
      matchups: [
        {
          matchupId: 1,
          sides: [
            side({ rosterId: 1, points: kelcePoints, starters: ['kelce', 'kcdef', 'bench'], playerPoints: { kelce: kelcePoints } }),
            side({ rosterId: 2, points: 5, starters: ['def', 'qb'], playerPoints: { def: 5 } }),
          ] as [SnapshotSide, SnapshotSide],
        },
      ],
      playerStatus: { kelce: 'live' as const, def: 'live' as const, qb: 'live' as const, kcdef: 'live' as const, bench: 'pre' as const },
    });
    return buildShowModel({
      league,
      week: 14,
      teams,
      usersById: new Map([['u1', { user_id: 'u1', display_name: 'Lisa', avatar: 'abc', metadata: null }]]),
      players,
      snapshot: snapshotAt(14),
      previousSnapshot: snapshotAt(6),
      scoreboard,
      weekStats: {},
      projections,
      baseStandings: [{ rosterId: 1, wins: 7, losses: 6, ties: 0, pointsFor: 1500 }],
      liveStandings: [],
      recentEvents: [],
      status: { source: 'sim', lastUpdated: 0, stale: false, now: 0 },
      showLeverage: true,
    });
  }

  it('flags players who just scored and builds games with league starter counts', () => {
    const model = buildModel();
    const [knights, raiders] = model.matchups[0].sides;
    expect(knights.starters[0]).toMatchObject({ justScored: true, gameClock: 'Q3 4:12' });
    expect(knights).toMatchObject({ ownerPhotoUrl: 'https://sleepercdn.com/avatars/thumbs/abc', record: '7-6' });
    expect(raiders?.starters[0]).toMatchObject({ redZone: '1st & Goal at KC 4' });
    expect(model.games[0]).toMatchObject({ home: { abbr: 'KC', score: 21 }, away: { abbr: 'WAS', score: 17 }, possession: 'WAS', broadcast: 'CBS', leagueStarters: 4 });
  });

  it('marks whether a live player can score right now: offense with the ball, defense without it (H6)', () => {
    const [knights, raiders] = buildModel().matchups[0].sides;
    const byId = (id: string) => [...knights.starters, ...(raiders?.starters ?? [])].find((player) => player.playerId === id);
    expect(byId('qb')?.onField).toBe(true); // WAS hat den Ball
    expect(byId('kcdef')?.onField).toBe(true); // KC verteidigt
    expect(byId('kelce')?.onField).toBe(false);
    expect(byId('def')?.onField).toBe(false);
    expect(byId('bench')?.onField).toBeNull(); // noch nicht live
  });

  it('compares points with the projection scaled to the game time played (Q3 4:12 = 68 %)', () => {
    const projections = new Map([
      ['kelce', { mean: 10, variance: 4 }],
      ['def', { mean: 20, variance: 4 }],
    ]);
    const [knights, raiders] = buildModel(projections).matchups[0].sides;
    expect(knights.starters[0].pace).toBe('ahead'); // 14 vs 6,8 erwartet
    expect(raiders?.starters[0].pace).toBe('behind'); // 5 vs 13,6 erwartet
    expect(knights.starters[2].pace).toBeNull(); // noch nicht gestartet
  });

  it('takes photos from the Sleeper CDN with ESPN as fallback; defenses get the Sleeper team logo (H3)', () => {
    const [knights, raiders] = buildModel().matchups[0].sides;
    expect(knights.starters[0]).toMatchObject({
      headshotUrl: 'https://sleepercdn.com/content/nfl/players/thumb/kelce.jpg',
      headshotFallbackUrl: 'https://a.espncdn.com/i/headshots/nfl/players/full/15847.png',
    });
    expect(raiders?.starters[0]).toMatchObject({
      headshotUrl: 'https://sleepercdn.com/images/team_logos/nfl/was.png',
      headshotFallbackUrl: expect.stringContaining('wsh'),
    });
  });
});
