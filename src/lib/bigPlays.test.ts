import { describe, expect, it } from 'vitest';
import { extractBigPlays } from './bigPlays';
import type { EspnPlay, EspnSummary } from '../api/espn';

function play(id: string, sequence: number, typeText: string, text: string, statYardage = 0): EspnPlay {
  return { id, sequenceNumber: String(sequence), type: { text: typeText }, text, statYardage };
}

describe('extractBigPlays', () => {
  it('#7 returns plays in game order, not scoring plays first', () => {
    const touchdown = play('3', 300, 'Passing Touchdown', 'T.Kelce 12 Yd pass from P.Mahomes', 12);
    const summary: EspnSummary = {
      // Wie bei ESPN: Scoring-Plays tragen keine sequenceNumber.
      scoringPlays: [{ id: '3', type: { text: 'Passing Touchdown' }, text: touchdown.text, team: { abbreviation: 'KC' } }],
      drives: {
        previous: [
          { plays: [play('1', 100, 'Rush', 'I.Pacheco 25 yards', 25), touchdown, play('4', 400, 'Pass Reception', 'J.Allen pass to K.Coleman for 30 yards', 30)] },
        ],
      },
    };
    expect(extractBigPlays('g1', summary).map((p) => p.id)).toEqual(['g1:1', 'g1:3', 'g1:4']);
  });

  it('#8 includes plays of the drive that is still running', () => {
    const summary: EspnSummary = {
      drives: {
        previous: [],
        current: { plays: [play('9', 900, 'Pass Reception', 'P.Mahomes pass to X.Worthy for 45 yards', 45)] },
      },
    };
    expect(extractBigPlays('g1', summary).map((p) => p.id)).toEqual(['g1:9']);
  });
});
