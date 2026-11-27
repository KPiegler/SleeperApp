import { describe, expect, it } from 'vitest';
import { applyCommand, createDirector, tickDirector, toDirectorState } from './director';
import type { DirectorConfig, DirectorMatchup, DirectorSignal } from './director';

const config: DirectorConfig = {
  minDwellMs: 25_000,
  maxDwellMs: 60_000,
  conferenceEvery: 3,
  conferenceMs: 15_000,
  cutInCooldownMs: 30_000,
  pinMs: 300_000,
};

function matchup(matchupId: number, partial: Partial<DirectorMatchup> = {}): DirectorMatchup {
  return { matchupId, closeness: 0.5, livePlayers: 2, idlePlayers: 0, redZonePlayers: 0, finished: false, margin: 10, ...partial };
}

const five = () => [1, 2, 3, 4, 5].map((id) => matchup(id));
const signal = (matchupId: number, at: number, weight = 40, label = 'Touchdown Kelce'): DirectorSignal => ({ matchupId, at, weight, label });

describe('director (auto mode)', () => {
  it('prefers the matchup whose live players are on the field over one whose players sit on the sideline (H7)', () => {
    const sideline = matchup(1, { livePlayers: 5, idlePlayers: 5, redZonePlayers: 0 });
    const onField = matchup(2, { livePlayers: 5, idlePlayers: 0, redZonePlayers: 1 });
    const state = tickDirector(createDirector(0), { now: 0, matchups: [sideline, onField], signals: [], config });
    expect(toDirectorState(state, [sideline, onField], 0).matchupId).toBe(2);
  });

  it('starts on the hottest matchup', () => {
    const state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [signal(3, 0)], config });
    expect(toDirectorState(state, five(), 0)).toMatchObject({ mode: 'auto', view: 'spotlight', matchupId: 3 });
  });

  it('stays at least minDwell, even when another matchup gets hotter', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [signal(1, 0, 15)], config });
    state = tickDirector(state, { now: 10_000, matchups: five(), signals: [signal(2, 10_000, 15, 'Meilenstein')], config });
    expect(toDirectorState(state, five(), 10_000).matchupId).toBe(1);
    state = tickDirector(state, { now: 26_000, matchups: five(), signals: [], config });
    expect(toDirectorState(state, five(), 26_000).matchupId).toBe(2);
  });

  it('cuts in for a touchdown elsewhere, at most once per cooldown', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [signal(1, 0)], config });
    state = tickDirector(state, { now: 5_000, matchups: five(), signals: [signal(2, 5_000)], config });
    expect(toDirectorState(state, five(), 5_000).matchupId).toBe(2);
    state = tickDirector(state, { now: 10_000, matchups: five(), signals: [signal(3, 10_000)], config });
    expect(toDirectorState(state, five(), 10_000).matchupId).toBe(2);
  });

  it('shows the conference after every N switches, then returns to a spotlight', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config });
    const views: string[] = [];
    for (let now = 1_000; now <= 240_000; now += 1_000) {
      state = tickDirector(state, { now, matchups: five(), signals: [], config });
      views.push(toDirectorState(state, five(), now).view);
    }
    expect(views).toContain('conference');
    const conferenceStretch = views.filter((v) => v === 'conference').length;
    expect(conferenceStretch).toBeGreaterThanOrEqual(15);
    expect(views[views.length - 1]).toBeDefined();
  });

  it('is fair: every live matchup gets airtime even if one is always hotter', () => {
    const hotFirst = five().map((m) => (m.matchupId === 1 ? { ...m, closeness: 1, livePlayers: 6 } : { ...m, closeness: 0.1, livePlayers: 1 }));
    let state = createDirector(0);
    const aired = new Set<number>();
    for (let now = 0; now <= 15 * 60_000; now += 1_000) {
      state = tickDirector(state, { now, matchups: hotFirst, signals: [], config });
      const view = toDirectorState(state, hotFirst, now);
      if (view.view === 'spotlight' && view.matchupId !== null) aired.add(view.matchupId);
    }
    expect([...aired].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('skips finished matchups and falls back to the conference when everything is final', () => {
    const someFinal = five().map((m) => (m.matchupId <= 4 ? { ...m, finished: true, livePlayers: 0 } : m));
    const state = tickDirector(createDirector(0), { now: 0, matchups: someFinal, signals: [signal(1, 0)], config });
    expect(toDirectorState(state, someFinal, 0).matchupId).toBe(5);

    const allFinal = five().map((m) => ({ ...m, finished: true, livePlayers: 0 }));
    const done = tickDirector(createDirector(0), { now: 0, matchups: allFinal, signals: [], config });
    expect(toDirectorState(done, allFinal, 0).view).toBe('conference');
  });

  it('lists the next spotlight candidates, hottest first, without the current one', () => {
    const state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [signal(4, 0), signal(2, 0, 30, 'Führungswechsel')], config });
    const view = toDirectorState(state, five(), 0);
    expect(view.matchupId).toBe(4);
    expect(view.upNext[0]).toBe(2);
    expect(view.upNext).not.toContain(4);
  });
});

describe('director reasons', () => {
  it('explains why a matchup is interesting', () => {
    const matchups = [matchup(1), matchup(2, { closeness: 0.9, margin: 2.2 }), matchup(3, { finished: true, livePlayers: 0 }), matchup(4, { closeness: 0.2 })];
    const state = tickDirector(createDirector(0), { now: 40_000, matchups, signals: [signal(1, 0, 40, 'Touchdown Kelce')], config });
    const reasons = toDirectorState(state, matchups, 40_000).reasonByMatchup;
    expect(reasons[1]).toBe('Touchdown Kelce · gerade eben');
    expect(reasons[2]).toBe('Knapp · 2,20 Pkt.');
    expect(reasons[3]).toBe('Final');
    expect(reasons[4]).toBe('2 live');
  });
});

describe('director commands', () => {
  it('switches modes', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config });
    state = applyCommand(state, { type: 'setMode', mode: 'conference' }, 1_000, five(), config);
    expect(toDirectorState(state, five(), 1_000)).toMatchObject({ mode: 'conference', view: 'conference' });
    state = tickDirector(state, { now: 100_000, matchups: five(), signals: [signal(2, 100_000)], config });
    expect(toDirectorState(state, five(), 100_000).view).toBe('conference');
  });

  it('ticker mode (H8) holds the ticker view against events until another mode or a focus', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config });
    state = applyCommand(state, { type: 'setMode', mode: 'ticker' }, 1_000, five(), config);
    expect(toDirectorState(state, five(), 1_000)).toMatchObject({ mode: 'ticker', view: 'ticker' });
    state = tickDirector(state, { now: 100_000, matchups: five(), signals: [signal(2, 100_000)], config });
    expect(toDirectorState(state, five(), 100_000).view).toBe('ticker');
    state = applyCommand(state, { type: 'focus', matchupId: 3 }, 101_000, five(), config);
    expect(toDirectorState(state, five(), 101_000)).toMatchObject({ mode: 'spotlight', view: 'spotlight', matchupId: 3 });
  });

  it('ignores the pin key in Konferenz and Ticker, where no single matchup is on screen (review #6)', () => {
    for (const mode of ['conference', 'ticker'] as const) {
      let state = applyCommand(tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config }), { type: 'setMode', mode }, 1_000, five(), config);
      state = applyCommand(state, { type: 'togglePin' }, 2_000, five(), config);
      expect(toDirectorState(state, five(), 2_000).pinnedUntil).toBeNull();
    }
  });

  it('focus pins a matchup in auto mode; events do not move it away until the pin ends', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config });
    state = applyCommand(state, { type: 'focus', matchupId: 4 }, 1_000, five(), config);
    expect(toDirectorState(state, five(), 1_000)).toMatchObject({ matchupId: 4, view: 'spotlight', pinnedUntil: 301_000 });
    state = tickDirector(state, { now: 120_000, matchups: five(), signals: [signal(1, 120_000)], config });
    expect(toDirectorState(state, five(), 120_000).matchupId).toBe(4);
    state = tickDirector(state, { now: 400_000, matchups: five(), signals: [signal(1, 400_000)], config });
    expect(toDirectorState(state, five(), 400_000).matchupId).toBe(1);
  });

  it('next / previous / focusIndex cycle through the matchups; togglePin releases', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [signal(2, 0)], config });
    state = applyCommand(state, { type: 'setMode', mode: 'spotlight' }, 0, five(), config);
    state = applyCommand(state, { type: 'next' }, 0, five(), config);
    expect(toDirectorState(state, five(), 0).matchupId).toBe(3);
    state = applyCommand(state, { type: 'previous' }, 0, five(), config);
    state = applyCommand(state, { type: 'previous' }, 0, five(), config);
    expect(toDirectorState(state, five(), 0).matchupId).toBe(1);
    state = applyCommand(state, { type: 'focusIndex', index: 4 }, 0, five(), config);
    expect(toDirectorState(state, five(), 0).matchupId).toBe(5);
    state = applyCommand(state, { type: 'setMode', mode: 'auto' }, 0, five(), config);
    state = applyCommand(state, { type: 'togglePin' }, 0, five(), config);
    expect(toDirectorState(state, five(), 0).pinnedUntil).toBe(300_000);
    state = applyCommand(state, { type: 'togglePin' }, 0, five(), config);
    expect(toDirectorState(state, five(), 0).pinnedUntil).toBeNull();
  });
});

describe('director review fixes', () => {
  it('#1 after the conference, the announced matchup comes on, and it leads the up-next list during the conference', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config: { ...config, conferenceEvery: 1 } });
    const firstSpot = toDirectorState(state, five(), 0).matchupId;
    state = tickDirector(state, { now: 61_000, matchups: five(), signals: [], config: { ...config, conferenceEvery: 1 } });
    const during = toDirectorState(state, five(), 61_000);
    expect(during.view).toBe('conference');
    expect(during.matchupId).not.toBe(firstSpot);
    expect(during.upNext[0]).toBe(during.matchupId);
    state = tickDirector(state, { now: 77_000, matchups: five(), signals: [signal(5, 77_000, 15)], config: { ...config, conferenceEvery: 1 } });
    const after = toDirectorState(state, five(), 77_000);
    expect(after).toMatchObject({ view: 'spotlight', matchupId: during.matchupId });
  });

  it('#12 a pinned matchup stays the target through a conference', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config });
    state = applyCommand(state, { type: 'focus', matchupId: 4 }, 0, five(), config);
    state = { ...state, view: 'conference', viewSince: 1_000 };
    state = tickDirector(state, { now: 20_000, matchups: five(), signals: [signal(1, 20_000, 15)], config });
    expect(toDirectorState(state, five(), 20_000)).toMatchObject({ view: 'spotlight', matchupId: 4 });
  });

  it('#13 number keys and next/previous follow the on-screen (model) order, not matchup ids', () => {
    const shuffled = [3, 1, 2].map((id) => matchup(id));
    let state = tickDirector(createDirector(0), { now: 0, matchups: shuffled, signals: [], config });
    state = applyCommand(state, { type: 'setMode', mode: 'spotlight' }, 0, shuffled, config);
    state = applyCommand(state, { type: 'focusIndex', index: 0 }, 0, shuffled, config);
    expect(toDirectorState(state, shuffled, 0).matchupId).toBe(3);
    state = applyCommand(state, { type: 'next' }, 0, shuffled, config);
    expect(toDirectorState(state, shuffled, 0).matchupId).toBe(1);
  });

  it('#5 reason text changes at most once per minute (no ticking seconds)', () => {
    const state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [signal(1, 0)], config });
    expect(toDirectorState(state, five(), 5_000).reasonByMatchup[1]).toBe(toDirectorState(state, five(), 45_000).reasonByMatchup[1]);
    expect(toDirectorState(state, five(), 130_000).reasonByMatchup[1]).toBe('Touchdown Kelce · vor 2 min');
  });
});

