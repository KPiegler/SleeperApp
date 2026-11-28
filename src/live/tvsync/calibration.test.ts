import { describe, expect, it } from 'vitest';
import type { EspnPlay, EspnSummary } from '../../api/espn';
import { combineSamples, formatGameClock, matchSnap, parseGameClock, periodLabel, snapPlays, upcomingSnap } from './calibration';

const T0 = Date.parse('2026-11-29T18:00:00Z');

const play = (id: string, snapSec: number, period: number, clock: string, extra: Partial<EspnPlay> = {}): EspnPlay => ({
  id,
  type: { text: 'Rush' },
  text: id,
  wallclock: new Date(T0 + snapSec * 1000).toISOString(),
  period: { number: period },
  clock: { displayValue: clock },
  ...extra,
});

// Ausschnitt eines Drives: Uhr läuft zwischen Rush-Plays, steht nach Incompletion und beim Timeout.
const summary: EspnSummary = {
  drives: {
    previous: [{ plays: [play('k', 0, 1, '15:00', { type: { text: 'Kickoff' }, end: { downDistanceText: '1st & 10 at DET 25' } })] }],
    current: {
      plays: [
        play('r1', 20, 1, '14:55', { start: { downDistanceText: '1st & 10 at DET 25' }, end: { downDistanceText: '2nd & 6 at DET 29' } }),
        play('i1', 59, 1, '14:16', { type: { text: 'Pass Incompletion' } }),
        play('to', 70, 1, '14:11', { type: { text: 'Timeout' } }),
        play('r2', 96, 1, '14:11', { start: { downDistanceText: '3rd & 6 at DET 29' } }),
        play('q2', 1_200, 2, '15:00'),
      ],
    },
  },
};

describe('parseGameClock / formatting', () => {
  it('parses the scoreboard clock and rejects nonsense', () => {
    expect(parseGameClock('6:15')).toBe(375);
    expect(parseGameClock(' 0:42 ')).toBe(42);
    expect(parseGameClock('42')).toBe(42);
    expect(parseGameClock('15:00')).toBe(900);
    expect(parseGameClock('15:01')).toBeNull();
    expect(parseGameClock('6:75')).toBeNull();
    expect(parseGameClock('abc')).toBeNull();
    expect(formatGameClock(375)).toBe('6:15');
    expect(formatGameClock(9)).toBe('0:09');
    expect(periodLabel(2)).toBe('Q2');
    expect(periodLabel(5)).toBe('OT');
  });
});

describe('snapPlays', () => {
  it('lists real snaps in order with the pre-snap situation, skipping timeouts', () => {
    const snaps = snapPlays(summary);
    expect(snaps.map((snap) => snap.playId)).toEqual(['k', 'r1', 'i1', 'r2', 'q2']);
    expect(snaps[1]).toMatchObject({ situation: '1st & 10 at DET 25', clockSeconds: 895, period: 1 });
    // Ohne eigene Startlage: Endlage des vorigen Plays.
    expect(snaps[2].situation).toBe('2nd & 6 at DET 29');
  });
});

describe('matchSnap', () => {
  it('finds the snap for the clock read off the TV', () => {
    const tapAt = T0 + 20_000 + 63_000;
    const [best] = matchSnap(summary, { period: 1, clockSeconds: 895, tapAt });
    expect(best.playId).toBe('r1');
    expect(tapAt - best.snapAt).toBe(63_000);
  });

  it('tolerates a slightly misread clock but not the wrong quarter', () => {
    expect(matchSnap(summary, { period: 1, clockSeconds: 897, tapAt: T0 + 500_000 })[0].playId).toBe('r1');
    expect(matchSnap(summary, { period: 2, clockSeconds: 895, tapAt: T0 + 5_000_000 })).toEqual([]);
  });

  it('ignores snaps after the tap: the TV can only be behind', () => {
    expect(matchSnap(summary, { period: 1, clockSeconds: 851, tapAt: T0 + 90_000 }).map((snap) => snap.playId)).toEqual([]);
    expect(matchSnap(summary, { period: 1, clockSeconds: 851, tapAt: T0 + 200_000 }).map((snap) => snap.playId)).toEqual(['r2']);
  });

  it('returns every candidate when the clock stood still, latest first', () => {
    const stopped: EspnSummary = { drives: { current: { plays: [play('xp', 100, 2, '4:12'), play('ko', 130, 2, '4:12', { type: { text: 'Kickoff' } })] } } };
    expect(matchSnap(stopped, { period: 2, clockSeconds: 252, tapAt: T0 + 400_000 }).map((snap) => snap.playId)).toEqual(['ko', 'xp']);
  });
});

describe('combineSamples', () => {
  it('uses the median and drops a mistapped outlier', () => {
    expect(combineSamples([63_200, 62_800, 71_000])).toEqual({ delayMs: 63_000, used: [63_200, 62_800], discarded: [71_000] });
    expect(combineSamples([60_000])?.delayMs).toBe(60_000);
    expect(combineSamples([])).toBeNull();
  });
});

describe('upcomingSnap', () => {
  const reveal = 10_000;
  it('offers the next snap once the previous play was on TV', () => {
    expect(upcomingSnap(summary, T0 + 35_000, reveal)?.playId).toBe('i1');
  });

  it('offers nothing while the previous play is still running on TV (its result would leak)', () => {
    expect(upcomingSnap(summary, T0 + 25_000, reveal)).toBeNull();
  });

  it('offers nothing after the last known snap', () => {
    expect(upcomingSnap(summary, T0 + 2_000_000, reveal)).toBeNull();
  });
});
