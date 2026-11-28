/**
 * Zeitachsen-Puffer für die TV-Sync: jede Antwort einer Datenquelle wird mit ihrem Eingangszeitpunkt
 * (`asOf`) abgelegt; abgefragt wird der Stand zu einer früheren Zeit (TV-Zeit). Eingang statt
 * Spielzeit ist bewusst konservativ: Daten erscheinen eher etwas später als im TV, nie früher.
 */

export interface TimelineEntry<T> {
  asOf: number;
  value: T;
}

/** Ganze Antworten (Scoreboard, Matchups); identische Folgeantworten werden nicht doppelt abgelegt. */
export class SnapshotTimeline<T> {
  private entries: TimelineEntry<T>[] = [];
  private lastJson: string | null = null;

  static restore<T>(entries: TimelineEntry<T>[]): SnapshotTimeline<T> {
    const timeline = new SnapshotTimeline<T>();
    for (const entry of [...entries].sort((a, b) => a.asOf - b.asOf)) timeline.record(entry.asOf, entry.value);
    return timeline;
  }

  /** Legt eine Antwort ab; `false`, wenn sie dem letzten Stand entspricht oder älter ist. */
  record(asOf: number, value: T): boolean {
    const last = this.entries[this.entries.length - 1];
    if (last && asOf < last.asOf) return false;
    const json = JSON.stringify(value);
    if (json === this.lastJson) return false;
    this.lastJson = json;
    this.entries.push({ asOf, value });
    return true;
  }

  /** Stand zur Zeit `time` (gleiche Objekt-Identität, solange sich nichts ändert). */
  at(time: number): T | undefined {
    return this.entryAt(time)?.value;
  }

  /** Eingangszeit des Stands zur Zeit `time` - ändert sie sich, gibt es Neues. */
  versionAt(time: number): number | null {
    return this.entryAt(time)?.asOf ?? null;
  }

  earliest(): number | null {
    return this.entries[0]?.asOf ?? null;
  }

  latest(): T | undefined {
    return this.entries[this.entries.length - 1]?.value;
  }

  /** Verwirft alles vor dem Stand zur Zeit `time` - der wird noch gebraucht. */
  prune(time: number): void {
    const index = this.indexAt(time);
    if (index > 0) this.entries = this.entries.slice(index);
  }

  serialize(): TimelineEntry<T>[] {
    return [...this.entries];
  }

  private entryAt(time: number): TimelineEntry<T> | undefined {
    const index = this.indexAt(time);
    return index >= 0 ? this.entries[index] : undefined;
  }

  private indexAt(time: number): number {
    for (let index = this.entries.length - 1; index >= 0; index -= 1) {
      if (this.entries[index].asOf <= time) return index;
    }
    return -1;
  }
}

export interface KeyedChange<V> {
  asOf: number;
  set: Record<string, V>;
  removed: string[];
}

export interface SerializedKeyedTimeline<V> {
  baseAsOf: number;
  base: Record<string, V>;
  changes: KeyedChange<V>[];
}

/**
 * Große Schlüssel-Antworten (Wochen-Stats aller NFL-Spieler) als Basis + Änderungen je Eingang:
 * pro Antwort ändern sich nur wenige Spieler, so bleibt der Puffer klein genug zum Speichern.
 */
export class KeyedTimeline<V> {
  private baseAsOf: number | null = null;
  private base: Record<string, V> = {};
  private changes: KeyedChange<V>[] = [];
  private latestJson = new Map<string, string>();
  private cache: { appliedCount: number; baseAsOf: number; value: Record<string, V> } | null = null;

  static restore<V>(serialized: SerializedKeyedTimeline<V>): KeyedTimeline<V> {
    const timeline = new KeyedTimeline<V>();
    timeline.baseAsOf = serialized.baseAsOf;
    timeline.base = serialized.base;
    timeline.changes = [...serialized.changes].sort((a, b) => a.asOf - b.asOf);
    const latest = timeline.materialize(timeline.changes.length);
    for (const [key, value] of Object.entries(latest)) timeline.latestJson.set(key, JSON.stringify(value));
    return timeline;
  }

  record(asOf: number, value: Record<string, V>): boolean {
    if (this.baseAsOf === null) {
      this.baseAsOf = asOf;
      this.base = value;
      for (const [key, entry] of Object.entries(value)) this.latestJson.set(key, JSON.stringify(entry));
      return true;
    }
    const lastAsOf = this.changes[this.changes.length - 1]?.asOf ?? this.baseAsOf;
    if (asOf < lastAsOf) return false;
    const set: Record<string, V> = {};
    for (const [key, entry] of Object.entries(value)) {
      const json = JSON.stringify(entry);
      if (this.latestJson.get(key) !== json) {
        set[key] = entry;
        this.latestJson.set(key, json);
      }
    }
    const removed = [...this.latestJson.keys()].filter((key) => !(key in value));
    for (const key of removed) this.latestJson.delete(key);
    if (Object.keys(set).length === 0 && removed.length === 0) return false;
    this.changes.push({ asOf, set, removed });
    return true;
  }

  at(time: number): Record<string, V> | undefined {
    if (this.baseAsOf === null || time < this.baseAsOf) return undefined;
    const appliedCount = this.appliedCountAt(time);
    if (this.cache && this.cache.appliedCount === appliedCount && this.cache.baseAsOf === this.baseAsOf) return this.cache.value;
    const value = this.materialize(appliedCount);
    this.cache = { appliedCount, baseAsOf: this.baseAsOf, value };
    return value;
  }

  versionAt(time: number): number | null {
    if (this.baseAsOf === null || time < this.baseAsOf) return null;
    const appliedCount = this.appliedCountAt(time);
    return appliedCount > 0 ? this.changes[appliedCount - 1].asOf : this.baseAsOf;
  }

  earliest(): number | null {
    return this.baseAsOf;
  }

  /** Faltet alle Änderungen bis `time` in die Basis. */
  prune(time: number): void {
    if (this.baseAsOf === null || time < this.baseAsOf) return;
    const appliedCount = this.appliedCountAt(time);
    if (appliedCount === 0) return;
    const folded = this.at(time) ?? this.base;
    this.baseAsOf = this.changes[appliedCount - 1].asOf;
    this.base = folded;
    this.changes = this.changes.slice(appliedCount);
    this.cache = { appliedCount: 0, baseAsOf: this.baseAsOf, value: folded };
  }

  serialize(): SerializedKeyedTimeline<V> | null {
    if (this.baseAsOf === null) return null;
    return { baseAsOf: this.baseAsOf, base: this.base, changes: [...this.changes] };
  }

  private appliedCountAt(time: number): number {
    let count = 0;
    while (count < this.changes.length && this.changes[count].asOf <= time) count += 1;
    return count;
  }

  private materialize(appliedCount: number): Record<string, V> {
    const value: Record<string, V> = { ...this.base };
    for (const change of this.changes.slice(0, appliedCount)) {
      Object.assign(value, change.set);
      for (const key of change.removed) delete value[key];
    }
    return value;
  }
}
