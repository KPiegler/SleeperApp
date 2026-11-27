import type { PlayerLite, SleeperMatchup, Team } from '../../api/types';
import type { SeasonContext } from '../season/seasonContext';
import type { DetectorContext, DetectorSettings } from './detectors';

/** Baut den Kontext der Event-Erkennung (Namen, Zuordnungen, Saison-Wissen) aus den aktuellen Daten. */
export function createDetectorContext({
  matchups,
  players,
  teams,
  seasonContext,
  playoffTeams,
  settings,
  now,
}: {
  matchups: SleeperMatchup[];
  players: Record<string, PlayerLite>;
  teams: Team[];
  seasonContext: SeasonContext | null;
  playoffTeams: number;
  settings: DetectorSettings;
  now: () => number;
}): DetectorContext {
  const rosterOfPlayer = new Map<string, number>();
  const matchupOfRoster = new Map<number, number>();
  for (const m of matchups) {
    for (const id of m.players ?? []) rosterOfPlayer.set(id, m.roster_id);
    if (m.matchup_id != null) matchupOfRoster.set(m.roster_id, m.matchup_id);
  }
  const teamByRoster = new Map(teams.map((t) => [t.rosterId, t]));
  return {
    settings,
    teamName: (rosterId) => teamByRoster.get(rosterId)?.teamName ?? `Team ${rosterId}`,
    playerName: (id) => {
      const player = players[id];
      return player ? `${player.first_name} ${player.last_name}`.trim() : id;
    },
    playerTeam: (id) => players[id]?.team ?? null,
    playerPosition: (id) => players[id]?.position ?? null,
    rosterOfPlayer: (id) => rosterOfPlayer.get(id) ?? null,
    matchupOfRoster: (rosterId) => matchupOfRoster.get(rosterId) ?? null,
    seasonRecords: seasonContext?.seasonRecords ?? { teamHigh: null, playerHigh: null },
    formerOwners: seasonContext?.formerOwners ?? new Map(),
    baseStandings: seasonContext?.baseStandings ?? [],
    playoffTeams,
    isFinalRegularWeek: seasonContext?.isFinalRegularWeek ?? false,
    now,
  };
}
