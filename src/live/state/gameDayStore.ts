import type { EngineState } from '../events/detectors';
import type { LiveEvent } from '../events/types';

export interface GameDayKey {
  source: 'live' | 'sim';
  leagueId: string;
  season: string;
  week: number;
}

export interface GameDayState {
  engine: EngineState;
  seenPlayIds: Set<string>;
  baselinedEvents: Set<string>;
  history: LiveEvent[];
}

interface StoredGameDay {
  savedAt: number;
  engine: {
    fired: string[];
    flips: EngineState['flips'];
    winProbHistory: EngineState['winProbHistory'];
    swingCooldownUntil: EngineState['swingCooldownUntil'];
    raceStatus: EngineState['raceStatus'];
    racePending: EngineState['racePending'];
    tableOrder?: EngineState['tableOrder'];
    tableShownAt?: EngineState['tableShownAt'];
  };
  seenPlayIds: string[];
  baselinedEvents: string[];
  history: LiveEvent[];
}

/** Gespeicherter Spieltag-Zustand gilt einen Tag lang - danach ist es ein neuer Spieltag. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const HISTORY_LIMIT = 100;

function storageKey(key: GameDayKey): string {
  return `watchparty-gameday-v1:${key.source}:${key.leagueId}:${key.season}:${key.week}`;
}

/**
 * Spieltag-Gedächtnis im Browser: nach Absturz/Reload geht die Show nahtlos weiter, ohne bereits
 * gezeigte Alerts zu wiederholen.
 */
export function saveGameDay(key: GameDayKey, state: GameDayState, now = Date.now()): void {
  const stored: StoredGameDay = {
    savedAt: now,
    engine: {
      fired: [...state.engine.fired],
      flips: state.engine.flips,
      winProbHistory: state.engine.winProbHistory,
      swingCooldownUntil: state.engine.swingCooldownUntil,
      raceStatus: state.engine.raceStatus,
      racePending: state.engine.racePending,
      tableOrder: state.engine.tableOrder,
      tableShownAt: state.engine.tableShownAt,
    },
    seenPlayIds: [...state.seenPlayIds],
    baselinedEvents: [...state.baselinedEvents],
    history: state.history.slice(0, HISTORY_LIMIT),
  };
  try {
    localStorage.setItem(storageKey(key), JSON.stringify(stored));
  } catch {
    // Speicher voll/nicht verfügbar - die Show läuft weiter, nur ohne Wiederaufnahme nach Reload.
  }
}

export function loadGameDay(key: GameDayKey, now = Date.now()): GameDayState | null {
  try {
    const raw = localStorage.getItem(storageKey(key));
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredGameDay;
    if (typeof stored?.savedAt !== 'number' || now - stored.savedAt > MAX_AGE_MS) return null;
    return {
      engine: {
        fired: new Set(stored.engine?.fired ?? []),
        flips: stored.engine?.flips ?? {},
        winProbHistory: stored.engine?.winProbHistory ?? {},
        swingCooldownUntil: stored.engine?.swingCooldownUntil ?? {},
        raceStatus: stored.engine?.raceStatus ?? {},
        racePending: stored.engine?.racePending ?? {},
        tableOrder: stored.engine?.tableOrder ?? null,
        tableShownAt: stored.engine?.tableShownAt ?? null,
      },
      seenPlayIds: new Set(stored.seenPlayIds ?? []),
      baselinedEvents: new Set(stored.baselinedEvents ?? []),
      history: Array.isArray(stored.history) ? stored.history : [],
    };
  } catch {
    return null;
  }
}

export function clearGameDay(key: GameDayKey): void {
  try {
    localStorage.removeItem(storageKey(key));
  } catch {
    // nichts zu tun
  }
}
