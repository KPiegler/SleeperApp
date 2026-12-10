import type { EspnScoreboard } from '../../api/espn';
import type { PlayerLite, SleeperLeague, SleeperUser, Team, WeekStats } from '../../api/types';
import { leagueAvatarUrl } from '../../lib/avatar';
import { espnHeadshotUrl, espnTeamLogoUrl } from '../../lib/espnMedia';
import { sleeperHeadshotUrl, sleeperTeamLogoUrl } from '../../lib/sleeperMedia';
import { formatLiveStatLine } from '../../lib/liveStatLine';
import { espnTeamToSleeperTeam } from '../../lib/nflTeamAliases';
import { winProbability } from '../../lib/winProbability';
import type { MeanVariance } from '../../lib/winProbability';
import type { LiveSnapshot, SnapshotSide } from '../events/snapshot';
import { parseClock, parseGameSituation } from './gameSituation';
import { gameElapsed, projectionPace } from './projectionPace';
import type { BaseStanding, LiveStanding } from '../events/standings';
import type { LiveEvent } from '../events/types';
import type { ShowDataStatus, ShowGame, ShowLeverage, ShowMatchup, ShowModel, ShowPlayer, ShowSide } from '../show/model';

/** Mindestspanne der Siegchance, ab der ein Spieler als "Alles hängt an …" gilt. */
const LEVERAGE_MIN_SPREAD = 0.15;

interface GameInfo {
  state: 'pre' | 'in' | 'post';
  label: string;
  redZone: string | null;
  /** Wer im laufenden Spiel den Ball hat, aus Sicht dieses Teams; null = kein Live-Spiel oder unbekannt. */
  possession: 'own' | 'opponent' | null;
  /** Gespielter Anteil der regulären Spielzeit (live), fertig = 1, sonst null. */
  elapsed: number | null;
}

export function formatKickoff(date: string | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  const weekday = parsed.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
  const time = parsed.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `${weekday} ${time}`;
}

/** Spielstatus je NFL-Team (Sleeper-Kürzel) aus dem ESPN-Scoreboard. */
export function buildGameInfoByTeam(scoreboard: EspnScoreboard | null): Map<string, GameInfo> {
  const info = new Map<string, GameInfo>();
  for (const event of scoreboard?.events ?? []) {
    const competition = event.competitions?.[0];
    const state = event.status.type.state;
    const label =
      state === 'in'
        ? `Q${event.status.period ?? 1} ${event.status.displayClock ?? ''}`.trim()
        : state === 'post'
          ? 'Final'
          : (formatKickoff(event.date) ?? 'Vor dem Spiel');
    const situation = competition?.situation;
    const elapsed =
      state === 'post' ? 1 : state === 'in' ? gameElapsed(event.status.period ?? null, event.status.clock ?? parseClock(event.status.displayClock)) : null;
    for (const competitor of competition?.competitors ?? []) {
      const team = espnTeamToSleeperTeam(competitor.team.abbreviation);
      const hasBallInRedZone = state === 'in' && !!situation?.isRedZone && situation.possession === competitor.id;
      // ESPN lässt `possession` zwischen Drives/in Pausen weg: dann unbekannt, nie geraten.
      const possession = state === 'in' && situation?.possession ? (situation.possession === competitor.id ? 'own' : 'opponent') : null;
      info.set(team, { state, label, redZone: hasBallInRedZone ? (situation?.downDistanceText ?? 'Red Zone') : null, possession, elapsed });
    }
  }
  return info;
}

/** Offense punktet mit Ball, Defense/Special Teams ohne; null, wenn nicht live oder Ballbesitz unbekannt. */
function onField(position: string | undefined, status: ShowPlayer['status'], game: GameInfo | undefined): boolean | null {
  if (status !== 'live' || !game?.possession) return null;
  const hasBall = game.possession === 'own';
  return position === 'DEF' ? !hasBall : hasBall;
}

function shortName(player: PlayerLite | undefined, fallback: string): string {
  if (!player) return fallback;
  if (player.position === 'DEF') return `${player.first_name} ${player.last_name}`.trim();
  return `${player.first_name?.[0] ? `${player.first_name[0]}. ` : ''}${player.last_name}`.trim();
}

/**
 * Spieler, von dem die Siegchance einer Seite am stärksten abhängt: Siegchance, wenn er eine
 * Standardabweichung über bzw. unter seiner Projektion landet - größte Spanne gewinnt.
 */
export function computeLeverage(
  side: SnapshotSide,
  opponent: SnapshotSide,
  projections: Map<string, MeanVariance>,
  status: LiveSnapshot['playerStatus'],
  playerName: (id: string) => string,
): ShowLeverage | null {
  let best: ShowLeverage | null = null;
  const opponentDist = { mean: opponent.projectedMean, variance: opponent.projectedVariance };
  for (const id of side.starters) {
    if (status[id] !== 'pre' && status[id] !== 'live') continue;
    const projection = projections.get(id);
    if (!projection || projection.variance <= 0) continue;
    const sigma = Math.sqrt(projection.variance);
    const actual = side.playerPoints[id] ?? 0;
    const currentContribution = Math.max(actual, projection.mean);
    const rest = { mean: side.projectedMean - currentContribution, variance: Math.max(0, side.projectedVariance - projection.variance) };
    const high = winProbability({ mean: rest.mean + projection.mean + sigma, variance: rest.variance }, opponentDist);
    const low = winProbability({ mean: rest.mean + Math.max(actual, projection.mean - sigma), variance: rest.variance }, opponentDist);
    const spread = high - low;
    if (spread < LEVERAGE_MIN_SPREAD || (best && spread <= best.highPct - best.lowPct)) continue;
    best = {
      playerId: id,
      name: playerName(id),
      rosterId: side.rosterId,
      highPct: high,
      lowPct: low,
      threshold: Math.round(projection.mean + sigma),
    };
  }
  return best;
}

export interface BuildShowModelInput {
  league: SleeperLeague;
  week: number;
  teams: Team[];
  usersById: Map<string, SleeperUser>;
  players: Record<string, PlayerLite>;
  snapshot: LiveSnapshot | null;
  previousSnapshot: LiveSnapshot | null;
  scoreboard: EspnScoreboard | null;
  weekStats: WeekStats;
  projections: Map<string, MeanVariance>;
  baseStandings: BaseStanding[];
  liveStandings: LiveStanding[];
  recentEvents: LiveEvent[];
  status: ShowDataStatus;
  showLeverage: boolean;
}

export function buildShowModel(input: BuildShowModelInput): ShowModel {
  const { league, players, snapshot, previousSnapshot, scoreboard, projections } = input;
  const teamByRoster = new Map(input.teams.map((t) => [t.rosterId, t]));
  const gameInfo = buildGameInfoByTeam(scoreboard);
  const seedByRoster = new Map(input.liveStandings.map((s) => [s.rosterId, s.seed]));
  const baseByRoster = new Map(input.baseStandings.map((s) => [s.rosterId, s]));
  const playerName = (id: string) => {
    const p = players[id];
    return p ? `${p.first_name} ${p.last_name}`.trim() : id;
  };

  const previousPoints = new Map<string, number>();
  for (const m of previousSnapshot?.matchups ?? []) {
    for (const s of m.sides) for (const [id, pts] of Object.entries(s?.playerPoints ?? {})) previousPoints.set(id, pts);
  }

  const toPlayer = (id: string, side: SnapshotSide): ShowPlayer => {
    const player = players[id];
    const team = player?.team ?? null;
    const game = team ? gameInfo.get(team) : undefined;
    const points = side.playerPoints[id] ?? 0;
    const status = snapshot?.playerStatus[id] ?? 'pre';
    return {
      playerId: id,
      name: playerName(id),
      shortName: shortName(player, id),
      position: player?.position ?? null,
      nflTeam: team,
      points,
      projection: projections.get(id)?.mean ?? null,
      status,
      redZone: game?.redZone ?? null,
      statLine: status === 'pre' ? null : formatLiveStatLine(player?.position, input.weekStats[id]),
      gameClock: game?.label ?? null,
      headshotUrl: player?.position === 'DEF' ? sleeperTeamLogoUrl(team) : sleeperHeadshotUrl(player ? id : null),
      headshotFallbackUrl: player?.position === 'DEF' ? espnTeamLogoUrl(team) : espnHeadshotUrl(player?.espn_id),
      onField: onField(player?.position ?? undefined, status, game),
      justScored: previousPoints.has(id) && points > (previousPoints.get(id) ?? 0) + 0.01,
      pace: projectionPace({
        points,
        projection: projections.get(id)?.mean ?? null,
        elapsed: status === 'done' ? 1 : status === 'live' ? (game?.elapsed ?? null) : null,
      }),
      number: player?.number ?? null,
    };
  };

  const toSide = (side: SnapshotSide): ShowSide => {
    const team = teamByRoster.get(side.rosterId);
    const user = team?.ownerId ? input.usersById.get(team.ownerId) : undefined;
    const base = baseByRoster.get(side.rosterId);
    const starters = side.starters.map((id) => toPlayer(id, side));
    return {
      rosterId: side.rosterId,
      teamName: team?.teamName ?? `Team ${side.rosterId}`,
      ownerName: team?.ownerName ?? '',
      avatarUrl: team?.avatarUrl ?? null,
      ownerPhotoUrl: user?.avatar ? `https://sleepercdn.com/avatars/thumbs/${user.avatar}` : null,
      points: side.points,
      projected: side.projectedMean,
      winProbability: side.winProbability,
      playersLeft: {
        pre: starters.filter((p) => p.status === 'pre').length,
        live: starters.filter((p) => p.status === 'live').length,
        done: starters.filter((p) => p.status === 'done' || p.status === 'bye').length,
      },
      starters,
      record: base ? `${base.wins}-${base.losses}${base.ties ? `-${base.ties}` : ''}` : '',
      liveSeed: seedByRoster.get(side.rosterId) ?? null,
    };
  };

  const matchups: ShowMatchup[] = (snapshot?.matchups ?? []).map((m) => {
    const [sideA, sideB] = m.sides;
    const probA = sideA.winProbability;
    let leverage: ShowLeverage | null = null;
    if (input.showLeverage && sideB && !(sideA.finished && sideB.finished)) {
      const candidates = [
        computeLeverage(sideA, sideB, projections, snapshot?.playerStatus ?? {}, playerName),
        computeLeverage(sideB, sideA, projections, snapshot?.playerStatus ?? {}, playerName),
      ].filter((l): l is ShowLeverage => l !== null);
      leverage = candidates.sort((a, b) => b.highPct - b.lowPct - (a.highPct - a.lowPct))[0] ?? null;
    }
    const shownSideA = toSide(sideA);
    const shownSideB = sideB ? toSide(sideB) : null;
    return {
      matchupId: m.matchupId,
      sides: [shownSideA, shownSideB],
      closeness: probA === null ? 0 : 1 - Math.abs(2 * probA - 1),
      livePlayers: shownSideA.playersLeft.live + (shownSideB?.playersLeft.live ?? 0),
      finished: sideA.finished && (sideB?.finished ?? true),
      leverage,
    };
  });

  const startersByTeam = new Map<string, number>();
  for (const m of snapshot?.matchups ?? []) {
    for (const s of m.sides) {
      for (const id of s?.starters ?? []) {
        const team = players[id]?.team;
        if (team) startersByTeam.set(team, (startersByTeam.get(team) ?? 0) + 1);
      }
    }
  }

  const games: ShowGame[] = (scoreboard?.events ?? []).map((event) => {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors ?? [];
    const home = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
    const away = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
    const homeAbbr = espnTeamToSleeperTeam(home?.team.abbreviation ?? '');
    const awayAbbr = espnTeamToSleeperTeam(away?.team.abbreviation ?? '');
    const state = event.status.type.state;
    const situation = competition?.situation;
    const possessor = situation?.possession ? competitors.find((c) => c.id === situation.possession) : undefined;
    return {
      eventId: event.id,
      home: { abbr: homeAbbr, score: Number(home?.score ?? 0) },
      away: { abbr: awayAbbr, score: Number(away?.score ?? 0) },
      state,
      label: gameInfo.get(homeAbbr)?.label ?? '',
      kickoff: event.date ? Date.parse(event.date) : null,
      possession: state === 'in' && possessor ? espnTeamToSleeperTeam(possessor.team.abbreviation) : null,
      redZone: state === 'in' && !!situation?.isRedZone,
      downDistance: state === 'in' ? (situation?.downDistanceText ?? null) : null,
      broadcast: competition?.broadcasts?.flatMap((b) => b.names ?? [])[0] ?? null,
      leagueStarters: (startersByTeam.get(homeAbbr) ?? 0) + (startersByTeam.get(awayAbbr) ?? 0),
      situation: parseGameSituation(event),
    };
  });

  const standings = input.liveStandings.map((row) => {
    const team = teamByRoster.get(row.rosterId);
    const baseSeed = [...input.baseStandings]
      .sort((a, b) => b.wins + b.ties / 2 - (a.wins + a.ties / 2) || b.pointsFor - a.pointsFor)
      .findIndex((b) => b.rosterId === row.rosterId);
    return {
      rosterId: row.rosterId,
      teamName: team?.teamName ?? `Team ${row.rosterId}`,
      avatarUrl: team?.avatarUrl ?? null,
      wins: row.wins,
      losses: row.losses,
      ties: row.ties,
      pointsFor: row.pointsFor,
      seed: row.seed,
      seedDelta: baseSeed >= 0 ? baseSeed + 1 - row.seed : 0,
      inPlayoffs: row.seed <= (league.settings.playoff_teams ?? 6),
      winningNow: row.winningNow,
    };
  });

  const allGamesOver = games.length > 0 && games.every((g) => g.state === 'post');
  return {
    leagueName: league.name,
    leagueAvatarUrl: leagueAvatarUrl(league),
    season: league.season,
    week: input.week,
    matchups,
    games,
    standings,
    playoffTeams: league.settings.playoff_teams ?? 6,
    // Gleiche Regel wie seasonContext.isFinalRegularWeek.
    finalRegularWeek: input.week === (league.settings.playoff_week_start ?? 15) - 1,
    baseStandings: input.baseStandings,
    recentEvents: input.recentEvents,
    status: input.status,
    dayFinished: allGamesOver && matchups.length > 0 && matchups.every((m) => m.finished),
  };
}
