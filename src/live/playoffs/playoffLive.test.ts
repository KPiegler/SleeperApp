import { describe, expect, it } from 'vitest';
import { computeFinalWeekScenarios } from './playoffStakes';
import { conditionState, liveWeekFrom, rootingInterests } from './playoffLive';
import { week14, week14Pairings } from './week14.fixture';

const scenarios = computeFinalWeekScenarios(week14, week14Pairings, 6);

describe('rootingInterests', () => {
  it('Greifer gegen maria hilf: Ottakring, Raumkommando und Halunken brauchen die Greifer-Niederlage', () => {
    expect(rootingInterests(scenarios, [3, 9])).toEqual({ first: [], second: [4, 5, 10] });
  });

  it('Freilos-Duell Eselspinguine gegen Hedgehogs: Otters haben für beide Ausgänge einen Weg → niemand', () => {
    expect(rootingInterests(scenarios, [6, 7])).toEqual({ first: [], second: [] });
  });

  it('Otters gegen Raumkommando: Halunken/Ottakring brauchen die Raumkommando-, Esel/Hedgehogs die Otters-Niederlage', () => {
    expect(rootingInterests(scenarios, [2, 4])).toEqual({ first: [5, 10], second: [6, 7] });
  });
});

describe('Live-Zustand der Wege', () => {
  const pairs = week14Pairings;
  it('auf Kurs, wackelt, erfüllt, vorbei', () => {
    const live = liveWeekFrom(week14, pairs, new Map([[3, 96.4], [9, 88.1], [5, 70], [10, 80]]), new Set());
    const [greiferWin] = scenarios.get(3)!.playoffs.scenarios[0].conditions;
    expect(conditionState(greiferWin, 3, live)).toBe('onCourse');
    const [mariaWin] = scenarios.get(9)!.playoffs.scenarios[0].conditions;
    expect(conditionState(mariaWin, 9, live)).toBe('shaky');

    const done = liveWeekFrom(week14, pairs, new Map([[3, 96.4], [9, 88.1], [5, 70], [10, 80]]), new Set([3, 9]));
    expect(conditionState(greiferWin, 3, done)).toBe('met');
    expect(conditionState(mariaWin, 9, done)).toBe('failed');
  });

  it('Punkte-Bedingung vergleicht Gesamtpunkte inklusive Woche', () => {
    // Otters lagen 48,12 vor den Eselspinguinen; Esel holen diese Woche 60 mehr → nicht mehr vorne.
    const live = liveWeekFrom(week14, pairs, new Map([[2, 50], [6, 110]]), new Set());
    expect(conditionState({ kind: 'aheadInPoints', rosterId: 6, lead: 48.12 }, 2, live)).toBe('shaky');
  });

  it('Niederlage mit weniger als X: knapp verloren gilt, hoch verloren nicht', () => {
    const condition = { kind: 'result' as const, won: false, loseByLessThan: 291.76 };
    expect(conditionState(condition, 10, liveWeekFrom(week14, pairs, new Map([[10, 80], [5, 100]]), new Set()))).toBe('onCourse');
    expect(conditionState(condition, 10, liveWeekFrom(week14, pairs, new Map([[10, 80], [5, 400]]), new Set([5, 10])))).toBe('failed');
  });
});
