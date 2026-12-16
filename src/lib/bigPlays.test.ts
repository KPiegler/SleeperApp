import { describe, expect, it } from 'vitest';
import { estimatePlayPoints, extractBigPlays, playersNamedInPlay } from './bigPlays';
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

  it('keeps the scoring-play wording for touchdowns (needed to credit passer and receiver)', () => {
    // Echte ESPN-Daten (Woche 11): gleiche Play-ID, unterschiedlicher Text in Drive- und Scoring-Liste.
    const summary: EspnSummary = {
      scoringPlays: [
        {
          id: '401873066834',
          type: { text: 'Passing Touchdown' },
          text: "Nico Collins 42 Yd pass from C.J. Stroud (Ka'imi Fairbairn Kick)",
          team: { abbreviation: 'HOU' },
        },
      ],
      drives: {
        previous: [
          {
            plays: [
              play(
                '401873066834',
                83400,
                'Passing Touchdown',
                'B.Fisher reported in as eligible.  C.Stroud pass deep right to N.Collins for 42 yards, TOUCHDOWN. K.Fairbairn extra point is GOOD, Center-A.Brinkman, Holder-K.Kroeger.',
                42,
              ),
            ],
          },
        ],
      },
    };
    const [touchdown] = extractBigPlays('g1', summary);
    expect(touchdown.text).toBe("Nico Collins 42 Yd pass from C.J. Stroud (Ka'imi Fairbairn Kick)");
    expect(touchdown.statYardage).toBe(42);
    const points = estimatePlayPoints(
      touchdown,
      [
        { id: 'collins', firstName: 'Nico', lastName: 'Collins' },
        { id: 'stroud', firstName: 'C.J.', lastName: 'Stroud' },
      ],
      { rec: 1, rec_yd: 0.1, rec_td: 6, pass_yd: 0.04, pass_td: 4 },
    );
    expect(Object.keys(points).sort()).toEqual(['collins', 'stroud']);
  });
});

describe('playersNamedInPlay', () => {
  const candidates = [
    { id: 'mahomes', firstName: 'Patrick', lastName: 'Mahomes' },
    { id: 'kelce', firstName: 'Travis', lastName: 'Kelce' },
    { id: 'jw1', firstName: 'Jameson', lastName: 'Williams' },
    { id: 'jw2', firstName: 'Javonte', lastName: 'Williams' },
  ];

  it('returns passer and receiver of the same play', () => {
    expect(playersNamedInPlay('P.Mahomes pass short middle to T.Kelce for 8 yards, TOUCHDOWN.', candidates).sort()).toEqual(['kelce', 'mahomes']);
  });

  it('leaves a shared abbreviation unassigned instead of guessing', () => {
    expect(playersNamedInPlay('P.Mahomes pass deep left to J.Williams for 40 yards', candidates)).toEqual(['mahomes']);
  });
});

describe('extractBigPlays: play details for the touchdown story (sketch-v18)', () => {
  it('keeps the scoring team (as Sleeper abbreviation) and the start line', () => {
    const summary: EspnSummary = {
      scoringPlays: [{ id: '7', type: { text: 'Interception Return Touchdown' }, text: 'Kyle Dugger 73 Yd Interception Return (Chris Boswell Kick)', team: { abbreviation: 'WSH' } }],
      drives: { previous: [{ plays: [{ ...play('7', 700, 'Interception Return Touchdown', 'J.Flacco pass short middle intended for T.Higgins INTERCEPTED by K.Dugger', 73), start: { yardsToEndzone: 35 } }] }] },
    };
    expect(extractBigPlays('g1', summary)[0]).toMatchObject({ category: 'TD', scoringTeam: 'WAS', startYardsToEndzone: 35, statYardage: 73 });
  });

  it('counts every return touchdown, also the scoring sack-fumble recovery ESPN does not call "Touchdown"', () => {
    const summary: EspnSummary = {
      scoringPlays: [{ id: '8', type: { text: 'Sack Opp Fumble Recovery' }, text: 'Roquan Smith 63 Yd Fumble Return (Tyler Loop Kick)', team: { abbreviation: 'BAL' }, scoringPlay: true }],
      drives: { previous: [{ plays: [play('9', 900, 'Kickoff Return Touchdown', 'A.Gibson 90 Yd Kickoff Return', 90)] }] },
    };
    expect(extractBigPlays('g1', summary).map((p) => p.category)).toEqual(['TD', 'TD']);
  });

  it('an interception without a score stays an interception (ESPN: "Pass Interception Return"), charged to the passer', () => {
    const text = '(No Huddle, Shotgun) D.Prescott pass short right intended for C.Lamb INTERCEPTED by U.Nwosu [J.Love] at SEA 32.';
    const [interception] = extractBigPlays('g1', { drives: { previous: [{ plays: [play('10', 1000, 'Pass Interception Return', text)] }] } });
    expect(interception.category).toBe('INT');
    const candidates = [
      { id: 'prescott', firstName: 'Dak', lastName: 'Prescott' },
      { id: 'lamb', firstName: 'CeeDee', lastName: 'Lamb' },
    ];
    expect(estimatePlayPoints(interception, candidates, { pass_int: -2 })).toEqual({ prescott: -2 });
  });
});
