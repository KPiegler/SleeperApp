import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import type { LiveEvent } from '../../events/types';
import { describeInsert, type InsertContext } from './insertContent';
import { PanelInsert } from './PanelInsert';
import { SceneInsert } from './SceneInsert';
import { describeScene, isSceneEvent } from './sceneContent';
import { TakeoverInsert } from './TakeoverInsert';

const DEFAULT_INSERT_SECONDS = { takeover: 7, lowerThird: 6, cornerBug: 5.5 } as const;
/** Vollbild-Szenen brauchen Aufbau (1,6 s), Kernmoment (~1,2 s) und Stehzeit zum Lesen. */
const SCENE_SECONDS = 7.5;

export function insertDurationSec(event: LiveEvent, touchdownSec: number): number {
  if (event.type === 'touchdown') return touchdownSec;
  if (isSceneEvent(event)) return SCENE_SECONDS;
  return DEFAULT_INSERT_SECONDS[event.style];
}

/**
 * Welches Insert gerade steht. Nach seiner Dauer wird es ausgeblendet; `onInsertDone` kommt erst,
 * wenn die Exit-Animation fertig ist. Wird das Insert von außen ersetzt (Unterbrechung), gibt es kein
 * Done für das alte, sonst würde das neue sofort mit abgeräumt. Liegt in LiveShow, damit Spotlight
 * und Insert sich Foto/Score teilen können, solange das Insert steht.
 */
export function useInsertVisibility(event: LiveEvent | null, onInsertDone: () => void, touchdownSec: number) {
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const visible = event && event.id !== dismissedId ? event : null;
  const durationSec = visible ? insertDurationSec(visible, touchdownSec) : 0;

  const eventIdRef = useRef<string | null>(null);
  eventIdRef.current = event?.id ?? null;
  const dismissedRef = useRef<string | null>(null);
  dismissedRef.current = dismissedId;
  const onDoneRef = useRef(onInsertDone);
  onDoneRef.current = onInsertDone;

  // Nur an der ID hängen: der Poll liefert dasselbe Event als neues Objekt, der Timer soll weiterlaufen.
  const visibleId = visible?.id ?? null;
  useEffect(() => {
    if (visibleId == null) return;
    const timer = window.setTimeout(() => setDismissedId(visibleId), durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [visibleId, durationSec]);

  const handleExitComplete = useCallback(() => {
    if (eventIdRef.current != null && eventIdRef.current === dismissedRef.current) onDoneRef.current();
  }, []);

  return { visible, durationSec, handleExitComplete };
}

/** Szene (5 Alerts) bzw. Takeover = Vollbild-Moment; alles andere = großes Panel-Insert. */
export function InsertLayer({
  visible,
  durationSec,
  onExitComplete,
  context,
  heroPlayerId,
  finalMatchupId,
}: {
  visible: LiveEvent | null;
  durationSec: number;
  onExitComplete: () => void;
  context: InsertContext;
  /** Foto/Nummer kommen per Shared Layout aus der Live-Zeile (nur wenn sie zu sehen ist). */
  heroPlayerId: string | null;
  /** Scores kommen per Shared Layout aus dem Spotlight. */
  finalMatchupId: number | null;
}) {
  const content = useMemo(() => (visible ? describeInsert(visible, context) : null), [visible, context]);
  // Swing, Führungswechsel, Vorentscheidung, Playoff, Big Play: Vollbild-Szene (Owner 2026-11-27, sketch-v15).
  const scene = useMemo(() => {
    if (!visible || !isSceneEvent(visible)) return null;
    try {
      return describeScene(visible, context);
    } catch {
      // Unvollständige Daten (z.B. Matchup nicht im Modell): klassisches Panel statt nichts.
      return null;
    }
  }, [visible, context]);

  return (
    <div className="ls-insert-layer">
      <AnimatePresence onExitComplete={onExitComplete}>
        {visible && scene && <SceneInsert key={visible.id} scene={scene} />}
        {visible && !scene && content && visible.style === 'takeover' && (
          <TakeoverInsert
            key={visible.id}
            content={content}
            sharedHero={heroPlayerId != null && heroPlayerId === content.person?.playerId}
            sharedScoresMatchupId={finalMatchupId}
          />
        )}
        {visible && !scene && content && visible.style !== 'takeover' && (
          <PanelInsert key={visible.id} event={visible} content={content} durationSec={durationSec} />
        )}
      </AnimatePresence>
    </div>
  );
}
