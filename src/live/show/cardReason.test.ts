import { describe, expect, it } from 'vitest';
import { createMockShowModel } from './mockModel';
import { cardReason } from './cardReason';

describe('cardReason', () => {
  const matchup = createMockShowModel().matchups[0];

  it('uses the director reason when there is one', () => {
    expect(cardReason({ ...matchup, closeness: 0.9 }, 'Touchdown Kelce · vor 40 s')).toBe('Touchdown Kelce · vor 40 s');
  });

  it('calls an empty-reason 50/50 matchup close instead of "Klar verteilt"', () => {
    expect(cardReason({ ...matchup, closeness: 0.95 }, '')).toMatch(/^Knapp · \d+,\d\d Pkt\.$/);
  });

  it('calls a lopsided matchup "Klar verteilt"', () => {
    expect(cardReason({ ...matchup, closeness: 0.3 }, '')).toBe('Klar verteilt');
    expect(cardReason({ ...matchup, closeness: 0.3 }, undefined)).toBe('Klar verteilt');
  });

  it('says "Final" for a finished matchup', () => {
    expect(cardReason({ ...matchup, finished: true }, 'Touchdown')).toBe('Final');
  });
});
