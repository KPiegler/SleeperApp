import { describe, expect, it } from 'vitest';
import { createEngineState } from './detectors';
import type { DetectorContext } from './detectors';
import { detectStatTouchdowns } from './statTouchdowns';

const scoring = { rec: 1, rec_yd: 0.1, rec_td: 6, pass_yd: 0.04, pass_td: 4, rush_yd: 0.1, rush_td: 6 };

function context(disabled: string[] = []): DetectorContext {
  return {
    settings: { isEnabled: (id) => !disabled.includes(id), getParam: <T,>() => undefined as T },
    teamName: (rosterId) => `Team ${rosterId}`,
    playerName: (id) => `Player ${id}`,
    playerTeam: () => 'KC',
    playerPosition: () => 'TE',
    rosterOfPlayer: (id) => (id === 'kelce' ? 1 : id === 'mahomes' ? 2 : null),
    matchupOfRoster: (rosterId) => (rosterId === 1 ? 1 : 2),
    seasonRecords: { teamHigh: null, playerHigh: null },
    formerOwners: new Map(),
    baseStandings: [],
    playoffTeams: 6,
    isFinalRegularWeek: false,
    now: () => 1_000,
  };
}

const starters = new Set(['kelce', 'mahomes']);

describe('detectStatTouchdowns (Sleeper socket: TD counter +1)', () => {
  it('a starter’s rec_td going up is a touchdown right away, with the play’s fantasy points', () => {
    const events = detectStatTouchdowns(
      { kelce: { rec: 3, rec_yd: 30 } },
      { kelce: { rec: 4, rec_yd: 34, rec_td: 1 } },
      starters,
      scoring,
      context(),
      createEngineState(),
    );
    expect(events).toHaveLength(1);
    const [touchdown] = events;
    expect(touchdown).toMatchObject({ id: 'td-stat:kelce:rec_td:1', type: 'touchdown', source: 'stat', playerId: 'kelce', matchupId: 1, rosterIds: [1], style: 'takeover' });
    expect(touchdown.type === 'touchdown' && touchdown.points).toBeCloseTo(7.4);
  });

  it('passer and receiver of the same play each get one (the engine merges them via play-by-play)', () => {
    const events = detectStatTouchdowns({ kelce: {}, mahomes: { pass_td: 1 } }, { kelce: { rec_td: 1 }, mahomes: { pass_td: 2 } }, starters, scoring, context(), createEngineState());
    expect(events.map((event) => event.id).sort()).toEqual(['td-stat:kelce:rec_td:1', 'td-stat:mahomes:pass_td:2']);
  });

  it('nothing on the first load, for bench players, on corrections downwards, or when touchdown alerts are off', () => {
    const state = createEngineState();
    expect(detectStatTouchdowns(null, { kelce: { rec_td: 1 } }, starters, scoring, context(), state)).toEqual([]);
    expect(detectStatTouchdowns({ bench: {} }, { bench: { rec_td: 1 } }, starters, scoring, context(), state)).toEqual([]);
    expect(detectStatTouchdowns({ kelce: { rec_td: 1 } }, { kelce: { rec_td: 0 } }, starters, scoring, context(), state)).toEqual([]);
    expect(detectStatTouchdowns({ kelce: {} }, { kelce: { rec_td: 1 } }, starters, scoring, context(['touchdown']), state)).toEqual([]);
  });

  it('fires once per touchdown, even if the same counter arrives again (reload, repeated push)', () => {
    const state = createEngineState();
    expect(detectStatTouchdowns({ kelce: {} }, { kelce: { rec_td: 1 } }, starters, scoring, context(), state)).toHaveLength(1);
    expect(detectStatTouchdowns({ kelce: { rec_td: 0 } }, { kelce: { rec_td: 1 } }, starters, scoring, context(), state)).toEqual([]);
  });
});
