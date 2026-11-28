import { describe, expect, it } from 'vitest';
import { KeyedTimeline, SnapshotTimeline } from './timeline';

describe('SnapshotTimeline', () => {
  it('returns the latest response received at or before the asked time, never a later one', () => {
    const timeline = new SnapshotTimeline<{ score: number }>();
    timeline.record(100, { score: 0 });
    timeline.record(200, { score: 7 });
    expect(timeline.at(99)).toBeUndefined();
    expect(timeline.at(150)).toEqual({ score: 0 });
    expect(timeline.at(200)).toEqual({ score: 7 });
    expect(timeline.versionAt(150)).toBe(100);
    expect(timeline.versionAt(250)).toBe(200);
  });

  it('skips identical and out-of-order responses', () => {
    const timeline = new SnapshotTimeline<{ score: number }>();
    expect(timeline.record(100, { score: 0 })).toBe(true);
    expect(timeline.record(120, { score: 0 })).toBe(false);
    expect(timeline.record(90, { score: 3 })).toBe(false);
    expect(timeline.versionAt(500)).toBe(100);
  });

  it('keeps the object identity stable between reads', () => {
    const timeline = new SnapshotTimeline<{ score: number }>();
    timeline.record(100, { score: 0 });
    expect(timeline.at(110)).toBe(timeline.at(140));
  });

  it('prunes everything older than the snapshot still needed at the asked time', () => {
    const timeline = new SnapshotTimeline<number>();
    [100, 200, 300, 400].forEach((asOf) => timeline.record(asOf, asOf));
    timeline.prune(320);
    expect(timeline.earliest()).toBe(300);
    expect(timeline.at(320)).toBe(300);
    expect(timeline.at(450)).toBe(400);
  });

  it('serializes and restores', () => {
    const timeline = new SnapshotTimeline<number>();
    timeline.record(100, 1);
    timeline.record(200, 2);
    const restored = SnapshotTimeline.restore(timeline.serialize());
    expect(restored.at(150)).toBe(1);
    expect(restored.record(250, 2)).toBe(false);
  });
});

describe('KeyedTimeline', () => {
  const stats = (entries: Record<string, number>) =>
    Object.fromEntries(Object.entries(entries).map(([player, points]) => [player, { pts: points }]));

  it('stores only changed keys and rebuilds the state at any buffered time', () => {
    const timeline = new KeyedTimeline<{ pts: number }>();
    timeline.record(100, stats({ allen: 0, kelce: 0 }));
    expect(timeline.record(200, stats({ allen: 6, kelce: 0 }))).toBe(true);
    expect(timeline.record(300, stats({ allen: 6, kelce: 0 }))).toBe(false);
    timeline.record(400, stats({ allen: 6, kelce: 8, nacua: 2 }));

    expect(timeline.at(50)).toBeUndefined();
    expect(timeline.at(150)).toEqual(stats({ allen: 0, kelce: 0 }));
    expect(timeline.at(250)).toEqual(stats({ allen: 6, kelce: 0 }));
    expect(timeline.at(450)).toEqual(stats({ allen: 6, kelce: 8, nacua: 2 }));
    expect(timeline.serialize()?.changes.map((change) => Object.keys(change.set))).toEqual([['allen'], ['kelce', 'nacua']]);
  });

  it('handles removed keys', () => {
    const timeline = new KeyedTimeline<{ pts: number }>();
    timeline.record(100, stats({ allen: 1, kelce: 2 }));
    timeline.record(200, stats({ allen: 1 }));
    expect(timeline.at(150)).toEqual(stats({ allen: 1, kelce: 2 }));
    expect(timeline.at(250)).toEqual(stats({ allen: 1 }));
  });

  it('returns the same object while nothing new is due and reports versions', () => {
    const timeline = new KeyedTimeline<{ pts: number }>();
    timeline.record(100, stats({ allen: 0 }));
    timeline.record(200, stats({ allen: 6 }));
    expect(timeline.at(210)).toBe(timeline.at(290));
    expect(timeline.versionAt(150)).toBe(100);
    expect(timeline.versionAt(210)).toBe(200);
  });

  it('folds old changes into the base on prune without changing what is visible', () => {
    const timeline = new KeyedTimeline<{ pts: number }>();
    timeline.record(100, stats({ allen: 0 }));
    timeline.record(200, stats({ allen: 6 }));
    timeline.record(300, stats({ allen: 12 }));
    timeline.prune(250);
    expect(timeline.earliest()).toBe(200);
    expect(timeline.at(250)).toEqual(stats({ allen: 6 }));
    expect(timeline.at(300)).toEqual(stats({ allen: 12 }));
  });

  it('serializes and restores including change detection', () => {
    const timeline = new KeyedTimeline<{ pts: number }>();
    timeline.record(100, stats({ allen: 0 }));
    timeline.record(200, stats({ allen: 6 }));
    const restored = KeyedTimeline.restore(timeline.serialize()!);
    expect(restored.at(150)).toEqual(stats({ allen: 0 }));
    expect(restored.record(300, stats({ allen: 6 }))).toBe(false);
    expect(restored.record(300, stats({ allen: 7 }))).toBe(true);
  });
});
