import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { formatPoints } from './format';
import { IDENTITY_EASE } from './identity';
import type { ShowMatchup } from './model';

/**
 * Punkteänderung je Spieler (▲ grün / ▼ rot mit Betrag) für ein paar Sekunden neben den Punkten.
 * Zentral je Spieler-ID verfolgt, nicht in der Zeile: die Zeile wechselt nach einem TD oft ihre Form
 * (Live-Zeile → Seitenlinie, Konferenz → Spotlight) und würde die Änderung sonst verlieren.
 */

export const POINTS_DELTA_HOLD_MS = 4000;
const MIN_DELTA = 0.01;

interface PointsDeltaEntry {
  points: number;
  /** Punkte zu Beginn der sichtbaren Änderung. */
  base: number;
  /** Zeitpunkt der letzten Änderung; null = keine Änderung zu zeigen. */
  changedAt: number | null;
}

export type PointsDeltaState = ReadonlyMap<string, PointsDeltaEntry>;

const round = (value: number) => Math.round(value * 100) / 100;

function isShown(entry: PointsDeltaEntry, now: number): boolean {
  return entry.changedAt != null && now < entry.changedAt + POINTS_DELTA_HOLD_MS;
}

/** Neuer Stand nach einem Poll. Änderungen innerhalb der Standzeit summieren sich und starten sie neu. */
export function trackPointsDeltas(
  previous: PointsDeltaState,
  players: Iterable<{ playerId: string; points: number }>,
  now: number,
): PointsDeltaState {
  const next = new Map<string, PointsDeltaEntry>();
  for (const { playerId, points } of players) {
    const before = previous.get(playerId);
    if (!before) {
      next.set(playerId, { points, base: points, changedAt: null });
      continue;
    }
    if (Math.abs(points - before.points) < MIN_DELTA) {
      next.set(playerId, before);
      continue;
    }
    const base = isShown(before, now) ? before.base : before.points;
    next.set(playerId, { points, base, changedAt: Math.abs(points - base) < MIN_DELTA ? null : now });
  }
  return next;
}

/** Spieler-ID → sichtbare Änderung (gerundet auf zwei Nachkommastellen). */
export function visibleDeltas(state: PointsDeltaState, now: number): Map<string, number> {
  const visible = new Map<string, number>();
  for (const [playerId, entry] of state) {
    if (isShown(entry, now)) visible.set(playerId, round(entry.points - entry.base));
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

function* starters(matchups: ShowMatchup[]) {
  for (const matchup of matchups) for (const side of matchup.sides) if (side) yield* side.starters;
}

/** Verfolgt alle Starter der Show und rendert neu, sobald eine Änderung abläuft. */
export function usePointsDeltaTracker(matchups: ShowMatchup[]): ReadonlyMap<string, number> {
  const [tracked, setTracked] = useState<{ state: PointsDeltaState; now: number }>({ state: new Map(), now: 0 });

  useEffect(() => {
    setTracked((previous) => {
      const now = Date.now();
      return { state: trackPointsDeltas(previous.state, starters(matchups), now), now };
    });
  }, [matchups]);

  const expiry = nextExpiry(tracked.state, tracked.now);
  useEffect(() => {
    if (expiry == null) return;
    const timer = window.setTimeout(() => setTracked((previous) => ({ ...previous, now: Date.now() })), expiry - Date.now());
    return () => window.clearTimeout(timer);
  }, [expiry]);

  return useMemo(() => visibleDeltas(tracked.state, tracked.now), [tracked]);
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
