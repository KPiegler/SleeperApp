import type { WeekStats } from '../../api/types';
import { computeFantasyPoints } from '../../lib/scoring';
import { formatPoints, once, PRIORITY, type DetectorContext, type EngineState } from './detectors';
import { playFromStat } from './touchdownPlay';
import type { LiveEventOf, TouchdownStat } from './types';

/**
 * Sleeper-Stat-Zähler, deren +1 einen Touchdown bedeutet (Owner 2026-11-28, Entscheidung 2.0). DEF: def_td
 * (INT-/Fumble-Return), def_st_td/st_td (Kick-/Punt-Return); Schlüssel aus den Liga-scoring_settings.
 */
export const TOUCHDOWN_STATS: readonly TouchdownStat[] = ['pass_td', 'rush_td', 'rec_td', 'def_td', 'def_st_td', 'st_td'];

/**
 * Touchdowns direkt aus den Sleeper-Stats (per Socket ~1 s nach dem Play): steigt ein TD-Zähler eines
 * Starters, öffnet das sofort den Moment. Das ESPN-Play-by-play kommt später und liefert nur noch den
 * Spielzug-Text (Zusammenführung in moments.ts/queue.ts). Erster Abruf = Basislinie, nichts feuert.
 */
export function detectStatTouchdowns(
  previous: WeekStats | null,
  next: WeekStats,
  startingPlayerIds: Set<string>,
  scoring: Record<string, number>,
  ctx: DetectorContext,
  state: EngineState,
): LiveEventOf<'touchdown'>[] {
  if (!previous || !ctx.settings.isEnabled('touchdown')) return [];
  const events: LiveEventOf<'touchdown'>[] = [];
  for (const playerId of startingPlayerIds) {
    const after = next[playerId];
    if (!after) continue;
    const before = previous[playerId] ?? {};
    const rosterId = ctx.rosterOfPlayer(playerId);
    if (rosterId === null) continue;
    for (const stat of TOUCHDOWN_STATS) {
      const count = after[stat] ?? 0;
      if (count <= (before[stat] ?? 0)) continue;
      const id = `td-stat:${playerId}:${stat}:${count}`;
      if (!once(state, id)) continue;
      const points = Math.round((computeFantasyPoints(after, scoring) - computeFantasyPoints(before, scoring)) * 100) / 100;
      events.push({
        id,
        type: 'touchdown',
        source: 'stat',
        priority: PRIORITY.touchdown,
        style: 'takeover',
        occurredAt: ctx.now(),
        matchupId: ctx.matchupOfRoster(rosterId),
        rosterIds: [rosterId],
        playerId,
        involvedPlayerIds: [playerId],
        nflTeam: ctx.playerTeam(playerId) ?? undefined,
        headline: 'TOUCHDOWN',
        detail: `${ctx.playerName(playerId)} +${formatPoints(points)} Pkt. für ${ctx.teamName(rosterId)}`,
        playText: '',
        points,
        stat,
        play: playFromStat(stat, playerId, before, after),
        pointsByPlayer: { [playerId]: points },
      });
    }
  }
  return events;
}
