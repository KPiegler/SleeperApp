import { describe, expect, it } from 'vitest';
import type { ShowMatchup, ShowSide } from './model';
import {
  advanceRotation,
  dwellSeconds,
  jumpToMatchup,
  rotationCandidates,
  slotDwellSeconds,
  spotlightWeight,
  STANDINGS_DWELL_SEC,
  type RotationState,
} from './rotation';

function side(rosterId: number): ShowSide {
  return {
    rosterId,
    teamName: `Team ${rosterId}`,
    ownerName: `Owner ${rosterId}`,
    avatarUrl: null,
    ownerPhotoUrl: null,
    points: 0,
    projected: 0,
    winProbability: 0.5,
    playersLeft: { pre: 0, live: 0, done: 0 },
    starters: [],
    record: '0-0',
    liveSeed: null,
  };
}

function matchup(matchupId: number, partial: Partial<ShowMatchup> = {}): ShowMatchup {
  return {
    matchupId,
    sides: [side(matchupId * 2 - 1), side(matchupId * 2)],
    closeness: 0.5,
    livePlayers: 2,
    finished: false,
    leverage: null,
    ...partial,
  };
}

const params = { minSec: 12, maxSec: 40 };

describe('spotlightWeight / dwellSeconds', () => {
  it('gibt engen Matchups mit viel Live-Action die Maximaldauer', () => {
    expect(spotlightWeight(matchup(1, { closeness: 1, livePlayers: 8 }))).toBe(1);
    expect(dwellSeconds(matchup(1, { closeness: 1, livePlayers: 8 }), params)).toBe(40);
  });

  it('gibt Blowouts ohne Live-Spieler die Mindestdauer', () => {
    expect(dwellSeconds(matchup(1, { closeness: 0, livePlayers: 0 }), params)).toBe(12);
  });

  it('gewichtet Spannung stärker als reine Live-Action', () => {
    const close = matchup(1, { closeness: 1, livePlayers: 0 });
    const busy = matchup(2, { closeness: 0, livePlayers: 6 });
    expect(dwellSeconds(close, params)).toBeGreaterThan(dwellSeconds(busy, params));
  });

  it('wertet die Spannung eines noch nicht begonnenen Matchups ab (Münzwurf vor Kickoff)', () => {
    const notStarted = matchup(1, { closeness: 1, livePlayers: 0 });
    notStarted.sides.forEach((candidate) => {
      if (candidate) candidate.playersLeft = { pre: 10, live: 0, done: 0 };
    });
    const tightLive = matchup(2, { closeness: 0.7, livePlayers: 0 });
    tightLive.sides.forEach((candidate) => {
      if (candidate) candidate.playersLeft = { pre: 2, live: 4, done: 4 };
    });
    expect(spotlightWeight(tightLive)).toBeGreaterThan(spotlightWeight(notStarted));
  });

  it('behandelt beendete Matchups und Spielfrei mit Gewicht 0', () => {
    expect(spotlightWeight(matchup(1, { finished: true, closeness: 1, livePlayers: 5 }))).toBe(0);
    expect(spotlightWeight(matchup(2, { sides: [side(3), null], closeness: 1 }))).toBe(0);
  });

  it('verträgt vertauschte Min/Max-Parameter', () => {
    expect(dwellSeconds(matchup(1, { closeness: 1, livePlayers: 6 }), { minSec: 40, maxSec: 12 })).toBe(40);
  });
});

describe('rotationCandidates', () => {
  it('überspringt beendete Matchups, solange andere laufen', () => {
    const candidates = rotationCandidates([matchup(1, { finished: true }), matchup(2), matchup(3)]);
    expect(candidates.map((candidate) => candidate.matchupId)).toEqual([2, 3]);
  });

  it('zeigt am Ende des Tages wieder alle Matchups', () => {
    const all = [matchup(1, { finished: true }), matchup(2, { finished: true })];
    expect(rotationCandidates(all)).toHaveLength(2);
  });
});

describe('advanceRotation', () => {
  const empty: RotationState = { slot: null, matchupsSinceStandings: 0 };

  it('startet beim spannendsten Matchup', () => {
    const matchups = [matchup(1, { closeness: 0.2 }), matchup(2, { closeness: 0.95, livePlayers: 5 }), matchup(3)];
    expect(advanceRotation(empty, matchups, { standingsEvery: null }).slot).toEqual({ kind: 'matchup', matchupId: 2 });
  });

  it('geht reihum weiter und springt am Ende zurück an den Anfang', () => {
    const matchups = [matchup(1), matchup(2), matchup(3)];
    let state: RotationState = { slot: { kind: 'matchup', matchupId: 2 }, matchupsSinceStandings: 1, lastMatchupId: 2 };
    state = advanceRotation(state, matchups, { standingsEvery: null });
    expect(state.slot).toEqual({ kind: 'matchup', matchupId: 3 });
    state = advanceRotation(state, matchups, { standingsEvery: null });
    expect(state.slot).toEqual({ kind: 'matchup', matchupId: 1 });
  });

  it('überspringt ein inzwischen beendetes Matchup', () => {
    const matchups = [matchup(1), matchup(2, { finished: true }), matchup(3)];
    const state = advanceRotation({ slot: { kind: 'matchup', matchupId: 1 }, matchupsSinceStandings: 1 }, matchups, {
      standingsEvery: null,
    });
    expect(state.slot).toEqual({ kind: 'matchup', matchupId: 3 });
  });

  it('schiebt alle n Matchups die Playoff-Tabelle ein und macht danach reihum weiter', () => {
    const matchups = [matchup(1), matchup(2), matchup(3)];
    let state: RotationState = { slot: { kind: 'matchup', matchupId: 1 }, matchupsSinceStandings: 1, lastMatchupId: 1 };
    state = advanceRotation(state, matchups, { standingsEvery: 2 });
    expect(state.slot).toEqual({ kind: 'matchup', matchupId: 2 });
    state = advanceRotation(state, matchups, { standingsEvery: 2 });
    expect(state.slot).toEqual({ kind: 'standings' });
    state = advanceRotation(state, matchups, { standingsEvery: 2 });
    expect(state.slot).toEqual({ kind: 'matchup', matchupId: 3 });
  });

  it('springt bei einem Insert direkt zum Matchup und rotiert von dort weiter', () => {
    const matchups = [matchup(1), matchup(2), matchup(3)];
    const jumped = jumpToMatchup({ slot: { kind: 'matchup', matchupId: 1 }, matchupsSinceStandings: 1 }, 3);
    expect(jumped.slot).toEqual({ kind: 'matchup', matchupId: 3 });
    expect(advanceRotation(jumped, matchups, { standingsEvery: null }).slot).toEqual({ kind: 'matchup', matchupId: 1 });
  });
});

describe('slotDwellSeconds', () => {
  it('nutzt für die Tabelle eine feste Dauer, mindestens minSec', () => {
    expect(slotDwellSeconds({ kind: 'standings' }, [], params)).toBe(STANDINGS_DWELL_SEC);
    expect(slotDwellSeconds({ kind: 'standings' }, [], { minSec: 20, maxSec: 40 })).toBe(20);
  });

  it('fällt bei unbekanntem Matchup auf minSec zurück', () => {
    expect(slotDwellSeconds({ kind: 'matchup', matchupId: 99 }, [matchup(1)], params)).toBe(12);
  });
});
