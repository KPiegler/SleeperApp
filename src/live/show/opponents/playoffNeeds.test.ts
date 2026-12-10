import { describe, expect, it } from 'vitest';
import { liveWeekFrom } from '../../playoffs/playoffLive';
import { computeFinalWeekScenarios } from '../../playoffs/playoffStakes';
import { week14, week14Pairings } from '../../playoffs/week14.fixture';
import type { ShowGame } from '../model';
import { buildPlayoffNeeds, isLongBreakBeforeNextGame } from './playoffNeeds';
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

describe('isLongBreakBeforeNextGame', () => {
  const game = (state: ShowGame['state'], kickoff: number | null) => ({ state, kickoff }) as ShowGame;
  const hour = 60 * 60 * 1000;
  it('Pause vor Monday Night ja, kurze Pause zwischen Sonntagsspielen nein, laufendes Spiel nein', () => {
    expect(isLongBreakBeforeNextGame([game('post', 0), game('pre', 10 * hour)], 5 * hour)).toBe(true);
    expect(isLongBreakBeforeNextGame([game('post', 0), game('pre', 6 * hour)], 5 * hour)).toBe(false);
    expect(isLongBreakBeforeNextGame([game('in', 0), game('pre', 20 * hour)], 5 * hour)).toBe(false);
    expect(isLongBreakBeforeNextGame([game('pre', 20 * hour)], 5 * hour)).toBe(false);
  });
});
