import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { formatPoints } from './format';
import { IDENTITY_EASE } from './identity';
import type { ShowMatchup } from './model';

/**
 * Änderung eines Werts (▲ grün / ▼ rot mit Betrag) für ein paar Sekunden: Punkte je Spieler, Tabellenplatz je Team.
 * Zentral je Schlüssel verfolgt, nicht in der Zeile: die Zeile wechselt nach einem TD oft ihre Form
 * (Live-Zeile → Seitenlinie, Konferenz → Spotlight) und würde die Änderung sonst verlieren.
 */

export const POINTS_DELTA_HOLD_MS = 4000;
const MIN_DELTA = 0.01;

interface PointsDeltaEntry {
  value: number;
  /** Wert zu Beginn der sichtbaren Änderung. */
  base: number;
  /** Zeitpunkt der letzten Änderung; null = keine Änderung zu zeigen. */
  changedAt: number | null;
}

export type PointsDeltaState = ReadonlyMap<string, PointsDeltaEntry>;

const round = (value: number) => Math.round(value * 100) / 100;

function isShown(entry: PointsDeltaEntry, now: number): boolean {
  return entry.changedAt != null && now < entry.changedAt + POINTS_DELTA_HOLD_MS;
}

export interface TrackedValue {
  key: string;
  value: number;
}

/** Neuer Stand nach einem Poll. Änderungen innerhalb der Standzeit summieren sich und starten sie neu. */
export function trackDeltas(previous: PointsDeltaState, items: Iterable<TrackedValue>, now: number): PointsDeltaState {
  const next = new Map<string, PointsDeltaEntry>();
  for (const { key, value } of items) {
    const before = previous.get(key);
    if (!before) {
      next.set(key, { value, base: value, changedAt: null });
      continue;
    }
    if (Math.abs(value - before.value) < MIN_DELTA) {
      next.set(key, before);
      continue;
    }
    const base = isShown(before, now) ? before.base : before.value;
    next.set(key, { value, base, changedAt: Math.abs(value - base) < MIN_DELTA ? null : now });
  }
  return next;
}

/** Schlüssel → sichtbare Änderung (gerundet auf zwei Nachkommastellen). */
export function visibleDeltas(state: PointsDeltaState, now: number): Map<string, number> {
  const visible = new Map<string, number>();
  for (const [key, entry] of state) {
    if (isShown(entry, now)) visible.set(key, round(entry.value - entry.base));
  }
  return visible;
}

/** Frühester Zeitpunkt, an dem eine sichtbare Änderung verschwindet. */
export function nextExpiry(state: PointsDeltaState, now: number): number | null {
  let earliest: number | null = null;
  for (const entry of state.values()) {
    if (!isShown(entry, now)) continue;
    const expiry = entry.changedAt! + POINTS_DELTA_HOLD_MS;
    if (earliest == null || expiry < earliest) earliest = expiry;
  }
  return earliest;
}

function* starterPoints(matchups: ShowMatchup[]): Generator<TrackedValue> {
  for (const matchup of matchups) {
    for (const side of matchup.sides) if (side) for (const player of side.starters) yield { key: player.playerId, value: player.points };
  }
}

/** Verfolgt Werte und rendert neu, sobald eine Änderung abläuft; `items` neu = neuer Poll. */
export function useDeltaTracker(items: readonly TrackedValue[]): ReadonlyMap<string, number> {
  const [tracked, setTracked] = useState<{ state: PointsDeltaState; now: number }>({ state: new Map(), now: 0 });

  useEffect(() => {
    setTracked((previous) => {
      const now = Date.now();
      return { state: trackDeltas(previous.state, items, now), now };
    });
  }, [items]);

  const expiry = nextExpiry(tracked.state, tracked.now);
  useEffect(() => {
    if (expiry == null) return;
    const timer = window.setTimeout(() => setTracked((previous) => ({ ...previous, now: Date.now() })), expiry - Date.now());
    return () => window.clearTimeout(timer);
  }, [expiry]);

  return useMemo(() => visibleDeltas(tracked.state, tracked.now), [tracked]);
}

/** Alle Starter der Show. */
export function usePointsDeltaTracker(matchups: ShowMatchup[]): ReadonlyMap<string, number> {
  return useDeltaTracker(useMemo(() => [...starterPoints(matchups)], [matchups]));
}

const PointsDeltaContext = createContext<ReadonlyMap<string, number>>(new Map());

export const PointsDeltaProvider = PointsDeltaContext.Provider;

/** Kurz eingeblendete Änderung neben den Punkten; liegt absolut links davon, damit nichts umbricht. */
export function PointsDelta({ playerId }: { playerId: string }) {
  const delta = useContext(PointsDeltaContext).get(playerId);
  return (
    <AnimatePresence>
      {delta != null && (
        <motion.span
          key="delta"
          className="ls-pdelta-anchor"
          aria-hidden="true"
          initial={{ opacity: 0, y: delta > 0 ? 8 : -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4, ease: IDENTITY_EASE }}
        >
          <span className={`ls-pdelta ${delta > 0 ? 'is-up' : 'is-down'}`}>
            {delta > 0 ? '▲' : '▼'} {formatPoints(Math.abs(delta))}
          </span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
