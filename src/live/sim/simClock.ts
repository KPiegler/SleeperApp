export interface SimClockState {
  /** Virtuelle Zeit (Zeitachse der Aufzeichnung) in ms. */
  time: number;
  speed: number;
  paused: boolean;
}

type Listener = (state: SimClockState) => void;

/**
 * Virtuelle Uhr der Simulation: läuft mit `speed`-facher Echtzeit über die Zeitachse der
 * Aufzeichnung, lässt sich pausieren und springen. `realNow` ist injizierbar für Tests.
 */
export class SimClock {
  private anchorVirtual: number;
  private anchorReal: number;
  private speed: number;
  private paused: boolean;
  private readonly listeners = new Set<Listener>();

  constructor(
    startTime: number,
    private readonly bounds: { start: number; end: number },
    options: { speed?: number; paused?: boolean } = {},
    private readonly realNow: () => number = () => Date.now(),
  ) {
    this.anchorVirtual = startTime;
    this.anchorReal = realNow();
    this.speed = options.speed ?? 1;
    this.paused = options.paused ?? false;
  }

  now(): number {
    if (this.paused) return this.anchorVirtual;
    const virtual = this.anchorVirtual + (this.realNow() - this.anchorReal) * this.speed;
    return Math.min(virtual, this.bounds.end);
  }

  getState(): SimClockState {
    return { time: this.now(), speed: this.speed, paused: this.paused };
  }

  setSpeed(speed: number): void {
    this.reanchor();
    this.speed = speed;
    this.emit();
  }

  setPaused(paused: boolean): void {
    this.reanchor();
    this.paused = paused;
    this.emit();
  }

  seek(time: number): void {
    this.anchorVirtual = Math.max(this.bounds.start, Math.min(time, this.bounds.end));
    this.anchorReal = this.realNow();
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private reanchor(): void {
    this.anchorVirtual = this.now();
    this.anchorReal = this.realNow();
  }

  private emit(): void {
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }
}
