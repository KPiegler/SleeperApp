import type { EspnPlay, EspnScoreboard, EspnSummary } from '../../api/espn';
import type { PlayerLite, SleeperMatchup, SleeperProjection, WeekStats } from '../../api/types';
import { espnTeamToSleeperTeam } from '../../lib/nflTeamAliases';
import { computeFantasyPoints } from '../../lib/scoring';
import { buildPlayerTimeline, comparableName } from './pointsTimeline';
import type { PlayerTimeline } from './pointsTimeline';

export interface RecordedTeam {
  id: string;
  /** Sleeper-Kürzel (WAS statt WSH). */
  abbreviation: string;
  espnAbbreviation: string;
  color?: string;
  alternateColor?: string;
}

export interface RecordedPlay {
  id: string;
  sequence: number;
  /** Echte Uhrzeit des Plays in ms. */
  wallclock: number;
  period: number;
  clock: string;
  text: string;
  typeText: string;
  statYardage: number | null;
  homeScore: number;
  awayScore: number;
  scoringPlay: boolean;
  /** ESPN-Formulierung des Scoring-Plays ("X 42 Yd pass from Y"), null bei normalen Plays. */
  scoringText: string | null;
  driveIndex: number;
  possessionTeamId: string | null;
  yardsToEndzone: number | null;
  downDistanceText: string | null;
}

export interface RecordedGame {
  eventId: string;
  kickoff: number;
  end: number;
  home: RecordedTeam;
  away: RecordedTeam;
  broadcasts: string[];
  plays: RecordedPlay[];
}

/**
 * Ein kompletter vergangener Spieltag als Zeitachse: alle NFL-Spiele mit echten Plays + echten
 * Zeitstempeln und für jeden Liga-Spieler der Punkteverlauf. Grundlage der Simulation.
 */
export interface GameDayRecording {
  version: 1;
  leagueId: string;
  season: string;
  /** Woche, deren echte NFL-Spiele abgespielt werden. */
  sourceWeek: number;
  /** Woche, deren Matchups/Lineups gezeigt werden (gleich sourceWeek bei "wie gespielt"). */
  displayWeek: number;
  start: number;
  end: number;
  games: RecordedGame[];
  matchups: SleeperMatchup[];
  players: Record<string, PlayerTimeline>;
  /** Endgültige Statlinien der Quellwoche je Spieler. */
  finalStats: WeekStats;
  projections: SleeperProjection[];
}

export interface RecordingSources {
  getScoreboard(week: number): Promise<EspnScoreboard>;
  getSummary(eventId: string): Promise<EspnSummary>;
  getMatchups(week: number): Promise<SleeperMatchup[]>;
  getWeekStats(week: number): Promise<WeekStats>;
  getProjections(week: number): Promise<SleeperProjection[]>;
}

export interface BuildRecordingOptions {
  leagueId: string;
  season: string;
  sourceWeek: number;
  displayWeek: number;
  players: Record<string, PlayerLite>;
  scoring: Record<string, number>;
  sources: RecordingSources;
}

const PREGAME_LEAD_MS = 20 * 60 * 1000;

function toRecordedPlays(summary: EspnSummary): RecordedPlay[] {
  const scoringTextById = new Map((summary.scoringPlays ?? []).map((p) => [p.id, p.text]));
  const drives = [...(summary.drives?.previous ?? []), ...(summary.drives?.current ? [summary.drives.current] : [])];
  const plays: RecordedPlay[] = [];
  const seen = new Set<string>();
  drives.forEach((drive, driveIndex) => {
    for (const play of drive.plays ?? []) {
      if (seen.has(play.id) || !play.wallclock) continue;
      seen.add(play.id);
      plays.push(toRecordedPlay(play, driveIndex, drive.team?.id ?? null, scoringTextById.get(play.id) ?? null));
    }
  });
  return plays.sort((a, b) => a.sequence - b.sequence);
}

function toRecordedPlay(play: EspnPlay, driveIndex: number, driveTeamId: string | null, scoringText: string | null): RecordedPlay {
  const position = play.end ?? play.start;
  return {
    id: play.id,
    sequence: Number(play.sequenceNumber ?? 0),
    wallclock: Date.parse(play.wallclock ?? ''),
    period: play.period?.number ?? 1,
    clock: play.clock?.displayValue ?? '',
    text: play.text,
    typeText: play.type?.text ?? '',
    statYardage: play.statYardage ?? null,
    homeScore: play.homeScore ?? 0,
    awayScore: play.awayScore ?? 0,
    scoringPlay: !!play.scoringPlay,
    scoringText,
    driveIndex,
    possessionTeamId: position?.team?.id ?? driveTeamId,
    yardsToEndzone: position?.yardsToEndzone ?? null,
    downDistanceText: position?.downDistanceText ?? null,
  };
}

function toRecordedGame(event: EspnScoreboard['events'][number], summary: EspnSummary): RecordedGame | null {
  const competition = event.competitions?.[0];
  const competitors = competition?.competitors ?? [];
  const home = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
  const away = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
  if (!home || !away) return null;
  const plays = toRecordedPlays(summary);
  if (plays.length === 0) return null;
  const toTeam = (c: typeof home): RecordedTeam => ({
    id: c.id ?? c.team.abbreviation,
    abbreviation: espnTeamToSleeperTeam(c.team.abbreviation),
    espnAbbreviation: c.team.abbreviation,
    color: c.team.color,
    alternateColor: c.team.alternateColor,
  });
  return {
    eventId: event.id,
    kickoff: event.date ? Date.parse(event.date) : plays[0].wallclock,
    end: plays[plays.length - 1].wallclock,
    home: toTeam(home),
    away: toTeam(away),
    broadcasts: competition?.broadcasts?.flatMap((b) => b.names ?? []) ?? [],
    plays,
  };
}

/**
 * ESPN-Schreibweise eines Spielers aus dem Box-Score seines Spiels - so steht er im Scoring-Text.
 * Per ESPN-ID; fehlt die in Sleeper (z.B. KC Concepcion Jr.), per Name ohne Zusatz im Kader dieses Spiels.
 * null: zwei Athleten im Spiel heißen gleich, keinem einen TD zuschreiben. undefined: nicht im Box-Score.
 */
export function espnNameIn(athletes: Map<string, string> | undefined, player: PlayerLite | undefined): string | null | undefined {
  if (!athletes || !player) return undefined;
  const wanted = comparableName(`${player.first_name} ${player.last_name}`);
  // Sleeper liefert espn_id als Zahl, trotz String-Typ.
  const name = (player.espn_id ? athletes.get(String(player.espn_id)) : undefined) ?? [...athletes.values()].find((n) => comparableName(n) === wanted);
  if (name === undefined) return undefined;
  return [...athletes.values()].filter((n) => comparableName(n) === comparableName(name)).length > 1 ? null : name;
}

/** Lädt einen abgeschlossenen Spieltag und baut daraus die abspielbare Aufzeichnung. */
export async function buildRecording(options: BuildRecordingOptions): Promise<GameDayRecording> {
  const { sources, sourceWeek, displayWeek, players, scoring } = options;
  const [scoreboard, sourceMatchups, displayMatchups, finalStats, projections] = await Promise.all([
    sources.getScoreboard(sourceWeek),
    sources.getMatchups(sourceWeek),
    displayWeek === sourceWeek ? null : sources.getMatchups(displayWeek),
    sources.getWeekStats(sourceWeek),
    sources.getProjections(displayWeek),
  ]);

  const finishedEvents = scoreboard.events.filter((e) => e.status.type.state === 'post');
  const summaries = await Promise.all(finishedEvents.map((e) => sources.getSummary(e.id)));
  const games = finishedEvents
    .map((event, index) => toRecordedGame(event, summaries[index]))
    .filter((g): g is RecordedGame => g !== null)
    .sort((a, b) => a.kickoff - b.kickoff);

  // Box-Score je Spiel: ESPN-Athleten-ID -> Name, so wie ESPN ihn im Scoring-Text schreibt.
  const athletesByEvent = new Map(
    finishedEvents.map((event, index) => [
      event.id,
      new Map((summaries[index].boxscore?.players ?? []).flatMap((team) =>
        (team.statistics ?? []).flatMap((stat) => (stat.athletes ?? []).flatMap(({ athlete }) => (athlete ? [[athlete.id, athlete.displayName] as const] : [])))),
      ),
    ]),
  );

  // Nur eindeutige Namen dürfen das heutige Team überstimmen. Mehrere Stat-Kategorien
  // desselben Athleten sind in athletesByEvent bereits per ESPN-ID zusammengefasst.
  const gameByName = new Map<string, RecordedGame | null>();
  for (const game of games) {
    for (const name of athletesByEvent.get(game.eventId)?.values() ?? []) {
      const key = comparableName(name);
      gameByName.set(key, gameByName.has(key) ? null : game);
    }
  }

  const matchups = displayMatchups ?? sourceMatchups;
  const sourcePointsByPlayer = new Map<string, number>();
  for (const m of sourceMatchups) {
    for (const [id, pts] of Object.entries(m.players_points ?? {})) sourcePointsByPlayer.set(id, pts);
  }

  const playerIds = new Set<string>();
  for (const m of matchups) for (const id of m.players ?? []) playerIds.add(id);

  const timelines: Record<string, PlayerTimeline> = {};
  for (const id of playerIds) {
    const player = players[id];
    const finalPoints = sourcePointsByPlayer.get(id) ?? computeFantasyPoints(finalStats[id], scoring);
    // Spiel über die ESPN-ID im Box-Score statt über das heutige Sleeper-Team (vereinslos, getradet).
    const espnId = player?.espn_id ? String(player.espn_id) : null;
    const espnGame = espnId ? games.find((g) => athletesByEvent.get(g.eventId)?.has(espnId)) : undefined;
    const namedGame = player && !espnId ? gameByName.get(comparableName(`${player.first_name} ${player.last_name}`)) : undefined;
    const game = espnGame ?? namedGame ?? (player?.team
      ? games.find((g) => g.home.abbreviation === player.team || g.away.abbreviation === player.team)
      : undefined);
    const teammates = game
      ? Object.entries(players)
          .filter(([pid, p]) => pid === id || p.team === game.home.abbreviation || p.team === game.away.abbreviation)
          .map(([pid, p]) => ({ id: pid, firstName: p.first_name, lastName: p.last_name }))
      : [];
    timelines[id] = buildPlayerTimeline({
      playerId: id,
      finalPoints,
      game: game ?? null,
      candidates: teammates,
      espnName: game ? espnNameIn(athletesByEvent.get(game.eventId), player) : undefined,
    });
  }

  const start = Math.min(...games.map((g) => g.kickoff)) - PREGAME_LEAD_MS;
  const end = Math.max(...games.map((g) => g.end));

  return {
    version: 1,
    leagueId: options.leagueId,
    season: options.season,
    sourceWeek,
    displayWeek,
    start,
    end,
    games,
    matchups,
    players: timelines,
    finalStats,
    projections,
  };
}
