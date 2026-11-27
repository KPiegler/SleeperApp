import type { EspnSummary } from '../../api/espn';
import { estimatePlayPoints, extractBigPlays } from '../../lib/bigPlays';
import type { BigPlay } from '../../lib/bigPlays';

/** Plays, die laut Datenquelle älter sind, lösen keinen Alert mehr aus (Rückstau, Zeitsprung). */
export const STALE_PLAY_MS = 3 * 60 * 1000;

/**
 * Neue, nennenswerte Plays eines Spiels seit dem letzten Abruf. Der erste Abruf je Spiel ist die
 * Basislinie (alles davor gilt als gesehen), danach zählen nur neue Plays - und nur, wenn sie
 * nicht zu alt sind. Mutiert `seen`/`baselined` bewusst, damit der Aufrufer sie persistieren kann.
 */
export function processSummaryPlays({
  eventId,
  summary,
  seen,
  baselined,
  candidates,
  scoring,
  now,
  staleMs = STALE_PLAY_MS,
}: {
  eventId: string;
  summary: EspnSummary;
  seen: Set<string>;
  baselined: Set<string>;
  candidates: Array<{ id: string; firstName: string; lastName: string }>;
  scoring: Record<string, number>;
  now: number;
  staleMs?: number;
}): BigPlay[] {
  const wallclockById = new Map<string, number>();
  for (const play of [...(summary.drives?.previous?.flatMap((d) => d.plays) ?? []), ...(summary.drives?.current?.plays ?? [])]) {
    if (play.wallclock) wallclockById.set(`${eventId}:${play.id}`, Date.parse(play.wallclock));
  }

  const newPlays = extractBigPlays(eventId, summary).filter((p) => !seen.has(p.id));
  for (const play of newPlays) seen.add(play.id);

  if (!baselined.has(eventId)) {
    baselined.add(eventId);
    return [];
  }

  return newPlays
    .filter((play) => {
      const at = wallclockById.get(play.id);
      return at === undefined || now - at <= staleMs;
    })
    .map((play) => {
      const pointsByPlayerId = estimatePlayPoints(play, candidates, scoring);
      return { ...play, pointsByPlayerId, matchedPlayerIds: Object.keys(pointsByPlayerId) };
    });
}
