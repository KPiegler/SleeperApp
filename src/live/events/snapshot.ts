import type { PlayerLite, SleeperMatchup } from '../../api/types';
import { projectSide, winProbability } from '../../lib/winProbability';
import type { MeanVariance } from '../../lib/winProbability';
import type { LiveGameInfo } from '../../lib/liveGames';
import type { PlayerGameStatus } from '../show/model';

export interface SnapshotSide {
  rosterId: number;
  points: number;
  starters: string[];
  bench: string[];
  playerPoints: Record<string, number>;
  /** Projizierte Endpunkte (echte Punkte fertiger Spieler + Projektion der übrigen). */
  projectedMean: number;
  projectedVariance: number;
  winProbability: number | null;
  /** Alle Starter fertig (Spiel vorbei oder spielfrei). */
  finished: boolean;
  /** Mindestens ein Starter hat schon gespielt oder spielt gerade. */
  started: boolean;
}

export interface SnapshotMatchup {
  matchupId: number;
  sides: [SnapshotSide, SnapshotSide | null];
}

/** Zustand aller Matchups zu einem Zeitpunkt - Grundlage der Event-Erkennung (alt vs. neu). */
export interface LiveSnapshot {
  at: number;
  matchups: SnapshotMatchup[];
  playerStatus: Record<string, PlayerGameStatus>;
}

export function playerStatusFor(team: string | null | undefined, liveIndex: Map<string, LiveGameInfo>): PlayerGameStatus {
  if (!team) return 'bye';
  const info = liveIndex.get(team);
  if (!info) return 'bye';
  if (info.state === 'in') return 'live';
  if (info.state === 'post') return 'done';
  return 'pre';
}

const realStarters = (ids: string[] | null) => (ids ?? []).filter((id) => id && id !== '0');

export function buildSnapshot({
  at,
  matchups,
  players,
  liveIndex,
  scoreboardAvailable,
  projections,
}: {
  at: number;
  matchups: SleeperMatchup[];
  players: Record<string, PlayerLite>;
  liveIndex: Map<string, LiveGameInfo>;
  /** Ohne ESPN-Daten ist der Spielstatus unbekannt - dann gilt niemand als fertig. */
  scoreboardAvailable: boolean;
  projections: Map<string, MeanVariance>;
}): LiveSnapshot {
  const playerStatus: Record<string, PlayerGameStatus> = {};
  const statusOf = (id: string): PlayerGameStatus => {
    if (!(id in playerStatus)) {
      playerStatus[id] = scoreboardAvailable ? playerStatusFor(players[id]?.team, liveIndex) : 'pre';
    }
    return playerStatus[id];
  };
  const isLocked = (id: string) => {
    const status = statusOf(id);
    return status === 'done' || status === 'bye';
  };

  const buildSide = (m: SleeperMatchup): SnapshotSide => {
    const starters = realStarters(m.starters);
    const bench = (m.players ?? []).filter((id) => !starters.includes(id));
    const playerPoints = m.players_points ?? {};
    const projected = projectSide(starters, playerPoints, isLocked, projections);
    for (const id of bench) statusOf(id);
    return {
      rosterId: m.roster_id,
      points: m.points ?? 0,
      starters,
      bench,
      playerPoints,
      projectedMean: projected.mean,
      projectedVariance: projected.variance,
      winProbability: null,
      finished: starters.length > 0 && starters.every(isLocked) && scoreboardAvailable,
      started: starters.some((id) => statusOf(id) === 'live' || statusOf(id) === 'done'),
    };
  };

  const byMatchup = new Map<number, SleeperMatchup[]>();
  for (const m of matchups) {
    if (m.matchup_id == null) continue;
    byMatchup.set(m.matchup_id, [...(byMatchup.get(m.matchup_id) ?? []), m]);
  }

  const result: SnapshotMatchup[] = [];
  for (const [matchupId, entries] of [...byMatchup.entries()].sort(([a], [b]) => a - b)) {
    const sideA = buildSide(entries[0]);
    const sideB = entries[1] ? buildSide(entries[1]) : null;
    if (sideB) {
      const probA = winProbability(
        { mean: sideA.projectedMean, variance: sideA.projectedVariance },
        { mean: sideB.projectedMean, variance: sideB.projectedVariance },
      );
      sideA.winProbability = probA;
      sideB.winProbability = 1 - probA;
    }
    result.push({ matchupId, sides: [sideA, sideB] });
  }

  return { at, matchups: result, playerStatus };
}
