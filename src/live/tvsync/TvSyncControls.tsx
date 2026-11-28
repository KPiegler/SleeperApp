import type { DelayedFeed } from './delayedFeed';
import { formatDelay, useTvSync } from './useTvSync';
import './tvSync.css';

const NUDGES = [-5, -1, 1, 5];

/**
 * Steuerleiste der TV-Sync in der Show: Abstand zum Live-Geschehen, Pause (wenn am TV pausiert wird),
 * Feinkorrektur und Zugang zur Messung. „+“ heißt: der TV liegt weiter zurück.
 */
export function TvSyncControls({ tv, onOpenSync }: { tv: DelayedFeed; onOpenSync(): void }) {
  const { clock } = useTvSync(tv);
  const { calibratedDelayMs, targetDelayMs } = clock;
  const offCalibration = calibratedDelayMs !== null && Math.abs(targetDelayMs - calibratedDelayMs) >= 1000;

  return (
    <div className="tvs-controls" role="region" aria-label="TV-Sync">
      <span className="tvs-tag">TV</span>
      <span className="tvs-delay" aria-live="polite">
        {clock.paused ? 'pausiert' : clock.holding ? `hält · ${formatDelay(targetDelayMs)}` : `${formatDelay(clock.behindMs)} hinter live`}
      </span>
      <button
        type="button"
        className="tvs-btn"
        onClick={() => tv.clock.togglePause()}
        aria-label={clock.paused ? 'TV-Sync fortsetzen' : 'TV-Sync pausieren'}
        title="Leertaste"
      >
        {clock.paused ? '▶' : '❚❚'}
      </button>
      {NUDGES.map((seconds) => (
        <button
          key={seconds}
          type="button"
          className="tvs-btn"
          onClick={() => tv.clock.nudge(seconds * 1000)}
          aria-label={seconds > 0 ? `TV ist ${seconds} s später` : `TV ist ${-seconds} s früher`}
        >
          {seconds > 0 ? `+${seconds}` : `−${-seconds}`}
        </button>
      ))}
      {offCalibration && (
        <button type="button" className="tvs-btn" onClick={() => tv.clock.jumpToCalibrated()} title="Auf die zuletzt gemessene Verzögerung">
          Zum TV
        </button>
      )}
      <button type="button" className="tvs-btn tvs-btn-primary" onClick={onOpenSync}>
        Messen
      </button>
    </div>
  );
}

/**
 * Hinweis, solange die Show nicht normal mitläuft (pausiert, hält an, wartet auf den TV). Bleibt
 * sichtbar, auch wenn die Steuerleiste im Leerlauf ausblendet.
 */
export function TvSyncStatus({ tv }: { tv: DelayedFeed }) {
  const { clock, status } = useTvSync(tv);
  let text: string | null = null;
  if (clock.paused) text = 'TV-Sync pausiert · Leertaste setzt fort';
  else if (status.waiting)
    text = status.waitingRemainingMs !== null ? `Synchronisiere mit TV · noch ${formatDelay(status.waitingRemainingMs)}` : 'Synchronisiere mit TV…';
  else if (clock.holding) text = `Show wartet, bis der TV aufholt · ${formatDelay(clock.targetDelayMs - clock.behindMs)}`;
  if (!text) return null;
  return (
    <p className="tvs-status" role="status">
      {text}
    </p>
  );
}
