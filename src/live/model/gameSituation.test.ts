import { describe, expect, it } from 'vitest';
import type { EspnScoreboardEvent } from '../../api/espn';
import { parseGameSituation } from './gameSituation';

/** Echte ESPN-Scoreboard-Zustände, DEN @ PIT, 27.11.2026 (PIT home id 23, DEN away id 7). */
function event(status: Partial<EspnScoreboardEvent['status']> & { name: string; state?: 'pre' | 'in' | 'post' }, situation: Record<string, unknown> | undefined, scores: [home: number, away: number] = [7, 3]): EspnScoreboardEvent {
  const { name, state = 'in', ...rest } = status;
  return {
    id: '401',
    status: { displayClock: '14:12', period: 3, ...rest, type: { state, name } },
    competitions: [
      {
        competitors: [
          { id: '23', homeAway: 'home', score: String(scores[0]), team: { abbreviation: 'PIT' } },
          { id: '7', homeAway: 'away', score: String(scores[1]), team: { abbreviation: 'DEN' } },
        ],
        situation: situation as EspnScoreboardEvent['competitions'][number]['situation'],
      },
    ],
  };
}

describe('parseGameSituation (live ESPN payloads)', () => {
  it('away team with the ball: yardLine counts from the home goal line, so it equals yards to the endzone', () => {
    const live = event(
      { name: 'STATUS_IN_PROGRESS', clock: 852, displayClock: '14:12' },
      { down: 4, yardLine: 70, distance: 6, downDistanceText: '4th & 6 at DEN 30', possession: '7', isRedZone: false, lastPlay: { type: { text: 'Pass Incompletion' } } },
    );
    expect(parseGameSituation(live)).toEqual({
      phase: 'play',
      period: 3,
      clockSeconds: 852,
      possession: 'DEN',
      yardsToEndzone: 70,
      down: 4,
      distance: 6,
      goalToGo: false,
      offenseScoreDiff: -4,
    });
  });

  it('home team with the ball: yards to the endzone = 100 - yardLine', () => {
    const live = event({ name: 'STATUS_IN_PROGRESS' }, { down: 1, yardLine: 67, distance: 10, downDistanceText: '1st & 10 at DEN 33', possession: '23' });
    expect(parseGameSituation(live)).toMatchObject({ possession: 'PIT', yardsToEndzone: 33, down: 1, distance: 10, offenseScoreDiff: 4 });
  });

  it('reads goal-to-go from the text', () => {
    const live = event({ name: 'STATUS_IN_PROGRESS' }, { down: 1, yardLine: 4, distance: 4, downDistanceText: '1st & Goal at PIT 4', possession: '7' });
    expect(parseGameSituation(live)).toMatchObject({ yardsToEndzone: 4, goalToGo: true });
  });

  it('halftime is its own phase', () => {
    const live = event({ name: 'STATUS_HALFTIME', period: 2, displayClock: '0:00' }, { down: 1, yardLine: 60, distance: 1, isRedZone: false, lastPlay: { type: { text: 'End of Half' } } });
    expect(parseGameSituation(live).phase).toBe('halftime');
  });

  it('end of quarter, official timeouts and "no snap pending" (down -1, after scores/before kickoffs) are breaks', () => {
    expect(parseGameSituation(event({ name: 'STATUS_END_PERIOD' }, { down: 2, yardLine: 42, distance: 6, possession: '7' })).phase).toBe('break');
    expect(parseGameSituation(event({ name: 'STATUS_IN_PROGRESS' }, { down: -1, yardLine: 35, distance: 0, possession: '23', lastPlay: { type: { text: 'Official Timeout' } } })).phase).toBe('break');
    expect(parseGameSituation(event({ name: 'STATUS_IN_PROGRESS' }, { down: -1, yardLine: 100, distance: 10, isRedZone: true, lastPlay: { type: { text: 'Field Goal Good' } } }))).toMatchObject({
      phase: 'break',
      yardsToEndzone: null,
      down: null,
    });
    expect(parseGameSituation(event({ name: 'STATUS_IN_PROGRESS' }, { down: 2, yardLine: 30, distance: 5, possession: '7', lastPlay: { type: { text: 'Timeout' } } })).phase).toBe('break');
  });

  it('a snap after a kickoff without possession is play, with unknown possession and field position', () => {
    const live = event({ name: 'STATUS_IN_PROGRESS' }, { down: 1, yardLine: 72, distance: 10, downDistanceText: '1st & 10 at DEN 28', lastPlay: { type: { text: 'Kickoff' } } });
    expect(parseGameSituation(live)).toMatchObject({ phase: 'play', possession: null, yardsToEndzone: null, down: 1 });
  });

  it('pre and post games', () => {
    expect(parseGameSituation(event({ name: 'STATUS_SCHEDULED', state: 'pre' }, undefined)).phase).toBe('pre');
    expect(parseGameSituation(event({ name: 'STATUS_FINAL', state: 'post' }, undefined)).phase).toBe('post');
  });
});

describe('parseGameSituation (simulation payloads)', () => {
  it('uses yardsToEndzone and parses down & distance from the text when numbers are missing', () => {
    const sim = event({ name: 'STATUS_IN_PROGRESS', displayClock: '1:48', period: 4 }, { possession: '23', yardsToEndzone: 8, downDistanceText: '3rd & Goal at DEN 8', isRedZone: true });
    expect(parseGameSituation(sim)).toMatchObject({ phase: 'play', period: 4, clockSeconds: 108, possession: 'PIT', yardsToEndzone: 8, down: 3, distance: 8, goalToGo: true });
  });

  it('a sim situation without down text or possession (between plays) is a break', () => {
    const sim = event({ name: 'STATUS_IN_PROGRESS' }, { lastPlay: { type: { text: 'Extra Point Good' } } });
    expect(parseGameSituation(sim).phase).toBe('break');
  });
});
