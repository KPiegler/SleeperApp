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
  it('does not count a defense as red-zone heat while its own offense has the ball (review #4)', () => {
    const model = {
      matchups: [
        {
          matchupId: 1,
          closeness: 0.5,
          livePlayers: 2,
          finished: false,
          leverage: null,
          sides: [
            { points: 10, starters: [{ status: 'live', onField: true, redZone: '1st & Goal' }, { status: 'live', onField: false, redZone: '1st & Goal' }] },
            null,
          ],
        },
      ],
    } as unknown as ShowModel;
    expect(toDirectorMatchups(model)[0].redZonePlayers).toBe(1);
  });

  it('derives closeness, live/idle/red-zone players, finished and margin from the show model (H7)', () => {
    const model = {
      matchups: [
        {
          matchupId: 1,
          closeness: 0.8,
          livePlayers: 3,
          finished: false,
          leverage: null,
          sides: [
            { points: 104.18, starters: [{ status: 'live', onField: false, redZone: null }, { status: 'live', onField: true, redZone: '1st & Goal' }] },
            { points: 101.76, starters: [{ status: 'live', onField: null, redZone: null }, { status: 'done', onField: null, redZone: null }] },
          ],
        },
      ],
    } as unknown as ShowModel;
    expect(toDirectorMatchups(model)).toEqual([
      { matchupId: 1, closeness: 0.8, livePlayers: 3, idlePlayers: 1, redZonePlayers: 1, finished: false, margin: expect.closeTo(2.42, 2) },
    ]);
  });
});
