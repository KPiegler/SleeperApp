import type { Socket } from 'phoenix';
import { describe, expect, it, vi } from 'vitest';
import { connectSleeperLiveSocket, parseLivePlay, parseLiveStat, SLEEPER_SCORE_TOPICS, SLEEPER_SOCKET_URL } from './sleeperSocket';

describe('parseLiveStat', () => {
  const payload = {
    sport: 'nfl',
    season: '2026',
    season_type: 'regular',
    week: 13,
    game_id: '202611301',
    category: 'stat',
    player_id: '4046',
    stats: { pass_yd: 212, pass_td: '2', note: 'x' },
    last_modified: 1795800000000,
  };

  it('normalizes a full stat record and keeps only numeric stats', () => {
    expect(parseLiveStat(payload, 1)).toEqual({
      playerId: '4046',
      season: '2026',
      seasonType: 'regular',
      week: 13,
      gameId: '202611301',
      stats: { pass_yd: 212, pass_td: 2 },
      lastModified: 1795800000000,
    });
  });

  it('parses a real stat_updated payload from score:nfl (DEN@PIT, 27 Nov 2026)', () => {
    const real = {
      week: 12,
      updated_at: null,
      team: 'PIT',
      stats: { kr: 1, kr_yd: 22, rush_att: 5, rush_yd: 23, pts_ppr: 4 },
      sport: 'nfl',
      season_type: 'regular',
      season: '2026',
      player_id: '8228',
      player: { first_name: 'Jaylen', last_name: 'Warren', position: 'RB', team: 'PIT' },
      opponent: 'DEN',
      game_id: '202611228',
      date: '2026-11-27',
      company: 'sportradar',
      category: 'stat',
    };
    expect(parseLiveStat(real, 99)).toEqual({
      playerId: '8228',
      season: '2026',
      seasonType: 'regular',
      week: 12,
      gameId: '202611228',
      stats: { kr: 1, kr_yd: 22, rush_att: 5, rush_yd: 23, pts_ppr: 4 },
      lastModified: 99,
    });
  });

  it('rejects projections and incomplete payloads', () => {
    expect(parseLiveStat({ ...payload, category: 'proj' }, 1)).toBeNull();
    expect(parseLiveStat({ ...payload, player_id: undefined }, 1)).toBeNull();
    expect(parseLiveStat({ ...payload, stats: null }, 1)).toBeNull();
    expect(parseLiveStat({ ...payload, week: 'x' }, 1)).toBeNull();
    expect(parseLiveStat(null, 1)).toBeNull();
  });

  it('falls back to updated_at, then to the receive time', () => {
    expect(parseLiveStat({ ...payload, last_modified: undefined, updated_at: '2026-11-29T18:00:00Z' }, 1)?.lastModified).toBe(
      Date.parse('2026-11-29T18:00:00Z'),
    );
    expect(parseLiveStat({ ...payload, last_modified: undefined }, 42)?.lastModified).toBe(42);
  });
});

describe('parseLivePlay', () => {
  it('parses a real new_play payload from score:nfl:genius (DEN@PIT, 27 Nov 2026): id, game and start time', () => {
    const real = {
      play_stats: [],
      play_id: '503:202611228',
      game_id: '202611228',
      updated_at: 1795811635213,
      season: '2026',
      season_type: 'regular',
      sport: 'nfl',
      provider: 'genius',
      week: 12,
      sequence: 36,
      metadata: { type: 'Play', play_state: 'in_progress', is_scoring_play: false },
      time: 1795811634000,
      date: '2026-11-27',
    };
    expect(parseLivePlay(real)).toEqual({ playId: '503:202611228', gameId: '202611228', startedAt: 1795811634000 });
  });

  it('rejects payloads without id, game or start time', () => {
    const play = { play_id: '1:g', game_id: 'g', time: 5 };
    expect(parseLivePlay({ ...play, play_id: undefined })).toBeNull();
    expect(parseLivePlay({ ...play, game_id: null })).toBeNull();
    expect(parseLivePlay({ ...play, time: 'x' })).toBeNull();
    expect(parseLivePlay(null)).toBeNull();
  });
});

type Handler = (payload?: unknown) => void;

function createFakePhoenix() {
  const channels = new Map<string, { handlers: Map<string, Handler>; joinReplies: Map<string, Handler>; errorHandler?: Handler; left: boolean }>();
  let closeHandler: Handler | undefined;
  const socket = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    onClose: (handler: Handler) => {
      closeHandler = handler;
    },
    channel: (topic: string) => {
      const state = { handlers: new Map<string, Handler>(), joinReplies: new Map<string, Handler>(), errorHandler: undefined as Handler | undefined, left: false };
      channels.set(topic, state);
      const push = {
        receive(status: string, handler: Handler) {
          state.joinReplies.set(status, handler);
          return push;
        },
      };
      return {
        on: (event: string, handler: Handler) => state.handlers.set(event, handler),
        onError: (handler: Handler) => {
          state.errorHandler = handler;
        },
        join: () => push,
        leave: () => {
          state.left = true;
        },
      };
    },
  };
  return { socket: socket as unknown as Socket, raw: socket, channels, close: () => closeHandler?.() };
}

describe('connectSleeperLiveSocket', () => {
  it('connects without credentials and joins both score topics', () => {
    const fake = createFakePhoenix();
    const factory = vi.fn(() => fake.socket);
    const live = connectSleeperLiveSocket({ socketFactory: factory });
    expect(factory).toHaveBeenCalledWith(SLEEPER_SOCKET_URL, { device_type: 'web' });
    expect([...fake.channels.keys()]).toEqual([...SLEEPER_SCORE_TOPICS]);
    expect(fake.raw.connect).toHaveBeenCalled();
    expect(live.status()).toBe('connecting');
  });

  it('reports live after a join, offline when the socket closes', () => {
    const fake = createFakePhoenix();
    const live = connectSleeperLiveSocket({ socketFactory: () => fake.socket });
    const onStatus = vi.fn();
    live.onStatus(onStatus);
    fake.channels.get('score:nfl')?.joinReplies.get('ok')?.();
    expect(live.status()).toBe('live');
    fake.close();
    expect(live.status()).toBe('offline');
    expect(onStatus).toHaveBeenCalledTimes(2);
  });

  it('takes stats only from score:nfl, because the genius topic repeats every stat push (seen live 27 Nov)', () => {
    const fake = createFakePhoenix();
    const live = connectSleeperLiveSocket({ socketFactory: () => fake.socket });
    const onStat = vi.fn();
    live.onStat(onStat);
    const push = { season: '2026', week: 12, player_id: '8228', stats: { kr: 1 } };
    fake.channels.get('score:nfl')?.handlers.get('stat_updated')?.(push);
    fake.channels.get('score:nfl:genius')?.handlers.get('stat_updated')?.(push);
    expect(onStat).toHaveBeenCalledTimes(1);
  });

  it('forwards parsed stat pushes and play/score activity', () => {
    const fake = createFakePhoenix();
    const live = connectSleeperLiveSocket({ socketFactory: () => fake.socket, now: () => 7 });
    const onStat = vi.fn();
    const onActivity = vi.fn();
    live.onStat(onStat);
    live.onActivity(onActivity);
    const channel = fake.channels.get('score:nfl');
    channel?.handlers.get('stat_updated')?.({ season: '2026', week: 13, player_id: '1', stats: { rec: 1 } });
    channel?.handlers.get('stat_updated')?.({ season: '2026', week: 13, player_id: '1', stats: { rec: 1 }, category: 'proj' });
    for (const event of ['score_updated', 'new_play', 'updated_play', 'deleted_play']) channel?.handlers.get(event)?.({});
    expect(onStat).toHaveBeenCalledTimes(1);
    expect(onStat.mock.calls[0][0]).toMatchObject({ playerId: '1', week: 13, lastModified: 7 });
    expect(onActivity).toHaveBeenCalledTimes(4);
  });

  it('forwards plays only from score:nfl:genius (its start time equals ESPN wallclock), new and updated', () => {
    const fake = createFakePhoenix();
    const live = connectSleeperLiveSocket({ socketFactory: () => fake.socket });
    const onPlay = vi.fn();
    live.onPlay(onPlay);
    const play = { play_id: '503:g', game_id: 'g', time: 1000 };
    fake.channels.get('score:nfl')?.handlers.get('new_play')?.({ ...play, play_id: 'pulse' });
    fake.channels.get('score:nfl:genius')?.handlers.get('new_play')?.(play);
    fake.channels.get('score:nfl:genius')?.handlers.get('updated_play')?.({ ...play, time: 2000 });
    fake.channels.get('score:nfl:genius')?.handlers.get('new_play')?.({});
    expect(onPlay.mock.calls.map(([parsed]) => parsed)).toEqual([
      { playId: '503:g', gameId: 'g', startedAt: 1000 },
      { playId: '503:g', gameId: 'g', startedAt: 2000 },
    ]);
  });

  it('close() leaves channels, disconnects and silences listeners', () => {
    const fake = createFakePhoenix();
    const live = connectSleeperLiveSocket({ socketFactory: () => fake.socket });
    const onStat = vi.fn();
    live.onStat(onStat);
    live.close();
    expect([...fake.channels.values()].every((channel) => channel.left)).toBe(true);
    expect(fake.raw.disconnect).toHaveBeenCalled();
    fake.channels.get('score:nfl')?.handlers.get('stat_updated')?.({ season: '2026', week: 13, player_id: '1', stats: {} });
    expect(onStat).not.toHaveBeenCalled();
  });
});
