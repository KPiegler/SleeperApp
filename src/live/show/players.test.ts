import { describe, expect, it } from 'vitest';
import { createMockShowModel } from './mockModel';
import { splitStarters } from './players';

describe('splitStarters', () => {
  it('keeps roster-slot order inside live, so rows do not jump when points change', () => {
    const side = createMockShowModel().matchups[0].sides[0];
    const lineupLive = side.starters.filter((player) => player.status === 'live').map((player) => player.playerId);
    expect(splitStarters(side).live.map((player) => player.playerId)).toEqual(lineupLive);
  });

  it('splits live players into on the field and off the field (H6); unknown possession counts as on the field', () => {
    const side = createMockShowModel().matchups[0].sides[0];
    const { live, onField, idle } = splitStarters(side);
    expect(idle.every((player) => player.onField === false)).toBe(true);
    expect(onField.every((player) => player.onField !== false)).toBe(true);
    expect([...onField, ...idle].sort((a, b) => a.playerId.localeCompare(b.playerId))).toEqual(
      [...live].sort((a, b) => a.playerId.localeCompare(b.playerId)),
    );
    expect(idle.length).toBeGreaterThan(0);
  });

  it('puts done before pre, each in roster-slot order', () => {
    const side = createMockShowModel().matchups[0].sides[1]!;
    const order = (status: string[]) => side.starters.filter((player) => status.includes(player.status)).map((player) => player.playerId);
    expect(splitStarters(side).rest.map((player) => player.playerId)).toEqual([...order(['done', 'bye']), ...order(['pre'])]);
  });
});
