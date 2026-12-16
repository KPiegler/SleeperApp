import { describe, expect, it } from 'vitest';
import { createSimFeed } from './simFeed';
import { SimClock } from './simClock';
import type { GameDayRecording, RecordedPlay } from './recording';
import type { LiveFeed } from '../feed/types';

function play(partial: Partial<RecordedPlay> & { sequence: number; wallclock: number }): RecordedPlay {
  return {
    id: `p${partial.sequence}`,
    period: 1,
    clock: '10:00',
    text: 'play',
    typeText: 'Rush',
    statYardage: 3,
    homeScore: 0,
    awayScore: 0,
    scoringPlay: false,
    scoringText: null,
    driveIndex: 0,
    possessionTeamId: '1',
    yardsToEndzone: 50,
    downDistanceText: '1st & 10 at KC 50',
    ...partial,
  };
}

const recording: GameDayRecording = {
  version: 1,
  leagueId: 'L',
  season: '2026',
  sourceWeek: 11,
  displayWeek: 11,
  start: 0,
  end: 10_000,
  games: [
    {
      eventId: 'g1',
      kickoff: 1_000,
      end: 9_000,
      home: { id: '1', abbreviation: 'KC', espnAbbreviation: 'KC', color: 'e31837' },
      away: { id: '2', abbreviation: 'WAS', espnAbbreviation: 'WSH' },
      broadcasts: ['CBS'],
      plays: [
        play({ sequence: 1, wallclock: 1_000 }),
        play({ sequence: 2, wallclock: 2_000, driveIndex: 0, yardsToEndzone: 12, downDistanceText: '1st & 10 at WSH 12' }),
        play({
          sequence: 3,
          wallclock: 3_000,
          driveIndex: 0,
          typeText: 'Passing Touchdown',
          text: 'P.Mahomes pass short right to T.Kelce for 12 yards, TOUCHDOWN.',
          scoringText: 'Travis Kelce 12 Yd pass from Patrick Mahomes (Harrison Butker Kick)',
          scoringPlay: true,
          homeScore: 7,
        }),
        play({ sequence: 4, wallclock: 4_000, driveIndex: 1, possessionTeamId: '2', clock: '4:12', period: 2, homeScore: 7 }),
        play({ sequence: 5, wallclock: 9_000, driveIndex: 1, possessionTeamId: '2', clock: '0:00', period: 4, homeScore: 7 }),
      ],
    },
  ],
  matchups: [
    { roster_id: 1, matchup_id: 1, points: 99, players: ['kelce', 'bench'], starters: ['kelce'], players_points: {} },
    { roster_id: 2, matchup_id: 1, points: 88, players: ['other'], starters: ['other'], players_points: {} },
  ],
  players: {
    kelce: { playerId: 'kelce', eventId: 'g1', finalPoints: 15, steps: [{ t: 0, points: 0 }, { t: 3_000, points: 15 }], touchdowns: [{ t: 3_000, stat: 'rec_td' }] },
    bench: { playerId: 'bench', eventId: 'g1', finalPoints: 4, steps: [{ t: 0, points: 0 }, { t: 2_000, points: 4 }], touchdowns: [] },
    other: { playerId: 'other', eventId: null, finalPoints: 0, steps: [{ t: 0, points: 0 }], touchdowns: [] },
  },
  finalStats: { kelce: { rec: 6, rec_yd: 60, rec_td: 1 } },
  projections: [{ player_id: 'kelce', stats: { rec: 5 } }],
};

function feedAt(time: number, fallback?: Partial<LiveFeed>, source = recording) {
  let now = 0;
  const clock = new SimClock(time, { start: source.start, end: source.end }, { paused: true }, () => now++);
  return createSimFeed(source, clock, fallback as LiveFeed);
}

const params = { week: 11, year: '2026', seasontype: 2 as const };

describe('sim feed scoreboard', () => {
  it('reports pre / in / post by virtual time', async () => {
    expect((await feedAt(500).getScoreboard(params)).events[0].status.type.state).toBe('pre');
    expect((await feedAt(2_500).getScoreboard(params)).events[0].status.type.state).toBe('in');
    expect((await feedAt(9_500).getScoreboard(params)).events[0].status.type.state).toBe('post');
  });

  it('exposes score, clock, period and red-zone situation of the latest play', async () => {
    const board = await feedAt(2_500).getScoreboard(params);
    const competition = board.events[0].competitions[0];
    expect(competition.situation).toMatchObject({ possession: '1', isRedZone: true, yardsToEndzone: 12 });
    expect(competition.competitors.find((c) => c.homeAway === 'away')?.team.abbreviation).toBe('WSH');

    const later = await feedAt(4_500).getScoreboard(params);
    expect(later.events[0].status).toMatchObject({ displayClock: '4:12', period: 2 });
    expect(later.events[0].competitions[0].competitors.find((c) => c.homeAway === 'home')?.score).toBe('7');
  });
});

describe('sim feed summary', () => {
  it('only contains plays that already happened, with scoring plays attributed to the scoring team', async () => {
    const summary = await feedAt(3_500).getSummary('g1');
    const allPlays = [...(summary.drives?.previous ?? []).flatMap((d) => d.plays), ...(summary.drives?.current?.plays ?? [])];
    expect(allPlays.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(summary.scoringPlays?.map((p) => [p.id, p.team.abbreviation, p.text])).toEqual([
      ['p3', 'KC', 'Travis Kelce 12 Yd pass from Patrick Mahomes (Harrison Butker Kick)'],
    ]);
  });
});

describe('sim feed matchups', () => {
  it('computes player and team points at the virtual time', async () => {
    const early = await feedAt(2_500).getMatchups('L', 11);
    expect(early[0].players_points).toMatchObject({ kelce: 0, bench: 4 });
    expect(early[0].points).toBe(0);

    const late = await feedAt(3_500).getMatchups('L', 11);
    expect(late[0].points).toBe(15);
  });

  it('delegates other weeks to the fallback feed (season history)', async () => {
    const feed = feedAt(3_500, { getMatchups: async () => [{ roster_id: 9, matchup_id: 1, points: 1, players: [], starters: [], players_points: {} }] });
    expect((await feed.getMatchups('L', 5))[0].roster_id).toBe(9);
  });
});

describe('sim feed week stats', () => {
  it('scales the final stat line by the share of points already scored', async () => {
    expect((await feedAt(2_500).getWeekStats('2026', 11)).kelce?.rec_yd ?? 0).toBe(0);
    expect((await feedAt(3_500).getWeekStats('2026', 11)).kelce?.rec_yd).toBe(60);
  });

  it('raises a touchdown counter at the touchdown play, not once most points are in (false TD alerts)', async () => {
    // 12 von 15 Punkten vor dem TD: anteilig gerundet stünde dort schon 1 TD.
    const steps = [{ t: 0, points: 0 }, { t: 2_000, points: 12 }, { t: 3_000, points: 15 }];
    const source = { ...recording, players: { ...recording.players, kelce: { ...recording.players.kelce, steps } } };
    expect((await feedAt(2_500, undefined, source).getWeekStats('2026', 11)).kelce).toMatchObject({ rec_yd: 48, rec_td: 0 });
    expect((await feedAt(3_000, undefined, source).getWeekStats('2026', 11)).kelce?.rec_td).toBe(1);
  });
});
