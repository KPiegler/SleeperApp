import { describe, expect, it } from 'vitest';
import { createEngineState, detectPlayEvents, detectSnapshotEvents } from './detectors';
import type { DetectorContext } from './detectors';
import type { LiveSnapshot, SnapshotSide } from './snapshot';
import type { BigPlay } from '../../lib/bigPlays';
import { week14, week14Pairings } from '../playoffs/week14.fixture';

function side(partial: Partial<SnapshotSide> & { rosterId: number; points: number }): SnapshotSide {
  return {
    starters: [],
    bench: [],
    playerPoints: {},
    projectedMean: partial.points,
    projectedVariance: 0,
    winProbability: 0.5,
    finished: false,
    started: true,
    ...partial,
  };
}

function snapshot(at: number, a: Partial<SnapshotSide> & { points: number }, b: Partial<SnapshotSide> & { points: number }, status: LiveSnapshot['playerStatus'] = {}): LiveSnapshot {
  return {
    at,
    matchups: [{ matchupId: 1, sides: [side({ rosterId: 1, ...a }), side({ rosterId: 2, ...b })] }],
    playerStatus: status,
  };
}

const defaults: Record<string, Record<string, unknown>> = {
  leadChange: { minMargin: 0.5 },
  winProbSwing: { minSwingPct: 25 },
  playerMilestone: { thresholds: [20, 30, 40] },
  teamMilestone: { thresholds: [100, 120, 150] },
  benchShame: { minDiff: 8 },
  bigPlay: { minYards: 20 },
};

function context(overrides: Partial<DetectorContext> = {}, disabled: string[] = []): DetectorContext {
  return {
    settings: {
      isEnabled: (id) => !disabled.includes(id),
      getParam: <T,>(id: string, key: string) => defaults[id]?.[key] as T,
    },
    teamName: (rosterId) => `Team ${rosterId}`,
    playerName: (id) => `Player ${id}`,
    playerTeam: () => 'KC',
    playerPosition: (id) => (id.startsWith('wr') ? 'WR' : 'RB'),
    rosterOfPlayer: (id) => (id.endsWith('a') ? 1 : 2),
    matchupOfRoster: () => 1,
    seasonRecords: { teamHigh: null, playerHigh: null },
    formerOwners: new Map(),
    baseStandings: [],
    playoffTeams: 6,
    isFinalRegularWeek: false,
    now: () => 0,
    ...overrides,
  };
}

describe('lead change', () => {
  it('fires when the leader flips, with an increasing flip count', () => {
    const state = createEngineState();
    const ctx = context();
    expect(detectSnapshotEvents(null, snapshot(0, { points: 10 }, { points: 5 }), ctx, state)).toEqual([]);
    const leadChanges = (events: ReturnType<typeof detectSnapshotEvents>) => events.filter((e) => e.type === 'leadChange');
    const first = leadChanges(detectSnapshotEvents(snapshot(0, { points: 10 }, { points: 5 }), snapshot(1, { points: 10 }, { points: 12 }), ctx, state));
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ type: 'leadChange', rosterIds: [2, 1], flipCount: 1 });
    // Vorher-Stand (Führender zuerst), damit das Insert das Überholen vom echten Stand aus zeigt.
    expect(first[0]).toMatchObject({ scores: [12, 10], previousScores: [5, 10] });
    const second = leadChanges(detectSnapshotEvents(snapshot(1, { points: 10 }, { points: 12 }), snapshot(2, { points: 15 }, { points: 12 }), ctx, state));
    expect(second[0]).toMatchObject({ type: 'leadChange', rosterIds: [1, 2], flipCount: 2 });
  });

  it('ignores margins below the threshold and the 0:0 start', () => {
    const state = createEngineState();
    const ctx = context();
    expect(detectSnapshotEvents(snapshot(0, { points: 0 }, { points: 0 }), snapshot(1, { points: 0 }, { points: 6 }), ctx, state)).toEqual([]);
    expect(detectSnapshotEvents(snapshot(1, { points: 10 }, { points: 9 }), snapshot(2, { points: 10 }, { points: 10.2 }), ctx, state)).toEqual([]);
  });

  it('respects the feature switch', () => {
    const events = detectSnapshotEvents(
      snapshot(0, { points: 10 }, { points: 5 }),
      snapshot(1, { points: 10 }, { points: 12 }),
      context({}, ['leadChange']),
      createEngineState(),
    );
    expect(events.filter((e) => e.type === 'leadChange')).toEqual([]);
  });
});

describe('milestones', () => {
  it('fires each player milestone exactly once, even if crossed again after a correction', () => {
    const state = createEngineState();
    const ctx = context();
    const prev = snapshot(0, { points: 19, starters: ['p1a'], playerPoints: { p1a: 19 } }, { points: 0 });
    const next = snapshot(1, { points: 31, starters: ['p1a'], playerPoints: { p1a: 31 } }, { points: 0 });
    const events = detectSnapshotEvents(prev, next, ctx, state).filter((e) => e.type === 'playerMilestone');
    expect(events.map((e) => e.type === 'playerMilestone' && e.threshold)).toEqual([30]);
    const again = detectSnapshotEvents(prev, next, ctx, state).filter((e) => e.type === 'playerMilestone');
    expect(again).toEqual([]);
  });

  it('fires team milestones when a team crosses a mark', () => {
    const events = detectSnapshotEvents(snapshot(0, { points: 98 }, { points: 0 }), snapshot(1, { points: 101 }, { points: 0 }), context(), createEngineState());
    expect(events.find((e) => e.type === 'teamMilestone')).toMatchObject({ threshold: 100, rosterIds: [1] });
  });
});

describe('matchup final and decided', () => {
  it('announces the final once when every starter of both sides is done', () => {
    const state = createEngineState();
    const ctx = context();
    const prev = snapshot(0, { points: 120, starters: ['x1a'], playerPoints: { x1a: 30 } }, { points: 100 });
    const next = snapshot(1, { points: 124, finished: true, starters: ['x1a'], playerPoints: { x1a: 34 } }, { points: 100, finished: true });
    const final = detectSnapshotEvents(prev, next, ctx, state).find((e) => e.type === 'matchupFinal');
    expect(final).toMatchObject({ rosterIds: [1, 2], margin: 24, mvpPlayerId: 'x1a' });
    expect(detectSnapshotEvents(next, next, ctx, state).find((e) => e.type === 'matchupFinal')).toBeUndefined();
  });

  it('flags a matchup as decided when the trailer cannot realistically catch up', () => {
    const prev = snapshot(0, { points: 110 }, { points: 80, projectedMean: 95, projectedVariance: 16 });
    const next = snapshot(1, { points: 130 }, { points: 82, projectedMean: 92, projectedVariance: 16 });
    const decided = detectSnapshotEvents(prev, next, context(), createEngineState()).find((e) => e.type === 'matchupDecided');
    expect(decided).toMatchObject({ rosterIds: [1, 2] });
  });
});

describe('win probability swing', () => {
  it('fires on a large swing within the window, told from the gaining side, and not again immediately', () => {
    const state = createEngineState();
    const ctx = context();
    const s0 = snapshot(0, { points: 50, winProbability: 0.8 }, { points: 40, winProbability: 0.2 });
    const s1 = snapshot(60_000, { points: 50, winProbability: 0.5 }, { points: 49, winProbability: 0.5 });
    const s2 = snapshot(120_000, { points: 50, winProbability: 0.4 }, { points: 52, winProbability: 0.6 });
    detectSnapshotEvents(null, s0, ctx, state);
    const swing = detectSnapshotEvents(s0, s1, ctx, state).find((e) => e.type === 'winProbSwing');
    expect(swing).toMatchObject({ rosterIds: [2, 1], from: 0.2, to: 0.5 });
    expect(detectSnapshotEvents(s1, s2, ctx, state).find((e) => e.type === 'winProbSwing')).toBeUndefined();
  });
});

describe('bench check', () => {
  it('fires when a bench player outscores a finished starter of the same position by the margin', () => {
    const prev = snapshot(0, { points: 50, starters: ['rb1a'], bench: ['rb2a'], playerPoints: { rb1a: 3, rb2a: 6 } }, { points: 40 }, { rb1a: 'done', rb2a: 'live' });
    const next = snapshot(1, { points: 50, starters: ['rb1a'], bench: ['rb2a'], playerPoints: { rb1a: 3, rb2a: 14 } }, { points: 40 }, { rb1a: 'done', rb2a: 'live' });
    const shame = detectSnapshotEvents(prev, next, context(), createEngineState()).find((e) => e.type === 'benchShame');
    expect(shame).toMatchObject({ playerId: 'rb2a', starterId: 'rb1a', benchPoints: 14, starterPoints: 3 });
  });
});

describe('season record', () => {
  it('fires when a team beats the season high', () => {
    const ctx = context({ seasonRecords: { teamHigh: { value: 150, rosterId: 3, week: 7 }, playerHigh: null } });
    const events = detectSnapshotEvents(snapshot(0, { points: 149 }, { points: 0 }), snapshot(1, { points: 151 }, { points: 0 }), ctx, createEngineState());
    expect(events.find((e) => e.type === 'seasonRecord')).toMatchObject({ record: 'teamHigh', value: 151, previous: 150 });
  });
});

describe('playoff race', () => {
  const base = [
    { rosterId: 1, wins: 6, losses: 6, ties: 0, pointsFor: 1300 },
    { rosterId: 2, wins: 6, losses: 6, ties: 0, pointsFor: 1310 },
  ];
  const minutes = (value: number) => value * 60_000;

  it('announces a move across the playoff line once it has held for 15 minutes', () => {
    const ctx = context({ baseStandings: base, playoffTeams: 1 });
    const state = createEngineState();
    detectSnapshotEvents(null, snapshot(0, { points: 10 }, { points: 20 }), ctx, state);
    const crossed = snapshot(minutes(1), { points: 30 }, { points: 20 });
    expect(detectSnapshotEvents(snapshot(0, { points: 10 }, { points: 20 }), crossed, ctx, state).filter((e) => e.type === 'playoffRace' && e.change !== 'reorder')).toEqual([]);
    const held = snapshot(minutes(17), { points: 32 }, { points: 20 });
    const race = detectSnapshotEvents(crossed, held, ctx, state).filter((e) => e.type === 'playoffRace' && e.change !== 'reorder');
    expect(race.map((e) => e.type === 'playoffRace' && [e.rosterIds[0], e.change])).toEqual([[1, 'in'], [2, 'out']]);
  });

  it('table reorder: one event with old and new order right away, then quiet during the cooldown', () => {
    const ctx = context({ baseStandings: base, playoffTeams: 1 });
    const state = createEngineState();
    const reorders = (prev: LiveSnapshot | null, next: LiveSnapshot) =>
      detectSnapshotEvents(prev, next, ctx, state).filter((e) => e.type === 'playoffRace' && e.change === 'reorder');
    const start = snapshot(0, { points: 10 }, { points: 20 });
    expect(reorders(null, start)).toEqual([]);
    const flipped = snapshot(minutes(1), { points: 30 }, { points: 20 });
    const [reorder] = reorders(start, flipped);
    expect(reorder).toMatchObject({ type: 'playoffRace', change: 'reorder', previousOrder: [2, 1], nextOrder: [1, 2], rosterIds: [1], seed: 1 });
    const back = snapshot(minutes(1.2), { points: 30 }, { points: 40 });
    expect(reorders(flipped, back)).toEqual([]);
  });

  it('stays quiet when teams flip back and forth across the line', () => {
    const ctx = context({ baseStandings: base, playoffTeams: 1 });
    const state = createEngineState();
    const scores: Array<[number, number]> = [[10, 20], [30, 20], [30, 40], [50, 40], [50, 60]];
    let prev: LiveSnapshot | null = null;
    const race: unknown[] = [];
    scores.forEach(([a, b], index) => {
      const next = snapshot(minutes(index * 5), { points: a }, { points: b });
      race.push(...detectSnapshotEvents(prev, next, ctx, state).filter((e) => e.type === 'playoffRace' && e.change !== 'reorder'));
      prev = next;
    });
    expect(race).toEqual([]);
  });
});

describe('final week locks (exact clinch / elimination)', () => {
  // Wochenpunkte je Team; finished = Matchup beendet.
  function week(at: number, points: Record<number, number>, finished: number[]): LiveSnapshot {
    return {
      at,
      matchups: week14Pairings.map(([first, second], index) => ({
        matchupId: index + 1,
        sides: [side({ rosterId: first, points: points[first] ?? 0, finished: finished.includes(first) }), side({ rosterId: second, points: points[second] ?? 0, finished: finished.includes(second) })],
      })),
      playerStatus: {},
    };
  }
  const ctx = context({ baseStandings: week14, playoffTeams: 6, isFinalRegularWeek: true, teamName: (rosterId) => `T${rosterId}`, matchupOfRoster: (rosterId) => week14Pairings.findIndex((pair) => pair.includes(rosterId)) + 1 });
  const locks = (events: ReturnType<typeof detectSnapshotEvents>) =>
    events.flatMap((event) => (event.type === 'playoffRace' && (event.change === 'clinched' || event.change === 'eliminated') ? [[event.rosterIds[0], event.change, event.goal ?? null, event.reason ?? null]] : []));

  it('Greifer schlägt maria hilf: Greifer sicher, Raumkommando und Halunken raus, Grund = beendetes Matchup', () => {
    const state = createEngineState();
    const running = week(0, { 3: 80, 9: 70 }, []);
    expect(locks(detectSnapshotEvents(null, running, ctx, state))).toEqual([]);
    const done = week(1, { 3: 120.5, 9: 101.2 }, [3, 9]);
    expect(locks(detectSnapshotEvents(running, done, ctx, state))).toEqual([
      [3, 'clinched', 'playoffs', 'Sieg gegen T9'],
      [4, 'eliminated', null, 'T9 verliert'],
      [5, 'eliminated', null, 'T9 verliert'],
    ]);
    // Einmal je Team und Ziel.
    expect(locks(detectSnapshotEvents(done, week(2, { 3: 120.5, 9: 101.2 }, [3, 9]), ctx, state))).toEqual([]);
  });

  it('Review: erster Snapshot mitten am Tag (Reload) zeigt keine alten Locks, nur neue danach', () => {
    const state = createEngineState();
    const done = week(1, { 3: 120.5, 9: 101.2 }, [3, 9]);
    expect(locks(detectSnapshotEvents(null, done, ctx, state))).toEqual([]);
    const more = week(2, { 3: 120.5, 9: 101.2, 5: 80, 10: 110 }, [3, 9, 5, 10]);
    const later = locks(detectSnapshotEvents(done, more, ctx, state));
    expect(later.map(([rosterId]) => rosterId)).not.toContain(3);
  });

  it('Review: nach einem Lock kein zusätzliches „rein/raus“ für dasselbe Team', () => {
    const state = createEngineState();
    // Greifer liegt zuerst hinten (Stand jetzt raus), gewinnt dann: Lock „sicher“, später kein extra „rein“.
    const running = week(0, { 3: 70, 9: 80 }, []);
    detectSnapshotEvents(null, running, ctx, state);
    detectSnapshotEvents(running, week(1, { 3: 120.5, 9: 101.2 }, [3, 9]), ctx, state);
    const hours = (value: number) => value * 3_600_000;
    let prev = week(1, { 3: 120.5, 9: 101.2 }, [3, 9]);
    const race: unknown[] = [];
    for (const at of [hours(1), hours(2)]) {
      const next = week(at, { 3: 120.5, 9: 101.2 }, [3, 9]);
      race.push(...detectSnapshotEvents(prev, next, ctx, state).filter((event) => event.type === 'playoffRace' && (event.change === 'in' || event.change === 'out') && [3, 4, 5].includes(event.rosterIds[0])));
      prev = next;
    }
    expect(race).toEqual([]);
  });

  it('schon vor dem Spieltag sicher (Falken) oder raus (31er): kein neuer Moment', () => {
    const state = createEngineState();
    const done = week(1, { 1: 130, 8: 90 }, [1, 8]);
    expect(locks(detectSnapshotEvents(week(0, {}, []), done, ctx, state))).toEqual([]);
  });

  it('Freilos sicher als eigenes Ziel', () => {
    const state = createEngineState();
    // Otters gewinnen: 9-5, nur Falken können vorne liegen → Freilos sicher.
    const done = week(1, { 2: 130, 4: 90 }, [2, 4]);
    expect(locks(detectSnapshotEvents(week(0, {}, []), done, ctx, state))).toContainEqual([2, 'clinched', 'bye', 'Sieg gegen T4']);
  });
});

function bigPlay(partial: Partial<BigPlay>): BigPlay {
  return {
    id: 'g1:1',
    eventId: 'g1',
    category: 'TD',
    text: 'T.Kelce 12 Yd pass from P.Mahomes',
    rawType: 'Passing Touchdown',
    statYardage: 12,
    matchedPlayerIds: ['kelce-a'],
    pointsByPlayerId: { 'kelce-a': 8.2 },
    ...partial,
  };
}

describe('play events', () => {
  const starters = new Set(['kelce-a', 'mahomes-b']);

  it('touchdown carries the play (kind, yards, passer, receiver) and each starter’s points', () => {
    const events = detectPlayEvents(
      [bigPlay({ matchedPlayerIds: ['mahomes-b', 'kelce-a'], pointsByPlayerId: { 'mahomes-b': 4.5, 'kelce-a': 8.2 }, roles: { passerId: 'mahomes-b', receiverId: 'kelce-a' }, startYardsToEndzone: 12 })],
      starters,
      context(),
      createEngineState(),
    );
    expect(events[0]).toMatchObject({
      play: { kind: 'pass', yards: 12, fromYardsToEndzone: 12, passerId: 'mahomes-b', receiverId: 'kelce-a' },
      pointsByPlayer: { 'mahomes-b': 4.5, 'kelce-a': 8.2 },
    });
  });

  it('creates a touchdown only for matched starters (no alert for unknown scorers)', () => {
    const ctx = context();
    expect(detectPlayEvents([bigPlay({ matchedPlayerIds: [], pointsByPlayerId: {} })], starters, ctx, createEngineState())).toEqual([]);
    const events = detectPlayEvents([bigPlay({})], starters, ctx, createEngineState());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'touchdown', playerId: 'kelce-a', rosterIds: [1], points: 8.2, style: 'takeover' });
  });

  it('picks the player with the most points as the touchdown hero', () => {
    const events = detectPlayEvents(
      [bigPlay({ matchedPlayerIds: ['mahomes-b', 'kelce-a'], pointsByPlayerId: { 'mahomes-b': 4.5, 'kelce-a': 8.2 } })],
      starters,
      context(),
      createEngineState(),
    );
    expect(events[0]).toMatchObject({ playerId: 'kelce-a' });
  });

  it('adds an ex-player story when a dropped player scores for someone else', () => {
    const ctx = context({ formerOwners: new Map([['kelce-a', { rosterId: 2, how: 'dropped' as const, week: 4 }]]) });
    const events = detectPlayEvents([bigPlay({})], starters, ctx, createEngineState());
    expect(events.map((e) => e.type)).toEqual(['touchdown', 'exPlayer']);
    expect(events[1]).toMatchObject({ formerRosterId: 2, how: 'dropped', week: 4, rosterIds: [1, 2] });
  });

  it('tells the ex-player story only once per player and day', () => {
    const ctx = context({ formerOwners: new Map([['kelce-a', { rosterId: 2, how: 'dropped' as const, week: 4 }]]) });
    const state = createEngineState();
    const first = detectPlayEvents([bigPlay({ id: 'g1:1' })], starters, ctx, state);
    const second = detectPlayEvents([bigPlay({ id: 'g1:2' })], starters, ctx, state);
    expect(first.filter((e) => e.type === 'exPlayer')).toHaveLength(1);
    expect(second.filter((e) => e.type === 'exPlayer')).toHaveLength(0);
  });

  it('skips long plays below the yard threshold and bench players', () => {
    const ctx = context();
    expect(detectPlayEvents([bigPlay({ category: 'LONG_PLAY', rawType: 'Rush', statYardage: 15 })], starters, ctx, createEngineState())).toEqual([]);
    expect(detectPlayEvents([bigPlay({ matchedPlayerIds: ['bench-a'], pointsByPlayerId: { 'bench-a': 6 } })], starters, ctx, createEngineState())).toEqual([]);
  });
});
