import type { ShowStandingRow } from './model';

/** Eine Umstellung der Live-Tabelle, die als großer Moment gezeigt wird. */
export interface SeedChange {
  /** rosterIds in alter Reihenfolge (Platz 1 zuerst). */
  previousOrder: number[];
  /** rosterIds in neuer Reihenfolge. */
  nextOrder: number[];
  /** Plätze gewonnen (+) bzw. verloren (−) je rosterId; nur Teams, die sich bewegt haben. */
  moves: Record<number, number>;
  /** Mindestens ein Team ist über die Playoff-Linie gesprungen. */
  crossesPlayoffLine: boolean;
}

export const PLAYOFF_TABLE_HOLD_MS = 6000;
/** Standard-Abstand (Feature-Parameter playoffRace.tableCooldownSec): knappe Matchups lassen die Tabelle sonst im Minutentakt springen. */
export const PLAYOFF_TABLE_COOLDOWN_MS = 45_000;

function order(standings: ShowStandingRow[]): number[] {
  return standings
    .slice()
    .sort((left, right) => left.seed - right.seed)
    .map((row) => row.rosterId);
}

/**
 * Vergleicht zwei Tabellenstände. null, wenn es keinen Vorgänger gibt, sich die Teams unterscheiden
 * (neue Liga/Woche) oder die Reihenfolge gleich geblieben ist.
 */
export function detectSeedChange(
  previous: ShowStandingRow[] | null,
  next: ShowStandingRow[],
  playoffTeams: number,
): SeedChange | null {
  if (!previous || previous.length === 0 || previous.length !== next.length) return null;
  const previousOrder = order(previous);
  const nextOrder = order(next);
  const sameTeams = previousOrder.every((rosterId) => nextOrder.includes(rosterId));
  if (!sameTeams) return null;

  const moves: Record<number, number> = {};
  let crossesPlayoffLine = false;
  nextOrder.forEach((rosterId, nextIndex) => {
    const previousIndex = previousOrder.indexOf(rosterId);
    if (previousIndex === nextIndex) return;
    moves[rosterId] = previousIndex - nextIndex;
    if (previousIndex < playoffTeams !== nextIndex < playoffTeams) crossesPlayoffLine = true;
  });
  if (Object.keys(moves).length === 0) return null;
  return { previousOrder, nextOrder, moves, crossesPlayoffLine };
}

/** Großer Tabellen-Moment nur mit Abstand zum letzten, sonst zieht die Panel-Tabelle still um. */
export function shouldShowSeedChange(
  change: SeedChange | null,
  lastShownAt: number | null,
  now: number,
  cooldownMs: number = PLAYOFF_TABLE_COOLDOWN_MS,
): boolean {
  if (!change) return false;
  return lastShownAt == null || now - lastShownAt >= cooldownMs;
}

/** "▲ 2 Plätze" / "▼ 1 Platz". */
export function formatSeedMove(move: number): string {
  const places = Math.abs(move);
  return `${move > 0 ? '▲' : '▼'} ${places} ${places === 1 ? 'Platz' : 'Plätze'}`;
}
