// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EspnScoreboard, EspnSummary } from '../api/espn';
import type { SleeperMatchup } from '../api/types';

/**
 * Regressionstests für die Live-Ticker-Seite (Audit-Befunde #2, #4, #5). Datenquellen und
 * Liga-Kontext sind gemockt, damit echte Poll-Zyklen per Fake-Timer durchgespielt werden können.
 */

const players = {
  kelce: { first_name: 'Travis', last_name: 'Kelce', position: 'TE', team: 'KC', fantasy_positions: ['TE'], status: null, injury_status: null, number: 87, age: 36, search_rank: 1, espn_id: '15847' },
  allen: { first_name: 'Josh', last_name: 'Allen', position: 'QB', team: 'BUF', fantasy_positions: ['QB'], status: null, injury_status: null, number: 17, age: 30, search_rank: 2, espn_id: '3918298' },
};

const teams = [
  { rosterId: 1, ownerId: 'u1', teamName: 'Knights', ownerName: 'Lisa', avatarUrl: null, wins: 6, losses: 6, ties: 0, fpts: 1300, fptsAgainst: 1250, players: ['kelce'], starters: ['kelce'], reserve: [] },
  { rosterId: 2, ownerId: 'u2', teamName: 'Raiders', ownerName: 'Max', avatarUrl: null, wins: 7, losses: 5, ties: 0, fpts: 1320, fptsAgainst: 1200, players: ['allen'], starters: ['allen'], reserve: [] },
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
  settings: { playoff_week_start: 15, playoff_teams: 6 },
};

const nflState = { week: 14, season: '2026', season_type: 'regular', display_week: 14 };
// Stabile Referenzen wie im echten Context - sonst laufen Effects mit diesen Abhängigkeiten endlos neu.
const leagueData = { teams, players, league, nflState, loading: false, error: null, reload: () => {} };

vi.mock('../context/LeagueDataContext', () => ({
  useLeagueData: () => leagueData,
}));

const matchups: SleeperMatchup[] = [
  { roster_id: 1, matchup_id: 1, points: 50, players: ['kelce'], starters: ['kelce'], players_points: { kelce: 50 } },
  { roster_id: 2, matchup_id: 1, points: 40, players: ['allen'], starters: ['allen'], players_points: { allen: 40 } },
];

function liveScoreboard(): EspnScoreboard {
  return {
    week: { number: 14 },
    events: [
      {
        id: 'e1',
        status: { type: { state: 'in' } },
        competitions: [{ competitors: [{ id: '12', team: { abbreviation: 'KC' } }, { id: '2', team: { abbreviation: 'BUF' } }] }],
      },
    ],
  };
}

const api = vi.hoisted(() => ({
  getMatchups: vi.fn(),
  getWeekStats: vi.fn(),
  getProjections: vi.fn(),
  getScoreboard: vi.fn(),
  getSummary: vi.fn(),
}));

vi.mock('../api/sleeper', () => ({
  sleeper: {
    getMatchups: api.getMatchups,
    getWeekStats: api.getWeekStats,
    getProjections: api.getProjections,
  },
}));

vi.mock('../api/espn', () => ({
  espn: { getScoreboard: api.getScoreboard, getSummary: api.getSummary },
}));

vi.mock('../lib/touchdownSound', () => ({ unlockTouchdownSound: () => {}, playTouchdownSound: () => {} }));

const { Watchparty } = await import('./Watchparty');

function renderPage() {
  return render(
    <MemoryRouter>
      <Watchparty />
    </MemoryRouter>,
  );
}

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  // Nur Timer/Uhr faken - Reacts Scheduler braucht echtes setImmediate/MessageChannel.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  api.getMatchups.mockResolvedValue(matchups);
  // Realistische Saison-Historie mit Streuung (Grundlage der Unsicherheit in der Siegchance).
  api.getWeekStats.mockImplementation(async (_season: string, week: number) => ({
    kelce: { rec: 4 + (week % 4), rec_yd: 30 + ((week * 17) % 60), rec_td: week % 3 === 0 ? 1 : 0 },
    allen: { pass_yd: 180 + ((week * 37) % 140), pass_td: week % 4 },
  }));
  api.getProjections.mockResolvedValue([
    { player_id: 'kelce', stats: { rec: 5 } },
    { player_id: 'allen', stats: { pass_td: 2 } },
  ]);
  // Jeder echte Abruf liefert ein neues Objekt - sonst überspringt React das State-Update.
  api.getScoreboard.mockImplementation(async () => liveScoreboard());
  api.getSummary.mockResolvedValue({ scoringPlays: [], drives: { previous: [] } } satisfies EspnSummary);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Watchparty live page', () => {
  it('#2 shows the matchups once a later poll succeeds after a failed first load', async () => {
    api.getMatchups.mockRejectedValueOnce(new Error('WLAN weg'));
    renderPage();
    await flush();
    expect(screen.queryByText('Knights')).toBeNull();

    await flush(16_000);
    expect(screen.getByText('Knights')).toBeTruthy();
  });

  it('#4 shows no touchdown alert for a touchdown by a player who is not a league starter', async () => {
    renderPage();
    await flush();
    api.getSummary.mockResolvedValue({
      scoringPlays: [{ id: 'td1', type: { text: 'Passing Touchdown' }, text: 'X.Worthy 40 Yd pass from N.Backup (H.Butker Kick)', statYardage: 40, team: { abbreviation: 'KC' } }],
      drives: { previous: [] },
    } satisfies EspnSummary);
    await flush(20_500);
    await flush(500);
    expect(screen.queryByText('TOUCHDOWN!')).toBeNull();
  });

  it('#5 does not show a 100 % / 0 % win probability when ESPN is unreachable', async () => {
    api.getScoreboard.mockRejectedValue(new Error('ESPN down'));
    renderPage();
    await flush();
    await flush(1_000);
    expect(screen.queryByText('100% / 0%')).toBeNull();
  });
});
