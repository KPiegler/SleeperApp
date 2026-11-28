import { touchdownKind } from '../../lib/bigPlays';
import type { LiveEventOf, TouchdownKind, TouchdownPlay, TouchdownStat } from './types';

/**
 * Spielzug hinter einem TD, rein und testbar. Quellen: ESPN-Play-Typ (verifiziert an echten Daten der NFL-
 * Saison 2025, Wochen 1–11) und Sleeper-Socket-Zähler. Nutzer: Takeover-Beat-2 (sketch-v18) und das
 * Zusammenführen von Passer- und Fänger-TD zu einem Insert.
 */

const RETURN_KINDS = new Set<TouchdownKind>(['interceptionReturn', 'fumbleReturn', 'kickReturn', 'puntReturn', 'blockedKick', 'defense', 'specialTeams']);
/** Kein Spielzug-Detail, nur "irgendein Defense-/ST-TD" (Socket-Stat). */
const GENERIC_KINDS = new Set<TouchdownKind>(['defense', 'specialTeams']);

export function isReturnKind(kind: TouchdownKind): boolean {
  return RETURN_KINDS.has(kind);
}

/** Stat-Zeile, die der DEF für diesen Return gutgeschrieben wird (Schätzung, bis die Socket-Stats da sind). */
export function defenseStatsFor(kind: TouchdownKind): Record<string, number> {
  if (kind === 'interceptionReturn') return { def_td: 1, int: 1 };
  if (kind === 'fumbleReturn') return { def_td: 1, fum_rec: 1 };
  if (kind === 'defense') return { def_td: 1 };
  return { st_td: 1 };
}

export function playFromEspn(input: {
  rawType: string;
  scoringPlay: boolean;
  statYardage: number | null;
  startYardsToEndzone: number | null;
  scoringTeam: string | null;
}): TouchdownPlay | null {
  const kind = touchdownKind(input.rawType, input.scoringPlay);
  if (!kind) return null;
  if (isReturnKind(kind)) {
    // Bei Returns zählt die Strecke des Returns; der Startpunkt der Offense davor ist egal.
    return { kind, yards: input.statYardage, fromYardsToEndzone: input.statYardage, ...(input.scoringTeam ? { defenseTeam: input.scoringTeam } : {}) };
  }
  return { kind, yards: input.statYardage, fromYardsToEndzone: input.startYardsToEndzone ?? input.statYardage };
}

const YARD_STAT: Partial<Record<TouchdownStat, string>> = { pass_td: 'pass_yd', rec_td: 'rec_yd', rush_td: 'rush_yd' };

/** Socket-Zähler +1 → Spielzug, soweit ablesbar (Yards = Zuwachs der passenden Yard-Stat im selben Update). */
export function playFromStat(stat: TouchdownStat, playerId: string, before: Record<string, number>, after: Record<string, number>): TouchdownPlay {
  const yardStat = YARD_STAT[stat];
  const yards = yardStat ? Math.max(0, Math.round((after[yardStat] ?? 0) - (before[yardStat] ?? 0))) : null;
  switch (stat) {
    case 'pass_td':
      return { kind: 'pass', passerId: playerId, yards, fromYardsToEndzone: yards };
    case 'rec_td':
      return { kind: 'pass', receiverId: playerId, yards, fromYardsToEndzone: yards };
    case 'rush_td':
      return { kind: 'rush', rusherId: playerId, yards, fromYardsToEndzone: yards };
    case 'def_td':
      return { kind: 'defense', yards: null, fromYardsToEndzone: null, defenseTeam: playerId };
    default:
      return { kind: 'specialTeams', yards: null, fromYardsToEndzone: null, defenseTeam: playerId };
  }
}

/** Socket meldet Passer- und Fänger-TD getrennt; so nah beieinander und vom selben Team sind sie ein Play. */
export const PASS_PAIR_MS = 20_000;

type Touchdown = LiveEventOf<'touchdown'>;

export function isSamePassPlay(first: Touchdown, second: Touchdown): boolean {
  if ((first.source ?? 'play') !== 'stat' || (second.source ?? 'play') !== 'stat') return false;
  if (!first.nflTeam || first.nflTeam !== second.nflTeam) return false;
  if (Math.abs(first.occurredAt - second.occurredAt) > PASS_PAIR_MS) return false;
  const roles = new Set([first.stat, second.stat]);
  return roles.has('pass_td') && roles.has('rec_td');
}

/** Spätere Angaben gewinnen (Aufrufer reicht das Play-by-play zuletzt), eine generische Art überschreibt nie eine konkrete. */
export function mergePlays(plays: TouchdownPlay[]): TouchdownPlay | undefined {
  let merged: TouchdownPlay | undefined;
  for (const play of plays) {
    if (!merged) {
      merged = { ...play };
      continue;
    }
    const keepKind = GENERIC_KINDS.has(play.kind) && !GENERIC_KINDS.has(merged.kind);
    merged = {
      ...merged,
      ...Object.fromEntries(Object.entries(play).filter(([, value]) => value != null)),
      kind: keepKind ? merged.kind : play.kind,
      yards: keepKind ? merged.yards : play.yards ?? merged.yards,
      fromYardsToEndzone: keepKind ? merged.fromYardsToEndzone : play.fromYardsToEndzone ?? merged.fromYardsToEndzone,
    };
  }
  return merged;
}
