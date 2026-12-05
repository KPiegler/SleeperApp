import { describe, expect, it } from 'vitest';
import { computeSeasonContext } from './seasonContext';
import type { SleeperMatchup, SleeperTransaction } from '../../api/types';

const m = (roster_id: number, matchup_id: number, points: number, players_points: Record<string, number> = {}): SleeperMatchup => ({
  roster_id,
  matchup_id,
  points,
  players: Object.keys(players_points),
  starters: Object.keys(players_points),
  players_points,
});

const txn = (partial: Partial<SleeperTransaction> & { week: number }): SleeperTransaction & { week: number } => ({
  transaction_id: Math.random().toString(),
  type: 'free_agent',
  status: 'complete',
  leg: partial.week,
  created: partial.week * 1000,
  roster_ids: [],
  adds: null,
  drops: null,
  ...partial,
});

describe('computeSeasonContext', () => {
  const matchupsByWeek = new Map([
    [1, [m(1, 1, 120, { a: 30 }), m(2, 1, 100), m(3, 2, 90), m(4, 2, 95)]],
    [2, [m(1, 1, 80), m(3, 1, 110, { b: 41 }), m(2, 2, 130), m(4, 2, 70)]],
    [3, [m(1, 1, 999), m(2, 1, 1)]],
  ]);

  it('builds standings before the displayed week from earlier matchups only', () => {
    const ctx = computeSeasonContext({ displayWeek: 3, playoffWeekStart: 15, rosterIds: [1, 2, 3, 4], matchupsByWeek, transactions: [] });
    const byRoster = Object.fromEntries(ctx.baseStandings.map((s) => [s.rosterId, s]));
    expect(byRoster[1]).toMatchObject({ wins: 1, losses: 1, pointsFor: 200 });
    expect(byRoster[2]).toMatchObject({ wins: 1, losses: 1, pointsFor: 230 });
    expect(byRoster[4]).toMatchObject({ wins: 1, losses: 1 });
  });

  it('takes season highs from earlier weeks', () => {
    const ctx = computeSeasonContext({ displayWeek: 3, playoffWeekStart: 15, rosterIds: [1, 2, 3, 4], matchupsByWeek, transactions: [] });
    expect(ctx.seasonRecords.teamHigh).toEqual({ value: 130, rosterId: 2, week: 2 });
    expect(ctx.seasonRecords.playerHigh).toEqual({ value: 41, playerId: 'b', week: 2 });
  });

  it('remembers who dropped or traded a player away (latest move before the week)', () => {
    const ctx = computeSeasonContext({
      displayWeek: 5,
      playoffWeekStart: 15,
      rosterIds: [1, 2],
      matchupsByWeek: new Map(),
      transactions: [
        txn({ week: 2, drops: { p1: 1 } }),
        txn({ week: 3, type: 'trade', drops: { p2: 2 }, adds: { p2: 1 } }),
        txn({ week: 4, drops: { p1: 2 } }),
        txn({ week: 6, drops: { p3: 1 } }),
        txn({ week: 2, status: 'failed', drops: { p4: 1 } }),
      ],
    });
    expect(ctx.formerOwners.get('p1')).toEqual({ rosterId: 2, how: 'dropped', week: 4 });
    expect(ctx.formerOwners.get('p2')).toEqual({ rosterId: 2, how: 'traded', week: 3 });
    expect(ctx.formerOwners.has('p3')).toBe(false);
    expect(ctx.formerOwners.has('p4')).toBe(false);
  });

  it('knows whether the displayed week is the last regular-season week', () => {
    expect(computeSeasonContext({ displayWeek: 14, playoffWeekStart: 15, rosterIds: [], matchupsByWeek: new Map(), transactions: [] }).isFinalRegularWeek).toBe(true);
    expect(computeSeasonContext({ displayWeek: 13, playoffWeekStart: 15, rosterIds: [], matchupsByWeek: new Map(), transactions: [] }).isFinalRegularWeek).toBe(false);
  });
});
