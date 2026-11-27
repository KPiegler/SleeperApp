import type { Socket } from 'phoenix';
import { describe, expect, it, vi } from 'vitest';
import { connectSleeperLiveSocket, parseLiveStat, SLEEPER_SCORE_TOPICS, SLEEPER_SOCKET_URL } from './sleeperSocket';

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

  it('forwards parsed stat pushes and play/score activity', () => {
    const fake = createFakePhoenix();
    const live = connectSleeperLiveSocket({ socketFactory: () => fake.socket, now: () => 7 });
    const onStat = vi.fn();
    const onActivity = vi.fn();
    live.onStat(onStat);
    live.onActivity(onActivity);
    const channel = fake.channels.get('score:nfl:genius');
    channel?.handlers.get('stat_updated')?.({ season: '2026', week: 13, player_id: '1', stats: { rec: 1 } });
    channel?.handlers.get('stat_updated')?.({ season: '2026', week: 13, player_id: '1', stats: { rec: 1 }, category: 'proj' });
    for (const event of ['score_updated', 'new_play', 'updated_play', 'deleted_play']) channel?.handlers.get(event)?.({});
    expect(onStat).toHaveBeenCalledTimes(1);
    expect(onStat.mock.calls[0][0]).toMatchObject({ playerId: '1', week: 13, lastModified: 7 });
    expect(onActivity).toHaveBeenCalledTimes(4);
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
