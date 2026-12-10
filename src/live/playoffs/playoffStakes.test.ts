import { describe, expect, it } from 'vitest';
import type { BaseStanding } from '../events/standings';
import { computeFinalWeekScenarios, computeFinalWeekStakes, playoffByeCount } from './playoffStakes';
import { week14, week14Pairings } from './week14.fixture';

/** [rosterId, wins, pointsFor]; Niederlagen spielen für die Tabelle keine Rolle. */
function table(rows: Array<[number, number, number]>): BaseStanding[] {
  return rows.map(([rosterId, wins, pointsFor]) => ({ rosterId, wins, losses: 13 - wins, ties: 0, pointsFor }));
}

describe('playoffByeCount', () => {
  it('Freilose bis zur nächsten Zweierpotenz', () => {
    expect([4, 6, 7, 8].map(playoffByeCount)).toEqual([0, 2, 1, 0]);
  });
});

describe('computeFinalWeekStakes', () => {
  // 8 Teams, 4 in die Playoffs, Punkte eng beieinander (Gleichstand bei Siegen bleibt offen).
  const base = table([
    [1, 10, 1500], [2, 9, 1480], [3, 7, 1470], [4, 7, 1460],
    [5, 7, 1450], [6, 6, 1440], [7, 5, 1430], [8, 3, 1420],
  ]);
  const pairings: Array<[number, number]> = [[1, 2], [3, 4], [5, 6], [7, 8]];
  const stakes = computeFinalWeekStakes(base, pairings, 4);
  const playoffs = (rosterId: number) => stakes.get(rosterId)?.playoffs;

  it('sicher drin, wenn selbst eine Niederlage reicht', () => {
    expect(playoffs(1)).toBe('clinched');
    expect(playoffs(2)).toBe('clinched');
  });

  it('Sieg = drin für beide im direkten Duell um den Platz', () => {
    expect(playoffs(3)).toBe('winAndIn');
    expect(playoffs(4)).toBe('winAndIn');
    expect(playoffs(5)).toBe('winAndIn');
  });

  it('braucht Hilfe, wenn ein Sieg allein nicht reicht', () => {
    expect(playoffs(6)).toBe('needsHelp');
  });

  it('raus, wenn auch ein Sieg nicht mehr reicht', () => {
    expect(playoffs(7)).toBe('eliminated');
    expect(playoffs(8)).toBe('eliminated');
  });

  it('Punkte-Gleichstand: nur im direkten Duell entschieden, sonst offen egal wie groß der Vorsprung', () => {
    // 1 und 2 spielen nicht gegeneinander: beide können 9 Siege holen, die Wochenpunkte entscheiden.
    const apart = computeFinalWeekStakes(table([[1, 8, 1600], [2, 8, 1450], [3, 1, 1000], [4, 1, 1000]]), [[1, 3], [2, 4]], 1);
    expect(apart.get(1)?.playoffs).toBe('needsHelp');
    // Im direkten Duell baut der Sieger, der vorne liegt, aus; der Sieger, der hinten liegt, braucht genug Abstand.
    const duel = computeFinalWeekStakes(table([[1, 8, 1500], [2, 8, 1450], [3, 1, 1000], [4, 1, 1000]]), [[1, 2], [3, 4]], 1);
    expect(duel.get(1)?.playoffs).toBe('winAndIn');
    expect(duel.get(2)?.playoffs).toBe('winAndIn');
  });

  it('echte Woche 14 (2026): Greifer-Sieg schlägt maria hilf im direkten Duell, Punkte-Tiebreak entschieden', () => {
    // Sleeper: Greifer „Clinches playoffs with: Win".
    const real = computeFinalWeekStakes(week14, week14Pairings, 6);
    expect(real.get(3)?.playoffs).toBe('winAndIn');
    expect(real.get(9)?.playoffs).toBe('winAndIn');
    expect(real.get(2)?.bye).toBe('winForBye');
  });

  it('echte Woche 14: Szenarien wie in der Sleeper-App (plus von Sleeper ausgelassene gültige Wege)', () => {
    const scenarios = computeFinalWeekScenarios(week14, week14Pairings, 6);
    const conditions = (rosterId: number, kind: 'playoffs' | 'bye') => scenarios.get(rosterId)?.[kind].scenarios.map((scenario) => scenario.conditions);
    const win = { kind: 'result', won: true };
    expect(conditions(2, 'bye')).toEqual([
      [win],
      [{ kind: 'loss', rosterId: 7 }, { kind: 'aheadInPoints', rosterId: 6, lead: 48.12 }],
      [{ kind: 'loss', rosterId: 6 }, { kind: 'aheadInPoints', rosterId: 7, lead: -14.22 }],
    ]);
    expect(conditions(7, 'bye')).toEqual([[win, { kind: 'loss', rosterId: 2 }, { kind: 'aheadInPoints', rosterId: 2, lead: 14.22 }]]);
    expect(conditions(6, 'bye')).toEqual([[win, { kind: 'loss', rosterId: 2 }, { kind: 'aheadInPoints', rosterId: 2, lead: -48.12 }]]);
    expect(conditions(9, 'playoffs')).toEqual([[win], [{ kind: 'loss', rosterId: 10 }]]);
    expect(conditions(3, 'playoffs')).toEqual([[win]]);
    expect(conditions(4, 'playoffs')).toEqual([
      [win, { kind: 'loss', rosterId: 3 }, { kind: 'loss', rosterId: 10 }, { kind: 'aheadInPoints', rosterId: 5, lead: 53 }, { kind: 'aheadInPoints', rosterId: 10, lead: -238.76 }],
    ]);
    expect(conditions(5, 'playoffs')).toEqual([
      [{ kind: 'result', won: true, winByMoreThan: 291.76 }, { kind: 'loss', rosterId: 4 }, { kind: 'loss', rosterId: 3 }],
      [{ kind: 'result', won: true, winByMoreThan: 291.76 }, { kind: 'loss', rosterId: 3 }, { kind: 'aheadInPoints', rosterId: 4, lead: -53 }],
    ]);
    expect(conditions(10, 'playoffs')).toEqual([
      [win],
      [{ kind: 'loss', rosterId: 4 }, { kind: 'loss', rosterId: 3 }, { kind: 'aheadInPoints', rosterId: 5, lead: 291.76 }],
      [{ kind: 'loss', rosterId: 3 }, { kind: 'aheadInPoints', rosterId: 4, lead: 238.76 }, { kind: 'aheadInPoints', rosterId: 5, lead: 291.76 }],
    ]);
    expect(scenarios.get(8)?.playoffs).toEqual({ stake: 'eliminated', scenarios: [] });
    expect(scenarios.get(1)?.bye).toEqual({ stake: 'clinched', scenarios: [] });
  });

  it('beendetes Matchup: Greifer schlägt maria hilf → Greifer sicher drin, Halunken und Raumkommando raus', () => {
    const finals = new Map([[3, 120.5], [9, 101.2]]);
    const live = computeFinalWeekScenarios(week14, week14Pairings, 6, finals);
    expect(live.get(3)?.playoffs).toEqual({ stake: 'clinched', scenarios: [] });
    expect(live.get(9)?.playoffs.stake).toBe('needsHelp');
    expect(live.get(9)?.playoffs.scenarios.map((scenario) => scenario.conditions)).toEqual([[{ kind: 'loss', rosterId: 10 }]]);
    expect(live.get(10)?.playoffs.stake).toBe('winAndIn');
    expect(live.get(5)?.playoffs.stake).toBe('eliminated');
    expect(live.get(4)?.playoffs.stake).toBe('eliminated');
  });

  it('beendetes Matchup verloren: kein „Sieg = drin" mehr, Greifer mit 5-8-1 raus', () => {
    // maria hilf gewinnt: 7-6-1 sicher; Greifer 5-8-1 liegt hinter Ottakring oder Halunken (einer gewinnt) → raus.
    const live = computeFinalWeekScenarios(week14, week14Pairings, 6, new Map([[3, 90], [9, 110]]));
    expect(live.get(9)?.playoffs.stake).toBe('clinched');
    expect(live.get(3)?.playoffs.stake).toBe('eliminated');
  });

  it('alle Matchups beendet: jedes Team ist sicher oder raus', () => {
    const finals = new Map([[1, 130], [8, 90], [2, 120], [4, 100], [3, 110], [9, 105], [5, 95], [10, 115], [6, 100], [7, 125]]);
    const live = computeFinalWeekScenarios(week14, week14Pairings, 6, finals);
    const stakes = [...live.values()].map((team) => team.playoffs.stake);
    expect(stakes.every((stake) => stake === 'clinched' || stake === 'eliminated')).toBe(true);
    expect(stakes.filter((stake) => stake === 'clinched')).toHaveLength(6);
    expect([...live.values()].filter((team) => team.bye.stake === 'clinched')).toHaveLength(2);
  });

  it('Review: 14 Teams, alle Rennen offen (7 Paarungen) rechnet unter 1 s, Einstufung bleibt', () => {
    // Alle gleiche Bilanz, Punkte eng: jedes Rennen offen (Worst Case der Wege-Suche).
    const big = Array.from({ length: 14 }, (_, index) => ({ rosterId: index + 1, wins: 6, losses: 7, ties: 0, pointsFor: 1500 - index * 3 }));
    const pairs: Array<[number, number]> = Array.from({ length: 7 }, (_, index) => [index * 2 + 1, index * 2 + 2]);
    const started = performance.now();
    const result = computeFinalWeekScenarios(big, pairs, 6);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.get(1)?.playoffs.stake).toBeDefined();
  });

  it('Review: exakt gleiche Gesamtpunkte zweier beendeter Teams eliminieren nicht beide', () => {
    // Teams 1 und 2 beide 9 Siege nach Siegen, gleiche Gesamtpunkte; 1 Platz.
    const base = table([[1, 8, 1500], [2, 8, 1500], [3, 1, 1000], [4, 1, 1000]]);
    const live = computeFinalWeekScenarios(base, [[1, 3], [2, 4]], 1, new Map([[1, 100], [3, 50], [2, 100], [4, 50]]));
    expect([live.get(1)?.playoffs.stake, live.get(2)?.playoffs.stake]).not.toEqual(['eliminated', 'eliminated']);
  });

  it('Freilos: sicher, Sieg = Freilos, möglich, keins', () => {
    const byes = computeFinalWeekStakes(
      table([[1, 11, 1500], [2, 8, 1480], [3, 7, 1470], [4, 7, 1460], [5, 6, 1450], [6, 5, 1440], [7, 4, 1430], [8, 2, 1420]]),
      [[1, 8], [2, 3], [4, 5], [6, 7]],
      6,
    );
    expect(byes.get(1)?.bye).toBe('clinched');
    expect(byes.get(2)?.bye).toBe('winForBye');
    expect(byes.get(3)?.bye).toBe('possible');
    expect(byes.get(6)?.bye).toBe('none');
  });
});
