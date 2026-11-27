import { describe, expect, it } from 'vitest';
import { InsertQueue } from './queue';
import type { LiveEvent } from './types';

function event(id: string, priority: number, extra: Partial<LiveEvent> = {}): LiveEvent {
  return {
    id,
    type: 'teamMilestone',
    priority,
    style: 'cornerBug',
    occurredAt: 0,
    matchupId: 1,
    rosterIds: [1],
    headline: id,
    detail: '',
    threshold: 100,
    points: 100,
    ...extra,
  } as LiveEvent;
}

describe('InsertQueue', () => {
  it('never overwrites: a second touchdown waits for the first to finish', () => {
    const queue = new InsertQueue({ minGapMs: 1000, maxWaitMs: 60_000, maxLength: 10 });
    queue.enqueue([event('td1', 100), event('td2', 100)], 0);
    expect(queue.next(0)?.id).toBe('td1');
    expect(queue.next(100)).toBeNull();
    queue.finishActive(5_000);
    expect(queue.next(5_500)).toBeNull();
    expect(queue.next(6_000)?.id).toBe('td2');
  });

  it('serves the highest priority first, oldest first within a priority', () => {
    const queue = new InsertQueue({ minGapMs: 0, maxWaitMs: 60_000, maxLength: 10 });
    queue.enqueue([event('low', 10), event('high', 90), event('mid', 50), event('high2', 90)], 0);
    const order: string[] = [];
    for (let t = 0; t < 5; t++) {
      const next = queue.next(t * 10);
      if (next) order.push(next.id);
      queue.finishActive(t * 10);
    }
    expect(order).toEqual(['high', 'high2', 'mid', 'low']);
  });

  it('ignores duplicates by id, including already shown ones', () => {
    const queue = new InsertQueue({ minGapMs: 0, maxWaitMs: 60_000, maxLength: 10 });
    queue.enqueue([event('a', 10)], 0);
    queue.enqueue([event('a', 10)], 1);
    expect(queue.next(2)?.id).toBe('a');
    queue.finishActive(3);
    queue.enqueue([event('a', 10)], 4);
    expect(queue.next(5)).toBeNull();
  });

  it('drops inserts that waited too long (e.g. after laptop sleep) except they stay in history', () => {
    const queue = new InsertQueue({ minGapMs: 0, maxWaitMs: 1_000, maxLength: 10 });
    queue.enqueue([event('old', 10)], 0);
    expect(queue.next(5_000)).toBeNull();
    expect(queue.history().map((e) => e.id)).toContain('old');
  });

  it('keeps the queue bounded by dropping the lowest priority', () => {
    const queue = new InsertQueue({ minGapMs: 0, maxWaitMs: 60_000, maxLength: 2 });
    queue.enqueue([event('a', 10), event('b', 50), event('c', 90)], 0);
    expect(queue.pending().map((e) => e.id)).toEqual(['c', 'b']);
  });
});
