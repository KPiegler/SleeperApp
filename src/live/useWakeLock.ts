import { useEffect } from 'react';

/**
 * Hält den Bildschirm wach, solange `active` true ist (Screen Wake Lock API). Der Browser gibt
 * den Lock frei, sobald der Tab verdeckt wird - beim Zurückkehren wird er neu angefordert.
 * Ohne Unterstützung (oder ohne https/localhost) passiert einfach nichts.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;

    const request = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((lock) => {
          if (disposed) {
            lock.release().catch(() => {});
            return;
          }
          sentinel = lock;
        })
        .catch(() => {
          // Abgelehnt (z.B. Energiesparmodus) - nächster Versuch beim nächsten Sichtbarwerden.
        });
    };

    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', request);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
