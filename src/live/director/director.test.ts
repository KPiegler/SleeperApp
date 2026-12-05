import { describe, expect, it } from 'vitest';
import { applyCommand, createDirector, tickDirector, toDirectorState } from './director';
import type { DirectorConfig, DirectorMatchup, DirectorSignal } from './director';

const config: DirectorConfig = {
  minDwellMs: 25_000,
  maxDwellMs: 60_000,
  conferenceMaxGapMs: 180_000,
  conferenceMs: 15_000,
  cutInCooldownMs: 30_000,
  pinMs: 300_000,
};

function matchup(matchupId: number, partial: Partial<DirectorMatchup> = {}): DirectorMatchup {
  return { matchupId, closeness: 0.5, livePlayers: 2, finished: false, margin: 10, tension: 0, canScore: true, halftime: false, driver: null, imminent: null, ...partial };
}

const five = () => [1, 2, 3, 4, 5].map((id) => matchup(id));
const signal = (matchupId: number, at: number, weight = 40, label = 'Touchdown Kelce'): DirectorSignal => ({ matchupId, at, weight, label });

describe('director (auto mode)', () => {
  it('prefers the matchup with more game-situation tension (players on the field near the endzone) (H7)', () => {
    const sideline = matchup(1, { livePlayers: 5, tension: 4 });
    const onField = matchup(2, { livePlayers: 5, tension: 45 });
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

  it('shows the conference as an overview at the latest after conferenceMaxGap, then returns to a spotlight', () => {
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config });
    const views: string[] = [];
    for (let now = 1_000; now <= 240_000; now += 1_000) {
      state = tickDirector(state, { now, matchups: five(), signals: [], config });
      views.push(toDirectorState(state, five(), now).view);
    }
    const firstConference = views.indexOf('conference');
    expect(firstConference).toBeGreaterThanOrEqual(179);
    expect(views.filter((view) => view === 'conference').length).toBe(15);
    expect(views[views.length - 1]).toBe('spotlight');
  });

  it('is fair: every live matchup gets airtime even if one is always hotter', () => {
    const hotFirst = five().map((m) => (m.matchupId === 1 ? { ...m, tension: 40 } : { ...m, tension: 3 }));
    let state = createDirector(0);
    const aired = new Set<number>();
    for (let now = 0; now <= 15 * 60_000; now += 1_000) {
      state = tickDirector(state, { now, matchups: hotFirst, signals: [], config });
      const view = toDirectorState(state, hotFirst, now);
      if (view.view === 'spotlight' && view.matchupId !== null) aired.add(view.matchupId);
    }
    expect([...aired].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('gives close matchups (win chance 40-60 %) more airtime than lopsided ones (80/20) with the same game situation', () => {
    // closeness = 1 - |2p - 1|: 50/50 → 1, 60/40 → 0.8, 80/20 → 0.4.
    const mixed = [matchup(1, { closeness: 1, tension: 5 }), matchup(2, { closeness: 0.8, tension: 5 }), matchup(3, { closeness: 0.4, tension: 5 }), matchup(4, { closeness: 0.4, tension: 5 })];
    let state = createDirector(0);
    const airtime: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (let now = 0; now <= 30 * 60_000; now += 1_000) {
      state = tickDirector(state, { now, matchups: mixed, signals: [], config });
      const view = toDirectorState(state, mixed, now);
      if (view.view === 'spotlight' && view.matchupId !== null) airtime[view.matchupId] += 1;
    }
    const close = (airtime[1] + airtime[2]) / 2;
    const lopsided = (airtime[3] + airtime[4]) / 2;
    expect(lopsided).toBeGreaterThan(0);
    expect(close).toBeGreaterThanOrEqual(lopsided * 1.5);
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
    const gapConfig = { ...config, conferenceMaxGapMs: 60_000 };
    let state = tickDirector(createDirector(0), { now: 0, matchups: five(), signals: [], config: gapConfig });
    const firstSpot = toDirectorState(state, five(), 0).matchupId;
    state = tickDirector(state, { now: 61_000, matchups: five(), signals: [], config: gapConfig });
    const during = toDirectorState(state, five(), 61_000);
    expect(during.view).toBe('conference');
    expect(during.matchupId).not.toBe(firstSpot);
    expect(during.upNext[0]).toBe(during.matchupId);
    state = tickDirector(state, { now: 77_000, matchups: five(), signals: [signal(5, 77_000, 15)], config: gapConfig });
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


describe('smart director (game situation)', () => {
  const run = (state: ReturnType<typeof createDirector>, from: number, to: number, matchups: DirectorMatchup[], stale = false) => {
    let current = state;
    for (let now = from; now <= to; now += 1_000) current = tickDirector(current, { now, matchups, signals: [], config, stale });
    return current;
  };

  it('several matchups equally hot → conference; it stays while they are equal, then one clearly leading gets the spotlight', () => {
    const equal = [matchup(1, { tension: 50 }), matchup(2, { tension: 48 }), matchup(3, { tension: 46 }), matchup(4, { tension: 5 })];
    let state = run(createDirector(0), 0, 26_000, equal);
    expect(toDirectorState(state, equal, 26_000).view).toBe('conference');
    state = run(state, 27_000, 50_000, equal);
    expect(toDirectorState(state, equal, 50_000).view).toBe('conference');
    const oneLeads = [matchup(1, { tension: 20 }), matchup(2, { tension: 90 }), matchup(3, { tension: 20 }), matchup(4, { tension: 5 })];
    state = run(state, 51_000, 52_000, oneLeads);
    expect(toDirectorState(state, oneLeads, 52_000)).toMatchObject({ view: 'spotlight', matchupId: 2 });
  });

  it('quiet equal matchups keep rotating spotlights instead of freezing in the conference', () => {
    const state = run(createDirector(0), 0, 26_000, five());
    expect(toDirectorState(state, five(), 26_000).view).toBe('spotlight');
  });

  it('halftime everywhere → conference, after 2 minutes the ticker; when play resumes → spotlight', () => {
    const halftime = five().map((m) => ({ ...m, halftime: true, canScore: false }));
    let state = run(createDirector(0), 0, 1_000, halftime);
    expect(toDirectorState(state, halftime, 1_000).view).toBe('conference');
    state = run(state, 2_000, 122_000, halftime);
    expect(toDirectorState(state, halftime, 122_000).view).toBe('ticker');
    const resumed = five().map((m) => (m.matchupId === 3 ? { ...m, tension: 40 } : m));
    state = run(state, 123_000, 123_000, resumed);
    expect(toDirectorState(state, resumed, 123_000)).toMatchObject({ view: 'spotlight', matchupId: 3 });
  });

  it('between game windows (nobody live) → conference', () => {
    const nobodyLive = five().map((m) => ({ ...m, livePlayers: 0, canScore: false }));
    const state = run(createDirector(0), 0, 1_000, nobodyLive);
    expect(toDirectorState(state, nobodyLive, 1_000).view).toBe('conference');
  });

  it('short breaks everywhere (timeouts, after scores): no switching back and forth before maxDwell', () => {
    const paused = five().map((m) => ({ ...m, canScore: false, tension: 0 }));
    let state = run(createDirector(0), 0, 0, five().map((m) => (m.matchupId === 2 ? { ...m, tension: 40 } : m)));
    expect(toDirectorState(state, paused, 0).matchupId).toBe(2);
    state = run(state, 1_000, 55_000, paused);
    expect(toDirectorState(state, paused, 55_000)).toMatchObject({ view: 'spotlight', matchupId: 2 });
  });

  it('1st & Goal elsewhere cuts in before the touchdown, once per drive', () => {
    const goalLine = (id: number) => five().map((m) => (m.matchupId === id ? { ...m, imminent: { key: `game:${id}`, label: '1st & Goal Kelce' } } : m));
    let state = run(createDirector(0), 0, 0, five());
    expect(toDirectorState(state, five(), 0).matchupId).toBe(1);
    state = run(state, 5_000, 5_000, goalLine(4));
    expect(toDirectorState(state, goalLine(4), 5_000)).toMatchObject({ matchupId: 4 });
    expect(toDirectorState(state, goalLine(4), 5_000).reasonByMatchup[4]).toBe('1st & Goal Kelce · gerade eben');
    expect(state.imminentFired['game:4']).toBe(5_000);
    const signalsBefore = state.signals.length;
    state = run(state, 6_000, 10_000, goalLine(4));
    expect(state.signals.length).toBe(signalsBefore);
  });

  it('does not leave a matchup in the middle of a goal-line scene at maxDwell', () => {
    const scene = five().map((m) => (m.matchupId === 1 ? { ...m, tension: 10, imminent: { key: 'g', label: '1st & Goal Kelce' } } : { ...m, tension: 8 }));
    const state = run(createDirector(0), 0, 70_000, scene);
    expect(toDirectorState(state, scene, 70_000)).toMatchObject({ view: 'spotlight', matchupId: 1 });
  });

  it('stays ~15 s after a big moment on screen, even past maxDwell', () => {
    const quiet = five().map((m) => ({ ...m, livePlayers: 1 }));
    let state = run(createDirector(0), 0, 0, quiet);
    const onAir = toDirectorState(state, quiet, 0).matchupId as number;
    // Big moment kurz vor Ablauf der Höchstdauer: weiterer Wechsel erst nach 15 s.
    state = { ...state, viewSince: 0 };
    state = tickDirector(state, { now: 59_000, matchups: quiet, signals: [signal(onAir, 59_000)], config });
    state = run(state, 60_000, 73_000, quiet);
    expect(toDirectorState(state, quiet, 73_000).matchupId).toBe(onAir);
    state = run(state, 74_000, 75_000, quiet);
    expect(toDirectorState(state, quiet, 75_000).matchupId).not.toBe(onAir);
  });

  it('no ping-pong: does not return to the matchup it just left within 45 s (unless a cut-in)', () => {
    const oneHot = five().map((m) => (m.matchupId === 1 ? { ...m, tension: 50 } : m));
    let state = run(createDirector(0), 0, 10_000, oneHot);
    expect(toDirectorState(state, oneHot, 10_000).matchupId).toBe(1);
    state = tickDirector(state, { now: 11_000, matchups: oneHot, signals: [signal(2, 11_000)], config });
    expect(toDirectorState(state, oneHot, 11_000).matchupId).toBe(2);
    state = run(state, 12_000, 50_000, oneHot);
    expect(toDirectorState(state, oneHot, 50_000).matchupId).not.toBe(1);
    state = run(state, 51_000, 90_000, oneHot);
    expect(toDirectorState(state, oneHot, 90_000).matchupId).toBe(1);
  });

  it('stale data freezes switching', () => {
    let state = run(createDirector(0), 0, 0, five());
    const onAir = toDirectorState(state, five(), 0).matchupId;
    state = run(state, 1_000, 200_000, five(), true);
    expect(toDirectorState(state, five(), 200_000)).toMatchObject({ view: 'spotlight', matchupId: onAir });
  });

  it('reason: a fresh event first, then the game-situation driver, then closeness', () => {
    const matchups = [matchup(1, { driver: 'Crunchtime · Q4 1:48' }), matchup(2, { driver: 'Red Zone Kelce' })];
    let state = tickDirector(createDirector(0), { now: 0, matchups, signals: [signal(1, 0)], config });
    expect(toDirectorState(state, matchups, 0).reasonByMatchup).toMatchObject({ 1: 'Touchdown Kelce · gerade eben', 2: 'Red Zone Kelce' });
    state = tickDirector(state, { now: 100_000, matchups, signals: [], config });
    expect(toDirectorState(state, matchups, 100_000).reasonByMatchup[1]).toBe('Crunchtime · Q4 1:48');
  });
});

describe('why auto picks this view (small top-bar line)', () => {
  const tick = (state: ReturnType<typeof createDirector>, now: number, matchups: DirectorMatchup[]) => tickDirector(state, { now, matchups, signals: [], config });

  it('spotlight: the reason of the matchup on air', () => {
    const matchups = [matchup(1, { tension: 50, driver: 'Red Zone Kelce' }), matchup(2)];
    expect(toDirectorState(tick(createDirector(0), 0, matchups), matchups, 0).viewReason).toBe('Red Zone Kelce');
  });

  it('conference: why - equal, halftime, nobody live, overview', () => {
    const equal = [matchup(1, { tension: 50 }), matchup(2, { tension: 48 }), matchup(3, { tension: 46 })];
    let state = createDirector(0);
    for (let now = 0; now <= 26_000; now += 1_000) state = tick(state, now, equal);
    expect(toDirectorState(state, equal, 26_000).viewReason).toBe('Mehrere gleich spannend');

    const halftime = equal.map((m) => ({ ...m, halftime: true, canScore: false, tension: 0 }));
    expect(toDirectorState(tick(createDirector(0), 0, halftime), halftime, 0).viewReason).toBe('Halbzeit');
    const nobody = equal.map((m) => ({ ...m, livePlayers: 0, canScore: false, tension: 0 }));
    expect(toDirectorState(tick(createDirector(0), 0, nobody), nobody, 0).viewReason).toBe('Gerade kein Spiel live');

    let overview = createDirector(0);
    const conferenceReasons = new Set<string | null>();
    for (let now = 0; now <= 240_000; now += 1_000) {
      overview = tick(overview, now, five());
      const shown = toDirectorState(overview, five(), now);
      if (shown.view === 'conference') conferenceReasons.add(shown.viewReason);
    }
    expect([...conferenceReasons]).toEqual(['Überblick']);
  });

  it('manual modes have no reason line', () => {
    const state = applyCommand(tick(createDirector(0), 0, five()), { type: 'setMode', mode: 'spotlight' }, 0, five(), config);
    expect(toDirectorState(state, five(), 0).viewReason).toBeNull();
  });
});

describe('inactive matchups stay out of the spotlight (owner 2026-11-28)', () => {
  const run = (state: ReturnType<typeof createDirector>, from: number, to: number, matchups: DirectorMatchup[], signals: DirectorSignal[] = []) => {
    let current = state;
    for (let now = from; now <= to; now += 1_000) current = tickDirector(current, { now, matchups, signals: now === from ? signals : [], config });
    return current;
  };
  const inactive = (ids: number[]) => five().map((m) => (ids.includes(m.matchupId) ? { ...m, canScore: false } : m));

  it('never puts a matchup on air while nobody there can score, even after a long wait', () => {
    const matchups = inactive([3]);
    let state = createDirector(0);
    const aired = new Set<number>();
    for (let now = 0; now <= 15 * 60_000; now += 1_000) {
      state = tickDirector(state, { now, matchups, signals: [], config });
      const shown = toDirectorState(state, matchups, now);
      if (shown.view === 'spotlight' && shown.matchupId !== null) aired.add(shown.matchupId);
    }
    expect([...aired].sort()).toEqual([1, 2, 4, 5]);
  });

  it('a fresh big moment there still cuts in (touchdown just scored, game now paused)', () => {
    const matchups = inactive([3]);
    let state = run(createDirector(0), 0, 0, matchups);
    state = run(state, 5_000, 5_000, matchups, [signal(3, 5_000)]);
    expect(toDirectorState(state, matchups, 5_000).matchupId).toBe(3);
    state = run(state, 6_000, 19_000, matchups);
    expect(toDirectorState(state, matchups, 19_000).matchupId).toBe(3);
  });

  it('when the spotlight matchup goes inactive (drive over), it leaves after minDwell, not instantly', () => {
    let state = run(createDirector(0), 0, 0, five());
    const onAir = toDirectorState(state, five(), 0).matchupId as number;
    const nowInactive = inactive([onAir]);
    state = run(state, 1_000, 10_000, nowInactive);
    expect(toDirectorState(state, nowInactive, 10_000).matchupId).toBe(onAir);
    state = run(state, 11_000, 26_000, nowInactive);
    expect(toDirectorState(state, nowInactive, 26_000).matchupId).not.toBe(onAir);
  });

  it('a pinned inactive matchup stays', () => {
    let state = run(createDirector(0), 0, 0, inactive([4]));
    state = applyCommand(state, { type: 'focus', matchupId: 4 }, 1_000, inactive([4]), config);
    state = run(state, 1_000, 100_000, inactive([4]));
    expect(toDirectorState(state, inactive([4]), 100_000).matchupId).toBe(4);
  });
});

describe('inactive list for the Konferenz (owner 2026-11-28)', () => {
  it('lists open live matchups where nobody can score, except right after a big moment', () => {
    const matchups = five().map((m) => (m.matchupId === 2 || m.matchupId === 4 ? { ...m, canScore: false } : m.matchupId === 5 ? { ...m, finished: true } : m));
    let state = tickDirector(createDirector(0), { now: 0, matchups, signals: [], config });
    expect(toDirectorState(state, matchups, 0).inactive).toEqual([2, 4]);
    state = tickDirector(state, { now: 1_000, matchups, signals: [signal(4, 1_000)], config });
    expect(toDirectorState(state, matchups, 1_000).inactive).toEqual([2]);
  });

  it('when nobody anywhere can score, nobody is marked (nothing to make room for)', () => {
    const matchups = five().map((m) => ({ ...m, canScore: false }));
    expect(toDirectorState(tickDirector(createDirector(0), { now: 0, matchups, signals: [], config }), matchups, 0).inactive).toEqual([]);
  });
});
