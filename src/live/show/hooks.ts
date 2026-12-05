import { useEffect, useState, type RefObject } from 'react';

export type ShowSizeClass = 'xl' | 'wide' | 'compact';

const SIZE_BREAKPOINTS = { xl: 1600, wide: 1100 } as const;

function sizeClassFor(width: number): ShowSizeClass {
  if (width >= SIZE_BREAKPOINTS.xl) return 'xl';
  if (width >= SIZE_BREAKPOINTS.wide) return 'wide';
  return 'compact';
}

/**
 * Größenklasse nach tatsächlicher Breite des Show-Containers statt nach Viewport: so stimmt das
 * Layout auch in den skalierten Vorschau-Rahmen.
 */
export function useSizeClass(ref: RefObject<HTMLElement | null>): ShowSizeClass {
  const [sizeClass, setSizeClass] = useState<ShowSizeClass>(() =>
    typeof window === 'undefined' ? 'wide' : sizeClassFor(window.innerWidth),
  );
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSizeClass(sizeClassFor(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return sizeClass;
}

/** true, sobald die Maus `idleMs` lang still war (Cursor ausblenden, Bedienelemente verstecken). */
export function useIdle(idleMs: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), idleMs);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), idleMs);
    };
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
    };
  }, [idleMs]);
  return idle;
}

/**
 * Höhe eines Elements in Show-Einheiten (--u = Bühnenhöhe / 1080), null bis zur ersten Messung.
 * Für Dichte-Entscheidungen gegen den echten Platz statt gegen eine Schätzung.
 */
export function useHeightInUnits(ref: RefObject<HTMLElement | null>): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const unit = parseFloat(getComputedStyle(element).getPropertyValue('--u'));
      if (unit > 0) setHeight(Math.round(entry.contentRect.height / unit));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

/**
 * Wert vom ersten Render je `key`, bis der Key wechselt (z.B. pro Insert). Für Shared-Layout-IDs, die
 * ein Element nicht mitten im Leben wechseln darf. Muster "Informationen aus vorherigen Renders
 * speichern" (react.dev, useState).
 */
export function useLatchedPerKey<T>(key: string | null, value: T): T {
  const [latched, setLatched] = useState({ key, value });
  if (latched.key !== key) {
    setLatched({ key, value });
    return value;
  }
  return latched.value;
}
