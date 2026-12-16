import { describe, expect, it } from 'vitest';
import { estimatePlayPoints, extractBigPlays, matchPlayersInPlay, playersNamedInPlay } from './bigPlays';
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

// Sleeper führt den Namenszusatz im Nachnamen, ESPN nur im Scoring-Text und nie im Drive-Text (Woche 10–13).
describe('players with a name suffix', () => {
  const rodriguez = { id: 'rodriguez', firstName: 'Chris', lastName: 'Rodriguez Jr.' };
  const cook = { id: 'cook', firstName: 'James', lastName: 'Cook III' };
  const scoring = { rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1 };

  it.each(['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'])('matches %s with or without the suffix in ESPN text', (suffix) => {
    const players = [{ ...cook, lastName: `Cook ${suffix}` }];
    expect(matchPlayersInPlay(`James Cook ${suffix} 5 Yd Rush`, players)).toEqual(['cook']);
    expect(matchPlayersInPlay('James Cook 5 Yd Rush', players)).toEqual(['cook']);
    expect(playersNamedInPlay('J.Cook right guard for 4 yards', players)).toEqual(['cook']);
  });

  it('does not credit a starter for another player with the same surname', () => {
    const brian = { id: 'brian', firstName: 'Brian', lastName: 'Robinson Jr.' };
    const touchdown = { text: 'Bijan Robinson 5 Yd Rush', category: 'TD', rawType: 'Rushing Touchdown', statYardage: 5 } as const;
    expect(estimatePlayPoints(touchdown, [brian], scoring)).toEqual({});
    expect(playersNamedInPlay('A.Robinson for 6 yards', [brian])).toEqual([]);
  });

  it('preserves dotted initials and two-letter abbreviations', () => {
    const players = [{ id: 'stroud', firstName: 'CJ', lastName: 'Stroud' }, cook];
    expect(matchPlayersInPlay('C.J. Stroud', players)).toEqual(['stroud']);
    expect(matchPlayersInPlay('Ja.Cook', players)).toEqual(['cook']);
  });

  it('uses an explicit suffix to distinguish identical names', () => {
    const players = [rodriguez, { ...rodriguez, id: 'senior', lastName: 'Rodriguez Sr.' }];
    expect(matchPlayersInPlay('Chris Rodriguez Jr. 1 Yd Rush', players)).toEqual(['rodriguez']);
    expect(matchPlayersInPlay('C.Rodriguez for 5 yards', players)).toEqual([]);
  });

  it('recognises both full names on a passing touchdown', () => {
    const players = [cook, { id: 'allen', firstName: 'Josh', lastName: 'Allen' }];
    expect(playersNamedInPlay('James Cook III 5 Yd pass from Josh Allen', players).sort()).toEqual(['allen', 'cook']);
  });

  it('are found in the scoring text (with suffix) and the drive text (without)', () => {
    expect(matchPlayersInPlay('Chris Rodriguez Jr. 1 Yd Rush (Cam Little Kick)', [rodriguez, cook])).toEqual(['rodriguez']);
    expect(matchPlayersInPlay('C.Rodriguez up the middle to JAX 36 for 5 yards', [rodriguez, cook])).toEqual(['rodriguez']);
    expect(playersNamedInPlay('J.Cook right guard to BUF 36 for 4 yards', [rodriguez, cook])).toEqual(['cook']);
  });

  it('get their points for touchdowns and big plays', () => {
    const touchdown = { text: 'Chris Rodriguez Jr. 1 Yd Rush (Cam Little Kick)', category: 'TD', rawType: 'Rushing Touchdown', statYardage: 1 } as const;
    expect(estimatePlayPoints(touchdown, [rodriguez, cook], scoring).rodriguez).toBeCloseTo(6.1);
    const longRun = { text: '(Shotgun) J.Cook left end to BUF 60 for 30 yards', category: 'LONG_PLAY', rawType: 'Rush', statYardage: 30 } as const;
    expect(estimatePlayPoints(longRun, [rodriguez, cook], scoring).cook).toBeCloseTo(3);
  });

  it('the full name decides between two players with the same last name; the abbreviation alone stays unassigned', () => {
    const robinsons = [
      { id: 'bijan', firstName: 'Bijan', lastName: 'Robinson' },
      { id: 'brian', firstName: 'Brian', lastName: 'Robinson Jr.' },
    ];
    expect(matchPlayersInPlay('Bijan Robinson 5 Yd Rush (Younghoe Koo Kick)', robinsons)).toEqual(['bijan']);
    expect(matchPlayersInPlay('B.Robinson left end for 25 yards', robinsons)).toEqual([]);
    expect(playersNamedInPlay('B.Robinson left end for 25 yards', robinsons)).toEqual([]);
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
});
