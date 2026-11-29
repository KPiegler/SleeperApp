/**
 * Vorgezogene Freigaben für die TV-Sync: ein Wert (Punkte, Stats eines Spielers), der erst zur Zeit
 * `arrivalAt` im Zeitachsen-Puffer steht, gilt schon ab `releaseAt` - dem Moment, in dem der TV den
 * zugehörigen Spielzug gezeigt hat. Danach übernimmt der Puffer.
 */
interface EarlyRelease<V> {
  key: string;
  releaseAt: number;
  arrivalAt: number;
  value: V;
}

const NOTHING_ACTIVE: ReadonlyMap<string, never> = new Map<string, never>();

export class EarlyReleases<V> {
  /** In Eingangsreihenfolge: bei Überschneidung gewinnt der spätere Eingang (Stats sind kumulativ). */
  private releases: EarlyRelease<V>[] = [];
  private cache: { version: string; active: ReadonlyMap<string, V> } | null = null;

  /** Ohne Wirkung, wenn die Freigabe nicht vor dem Eingang läge. */
  add(key: string, releaseAt: number, arrivalAt: number, value: V): void {
    if (releaseAt >= arrivalAt) return;
    this.releases.push({ key, releaseAt, arrivalAt, value });
    this.cache = null;
  }

  /** Vorgezogene Werte zur Zeit `time`; gleiche Map-Identität, solange sich nichts ändert. */
  activeAt(time: number): ReadonlyMap<string, V> {
    const current = this.releases.filter((release) => release.releaseAt <= time && time < release.arrivalAt);
    if (current.length === 0) return NOTHING_ACTIVE;
    const version = versionOf(current);
    if (this.cache?.version !== version) this.cache = { version, active: new Map(current.map((release) => [release.key, release.value])) };
    return this.cache.active;
  }

  /** Ändert sich, sobald eine Freigabe beginnt oder endet - dann gibt es Neues für die Show. */
  versionAt(time: number): string {
    return versionOf(this.releases.filter((release) => release.releaseAt <= time && time < release.arrivalAt));
  }

  /** Verwirft Freigaben, deren Wert zur Zeit `time` im Puffer angekommen ist. */
  prune(time: number): void {
    const remaining = this.releases.filter((release) => release.arrivalAt > time);
    if (remaining.length === this.releases.length) return;
    this.releases = remaining;
    this.cache = null;
  }
}

function versionOf<V>(releases: EarlyRelease<V>[]): string {
  return releases.map((release) => `${release.key}@${release.arrivalAt}`).join('|');
}
