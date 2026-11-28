import { describe, expect, it } from 'vitest';
import { eventToSignal, toDirectorMatchups } from './signals';
import type { LiveEvent } from '../events/types';
import type { ShowModel } from '../show/model';

const base = { priority: 0, style: 'takeover' as const, occurredAt: 0, rosterIds: [1], headline: '', detail: '' };

describe('eventToSignal', () => {
  const name = (id: string) => ({ kelce: 'Travis Kelce' })[id] ?? id;

  it('turns a touchdown into a strong signal with the player last name', () => {
    const event = { ...base, id: 'td', type: 'touchdown', matchupId: 3, playerId: 'kelce', playText: '', points: 8 } as LiveEvent;
    expect(eventToSignal(event, 1_000, name)).toEqual({ matchupId: 3, at: 1_000, weight: 40, label: 'Touchdown Kelce' });
  });

  it('labels milestones with the threshold and ignores events without matchup or finals', () => {
    const milestone = { ...base, id: 'm', type: 'playerMilestone', matchupId: 2, playerId: 'kelce', threshold: 30, points: 31 } as LiveEvent;
    expect(eventToSignal(milestone, 0, name)?.label).toBe('30 Pkt. Kelce');
    expect(eventToSignal({ ...milestone, matchupId: null } as LiveEvent, 0, name)).toBeNull();
    const final = { ...base, id: 'f', type: 'matchupFinal', matchupId: 2, scores: [1, 0], margin: 1, mvpPlayerId: null } as LiveEvent;
    expect(eventToSignal(final, 0, name)).toBeNull();
  });
});

describe('toDirectorMatchups', () => {
  const game = (phase: 'play' | 'halftime', possession: string) => ({
    eventId: 'kc-buf',
    home: { abbr: 'KC', score: 0 },
    away: { abbr: 'BUF', score: 0 },
    situation: { phase, period: 2, clockSeconds: 600, possession, yardsToEndzone: 3, down: 1, distance: 3, goalToGo: true, offenseScoreDiff: 0 },
  });
  const model = (phase: 'play' | 'halftime', possession: string) =>
    ({
      playoffTeams: 6,
      games: [game(phase, possession)],
      matchups: [
        {
          matchupId: 1,
          closeness: 0.8,
          livePlayers: 2,
          finished: false,
          leverage: null,
          sides: [
            { points: 104.18, winProbability: 0.6, liveSeed: 2, starters: [{ playerId: 'k', name: 'Travis Kelce', position: 'TE', nflTeam: 'KC', status: 'live' }] },
            { points: 101.76, winProbability: 0.4, liveSeed: 3, starters: [{ playerId: 'd', name: 'Bills D/ST', position: 'DEF', nflTeam: 'BUF', status: 'live' }, { playerId: 'x', name: 'X', position: 'WR', nflTeam: 'KC', status: 'done' }] },
          ],
        },
      ],
    }) as unknown as ShowModel;

  it('derives closeness, margin and the game-situation tension, driver and goal-line cut-in from the show model', () => {
    const [result] = toDirectorMatchups(model('play', 'KC'));
    expect(result).toMatchObject({
      matchupId: 1,
      closeness: 0.8,
      livePlayers: 2,
      finished: false,
      margin: expect.closeTo(2.42, 2),
      canScore: true,
      halftime: false,
      driver: '1st & Goal Kelce',
      imminent: { key: 'kc-buf:2:KC', label: '1st & Goal Kelce' },
    });
    expect(result.tension).toBeGreaterThan(30);
  });

  it('marks a matchup whose live players are all at halftime', () => {
    expect(toDirectorMatchups(model('halftime', 'KC'))[0]).toMatchObject({ halftime: true, canScore: false, tension: 0 });
  });
});
