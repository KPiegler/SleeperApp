import type { EspnSummary } from '../../api/espn';
import { estimatePlayPoints, extractBigPlays, playRoles, touchdownKind } from '../../lib/bigPlays';
import type { BigPlay } from '../../lib/bigPlays';
import { computeFantasyPoints } from '../../lib/scoring';
import { defenseStatsFor, isReturnKind } from './touchdownPlay';

/** Plays, die laut Datenquelle älter sind, lösen keinen Alert mehr aus (Rückstau, Zeitsprung). */
export const STALE_PLAY_MS = 3 * 60 * 1000;

/**
 * Neue, nennenswerte Plays eines Spiels seit dem letzten Abruf. Beim ersten Abruf je Spiel gelten
 * Plays von VOR dem Start der Sitzung als gesehen (z.B. nach Reload mitten im Spiel), spätere
 * zählen. Zu alte Plays lösen nichts aus; das Limit wächst mit der Feed-Zeit, die ein Poll
 * abdeckt (schnelle Simulation). Mutiert `seen`/`baselined` bewusst, damit der Aufrufer sie
 * persistieren kann.
 */
export function processSummaryPlays({
  eventId,
  summary,
  seen,
  baselined,
  candidates,
  scoring,
  now,
  sessionStart,
  pollSpanMs = 0,
}: {
  eventId: string;
  summary: EspnSummary;
  seen: Set<string>;
  baselined: Set<string>;
  candidates: Array<{ id: string; firstName: string; lastName: string }>;
  scoring: Record<string, number>;
  now: number;
  /** Feed-Zeit, ab der Plays als "live erlebt" gelten (Start der Show bzw. nach Reset/Zeitsprung). */
  sessionStart: number;
  /** Feed-Zeit, die ein Poll-Intervall abdeckt (Echtzeit-Intervall × Simulationstempo). */
  pollSpanMs?: number;
}): BigPlay[] {
  const staleMs = Math.max(STALE_PLAY_MS, 2 * pollSpanMs);
  const wallclockById = new Map<string, number>();
  for (const play of [...(summary.drives?.previous?.flatMap((d) => d.plays) ?? []), ...(summary.drives?.current?.plays ?? [])]) {
    if (play.wallclock) wallclockById.set(`${eventId}:${play.id}`, Date.parse(play.wallclock));
  }

  const isFirstFetch = !baselined.has(eventId);
  baselined.add(eventId);
  const newPlays = extractBigPlays(eventId, summary).filter((p) => !seen.has(p.id));
  for (const play of newPlays) seen.add(play.id);

  return newPlays
    .filter((play) => {
      const at = wallclockById.get(play.id);
      if (isFirstFetch && (at === undefined || at < sessionStart)) return false;
      return at === undefined || now - at <= staleMs;
    })
    .map((play) => {
      const pointsByPlayerId = estimatePlayPoints(play, candidates, scoring);
      // Return-TDs gehören der punktenden Defense (Sleeper-DEF-ID = Team-Kürzel); ob sie startet, prüft der Detektor.
      const kind = play.category === 'TD' ? touchdownKind(play.rawType, play.scoringPlay === true) : null;
      if (kind && isReturnKind(kind) && play.scoringTeam) {
        pointsByPlayerId[play.scoringTeam] = computeFantasyPoints(defenseStatsFor(kind), scoring);
      }
      return { ...play, pointsByPlayerId, matchedPlayerIds: Object.keys(pointsByPlayerId), roles: playRoles(play, candidates) };
    });
}
