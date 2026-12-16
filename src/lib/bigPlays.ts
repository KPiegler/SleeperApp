import { computeFantasyPoints } from './scoring';
import { espnTeamToSleeperTeam } from './nflTeamAliases';
import type { EspnPlay, EspnSummary } from '../api/espn';

export type BigPlayCategory = 'TD' | 'INT' | 'FUMBLE_LOST' | 'LONG_PLAY';

/** Art eines TDs laut ESPN-Play-Typ (verifiziert an echten Daten der Saison 2025, Wochen 1–11). */
export type EspnTouchdownKind = 'pass' | 'rush' | 'interceptionReturn' | 'fumbleReturn' | 'kickReturn' | 'puntReturn' | 'blockedKick';

export interface PlayRoles {
  passerId?: string;
  receiverId?: string;
  rusherId?: string;
}

export interface BigPlay {
  id: string;
  eventId: string;
  category: BigPlayCategory;
  text: string;
  rawType: string;
  statYardage: number | null;
  /** Sleeper-Kürzel des Teams, das gepunktet hat (nur Scoring-Plays). */
  scoringTeam?: string | null;
  /** Yards bis zur Endzone vor dem Play (aus Sicht der Offense). */
  startYardsToEndzone?: number | null;
  scoringPlay?: boolean;
  matchedPlayerIds: string[];
  pointsByPlayerId: Record<string, number>;
  /** Wer geworfen, gefangen, gelaufen ist (füllt `playRoles`). */
  roles?: PlayRoles;
}

/** ESPN `type.text` → Art des TDs; null = kein TD (Field Goal, Safety, Fumble ohne Punkte). */
export function touchdownKind(rawType: string, scoringPlay: boolean): EspnTouchdownKind | null {
  // Eine normale Interception heißt bei ESPN "Pass Interception Return", auch ohne Punkte.
  if (!scoringPlay && !rawType.includes('Touchdown')) return null;
  if (rawType === 'Passing Touchdown') return 'pass';
  if (rawType === 'Rushing Touchdown') return 'rush';
  if (rawType.includes('Interception Return')) return 'interceptionReturn';
  if (rawType.includes('Kickoff Return')) return 'kickReturn';
  if (rawType.includes('Punt Return')) return 'puntReturn';
  if (rawType.includes('Blocked')) return 'blockedKick';
  if (rawType.includes('Fumble Return')) return 'fumbleReturn';
  // Fumble-Return-TDs nach Sack kommen als "Sack Opp Fumble Recovery" mit scoringPlay.
  if (rawType.includes('Fumble Recovery')) return 'fumbleReturn';
  return null;
}

const LONG_PLAY_YARDS = 20;

export function classifyPlay(play: EspnPlay): BigPlayCategory | null {
  const type = play.type?.text ?? '';

  if (type.includes('Touchdown') || touchdownKind(type, play.scoringPlay === true)) return 'TD';
  if (type.includes('Interception')) return 'INT';
  if (type === 'Fumble Recovery (Opponent)') return 'FUMBLE_LOST';
  if ((type === 'Pass Reception' || type === 'Rush') && (play.statYardage ?? 0) >= LONG_PLAY_YARDS) {
    return 'LONG_PLAY';
  }
  return null;
}

/**
 * Fasst Scoring-Plays und die komplette Drive-Play-Liste zu einer deduplizierten Liste
 * "nennenswerter" Plays zusammen (ein Touchdown taucht in beiden Quellen auf). `matchedPlayerIds`
 * und `pointsByPlayerId` sind hier noch leer - die füllt `estimatePlayPoints` (braucht die
 * Liga-Scoring-Settings, die hier noch nicht bekannt sind).
 */
export function extractBigPlays(eventId: string, summary: EspnSummary): BigPlay[] {
  const seen = new Set<string>();
  const plays: BigPlay[] = [];

  // Drive-Plays zuerst (sie tragen die sequenceNumber), inklusive laufendem Drive - sonst erscheint
  // ein langer Catch erst nach Drive-Ende. Scoring-Plays (ohne sequenceNumber) nur ergänzend, falls
  // ein Play in den Drives fehlt; danach in Spielreihenfolge sortieren.
  const drivePlays: EspnPlay[] = [
    ...(summary.drives?.previous?.flatMap((d) => d.plays) ?? []),
    ...(summary.drives?.current?.plays ?? []),
  ];
  // Scoring-Plays haben die kompakte Formulierung ("X 42 Yd pass from Y"), die die Punkte-Schätzung
  // für Werfer + Fänger braucht - Text daher von dort, Reihenfolge/Yards vom Drive-Play.
  const scoringById = new Map((summary.scoringPlays ?? []).map((p) => [p.id, { ...p, scoringPlay: true }]));
  const driveIds = new Set(drivePlays.map((p) => p.id));
  const sequenceOf = (p: EspnPlay) => (p.sequenceNumber ? Number(p.sequenceNumber) : Number.MAX_SAFE_INTEGER);
  const allPlays: EspnPlay[] = [
    ...drivePlays.map((p) => {
      const scoring = scoringById.get(p.id);
      return scoring ? { ...p, text: scoring.text, type: scoring.type ?? p.type, scoringPlay: true, team: scoring.team } : p;
    }),
    ...[...scoringById.values()].filter((p) => !driveIds.has(p.id)),
  ].sort((a, b) => sequenceOf(a) - sequenceOf(b));

  for (const play of allPlays) {
    if (seen.has(play.id)) continue;
    const category = classifyPlay(play);
    if (!category) continue;
    seen.add(play.id);
    plays.push({
      id: `${eventId}:${play.id}`,
      eventId,
      category,
      text: play.text,
      rawType: play.type?.text ?? '',
      statYardage: play.statYardage ?? null,
      scoringTeam: play.team?.abbreviation ? espnTeamToSleeperTeam(play.team.abbreviation) : null,
      startYardsToEndzone: play.start?.yardsToEndzone ?? null,
      scoringPlay: play.scoringPlay === true,
      matchedPlayerIds: [],
      pointsByPlayerId: {},
    });
  }

  return plays;
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Ordnet einen rohen ESPN-Play-Text Sleeper-Spielern zu. ESPN nennt Spieler nur als Kürzel
 * im Freitext (z.B. "D.Jones") – kein verlässliches Spieler-ID-Feld vorhanden. Bei mehreren
 * Treffern wird bewusst niemand zugeordnet (keine Vermutung), statt falsch zuzuordnen.
 */
export function matchPlayersInPlay(
  playText: string,
  candidates: Array<{ id: string; firstName: string; lastName: string }>,
): string[] {
  const abbrevMatches: string[] = [];
  const lastNameMatches: string[] = [];

  for (const c of candidates) {
    if (!c.lastName) continue;
    const lastName = escapeRegExp(c.lastName);
    const firstInitial = c.firstName ? escapeRegExp(c.firstName[0]) : '';

    if (firstInitial) {
      const abbrevPattern = new RegExp(`\\b${firstInitial}\\.?\\s*${lastName}\\b`, 'i');
      if (abbrevPattern.test(playText)) {
        abbrevMatches.push(c.id);
        continue;
      }
    }

    const lastNamePattern = new RegExp(`\\b${lastName}\\b`, 'i');
    if (lastNamePattern.test(playText)) {
      lastNameMatches.push(c.id);
    }
  }

  if (abbrevMatches.length === 1) return abbrevMatches;
  if (abbrevMatches.length > 1) return [];
  if (lastNameMatches.length === 1) return lastNameMatches;
  return [];
}

/**
 * Alle Spieler, die ein Play-Text eindeutig nennt (z.B. Werfer UND Fänger in
 * "P.Mahomes pass ... to T.Kelce ... TOUCHDOWN"). Anders als `matchPlayersInPlay`, das genau einen
 * Hauptakteur sucht: Hier zählt jeder Beteiligte. Teilen sich zwei Kandidaten dasselbe Kürzel
 * ("J.Williams"), bleibt dieses Kürzel unzugeordnet statt zu raten.
 */
export function playersNamedInPlay(
  playText: string,
  candidates: Array<{ id: string; firstName: string; lastName: string }>,
): string[] {
  const byAbbreviation = new Map<string, string[]>();
  for (const c of candidates) {
    if (!c.lastName || !c.firstName) continue;
    const pattern = new RegExp(`\\b${escapeRegExp(c.firstName[0])}\\.?\\s*${escapeRegExp(c.lastName)}\\b`, 'i');
    if (!pattern.test(playText)) continue;
    const key = `${c.firstName[0]}.${c.lastName}`.toLowerCase();
    byAbbreviation.set(key, [...(byAbbreviation.get(key) ?? []), c.id]);
  }
  const named = [...byAbbreviation.values()].filter((ids) => ids.length === 1).map(([id]) => id);
  // Ohne Kürzel (z.B. Scoring-Text mit vollen Namen) wie bisher: ein eindeutiger Nachname.
  return named.length > 0 ? named : matchPlayersInPlay(playText, candidates);
}

const PASSING_TD_PATTERN = /^(.+?)\s\d+\s[Yy]d\spass\sfrom\s(.+?)(?:\s*\(|$)/;
/** Drive-Formulierung: "(Shotgun) D.Maye pass short left to T.Henderson for 6 yards, TOUCHDOWN". */
const DRIVE_PASS_PATTERN = /\b([A-Z][a-z]?\.[A-Za-z'-]+)\s+pass\b.*?\bto\s+([A-Z][a-z]?\.[A-Za-z'-]+)/;
const RUSHING_TD_PATTERN = /^(.+?)\s\d+\s[Yy]d\s(?:Rush|Run)\b/i;
const INT_PASSER_PATTERN = /\b([A-Z]\.[A-Za-z'-]+)\s+pass\b/;
const FUMBLE_PATTERN = /\b([A-Z]\.[A-Za-z'-]+)\b[^.]*?FUMBLE/i;
const LONG_PASS_RECEIVER_PATTERN = /\bto\s+([A-Z]\.[A-Za-z'-]+)/;
const LONG_RUSH_PATTERN = /^(?:\([^)]*\)\s*)?([A-Z]\.[A-Za-z'-]+)/;

/** Wer bei einem TD geworfen, gefangen bzw. getragen hat (nur eindeutige Treffer, sonst leer). */
export function playRoles(play: Pick<BigPlay, 'text' | 'category'>, candidates: Array<{ id: string; firstName: string; lastName: string }>): PlayRoles {
  if (play.category !== 'TD') return {};
  const findOne = (namePart: string): string | undefined => {
    const matched = matchPlayersInPlay(namePart, candidates);
    return matched.length === 1 ? matched[0] : undefined;
  };
  const roles: PlayRoles = {};
  const scoring = play.text.match(PASSING_TD_PATTERN);
  const drive = scoring ? null : play.text.match(DRIVE_PASS_PATTERN);
  if (scoring || drive) {
    const receiverId = findOne((scoring ? scoring[1] : drive![2]).trim());
    const passerId = findOne((scoring ? scoring[2] : drive![1]).trim());
    if (passerId) roles.passerId = passerId;
    if (receiverId) roles.receiverId = receiverId;
    return roles;
  }
  const rush = play.text.match(RUSHING_TD_PATTERN);
  const rusherId = rush ? findOne(rush[1].trim()) : undefined;
  return rusherId ? { rusherId } : {};
}

/**
 * Schätzt, wie viele Fantasy-Punkte ein einzelner Big Play für die beteiligten Spieler gebracht
 * hat - auf Basis von Play-Typ + Yardage, umgerechnet über die Liga-eigenen Scoring-Settings
 * (dieselbe Funktion, die auch für echte/projizierte Punkte genutzt wird). Bei Pass-Touchdowns
 * werden Werfer und Fänger getrennt erkannt, da sie unterschiedliche Statlinien bekommen. Lässt
 * sich ein Play-Format nicht sicher zerlegen, bleibt die Zuordnung leer statt zu raten.
 */
export function estimatePlayPoints(
  play: Pick<BigPlay, 'text' | 'category' | 'rawType' | 'statYardage'>,
  candidates: Array<{ id: string; firstName: string; lastName: string }>,
  scoring: Record<string, number>,
): Record<string, number> {
  const yards = play.statYardage ?? 0;
  const result: Record<string, number> = {};

  const findOne = (namePart: string): string | null => {
    const matched = matchPlayersInPlay(namePart, candidates);
    return matched.length === 1 ? matched[0] : null;
  };

  if (play.category === 'TD') {
    const passMatch = play.text.match(PASSING_TD_PATTERN);
    if (passMatch) {
      const receiverId = findOne(passMatch[1].trim());
      const passerId = findOne(passMatch[2].trim());
      if (receiverId) result[receiverId] = computeFantasyPoints({ rec: 1, rec_yd: yards, rec_td: 1 }, scoring);
      if (passerId) result[passerId] = computeFantasyPoints({ pass_yd: yards, pass_td: 1 }, scoring);
      return result;
    }

    const rushMatch = play.text.match(RUSHING_TD_PATTERN);
    if (rushMatch) {
      const rusherId = findOne(rushMatch[1].trim());
      if (rusherId) result[rusherId] = computeFantasyPoints({ rush_yd: yards, rush_td: 1 }, scoring);
    }
    return result;
  }

  if (play.category === 'INT') {
    const passerMatch = play.text.match(INT_PASSER_PATTERN);
    if (passerMatch) {
      const passerId = findOne(passerMatch[1]);
      if (passerId) result[passerId] = computeFantasyPoints({ pass_int: 1 }, scoring);
    }
    return result;
  }

  if (play.category === 'FUMBLE_LOST') {
    const fumbleMatch = play.text.match(FUMBLE_PATTERN);
    if (fumbleMatch) {
      const fumblerId = findOne(fumbleMatch[1]);
      if (fumblerId) result[fumblerId] = computeFantasyPoints({ fum_lost: 1 }, scoring);
    }
    return result;
  }

  if (play.category === 'LONG_PLAY') {
    if (play.rawType === 'Pass Reception') {
      // Receiver steht nach " to " (z.B. "... pass deep left to D.London pushed ob...") - gezielt
      // statt generisch gesucht, sonst scheitert es an der Mehrdeutigkeit, wenn Passer UND
      // Receiver beide in der Kandidatenliste stehen.
      const receiverMatch = play.text.match(LONG_PASS_RECEIVER_PATTERN);
      const receiverId = receiverMatch ? findOne(receiverMatch[1]) : null;
      if (receiverId) result[receiverId] = computeFantasyPoints({ rec: 1, rec_yd: yards }, scoring);
    } else {
      // Rusher steht als erster Spielername im Text (optional nach einem Klammer-Prefix wie "(Shotgun)").
      const rushMatch = play.text.match(LONG_RUSH_PATTERN);
      const rusherId = rushMatch ? findOne(rushMatch[1]) : null;
      if (rusherId) result[rusherId] = computeFantasyPoints({ rush_yd: yards }, scoring);
    }
  }

  return result;
}
