import { describe, expect, it } from 'vitest';
import type { EspnPlay, EspnSummary } from '../../api/espn';
import { PlayLog } from './playLog';

const T0 = Date.parse('2026-11-29T18:00:00Z');
const REVEAL_MS = 10_000;

const play = (id: string, snapOffsetSec: number | null, extra: Partial<EspnPlay> = {}): EspnPlay => ({
  id,
  type: { text: 'Pass Reception' },
  text: `play ${id}`,
  wallclock: snapOffsetSec === null ? undefined : new Date(T0 + snapOffsetSec * 1000).toISOString(),
  ...extra,
});

const summary: EspnSummary = {
  drives: {
    previous: [{ team: { id: '1' }, plays: [play('1', 0), play('2', 40)] }],
    current: { team: { id: '2' }, plays: [play('3', 80), play('4', 120, { scoringPlay: true })] },
  },
  scoringPlays: [{ ...play('4', null), text: 'TD pass', team: { abbreviation: 'DET' } }],
};

const visibleIds = (value: EspnSummary | undefined) => [
  ...(value?.drives?.previous?.flatMap((drive) => drive.plays.map((p) => p.id)) ?? []),
  ...(value?.drives?.current?.plays.map((p) => p.id) ?? []),
];

describe('PlayLog', () => {
  it('shows a play only once the TV has shown it (snap + reveal time)', () => {
    const log = new PlayLog(() => REVEAL_MS);
    log.record(summary, T0 + 200_000);
    expect(visibleIds(log.at(T0 + 9_000))).toEqual([]);
    expect(visibleIds(log.at(T0 + 10_000))).toEqual(['1']);
    expect(visibleIds(log.at(T0 + 95_000))).toEqual(['1', '2', '3']);
    expect(log.at(T0 + 95_000)?.scoringPlays).toEqual([]);
  });

  it('keeps the touchdown hidden in drives and scoring plays until it was on TV', () => {
    const log = new PlayLog(() => REVEAL_MS);
    log.record(summary, T0 + 200_000);
    const beforeTd = log.at(T0 + 129_000);
    expect(visibleIds(beforeTd)).toEqual(['1', '2', '3']);
    expect(beforeTd?.scoringPlays).toEqual([]);
    const afterTd = log.at(T0 + 130_000);
    expect(visibleIds(afterTd)).toEqual(['1', '2', '3', '4']);
    expect(afterTd?.scoringPlays?.map((p) => p.text)).toEqual(['TD pass']);
  });

  it('drops drives without visible plays and empties the current drive', () => {
    const log = new PlayLog(() => REVEAL_MS);
    log.record(summary, T0 + 200_000);
    const early = log.at(T0 + 60_000);
    expect(early?.drives?.previous).toHaveLength(1);
    expect(early?.drives?.current).toBeUndefined();
  });

  it('treats plays without wallclock as visible from their first arrival', () => {
    const log = new PlayLog(() => REVEAL_MS);
    const noClock: EspnSummary = { drives: { current: { plays: [play('x', null)] } } };
    log.record(noClock, T0 + 5_000);
    expect(visibleIds(log.at(T0 + 4_999))).toEqual([]);
    expect(visibleIds(log.at(T0 + 5_000))).toEqual(['x']);
    log.record(noClock, T0 + 50_000);
    expect(visibleIds(log.at(T0 + 6_000))).toEqual(['x']);
  });

  it('reports the next reveal and a version that changes only with new plays', () => {
    const log = new PlayLog(() => REVEAL_MS);
    log.record(summary, T0 + 200_000);
    expect(log.nextRevealAfter(T0 + 10_000)).toBe(T0 + 50_000);
    expect(log.versionAt(T0 + 20_000)).toBe(1);
    expect(log.versionAt(T0 + 49_000)).toBe(1);
    expect(log.at(T0 + 20_000)).toBe(log.at(T0 + 49_000));
    expect(log.nextRevealAfter(T0 + 500_000)).toBeNull();
  });

  it('follows a changed reveal setting immediately', () => {
    let reveal = 0;
    const log = new PlayLog(() => reveal);
    log.record(summary, T0 + 200_000);
    expect(visibleIds(log.at(T0))).toEqual(['1']);
    reveal = 5_000;
    expect(visibleIds(log.at(T0))).toEqual([]);
  });
});
