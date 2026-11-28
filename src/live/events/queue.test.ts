import { describe, expect, it } from 'vitest';
import { ev } from './fixtures';
import { MomentQueue, type MomentQueueOptions } from './queue';
import type { LiveEvent } from './types';

function milestone(id: string, priority: number, extra: Partial<LiveEvent> = {}): LiveEvent {
  return { ...ev.teamMilestone(id), priority, ...extra } as LiveEvent;
}

const SMART: MomentQueueOptions = { minGapMs: 0, maxWaitMs: 60_000, maxWaiting: 3, maxChips: 2, windowMs: 10_000, smart: true };
const ids = (events: LiveEvent[]) => events.map((event) => event.id);

describe('MomentQueue (smart off = one insert per event, as before)', () => {
  const PLAIN: MomentQueueOptions = { ...SMART, smart: false, maxWaiting: 10 };

  it('never overwrites: a second touchdown waits for the first to finish', () => {
    const queue = new MomentQueue({ ...PLAIN, minGapMs: 1000 });
    queue.enqueue([ev.touchdown('td1', 'a'), { ...ev.touchdown('td2', 'b'), matchupId: 2 } as LiveEvent], 0);
    expect(queue.next(0)?.headline.id).toBe('td1');
    expect(queue.next(100)).toBeNull();
    queue.finishActive(5_000);
    expect(queue.next(5_500)).toBeNull();
    expect(queue.next(6_000)?.headline.id).toBe('td2');
  });

  it('serves the highest priority first, oldest first within a priority', () => {
    const queue = new MomentQueue(PLAIN);
    queue.enqueue([milestone('low', 10), milestone('high', 90), milestone('mid', 50), milestone('high2', 90)], 0);
    const order: string[] = [];
    for (let t = 0; t < 5; t++) {
      const next = queue.next(t * 10);
      if (next) order.push(next.headline.id);
      queue.finishActive(t * 10);
    }
    expect(order).toEqual(['high', 'high2', 'mid', 'low']);
  });

  it('does not merge related events when smart alerts are off', () => {
    const queue = new MomentQueue(PLAIN);
    queue.enqueue([ev.touchdown('td', 'kelce'), ev.lead()], 0);
    expect(queue.next(0)?.chips).toEqual([]);
    queue.finishActive(1);
    expect(queue.next(2)?.headline.id).toBe('lead');
  });

  it('ignores duplicates by id, including already shown ones', () => {
    const queue = new MomentQueue(PLAIN);
    queue.enqueue([milestone('a', 10)], 0);
    queue.enqueue([milestone('a', 10)], 1);
    expect(queue.next(2)?.headline.id).toBe('a');
    queue.finishActive(3);
    queue.enqueue([milestone('a', 10)], 4);
    expect(queue.next(5)).toBeNull();
  });

  it('drops inserts that waited too long (e.g. after laptop sleep) but keeps them in history', () => {
    const queue = new MomentQueue({ ...PLAIN, maxWaitMs: 1_000 });
    queue.enqueue([milestone('old', 10)], 0);
    expect(queue.next(5_000)).toBeNull();
    expect(ids(queue.history())).toContain('old');
  });
});

describe('MomentQueue (smart alerts)', () => {
  it('follow-ups of the running moment enrich it in place (new revision, same moment)', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.touchdown('td', 'kelce')], 0);
    const first = queue.next(0)!;
    queue.enqueue([ev.lead()], 2_000);
    const active = queue.getActive()!;
    expect(active.id).toBe(first.id);
    expect(active.revision).toBe(first.revision + 1);
    expect(ids(active.chips)).toEqual(['lead']);
    expect(queue.next(2_100)).toBeNull();
    expect(queue.pending()).toEqual([]);
  });

  it('a more important late event takes over the headline and remembers what it replaced', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.lead()], 0);
    queue.next(0);
    queue.enqueue([ev.touchdown('td', 'kelce')], 3_000);
    const active = queue.getActive()!;
    expect(active.headline.id).toBe('td');
    expect(active.upgradedFrom?.id).toBe('lead');
    expect(ids(active.chips)).toEqual(['lead']);
  });

  it('starts a new moment once the window has passed', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.touchdown('td', 'kelce')], 0);
    queue.next(0);
    queue.enqueue([ev.lead()], 10_001);
    expect(queue.getActive()?.chips).toEqual([]);
    expect(queue.pending().map((moment) => moment.headline.id)).toEqual(['lead']);
  });

  it('honours a changed window (socket down → longer window)', () => {
    const queue = new MomentQueue(SMART);
    queue.configure({ windowMs: 30_000 });
    queue.enqueue([ev.touchdown('td', 'kelce')], 0);
    queue.next(0);
    queue.enqueue([ev.lead()], 25_000);
    expect(ids(queue.getActive()!.chips)).toEqual(['lead']);
  });

  it('merges waiting events of the same matchup into one pending moment', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([{ ...ev.touchdown('other', 'x'), matchupId: 5 } as LiveEvent], 0);
    queue.next(0);
    queue.enqueue([ev.lead(), ev.swing()], 1_000);
    queue.enqueue([ev.playerMilestone('m', 'kelce')], 2_000);
    expect(queue.pending()).toHaveLength(1);
    expect(queue.pending()[0].headline.id).toBe('lead');
    expect(ids(queue.pending()[0].chips)).toEqual(['m']);
  });

  it('all playoff seat changes of one batch become one moment', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.race('in:3', 3, 'in'), ev.race('out:4', 4, 'out')], 0);
    const moment = queue.next(0)!;
    expect(ids(moment.members)).toEqual(['in:3', 'out:4']);
    expect(queue.pending()).toEqual([]);
  });

  it('more than maxWaiting waiting moments: the least important go to the timeline only', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([{ ...ev.touchdown('busy', 'x'), matchupId: 99 } as LiveEvent], 0);
    queue.next(0);
    queue.enqueue([1, 2, 3, 4].map((matchupId) => milestone(`m${matchupId}`, 10 * matchupId, { matchupId })), 1_000);
    expect(queue.pending().map((moment) => moment.headline.id)).toEqual(['m4', 'm3', 'm2']);
    expect(ids(queue.history())).toContain('m1');
  });

  it('play-by-play touchdown after its socket touchdown: enriches the running moment, never a second insert', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat' })], 0);
    queue.next(0);
    queue.enqueue([ev.touchdown('td:401:55', 'kelce', { source: 'play', playText: 'TOUCHDOWN' })], 4_000);
    const active = queue.getActive()!;
    expect(active.headline.type === 'touchdown' && active.headline.playText).toBe('TOUCHDOWN');
    expect(queue.pending()).toEqual([]);
  });

  it('a late play-by-play touchdown after the moment ended stays timeline-only', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat' })], 0);
    queue.next(0);
    queue.finishActive(8_000);
    queue.enqueue([ev.touchdown('td:401:55', 'kelce', { source: 'play' })], 60_000);
    expect(queue.next(60_001)).toBeNull();
    expect(ids(queue.history())).toContain('td:401:55');
  });

  it('a second real touchdown of the same player still gets its own insert', () => {
    const queue = new MomentQueue(SMART);
    queue.enqueue([ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat' }), ev.touchdown('td:401:55', 'kelce', { source: 'play' })], 0);
    queue.next(0);
    queue.finishActive(8_000);
    queue.enqueue([ev.touchdown('td-stat:kelce:rec_td:2', 'kelce', { source: 'stat' })], 60_000);
    expect(queue.next(60_001)?.headline.id).toBe('td-stat:kelce:rec_td:2');
  });

  it('handoff: finishing pulls the next moment without the minimum gap', () => {
    const queue = new MomentQueue({ ...SMART, minGapMs: 5_000 });
    queue.enqueue([ev.touchdown('a', 'x'), { ...ev.lead('b'), matchupId: 2 } as LiveEvent], 0);
    queue.next(0);
    queue.finishActive(7_000);
    expect(queue.next(7_000, { handoff: true })?.headline.id).toBe('b');
  });
});

describe('MomentQueue: passer and receiver in different matchups', () => {
  it('the receiver’s touchdown joins the passer’s moment instead of opening a second insert', () => {
    const queue = new MomentQueue(SMART);
    const passer = ev.touchdown('td-stat:mahomes:pass_td:1', 'mahomes', { source: 'stat', stat: 'pass_td', nflTeam: 'KC', occurredAt: 1_000, matchupId: 2, rosterIds: [2] });
    const receiver = ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat', stat: 'rec_td', nflTeam: 'KC', occurredAt: 1_500, matchupId: 1, rosterIds: [1] });
    queue.enqueue([passer], 0);
    queue.enqueue([receiver], 400);
    const moment = queue.next(500);
    expect(moment?.headline).toMatchObject({ playerId: 'kelce', involvedPlayerIds: ['kelce', 'mahomes'] });
    queue.finishActive(9_000);
    expect(queue.next(9_000)).toBeNull();
  });
});

it('a late receiver counter after the passer’s insert ended is not swallowed (it is no duplicate)', () => {
  const queue = new MomentQueue(SMART);
  queue.enqueue([ev.touchdown('td-stat:mahomes:pass_td:1', 'mahomes', { source: 'stat', stat: 'pass_td', nflTeam: 'KC', occurredAt: 1_000, matchupId: 2, rosterIds: [2] })], 0);
  queue.next(0);
  queue.finishActive(100);
  queue.enqueue([ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat', stat: 'rec_td', nflTeam: 'KC', occurredAt: 3_000, matchupId: 1, rosterIds: [1] })], 200);
  expect(queue.next(200)?.headline.playerId).toBe('kelce');
});
