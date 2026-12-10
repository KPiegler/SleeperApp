import { describe, expect, it } from 'vitest';
import type { LiveEvent, LiveEventOf } from '../../events/types';
import { buildMockPlayers, createMockShowModel } from '../mockModel';
import type { OwnerMedia } from '../model';
import type { InsertContext } from './insertContent';
import { describeScene, isSceneEvent, parseRun } from './sceneContent';

function context(): InsertContext {
  return { model: createMockShowModel(), players: buildMockPlayers(), ownerMedia: new Map<number, OwnerMedia>(), ownerWalkup: false };
}

function mockEvent<T extends LiveEvent['type']>(type: T, id?: string): LiveEventOf<T> {
  const event = createMockShowModel().recentEvents.find((candidate) => candidate.type === type && (id == null || candidate.id === id));
  if (!event) throw new Error(`Kein Mock-Event ${type}`);
  return event as LiveEventOf<T>;
}

describe('parseRun', () => {
  it('reads start and end yard from the offense view ("to BUF 9 for 69 yards" for ATL)', () => {
    expect(parseRun('B.Robinson up the middle to BUF 9 for 69 yards (T.Bernard).', 'ATL')).toEqual({ fromYard: 22, toYard: 91, yards: 69 });
  });

  it('handles own-half ends, midfield and touchdowns without a spot', () => {
    expect(parseRun('J.Cook right end to BUF 41 for 21 yards.', 'BUF')).toEqual({ fromYard: 20, toYard: 41, yards: 21 });
    expect(parseRun('S.Barkley left tackle to 50 for 25 yards.', 'PHI')).toEqual({ fromYard: 25, toYard: 50, yards: 25 });
    expect(parseRun('J.Gibbs 33 Yd Rush for 33 yards, TOUCHDOWN.', 'DET')).toEqual({ fromYard: 67, toYard: 100, yards: 33 });
  });

  it('maps ESPN abbreviations (WSH) to Sleeper and refuses what it cannot place', () => {
    expect(parseRun('J.Daniels scrambles to WSH 30 for 20 yards.', 'WAS')).toEqual({ fromYard: 10, toYard: 30, yards: 20 });
    expect(parseRun('L.Jackson pass deep right intended for Z.Flowers INTERCEPTED.', 'BAL')).toBeNull();
    expect(parseRun('No yards in here', 'KC')).toBeNull();
  });
});

describe('describeScene', () => {
  it('only takes the five scene alerts', () => {
    expect(isSceneEvent(mockEvent('winProbSwing'))).toBe(true);
    expect(isSceneEvent(mockEvent('touchdown'))).toBe(false);
  });

  it('themes a swing in the gainer and keeps the real before/after values', () => {
    const scene = describeScene(mockEvent('winProbSwing'), context());
    expect(scene).toMatchObject({ kind: 'swing', gainer: { rosterId: 1 }, other: { rosterId: 2 }, from: 0.29, to: 0.62 });
  });

  it('starts a lead change at the stand before the flip and names the cause from the same matchup', () => {
    const event = { ...mockEvent('leadChange'), previousScores: [96.4, 98.1] as [number, number], scores: [104.2, 98.1] as [number, number] };
    const scene = describeScene(event, context());
    expect(scene).toMatchObject({ kind: 'lead', leader: { rosterId: 1 }, trailer: { rosterId: 2 }, from: [96.4, 98.1], to: [104.2, 98.1] });
    expect(scene.kind === 'lead' && scene.cause).toMatchObject({ label: 'Touchdown', points: 8.2, person: { name: 'Travis Kelce' } });
  });

  it('shows a decided matchup with the trailer best case short of the leader', () => {
    const scene = describeScene(mockEvent('matchupDecided'), context());
    if (scene.kind !== 'decided') throw new Error(scene.kind);
    expect(scene.leader.rosterId).toBe(7);
    expect(scene.best).toBeCloseTo(scene.trailer.points + 21);
    expect(scene.best).toBeLessThan(scene.leader.points);
  });

  it('Review: Kicker nennt den Grund des gezeigten Teams; ein „rein“ überschreibt kein „sicher“', () => {
    const model = createMockShowModel();
    const base = mockEvent('playoffRace', 'playoff-in-4');
    const out = { ...base, id: 'lock:7:out', change: 'eliminated', rosterIds: [7], reason: 'Niederlage gegen Team X' } as LiveEventOf<'playoffRace'>;
    const clinched = { ...base, id: 'lock:5:playoffs', change: 'clinched', goal: 'playoffs', rosterIds: [5], reason: 'Sieg gegen Team Y' } as LiveEventOf<'playoffRace'>;
    const lateIn = { ...base, id: 'race:5:in', change: 'in', rosterIds: [5] } as LiveEventOf<'playoffRace'>;
    const scene = describeScene(clinched, { ...context(), model }, [out, clinched, lateIn]);
    if (scene.kind !== 'playoff') throw new Error(scene.kind);
    expect(scene.movers.find((mover) => mover.team.rosterId === 5)?.label).toBe('sicher');
    expect(scene.kicker).toContain(scene.team.rosterId === 5 ? 'Sieg gegen Team Y' : 'Niederlage gegen Team X');
    expect(scene.kicker.startsWith(scene.team.teamName)).toBe(true);
  });

  it('builds the playoff window around the cut line with the team moving from its old seed', () => {
    const event = mockEvent('playoffRace', 'playoff-in-4');
    const scene = describeScene(event, context());
    if (scene.kind !== 'playoff') throw new Error(scene.kind);
    const hero = scene.movers.find((mover) => mover.team.rosterId === event.rosterIds[0]);
    expect(hero).toMatchObject({ seedTo: 6, direction: 'up' });
    expect(scene.rows.map((row) => row.seedAfter)).toEqual(expect.arrayContaining([6]));
    expect(scene.rows.length).toBeGreaterThanOrEqual(5);
    expect(scene.rows.length).toBeLessThanOrEqual(8);
    expect(scene.cutAfterSeed).toBe(6);
  });

  it('one table for all seat changes of a moment: every mover, rows from the old to the new order', () => {
    const model = createMockShowModel();
    const order = [...model.standings].sort((first, second) => first.seed - second.seed).map((row) => row.rosterId);
    // Plätze 6 und 7 tauschen: einer rein, einer raus.
    const previousOrder = [...order];
    [previousOrder[5], previousOrder[6]] = [previousOrder[6], previousOrder[5]];
    const reorder = { ...mockEvent('playoffRace', 'playoff-in-4'), id: 'table:1', change: 'reorder', previousOrder, nextOrder: order, rosterIds: [order[5]] } as LiveEventOf<'playoffRace'>;
    const scene = describeScene(reorder, { ...context(), model }, [reorder]);
    if (scene.kind !== 'playoff') throw new Error(scene.kind);
    expect(scene.word).toBe('Neue Playoff-Plätze');
    expect(scene.movers.map((mover) => [mover.team.rosterId, mover.direction, mover.label])).toEqual([
      [order[5], 'up', 'rein'],
      [order[6], 'down', 'raus'],
    ]);
    const climber = scene.rows.find((row) => row.rosterId === order[5]);
    expect(climber).toMatchObject({ seedBefore: 7, seedAfter: 6 });
  });

  it('gives a big play its player, fantasy team and run when the text places it', () => {
    const scene = describeScene(mockEvent('bigPlay', 'bigplay-ajbrown-41'), context());
    expect(scene).toMatchObject({ kind: 'bigPlay', team: { rosterId: 3 }, person: { playerId: '4047646' }, points: 6.1, run: { yards: 41 } });
    const interception = describeScene(mockEvent('bigPlay', 'int-jackson'), context());
    expect(interception).toMatchObject({ kind: 'bigPlay', run: null });
  });
});
