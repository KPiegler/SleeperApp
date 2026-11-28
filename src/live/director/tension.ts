import type { ShowGame, ShowGameSituation, ShowMatchup, ShowPlayer } from '../show/model';
import { defenseOddsSoon, driveOdds, fieldGoalMake, scoreSoon } from './scoringOdds';

/**
 * Spannung eines Matchups = wie wahrscheinlich sich in den nächsten Snaps etwas ändert: je
 * Live-Spieler die Chance, gleich zu punkten (Feldposition, Down, Uhr; Zahlen aus nflverse, siehe
 * scoringOdds.ts), gewichtet mit Enge, Anteil der Spieler auf dem Feld und Spielkontext.
 */
export interface MatchupTension {
  /** Grob 0-150; gleiche Skala wie die Ereignis-Hitze der Regie. */
  tension: number;
  /** Mindestens ein Live-Spieler hat gerade eine echte Chance zu punkten. */
  canScore: boolean;
  /** Kurzer Grund für die Anzeige, z.B. "1st & Goal Kelce", "Crunchtime · Q4 1:48". */
  driver: string | null;
  /** Score steht unmittelbar bevor (Goal-to-go): darf zwischenschalten. `key` je Drive für Dedupe. */
  imminent: { key: string; label: string } | null;
}

/** Jeder Snap bringt Offense-Spielern auf dem Feld Yards-Punkte, auch ohne Score. */
const ON_FIELD_BASE = 0.1;
/** Ab dieser Chance zählt ein Spieler als "kann gerade punkten" (Offense mit Ball; DST nur tief beim Gegner, Kicker nur in FG-Reichweite). */
const MIN_SCORING_THREAT = 0.08;
/** Gegner hat 4th down: Ballwechsel steht bevor, die eigene Offense kommt gleich. */
const NEXT_POSSESSION_THREAT = 0.05;
const SCALE = 100;
const CRUNCH_SECONDS = 300;
const TWO_MINUTE_SECONDS = 120;
const CRUNCH_MIN_CLOSENESS = 0.5;
const CRUNCH_BOOST = 1.5;
const OVERTIME_BOOST = 1.6;
const TWO_MINUTE_BOOST = 1.2;
const DUEL_BOOST = 1.15;
const STACK_BOOST = 1.2;
const LEVERAGE_BOOST = 1.25;
const PLAYOFF_STAKES_BOOST = 1.15;
const DECIDED_WIN_PROBABILITY = 0.97;
const DECIDED_FACTOR = 0.2;
const MOSTLY_OFF_FIELD_SHARE = 0.3;
const MOSTLY_OFF_FIELD_MIN_LIVE = 3;
const RED_ZONE_YARDS = 20;
const ORDINALS = ['1st', '2nd', '3rd', '4th'];

export function lastName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(' ') : fullName;
}

function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

type PlayerRole = 'offense' | 'kicker' | 'defense';

function roleOf(position: string | null): PlayerRole {
  if (position === 'DEF') return 'defense';
  return position === 'K' ? 'kicker' : 'offense';
}

interface PlayerThreat {
  player: ShowPlayer;
  role: PlayerRole;
  game: ShowGame;
  threat: number;
  /** Auf dem Feld in einem laufenden Drive (Offense mit Ball bzw. Defense ohne). */
  active: boolean;
}

function threatOf(player: ShowPlayer, game: ShowGame): PlayerThreat {
  const role = roleOf(player.position);
  const situation: ShowGameSituation = game.situation;
  const result = { player, role, game, threat: 0, active: false };
  if (situation.phase !== 'play' || !player.nflTeam) return result;
  if (situation.possession === null) return result;
  const hasBall = situation.possession === player.nflTeam;
  const yards = situation.yardsToEndzone;

  if (role === 'defense') {
    if (hasBall) return result;
    return { ...result, active: true, threat: yards === null ? defenseOddsSoon(50) : defenseOddsSoon(yards) };
  }
  if (!hasBall) {
    return { ...result, threat: situation.down === 4 ? NEXT_POSSESSION_THREAT : 0 };
  }
  if (yards === null) return { ...result, active: true, threat: role === 'offense' ? ON_FIELD_BASE : 0 };

  const odds = driveOdds({
    yardsToEndzone: yards,
    down: situation.down,
    distance: situation.distance,
    goalToGo: situation.goalToGo,
    period: situation.period ?? 1,
    clockSeconds: situation.clockSeconds,
    scoreDiff: situation.offenseScoreDiff ?? 0,
  });
  const scoring = odds.touchdown + odds.fieldGoal;
  const soon = scoreSoon(yards, situation.down);
  if (role === 'kicker') {
    const fieldGoalShare = scoring > 0 ? odds.fieldGoal / scoring : 0;
    return { ...result, active: true, threat: soon * fieldGoalShare * fieldGoalMake(yards) };
  }
  const touchdownShare = scoring > 0 ? odds.touchdown / scoring : 0;
  return { ...result, active: true, threat: ON_FIELD_BASE + soon * touchdownShare };
}

function gameOf(team: string | null, games: ShowGame[]): ShowGame | undefined {
  return team ? games.find((game) => game.home.abbr === team || game.away.abbr === team) : undefined;
}

function clockBoost(threats: PlayerThreat[], closeness: number): { factor: number; label: string | null } {
  let best = { factor: 1, label: null as string | null };
  for (const { game } of threats) {
    const { period, clockSeconds } = game.situation;
    if (period === null) continue;
    if (period >= 5 && OVERTIME_BOOST > best.factor) best = { factor: OVERTIME_BOOST, label: 'Overtime' };
    if (clockSeconds === null) continue;
    if (period === 4 && clockSeconds <= CRUNCH_SECONDS && closeness >= CRUNCH_MIN_CLOSENESS && CRUNCH_BOOST > best.factor) {
      best = { factor: CRUNCH_BOOST, label: `Crunchtime · Q4 ${formatClock(clockSeconds)}` };
    }
    if (period === 2 && clockSeconds <= TWO_MINUTE_SECONDS && TWO_MINUTE_BOOST > best.factor) {
      best = { factor: TWO_MINUTE_BOOST, label: `Two-Minute-Drill · ${formatClock(clockSeconds)}` };
    }
  }
  return best;
}

function imminentOf(threats: PlayerThreat[]): MatchupTension['imminent'] {
  const candidate = threats
    .filter(({ role, active, game }) => role === 'offense' && active && game.situation.goalToGo && (game.situation.down === 1 || (game.situation.yardsToEndzone ?? 99) <= 5))
    .sort((first, second) => second.threat - first.threat)[0];
  if (!candidate) return null;
  const { game, player } = candidate;
  const down = ORDINALS[(game.situation.down ?? 1) - 1] ?? '1st';
  return { key: `${game.eventId}:${game.situation.period}:${game.situation.possession}`, label: `${down} & Goal ${lastName(player.name)}` };
}

export function matchupTension(matchup: ShowMatchup, games: ShowGame[], playoffTeams: number): MatchupTension {
  const none: MatchupTension = { tension: 0, canScore: false, driver: null, imminent: null };
  if (matchup.finished) return none;

  const bySide = matchup.sides.map((side) =>
    (side?.starters ?? [])
      .filter((player) => player.status === 'live')
      .flatMap((player) => {
        const game = gameOf(player.nflTeam, games);
        return game ? [threatOf(player, game)] : [];
      }),
  );
  const threats = bySide.flat();
  if (threats.length === 0) return none;

  const active = threats.filter((entry) => entry.active);
  if (threats.every(({ game }) => game.situation.phase !== 'play')) {
    return { ...none, driver: threats.every(({ game }) => game.situation.phase === 'halftime') ? 'Halbzeit' : 'Pause' };
  }

  const share = active.length / threats.length;
  let tension = threats.reduce((sum, entry) => sum + entry.threat, 0) * (0.3 + 0.7 * matchup.closeness) * (0.4 + 0.6 * share);

  const clock = clockBoost(active, matchup.closeness);
  tension *= clock.factor;

  const gamesPerSide = bySide.map((sideThreats) => new Set(sideThreats.map(({ game }) => game.eventId)));
  const duelGame = [...gamesPerSide[0]].find((eventId) => gamesPerSide[1]?.has(eventId));
  if (duelGame) tension *= DUEL_BOOST;

  const stackTeam = bySide
    .map((sideThreats) => {
      const counts = new Map<string, number>();
      for (const { player, role, active: isActive } of sideThreats) {
        if (role === 'offense' && isActive && player.nflTeam) counts.set(player.nflTeam, (counts.get(player.nflTeam) ?? 0) + 1);
      }
      return [...counts].find(([, count]) => count >= 2)?.[0];
    })
    .find((team) => team !== undefined);
  if (stackTeam) tension *= STACK_BOOST;

  if (matchup.leverage && active.some(({ player }) => player.playerId === matchup.leverage?.playerId)) tension *= LEVERAGE_BOOST;

  const onBubble = matchup.sides.some((side) => side?.liveSeed != null && side.liveSeed >= playoffTeams && side.liveSeed <= playoffTeams + 1);
  if (onBubble) tension *= PLAYOFF_STAKES_BOOST;

  const decided = matchup.sides.some((side) => side?.winProbability != null && side.winProbability > DECIDED_WIN_PROBABILITY);
  if (decided) tension *= DECIDED_FACTOR;

  const canScore = active.some((entry) => entry.threat >= MIN_SCORING_THREAT);
  const imminent = imminentOf(active);
  const top = [...active].sort((first, second) => second.threat - first.threat)[0];
  const duel = duelGame ? games.find((game) => game.eventId === duelGame) : undefined;
  // Inaktiv: erklären, warum gerade niemand punkten kann (Konferenz klappt das Widget ein).
  const opponentHasBall = threats.some(({ role, game, player }) => role !== 'defense' && game.situation.phase === 'play' && game.situation.possession !== null && game.situation.possession !== player.nflTeam);
  const inactiveDriver = opponentHasBall ? 'Gegner hat den Ball' : 'Außer Reichweite';
  const driver = !canScore
    ? inactiveDriver
    : imminent?.label ??
    clock.label ??
    (top?.role === 'kicker' && top.threat > 0 ? `FG-Reichweite ${lastName(top.player.name)}` : null) ??
    (top?.role === 'offense' && (top.game.situation.yardsToEndzone ?? 99) <= RED_ZONE_YARDS ? `Red Zone ${lastName(top.player.name)}` : null) ??
    (threats.length >= MOSTLY_OFF_FIELD_MIN_LIVE && share < MOSTLY_OFF_FIELD_SHARE ? 'Kaum auf dem Feld' : null) ??
    (duel ? `Duell ${duel.away.abbr}–${duel.home.abbr}` : null) ??
    (stackTeam ? `Stack ${stackTeam}` : null);

  return { tension: tension * SCALE, canScore, driver, imminent };
}
