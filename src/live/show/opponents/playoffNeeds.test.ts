import { describe, expect, it } from 'vitest';
import { liveWeekFrom } from '../../playoffs/playoffLive';
import { computeFinalWeekScenarios } from '../../playoffs/playoffStakes';
import { week14, week14Pairings } from '../../playoffs/week14.fixture';
import type { ShowGame } from '../model';
import { buildPlayoffNeeds, isBreakBeforeMondayNight } from './playoffNeeds';
import type { PlayoffOutlook } from './playoffOutlook';

const ORDER = [1, 2, 7, 6, 9, 10, 3, 4, 5, 8];

describe('buildPlayoffNeeds', () => {
  it('Sonntagnacht: Greifer–maria und Otters–Raumkommando laufen noch, der Rest ist beendet', () => {
    // Ottakring gewinnt (sicher), Esel schlagen Hedgehogs, Falken schlagen 31er.
    const finals = new Map([[1, 130], [8, 90], [5, 80], [10, 110], [6, 120], [7, 100]]);
    const points = new Map([...finals, [3, 96.4], [9, 92.2], [2, 70], [4, 75]]);
    const outlook: PlayoffOutlook = {
      pairings: week14Pairings,
      scenarios: computeFinalWeekScenarios(week14, week14Pairings, 6, finals),
      week: liveWeekFrom(week14, week14Pairings, points, new Set(finals.keys())),
    };
    const needs = buildPlayoffNeeds(outlook, ORDER);
    expect(needs.teams.map((team) => [team.rosterId, team.goal])).toEqual([
      [2, 'Freilos'],
      [6, 'Freilos'],
      [9, 'Playoffs'],
      [3, 'Playoffs'],
    ]);
    // Greifer: nur noch „Sieg“, liegt vorne.
    expect(needs.teams[3].paths).toEqual([[{ condition: { kind: 'result', won: true }, state: 'onCourse' }]]);
    // maria: Sieg nötig, liegt hinten.
    expect(needs.teams[2].paths[0]).toEqual([{ condition: { kind: 'result', won: true }, state: 'shaky' }]);
    expect(needs.sure).toEqual([1, 7, 10]);
    expect(needs.out).toEqual([4, 5, 8]);
  });
});

describe('isBreakBeforeMondayNight', () => {
  const game = (state: ShowGame['state'], kickoff: number | null) => ({ state, kickoff }) as ShowGame;
  // Woche 14 (2026) in UTC: TNF Fr 11.12. 01:15, Sonntag 13.12. 18:00, SNF Mo 14.12. 01:20, MNF Di 15.12. 01:15
  // (in Wien: SNF Mo 02:20, MNF Di 02:15; maßgeblich ist der US-Wochentag).
  const utc = (day: number, hour: number, minute = 0) => Date.UTC(2026, 11, day, hour, minute);
  const tnf = (state: ShowGame['state']) => game(state, utc(11, 1, 15));
  const sunday = (state: ShowGame['state']) => game(state, utc(13, 18));
  const snf = (state: ShowGame['state']) => game(state, utc(14, 1, 20));
  const mnf = game('pre', utc(15, 1, 15));
  it('nur in der Pause vor Monday Night: nicht nach Thursday Night, nicht Sonntagfrüh, nicht während Spielen', () => {
    expect(isBreakBeforeMondayNight([tnf('post'), sunday('post'), snf('post'), mnf], utc(14, 9))).toBe(true);
    expect(isBreakBeforeMondayNight([tnf('post'), sunday('pre'), snf('pre'), mnf], utc(11, 8))).toBe(false);
    expect(isBreakBeforeMondayNight([tnf('post'), sunday('pre'), snf('pre'), mnf], utc(13, 10))).toBe(false);
    expect(isBreakBeforeMondayNight([tnf('post'), sunday('post'), snf('in'), mnf], utc(14, 2))).toBe(false);
  });
});
