import { describe, expect, it } from 'vitest';
import type { PlayerLite } from '../../api/types';
import { buildRecording, espnNameIn } from './recording';

const player = (first_name: string, last_name: string, espn_id: string | null): PlayerLite =>
  ({ first_name, last_name, espn_id, team: null }) as PlayerLite;

describe('espnNameIn: ESPN spelling from the box score', () => {
  const athletes = new Map([['8439', 'Aaron Rodgers'], ['5000', 'KC Concepcion'], ['1', 'Mike Smith'], ['2', 'Mike Smith Jr.']]);

  it('uses the ESPN id first', () => {
    expect(espnNameIn(athletes, player('Aaron', 'Rodgers', '8439'))).toBe('Aaron Rodgers');
    // Sleeper liefert die ID als Zahl.
    expect(espnNameIn(athletes, player('Aaron', 'Rodgers', 8439 as unknown as string))).toBe('Aaron Rodgers');
  });

  it('without an ESPN id: the name without suffix ("KC Concepcion Jr." -> "KC Concepcion")', () => {
    expect(espnNameIn(athletes, player('KC', 'Concepcion Jr.', null))).toBe('KC Concepcion');
  });

  it('null when two athletes in the game share the name, undefined when absent', () => {
    expect(espnNameIn(athletes, player('Mike', 'Smith', '1'))).toBeNull();
    expect(espnNameIn(athletes, player('Joe', 'Nobody', null))).toBeUndefined();
  });
});

it('resolves a trade by unique weekly box-score name, preserving ID priority and team fallback', async () => {
  const players = {
    traded: { ...player('Marvin', 'Harrison Jr.', null), team: 'HOU' },
    byId: { ...player('Mike', 'Smith', '1'), team: 'HOU' },
    ambiguous: { ...player('Mike', 'Smith', null), team: 'HOU' },
    unknown: player('Mike', 'Smith', null),
  };
  const recording = await buildRecording({
    leagueId: 'league', season: '2026', sourceWeek: 4, displayWeek: 4, scoring: {}, players,
    sources: {
      getScoreboard: async () => ({
        week: { number: 4 },
        events: ['ARI', 'HOU'].map((id) => ({
          id, status: { type: { state: 'post' } },
          competitions: [{ competitors: [{ team: { abbreviation: id } }, { team: { abbreviation: id === 'ARI' ? 'SF' : 'DAL' } }] }],
        })),
      }),
      getSummary: async (id) => {
        const play = { id, type: { text: 'Passing Touchdown' }, text: 'Marvin Harrison 12 Yd pass from Jacoby Brissett',
          wallclock: '2026-10-04T18:00:00Z', scoringPlay: true };
        const athletes = id === 'ARI'
          ? [{ id: '1', displayName: 'Mike Smith' }, { id: '3', displayName: 'Marvin Harrison' }]
          : [{ id: '2', displayName: 'Mike Smith Jr.' }];
        return {
          boxscore: { players: [{ statistics: [{ athletes: athletes.map((athlete) => ({ athlete })) }] }] },
          drives: { previous: [{ plays: [play] }] },
          scoringPlays: id === 'ARI' ? [{ ...play, team: { abbreviation: id } }] : [],
        };
      },
      getMatchups: async () => [{ roster_id: 1, matchup_id: 1, points: 6, players: Object.keys(players), starters: ['traded'], players_points: { traded: 6 } }],
      getWeekStats: async () => ({ traded: { rec_td: 1 } }),
      getProjections: async () => [],
    },
  });
  expect(recording.players.traded).toMatchObject({ eventId: 'ARI', touchdowns: [{ stat: 'rec_td' }] });
  expect(recording.players.byId.eventId).toBe('ARI');
  expect(recording.players.ambiguous.eventId).toBe('HOU');
  expect(recording.players.unknown.eventId).toBeNull();
});
