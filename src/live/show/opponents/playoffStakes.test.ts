import { describe, expect, it } from 'vitest';
import type { BaseStanding } from '../../events/standings';
import { computeFinalWeekStakes, playoffByeCount } from './playoffStakes';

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

  it('Punkte entscheiden einen Gleichstand erst ab 100 Punkten Vorsprung', () => {
    const tight = computeFinalWeekStakes(table([[1, 8, 1500], [2, 8, 1450], [3, 1, 1000], [4, 1, 1000]]), [[1, 3], [2, 4]], 1);
    // Beide können auf 9 Siege kommen; 50 Punkte Vorsprung sind kein sicherer Tiebreak.
    expect(tight.get(1)?.playoffs).toBe('needsHelp');
    const clear = computeFinalWeekStakes(table([[1, 8, 1600], [2, 8, 1450], [3, 1, 1000], [4, 1, 1000]]), [[1, 3], [2, 4]], 1);
    expect(clear.get(1)?.playoffs).toBe('winAndIn');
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
