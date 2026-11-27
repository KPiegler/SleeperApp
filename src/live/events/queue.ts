import type { LiveEvent } from './types';

export interface InsertQueueOptions {
  /** Mindestpause zwischen zwei Inserts (Echtzeit), damit der Screen atmen kann. */
  minGapMs: number;
  /** Inserts, die länger warten, werden verworfen (z.B. Rückstau nach Laptop-Schlaf). */
  maxWaitMs: number;
  maxLength: number;
}

interface QueuedEvent {
  event: LiveEvent;
  enqueuedAt: number;
}

const HISTORY_LIMIT = 200;

/**
 * Warteschlange für Einblendungen: nichts überschreibt ein laufendes Insert, wichtigere
 * Ereignisse kommen zuerst, Duplikate werden ignoriert. Zeiten sind Echtzeit-ms.
 */
export class InsertQueue {
  private queue: QueuedEvent[] = [];
  private active: LiveEvent | null = null;
  private lastFinishedAt = -Infinity;
  private readonly seen = new Set<string>();
  private readonly log: LiveEvent[] = [];

  constructor(private readonly options: InsertQueueOptions) {}

  enqueue(events: LiveEvent[], now: number): void {
    for (const event of events) {
      if (this.seen.has(event.id)) continue;
      this.seen.add(event.id);
      this.log.unshift(event);
      this.queue.push({ event, enqueuedAt: now });
    }
    this.log.splice(HISTORY_LIMIT);
    this.queue.sort((a, b) => b.event.priority - a.event.priority || a.enqueuedAt - b.enqueuedAt);
    this.queue.splice(this.options.maxLength);
  }

  /** Nächstes Insert, falls gerade keins läuft und die Mindestpause vorbei ist. */
  next(now: number): LiveEvent | null {
    if (this.active) return null;
    if (now - this.lastFinishedAt < this.options.minGapMs) return null;
    this.queue = this.queue.filter((q) => now - q.enqueuedAt <= this.options.maxWaitMs);
    const upcoming = this.queue.shift();
    if (!upcoming) return null;
    this.active = upcoming.event;
    return upcoming.event;
  }

  finishActive(now: number): void {
    this.active = null;
    this.lastFinishedAt = now;
  }

  getActive(): LiveEvent | null {
    return this.active;
  }

  pending(): LiveEvent[] {
    return this.queue.map((q) => q.event);
  }

  /** Alle bisher erkannten Ereignisse, neueste zuerst (für Timeline und Recap). */
  history(): LiveEvent[] {
    return [...this.log];
  }

  /** Markiert Ereignisse als bereits gesehen (z.B. nach Reload aus dem gespeicherten Zustand). */
  markSeen(ids: Iterable<string>): void {
    for (const id of ids) this.seen.add(id);
  }

  restoreHistory(events: LiveEvent[]): void {
    for (const event of events) {
      this.seen.add(event.id);
      this.log.push(event);
    }
    this.log.splice(HISTORY_LIMIT);
  }

  reset(): void {
    this.queue = [];
    this.active = null;
    this.lastFinishedAt = -Infinity;
    this.seen.clear();
    this.log.splice(0);
  }
}
