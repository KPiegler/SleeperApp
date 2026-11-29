// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const league = { league_id: 'L1', season: '2026', scoring_settings: { rec: 1 }, settings: {} };
const leagueData = { league, nflState: { week: 13, season: '2026', season_type: 'regular', display_week: 13 } };
vi.mock('../../context/LeagueDataContext', () => ({ useLeagueData: () => leagueData }));

const fakeSocket = {
  status: () => 'live' as const,
  onStatus: () => () => {},
  onStat: () => () => {},
  onActivity: () => () => {},
  onPlay: () => () => {},
  close: vi.fn(),
};
vi.mock('../../api/sleeperSocket', () => ({ connectSleeperLiveSocket: vi.fn(() => fakeSocket) }));

describe('useShowFeed live source', () => {
  it('wraps the live source in the TV-Sync delay by default and never hands out the undelayed source', async () => {
    const { useShowFeed } = await import('./useShowFeed');
    const { realFeed } = await import('./realFeed');

    const { result, unmount } = renderHook(() => useShowFeed());
    expect(result.current.feed).not.toBe(realFeed);
    await waitFor(() => expect(result.current.tv).not.toBeNull());
    expect(result.current.feed).toBe(result.current.tv);
    expect(result.current.feed?.now()).toBeLessThan(Date.now() - 30_000);
    expect(result.current.loading).toBe(false);
    unmount();
  });

  it('uses the socket feed by default and falls back to pure polling when the setting is off', async () => {
    const { useShowFeed } = await import('./useShowFeed');
    const { realFeed } = await import('./realFeed');
    const { setEnabled } = await import('../settings/store');
    setEnabled('tvSync', false);

    const { result } = renderHook(() => useShowFeed());
    await waitFor(() => expect(result.current.feed?.subscribe).toBeTypeOf('function'));
    expect(result.current.feed?.kind).toBe('live');

    act(() => setEnabled('liveSocket', false));
    await waitFor(() => expect(result.current.feed).toBe(realFeed));
    expect(fakeSocket.close).toHaveBeenCalledTimes(1);
  });
});
