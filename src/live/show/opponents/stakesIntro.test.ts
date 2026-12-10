import { describe, expect, it } from 'vitest';
import { week14, week14Pairings } from '../../playoffs/week14.fixture';
import { buildStakesIntro } from './stakesIntro';

describe('buildStakesIntro (echte Woche 14)', () => {
  const intro = buildStakesIntro(week14, week14Pairings, 6, 2);

  it('Tabelle vor dem Spieltag mit einem Status je Team', () => {
    expect(intro.table.map((row) => [row.rosterId, row.label])).toEqual([
      [1, 'Freilos sicher'],
      [2, 'Sieg = Freilos'],
      [7, 'Freilos möglich'],
      [6, 'Freilos möglich'],
      [9, 'Sieg = drin'],
      [10, 'Sieg = drin'],
      [3, 'Sieg = drin'],
      [4, 'Braucht Hilfe'],
      [5, 'Braucht Hilfe'],
      [8, 'Raus'],
    ]);
    expect(intro.table[6]).toMatchObject({ seed: 7, record: '5–7–1', tone: 'win' });
  });

  it('drei Rennen, höchstens zwei Wege je Team, der Rest gezählt', () => {
    expect(intro.races.map((race) => [race.title, race.teams.map((team) => team.rosterId)])).toEqual([
      ['Kampf ums Freilos', [2, 7, 6]],
      ['Kampf um die Playoffs', [9, 10, 3]],
      ['Nur mit Hilfe', [4, 5]],
    ]);
    const otters = intro.races[0].teams[0];
    expect(otters.paths).toHaveLength(2);
    expect(otters.more).toBe(1);
  });

  it('Endspiel: Greifer gegen maria hilf, wer gewinnt, ist drin', () => {
    expect(intro.decider).toEqual([3, 9]);
  });
});
