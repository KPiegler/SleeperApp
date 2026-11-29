// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EspnScoreboard, EspnSummary } from '../api/espn';
import type { SleeperMatchup } from '../api/types';

/**
 * End-to-End-Verdrahtung der Show-Seite im Simulationsmodus, komplett ohne Netzwerk: eine
 * kleine Aufzeichnung (1 NFL-Spiel, 2 Fantasy-Teams) läuft mit hoher Geschwindigkeit ab - der
 * Touchdown eines Starters muss als Insert auf dem Screen landen.
 */

const KICKOFF = Date.parse('2026-11-22T18:00:00Z');
const minute = 60_000;

const players = {
  kelce: { first_name: 'Travis', last_name: 'Kelce', position: 'TE', team: 'KC', fantasy_positions: ['TE'], status: null, injury_status: null, number: 87, age: 36, search_rank: 1, espn_id: '15847' },
  allen: { first_name: 'Josh', last_name: 'Allen', position: 'QB', team: 'BUF', fantasy_positions: ['QB'], status: null, injury_status: null, number: 17, age: 30, search_rank: 2, espn_id: '3918298' },
};

const teams = [
  { rosterId: 1, ownerId: 'u1', teamName: 'Knights', ownerName: 'Lisa', avatarUrl: null, wins: 6, losses: 4, ties: 0, fpts: 1100, fptsAgainst: 1000, players: ['kelce'], starters: ['kelce'], reserve: [] },
  { rosterId: 2, ownerId: 'u2', teamName: 'Raiders', ownerName: 'Max', avatarUrl: null, wins: 5, losses: 5, ties: 0, fpts: 1050, fptsAgainst: 1020, players: ['allen'], starters: ['allen'], reserve: [] },
];

const league = {
  league_id: 'L1',
  previous_league_id: null,
  name: 'Knightmare League',
  season: '2026',
  status: 'in_season',
  total_rosters: 2,
  avatar: null,
  draft_id: null,
  roster_positions: ['QB', 'TE'],
  scoring_settings: { rec: 1, rec_yd: 0.1, rec_td: 6, pass_yd: 0.04, pass_td: 4 },
  settings: { playoff_week_start: 15, playoff_teams: 1 },
};
const nflState = { week: 12, season: '2026', season_type: 'regular', display_week: 12 };
const leagueData = { teams, players, league, nflState, seasons: [{ leagueId: 'L1', season: '2026' }], users: [], usersById: new Map(), loading: false, error: null, reload: () => {} };

vi.mock('../context/LeagueDataContext', () => ({ useLeagueData: () => leagueData }));
vi.mock('../api/playersCache', () => ({ getPlayersFor: async () => players }));

const matchups: SleeperMatchup[] = [
  { roster_id: 1, matchup_id: 1, points: 20.4, players: ['kelce'], starters: ['kelce'], players_points: { kelce: 20.4 } },
  { roster_id: 2, matchup_id: 1, points: 12, players: ['allen'], starters: ['allen'], players_points: { allen: 12 } },
];

const play = (id: string, offsetMinutes: number, text: string, typeText = 'Pass Reception', yards = 5) => ({
  id,
  sequenceNumber: String(Number(id) * 100),
  wallclock: new Date(KICKOFF + offsetMinutes * minute).toISOString(),
  type: { text: typeText },
  text,
  statYardage: yards,
  homeScore: 0,
  awayScore: 0,
  period: { number: 1 },
  clock: { displayValue: '10:00' },
});

const summary: EspnSummary = {
  scoringPlays: [{ id: '3', type: { text: 'Passing Touchdown' }, text: 'Travis Kelce 25 Yd pass from Patrick Mahomes (Harrison Butker Kick)', team: { abbreviation: 'KC' } }],
  drives: {
    previous: [
      { plays: [play('1', 0, 'P.Mahomes pass short to T.Kelce for 8 yards', 'Pass Reception', 8), play('2', 2, 'J.Allen pass short to K.Shakir for 6 yards')] },
      { plays: [{ ...play('3', 4, 'P.Mahomes pass deep to T.Kelce for 25 yards, TOUCHDOWN.', 'Passing Touchdown', 25), homeScore: 7, scoringPlay: true }, play('4', 30, 'End of game', 'End of Game', 0)] },
    ],
  },
};

const scoreboard: EspnScoreboard = {
  week: { number: 11 },
  events: [
    {
      id: 'g1',
      date: new Date(KICKOFF).toISOString(),
      status: { type: { state: 'post' } },
      competitions: [
        {
          competitors: [
            { id: '12', homeAway: 'home', score: '7', team: { abbreviation: 'KC' } },
            { id: '2', homeAway: 'away', score: '0', team: { abbreviation: 'BUF' } },
          ],
        },
      ],
    },
  ],
};

vi.mock('../api/sleeper', () => ({
  sleeper: {
    getMatchups: async (_league: string, week: number) => (week === 11 ? matchups : []),
    getWeekStats: async () => ({}),
    getProjections: async () => [],
    getTransactions: async () => [],
    getLeague: async () => league,
    getRosters: async () => [
      { roster_id: 1, owner_id: 'u1' },
      { roster_id: 2, owner_id: 'u2' },
    ],
  },
}));
vi.mock('../api/espn', () => ({ espn: { getScoreboard: async () => scoreboard, getSummary: async () => summary } }));

beforeAll(() => {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  window.history.pushState({}, '', '/live-show?sim=11');
});

afterEach(() => cleanup());

describe('LiveShowPage (simulation)', () => {
  it('starts the show and puts a starter touchdown on screen', async () => {
    const store = await import('../live/settings/store');
    store.setEnabled('introSequence', false);
    store.setParam('simulation', 'speed', 600);
    const { LiveShowPage } = await import('./LiveShowPage');

    render(
      <MemoryRouter>
        <LiveShowPage />
      </MemoryRouter>,
    );

    const start = await screen.findByRole('button', { name: /Show starten/ }, { timeout: 8_000 });
    await waitFor(() => expect((start as HTMLButtonElement).disabled).toBe(false), { timeout: 8_000 });
    await act(async () => {
      fireEvent.click(start);
    });

    expect(await screen.findAllByText(/Knights/, {}, { timeout: 5_000 })).not.toHaveLength(0);
    await waitFor(() => expect(document.body.textContent).toMatch(/TOUCHDOWN/i), { timeout: 15_000 });
    expect(document.body.textContent).toMatch(/Kelce/);
  }, 30_000);
});
