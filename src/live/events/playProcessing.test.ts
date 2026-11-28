import { describe, expect, it } from 'vitest';
import { processSummaryPlays } from './playProcessing';
import type { EspnSummary } from '../../api/espn';

const scoring = { rush_yd: 0.1, rush_td: 6 };
const candidates = [{ id: 'cook', firstName: 'James', lastName: 'Cook' }];

function summary(plays: Array<{ id: string; seq: number; at: number; text: string; type?: string; yards?: number }>): EspnSummary {
  return {
    drives: {
      previous: [
        {
          plays: plays.map((p) => ({
            id: p.id,
            sequenceNumber: String(p.seq),
            wallclock: new Date(p.at).toISOString(),
            type: { text: p.type ?? 'Rush' },
            text: p.text,
            statYardage: p.yards ?? 0,
          })),
        },
      ],
    },
  };
}

describe('processSummaryPlays', () => {
  it('treats the first fetch of a game as baseline (no alerts for plays before opening the page)', () => {
    const seen = new Set<string>();
    const baselined = new Set<string>();
    const first = processSummaryPlays({
      eventId: 'g1',
      summary: summary([{ id: '1', seq: 1, at: 1_000, text: 'J.Cook 40 Yd Rush', type: 'Rushing Touchdown', yards: 40 }]),
      seen,
      baselined,
      candidates,
      scoring,
      now: 2_000,
      sessionStart: 2_000,
    });
    expect(first).toEqual([]);
    expect(baselined.has('g1')).toBe(true);
  });

  it('returns only new plays, with matched players and estimated points', () => {
    const seen = new Set(['g1:1']);
    const baselined = new Set(['g1']);
    const plays = processSummaryPlays({
      eventId: 'g1',
      summary: summary([
        { id: '1', seq: 1, at: 1_000, text: 'old', yards: 1 },
        { id: '2', seq: 2, at: 60_000, text: 'J.Cook 40 Yd Rush (T.Bass Kick)', type: 'Rushing Touchdown', yards: 40 },
      ]),
      seen,
      baselined,
      candidates,
      scoring,
      now: 70_000,
      sessionStart: 0,
    });
    expect(plays.map((p) => p.id)).toEqual(['g1:2']);
    expect(plays[0]).toMatchObject({ matchedPlayerIds: ['cook'], category: 'TD' });
    expect(plays[0].pointsByPlayerId.cook).toBeCloseTo(10);
  });

  it('drops plays that are older than the staleness limit (backlog after sleep or a jump forward)', () => {
    const plays = processSummaryPlays({
      eventId: 'g1',
      summary: summary([{ id: '3', seq: 3, at: 0, text: 'J.Cook 40 Yd Rush', type: 'Rushing Touchdown', yards: 40 }]),
      seen: new Set(),
      baselined: new Set(['g1']),
      candidates,
      scoring,
      now: 10 * 60_000,
      sessionStart: 0,
    });
    expect(plays).toEqual([]);
  });

  it('counts plays after the session started even on the first fetch (show started before kickoff)', () => {
    const plays = processSummaryPlays({
      eventId: 'g1',
      summary: summary([
        { id: '1', seq: 1, at: 500, text: 'before the show', yards: 30 },
        { id: '2', seq: 2, at: 60_000, text: 'J.Cook 40 Yd Rush', type: 'Rushing Touchdown', yards: 40 },
      ]),
      seen: new Set(),
      baselined: new Set(),
      candidates,
      scoring,
      now: 90_000,
      sessionStart: 1_000,
    });
    expect(plays.map((p) => p.id)).toEqual(['g1:2']);
  });

  it('scales the staleness limit when one poll covers a lot of feed time (fast simulation)', () => {
    const plays = processSummaryPlays({
      eventId: 'g1',
      summary: summary([{ id: '3', seq: 3, at: 0, text: 'J.Cook 40 Yd Rush', type: 'Rushing Touchdown', yards: 40 }]),
      seen: new Set(),
      baselined: new Set(['g1']),
      candidates,
      scoring,
      now: 16 * 60_000,
      sessionStart: 0,
      pollSpanMs: 20 * 60_000,
    });
    expect(plays.map((p) => p.id)).toEqual(['g1:3']);
  });
});

describe('processSummaryPlays: who did what (touchdown story)', () => {
  const people = [
    { id: 'kelce', firstName: 'Travis', lastName: 'Kelce' },
    { id: 'mahomes', firstName: 'Patrick', lastName: 'Mahomes' },
  ];
  const run = (espn: EspnSummary) =>
    processSummaryPlays({ eventId: 'g1', summary: espn, seen: new Set(), baselined: new Set(['g1']), candidates: people, scoring: { rec: 1, rec_yd: 0.1, rec_td: 6, pass_yd: 0.04, pass_td: 4, def_td: 6, int: 2 }, now: 2_000, sessionStart: 0 });

  it('separates passer and receiver of a passing touchdown', () => {
    const [touchdown] = run({
      scoringPlays: [{ id: '1', type: { text: 'Passing Touchdown' }, text: 'Travis Kelce 4 Yd pass from Patrick Mahomes (Harrison Butker Kick)', team: { abbreviation: 'KC' } }],
      drives: { previous: [{ plays: [{ id: '1', sequenceNumber: '1', type: { text: 'Passing Touchdown' }, text: 'x', statYardage: 4 }] }] },
    });
    expect(touchdown.roles).toEqual({ passerId: 'mahomes', receiverId: 'kelce' });
  });

  it('credits a return touchdown to the scoring team’s defense (DEF id = team abbreviation)', () => {
    const [touchdown] = run({
      scoringPlays: [{ id: '2', type: { text: 'Interception Return Touchdown' }, text: 'Kyle Dugger 73 Yd Interception Return (Chris Boswell Kick)', team: { abbreviation: 'PIT' } }],
      drives: { previous: [{ plays: [{ id: '2', sequenceNumber: '2', type: { text: 'Interception Return Touchdown' }, text: 'x', statYardage: 73 }] }] },
    });
    expect(touchdown.matchedPlayerIds).toContain('PIT');
    expect(touchdown.pointsByPlayerId.PIT).toBe(8);
  });
});
