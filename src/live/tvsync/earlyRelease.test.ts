import { describe, expect, it } from 'vitest';
import { EarlyReleases } from './earlyRelease';

describe('EarlyReleases', () => {
  it('is active from its release until the value arrives in the buffer', () => {
    const releases = new EarlyReleases<number>();
    releases.add('wr1', 10, 30, 7.4);
    expect(releases.activeAt(9).size).toBe(0);
    expect(releases.activeAt(10).get('wr1')).toBe(7.4);
    expect(releases.activeAt(29).get('wr1')).toBe(7.4);
    expect(releases.activeAt(30).size).toBe(0);
  });

  it('prefers the newer arrival when two releases of a key overlap', () => {
    const releases = new EarlyReleases<number>();
    releases.add('wr1', 10, 40, 7.4);
    releases.add('wr1', 35, 55, 9.1);
    expect(releases.activeAt(20).get('wr1')).toBe(7.4);
    expect(releases.activeAt(37).get('wr1')).toBe(9.1);
    expect(releases.activeAt(45).get('wr1')).toBe(9.1);
  });

  it('ignores a release that would not be earlier than the arrival', () => {
    const releases = new EarlyReleases<number>();
    releases.add('wr1', 30, 30, 7.4);
    releases.add('wr1', 31, 30, 7.4);
    expect(releases.activeAt(30).size).toBe(0);
  });

  it('keeps the same map while nothing changes, a new one when the active set changes', () => {
    const releases = new EarlyReleases<number>();
    releases.add('wr1', 10, 30, 7.4);
    const first = releases.activeAt(12);
    expect(releases.activeAt(20)).toBe(first);
    expect(releases.versionAt(20)).toBe(releases.versionAt(12));
    releases.add('te1', 15, 30, 2);
    expect(releases.activeAt(20)).not.toBe(first);
    expect(releases.versionAt(20)).not.toBe(releases.versionAt(12));
    expect(releases.activeAt(31).size).toBe(0);
  });

  it('prune drops releases whose value has arrived', () => {
    const releases = new EarlyReleases<number>();
    releases.add('wr1', 10, 30, 7.4);
    releases.add('te1', 20, 50, 2);
    releases.prune(30);
    expect([...releases.activeAt(25).keys()]).toEqual(['te1']);
  });
});
