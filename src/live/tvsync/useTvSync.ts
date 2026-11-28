import { useEffect, useState } from 'react';
import type { DelayedFeed, DelayedFeedStatus } from './delayedFeed';
import type { TvClockSnapshot } from './tvClock';

const REFRESH_MS = 500;

export interface TvSyncView {
  clock: TvClockSnapshot;
  status: DelayedFeedStatus;
}

/** Live-Stand der TV-Uhr für die Bedienelemente (Abstand, Pause, Kaltstart-Countdown). */
export function useTvSync(tv: DelayedFeed): TvSyncView {
  const [view, setView] = useState<TvSyncView>(() => ({ clock: tv.clock.snapshot(), status: tv.status() }));
  useEffect(() => {
    const refresh = () => setView({ clock: tv.clock.snapshot(), status: tv.status() });
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    const unsubscribeClock = tv.clock.subscribe(refresh);
    const unsubscribeStatus = tv.onStatus(refresh);
    return () => {
      clearInterval(timer);
      unsubscribeClock();
      unsubscribeStatus();
    };
  }, [tv]);
  return view;
}

/** "63 s", "1:05 min" - Abstand zum Live-Geschehen. */
export function formatDelay(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 100) return `${seconds} s`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min`;
}

/** "63,2 s" für Messwerte. */
export function formatSample(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}
