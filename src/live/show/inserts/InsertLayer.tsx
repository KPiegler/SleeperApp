import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import type { LiveEvent } from '../../events/types';
import { CornerBug } from './CornerBug';
import { describeInsert, type InsertContext } from './insertContent';
import { LowerThird } from './LowerThird';
import { TakeoverInsert } from './TakeoverInsert';

export const DEFAULT_INSERT_SECONDS = { takeover: 7, lowerThird: 6, cornerBug: 5.5 } as const;

export function insertDurationSec(event: LiveEvent, touchdownSec: number): number {
  if (event.type === 'touchdown') return touchdownSec;
  return DEFAULT_INSERT_SECONDS[event.style];
}

/**
 * Zeigt das aktive Insert, blendet es nach seiner Dauer aus und meldet `onInsertDone` erst, wenn
 * die Exit-Animation fertig ist. Wird das Insert von außen ersetzt (Unterbrechung), gibt es kein
 * Done für das alte, sonst würde das neue sofort mit abgeräumt.
 */
export function InsertLayer({
  event,
  onInsertDone,
  context,
  touchdownSec,
}: {
  event: LiveEvent | null;
  onInsertDone: () => void;
  context: InsertContext;
  touchdownSec: number;
}) {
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

  const content = useMemo(() => (visible ? describeInsert(visible, context) : null), [visible, context]);

  const handleExitComplete = () => {
    if (eventIdRef.current != null && eventIdRef.current === dismissedRef.current) onDoneRef.current();
  };

  return (
    <div className="ls-insert-layer">
      <AnimatePresence onExitComplete={handleExitComplete}>
        {visible && content && visible.style === 'takeover' && <TakeoverInsert key={visible.id} content={content} />}
        {visible && content && visible.style === 'lowerThird' && (
          <LowerThird key={visible.id} content={content} durationSec={durationSec} />
        )}
        {visible && content && visible.style === 'cornerBug' && (
          <CornerBug key={visible.id} event={visible} content={content} durationSec={durationSec} />
        )}
      </AnimatePresence>
    </div>
  );
}
