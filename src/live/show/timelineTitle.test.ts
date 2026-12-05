import { describe, expect, it } from 'vitest';
import { createMockShowModel } from './mockModel';
import { timelineTitle } from './timelineTitle';

describe('timelineTitle', () => {
  it('gives every event type a sentence-case title', () => {
    for (const event of createMockShowModel().recentEvents) {
      const title = timelineTitle(event);
      expect(title.length).toBeGreaterThan(0);
      expect(title).not.toBe(title.toUpperCase());
    }
  });

  it('names the milestone threshold and the big-play kind', () => {
    const events = createMockShowModel().recentEvents;
    expect(timelineTitle(events.find((event) => event.id === 'milestone-burrow-30')!)).toBe('30 Punkte');
    expect(timelineTitle(events.find((event) => event.id === 'int-jackson')!)).toBe('Interception');
  });
});
