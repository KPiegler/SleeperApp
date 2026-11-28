import { useEffect, useRef, useState } from 'react';
import type { DirectorState, DirectorView } from '../director/types';

/**
 * TV-Übergänge bei jedem größeren Wechsel (Matchup im Spotlight, Spotlight/Konferenz/Ticker), Owner
 * 2026-11-27, Prototyp `design/sketch-v12-transitions.html`:
 * - stinger (B, Standard): zwei schräge Teamfarben-Tore schlagen zu, Namen + "vs", Tore gehen auf
 * - wipe (A): Teamfarben-Streifen mit Lichtkante wischen über den Screen
 * - sweep (C): Teamfarben-Band mit Lichtkante fegt durch
 * - fade: ruhiger Crossfade (auch bei reduzierter Bewegung)
 * Die neue Ansicht erscheint erst, wenn der Screen bedeckt ist (`coverMs`), sonst sähe man den Wechsel.
 */
export type TransitionStyle = 'stinger' | 'wipe' | 'sweep' | 'fade';

export const TRANSITION_TIMING: Record<Exclude<TransitionStyle, 'fade'>, { coverMs: number; totalMs: number }> = {
  stinger: { coverMs: 380, totalMs: 1320 },
  wipe: { coverMs: 450, totalMs: 900 },
  sweep: { coverMs: 500, totalMs: 1000 },
};

export interface TransitionTarget {
  view: DirectorView;
  matchupId: number | null;
}

export interface TransitionRun {
  id: number;
  style: Exclude<TransitionStyle, 'fade'>;
  target: TransitionTarget;
}

function targetKey(target: TransitionTarget): string {
  return target.view === 'spotlight' ? `spotlight-${target.matchupId}` : target.view;
}

/**
 * Liefert den Regie-Stand, der gerade zu sehen sein soll, und den laufenden Übergang. Datenupdates
 * derselben Ansicht gehen sofort durch; nur der Wechsel von Ansicht/Matchup wird verzögert.
 */
export function useShowTransition(
  director: DirectorState,
  style: TransitionStyle,
  /** true = Wechsel sofort und ohne Übergang (z.B. verdeckt von einer Einblendung). */
  instant = false,
): { shown: DirectorState; transition: TransitionRun | null } {
  const requested: TransitionTarget = { view: director.view, matchupId: director.matchupId };
  const requestedKey = targetKey(requested);
  const [shownTarget, setShownTarget] = useState<TransitionTarget>(requested);
  const [transition, setTransition] = useState<TransitionRun | null>(null);
  const runCounter = useRef(0);
  const shownKey = targetKey(shownTarget);
  const shownKeyRef = useRef(shownKey);
  shownKeyRef.current = shownKey;
  const directorRef = useRef(director);
  directorRef.current = director;
  const instantRef = useRef(instant);
  instantRef.current = instant;

  // Hängt nur am angeforderten Ziel: der Tausch bei `coverMs` darf den Abschluss-Timer nicht abbrechen.
  useEffect(() => {
    if (requestedKey === shownKeyRef.current) return;
    const target = { view: directorRef.current.view, matchupId: directorRef.current.matchupId };
    if (style === 'fade' || instantRef.current) {
      setShownTarget(target);
      return;
    }
    runCounter.current += 1;
    setTransition({ id: runCounter.current, style, target });
    const timing = TRANSITION_TIMING[style];
    const cover = window.setTimeout(() => setShownTarget(target), timing.coverMs);
    const done = window.setTimeout(() => setTransition(null), timing.totalMs);
    return () => {
      window.clearTimeout(cover);
      window.clearTimeout(done);
    };
  }, [requestedKey, style]);

  const shown = requestedKey === shownKey ? director : { ...director, view: shownTarget.view, matchupId: shownTarget.matchupId };
  return { shown, transition: style === 'fade' ? null : transition };
}
