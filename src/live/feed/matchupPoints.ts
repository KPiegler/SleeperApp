import type { SleeperMatchup } from '../../api/types';

export const roundPoints = (points: number) => Math.round(points * 100) / 100;

/** Setzt die Punkte einzelner Spieler und rechnet die Summe der Starter neu; unverändert, wenn keiner im Kader ist. */
export function withPlayerPoints(matchup: SleeperMatchup, pointsByPlayer: ReadonlyMap<string, number>): SleeperMatchup {
  const players = matchup.players ?? [];
  if (!players.some((id) => pointsByPlayer.has(id))) return matchup;
  const playersPoints = { ...(matchup.players_points ?? {}) };
  for (const id of players) {
    const points = pointsByPlayer.get(id);
    if (points !== undefined) playersPoints[id] = points;
  }
  const starters = matchup.starters ?? [];
  return { ...matchup, players_points: playersPoints, points: roundPoints(starters.reduce((sum, id) => sum + (playersPoints[id] ?? 0), 0)) };
}
