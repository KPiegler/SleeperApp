// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const league = { league_id: 'L1', season: '2026', scoring_settings: {}, settings: {} };
const leagueData = { league, nflState: { week: 12, season: '2026', season_type: 'regular', display_week: 12 } };
vi.mock('../../context/LeagueDataContext', () => ({ useLeagueData: () => leagueData }));
vi.mock('../../api/playersCache', () => ({ getPlayersFor: async () => ({}) }));
vi.mock('../../api/sleeper', () => ({
  sleeper: { getMatchups: async () => [], getWeekStats: async () => ({}), getProjections: async () => [] },
}));
const kickoff = '2026-11-22T18:00:00Z';
vi.mock('../../api/espn', () => ({
  espn: {
    getScoreboard: async () => ({
      week: { number: 11 },
      events: [
        {
          id: 'g1',
          date: kickoff,
          status: { type: { state: 'post' } },
          competitions: [{ competitors: [{ id: '1', homeAway: 'home', team: { abbreviation: 'KC' } }, { id: '2', homeAway: 'away', team: { abbreviation: 'BUF' } }] }],
        },
      ],
    }),
    getSummary: async () => ({
      drives: { previous: [{ plays: [{ id: '1', sequenceNumber: '1', wallclock: kickoff, type: { text: 'Rush' }, text: 'x' }] }] },
    }),
  },
}));

beforeAll(() => window.history.pushState({}, '', '/live-show?sim=11'));

describe('useShowFeed', () => {
  it('keeps the same feedWeek object across re-renders (effects depending on it must not restart)', async () => {
    const { useShowFeed } = await import('./useShowFeed');
    const { result, rerender } = renderHook(() => useShowFeed());
    await waitFor(() => expect(result.current.feedWeek).not.toBeNull());
    const first = result.current.feedWeek;
    rerender();
    expect(result.current.feedWeek).toBe(first);
    expect(result.current.feedWeek).toEqual({ season: '2026', week: 11, seasonType: 'regular' });
  });
});
