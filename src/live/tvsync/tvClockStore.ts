import { initialTvClockState } from './tvClock';
import type { TvClockState } from './tvClock';

export const TV_CLOCK_STORAGE_KEY = 'watchparty-tvsync-v1';

/**
 * Pause und Halten gelten nur für die laufende Sitzung: nach so langer Zeit ist es ein neuer Abend,
 * nur die gemessene Verzögerung bleibt als Startwert.
 */
const SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

interface StoredTvClock {
  savedAt: number;
  state: TvClockState;
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function sanitize(raw: unknown): TvClockState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = raw as Record<string, unknown>;
  const { delayMs, floorMs, paused, pausedAtMs, pausedAtRealMs, calibratedDelayMs } = candidate;
  if (!isFiniteNumber(delayMs) || delayMs < 0 || !isFiniteNumber(floorMs) || typeof paused !== 'boolean') return null;
  if (!isFiniteNumber(pausedAtMs) || !isFiniteNumber(pausedAtRealMs)) return null;
  if (calibratedDelayMs !== null && (!isFiniteNumber(calibratedDelayMs) || calibratedDelayMs < 0)) return null;
  return { delayMs, floorMs, paused, pausedAtMs, pausedAtRealMs, calibratedDelayMs };
}

/**
 * TV-Uhr nach Reload wiederherstellen, damit die Show am selben TV-Moment weiterläuft. Ohne
 * gespeicherten Stand startet sie mit `fallbackDelayMs` (Einstellung „Start-Verzögerung“).
 */
export function loadTvClockState(fallbackDelayMs: number, realNow: number): TvClockState {
  try {
    const raw = globalThis.localStorage?.getItem(TV_CLOCK_STORAGE_KEY);
    if (!raw) return initialTvClockState(fallbackDelayMs, realNow);
    const parsed = JSON.parse(raw) as Partial<StoredTvClock>;
    const state = sanitize(parsed.state);
    if (!state || !isFiniteNumber(parsed.savedAt)) return initialTvClockState(fallbackDelayMs, realNow);
    if (realNow - parsed.savedAt > SESSION_MAX_AGE_MS) {
      const startDelay = state.calibratedDelayMs ?? state.delayMs;
      return { ...initialTvClockState(startDelay, realNow), calibratedDelayMs: state.calibratedDelayMs };
    }
    return state;
  } catch {
    return initialTvClockState(fallbackDelayMs, realNow);
  }
}

export function saveTvClockState(state: TvClockState, realNow: number): void {
  try {
    const stored: StoredTvClock = { savedAt: realNow, state };
    globalThis.localStorage?.setItem(TV_CLOCK_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Speicher voll/privater Modus: Sync gilt dann nur bis zum Reload.
  }
}
