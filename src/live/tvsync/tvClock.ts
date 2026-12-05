/**
 * TV-Uhr der Watchparty: zeigt die Show so viele Sekunden hinter live, wie der Fernseher
 * (Stream/RedZone) hinterherhinkt. Läuft nie rückwärts: wird die Verzögerung größer, bleibt die
 * Show-Zeit stehen, bis der TV aufgeholt hat - sonst würden Punkte zurückspringen und Alerts doppelt
 * feuern. Pause friert die Show-Zeit ein; beim Fortsetzen wächst die Verzögerung um die Pausenlänge.
 */

/** Größte einstellbare Verzögerung (Pausen können sie darüber hinaus wachsen lassen). */
export const MAX_DELAY_MS = 10 * 60 * 1000;

export interface TvClockState {
  /** Ziel-Verzögerung gegenüber live in ms. */
  delayMs: number;
  /** Show-Zeit, unter die die Uhr nicht zurückfällt (Halten nach Vergrößern der Verzögerung). */
  floorMs: number;
  paused: boolean;
  /** Eingefrorene Show-Zeit während der Pause. */
  pausedAtMs: number;
  /** Echtzeit des Pausenbeginns: so lange stand auch der TV. */
  pausedAtRealMs: number;
  /** Zuletzt gemessene Verzögerung inkl. Sicherheitsabstand; Ziel von „Zum TV“. */
  calibratedDelayMs: number | null;
}

export interface TvClockSnapshot {
  /** Show-Zeit (Feed-Zeit, die gerade im TV läuft). */
  time: number;
  /** Tatsächlicher Abstand zu live in ms (beim Halten/Pausieren größer als das Ziel). */
  behindMs: number;
  targetDelayMs: number;
  paused: boolean;
  /** Show-Zeit steht, weil die Verzögerung vergrößert wurde. */
  holding: boolean;
  calibratedDelayMs: number | null;
}

type Listener = (snapshot: TvClockSnapshot) => void;

const clampDelay = (delayMs: number) => Math.round(Math.min(MAX_DELAY_MS, Math.max(0, delayMs)));

export function initialTvClockState(delayMs: number, realNow: number): TvClockState {
  return { delayMs: clampDelay(delayMs), floorMs: 0, paused: false, pausedAtMs: realNow, pausedAtRealMs: realNow, calibratedDelayMs: null };
}

export class TvClock {
  private state: TvClockState;
  private readonly listeners = new Set<Listener>();

  constructor(
    initial: TvClockState,
    private readonly realNow: () => number = () => Date.now(),
    private readonly onChange: (state: TvClockState) => void = () => {},
  ) {
    this.state = { ...initial };
  }

  now(): number {
    if (this.state.paused) return this.state.pausedAtMs;
    return Math.max(this.state.floorMs, this.realNow() - this.state.delayMs);
  }

  getState(): TvClockState {
    return { ...this.state };
  }

  snapshot(): TvClockSnapshot {
    const time = this.now();
    const real = this.realNow();
    return {
      time,
      behindMs: real - time,
      targetDelayMs: this.state.delayMs,
      paused: this.state.paused,
      holding: !this.state.paused && time > real - this.state.delayMs,
      calibratedDelayMs: this.state.calibratedDelayMs,
    };
  }

  /** Neue Ziel-Verzögerung; setzt eine Pause fort. Größer = Show hält an, kleiner = Show springt vor. */
  setDelay(delayMs: number): void {
    this.update({ floorMs: this.now(), delayMs: clampDelay(delayMs), paused: false });
  }

  /** Feinkorrektur „TV ist früher/später“ relativ zum aktuellen Ziel. */
  nudge(deltaMs: number): void {
    this.setDelay(this.state.delayMs + deltaMs);
  }

  pause(): void {
    if (this.state.paused) return;
    this.update({ paused: true, pausedAtMs: this.now(), pausedAtRealMs: this.realNow() });
  }

  /** Weiter ab dem eingefrorenen Moment - die Ziel-Verzögerung wächst um die Pausenlänge. */
  resume(): void {
    if (!this.state.paused) return;
    const pausedForMs = Math.max(0, this.realNow() - this.state.pausedAtRealMs);
    this.update({ paused: false, floorMs: this.state.pausedAtMs, delayMs: this.state.delayMs + pausedForMs });
  }

  togglePause(): void {
    if (this.state.paused) this.resume();
    else this.pause();
  }

  /** Messergebnis übernehmen (bereits inkl. Sicherheitsabstand). */
  applyCalibration(delayMs: number): void {
    const calibrated = clampDelay(delayMs);
    this.state = { ...this.state, calibratedDelayMs: calibrated };
    this.setDelay(calibrated);
  }

  /** Zurück auf die zuletzt gemessene Verzögerung, z.B. nachdem am TV auf live gesprungen wurde. */
  jumpToCalibrated(): void {
    if (this.state.calibratedDelayMs !== null) this.setDelay(this.state.calibratedDelayMs);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private update(patch: Partial<TvClockState>): void {
    this.state = { ...this.state, ...patch };
    this.onChange(this.getState());
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}
