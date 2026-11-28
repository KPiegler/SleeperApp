// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDirector } from './useDirector';
import type { LiveEvent } from '../events/types';
import type { ShowModel } from '../show/model';

const model = {
  matchups: [1, 2].map((matchupId) => ({ matchupId, closeness: 0.3, livePlayers: 2, finished: false, leverage: null, sides: [{ points: 50, starters: [] }, { points: 40, starters: [] }] })),
  games: [],
  playoffTeams: 6,
  status: { source: 'sim', lastUpdated: null, stale: false, now: 0 },
} as unknown as ShowModel;

const touchdown = (id: string, matchupId: number): LiveEvent =>
  ({ id, type: 'touchdown', priority: 100, style: 'takeover', occurredAt: 0, matchupId, rosterIds: [1], playerId: 'kelce', headline: '', detail: '', playText: '', points: 8 }) as LiveEvent;

const players = { kelce: { first_name: 'Travis', last_name: 'Kelce' } } as never;

describe('useDirector', () => {
  it('#2 does not treat history restored after a reload as new events', () => {
    const { result, rerender } = renderHook(({ history }) => useDirector(model, history, players), { initialProps: { history: [touchdown('old', 2)] } });
    expect(result.current.director?.reasonByMatchup[2]).not.toMatch(/Touchdown/);
    rerender({ history: [touchdown('new', 2), touchdown('old', 2)] });
    expect(result.current.director?.reasonByMatchup[2]).toMatch(/Touchdown Kelce/);
  });
});
