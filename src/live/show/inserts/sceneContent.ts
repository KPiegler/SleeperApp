import type { BigPlayKind, LiveEvent, LiveEventOf } from '../../events/types';
import { espnTeamToSleeperTeam } from '../../../lib/nflTeamAliases';
import { fantasyAccent, projectorTeamColors } from '../format';
import type { ShowSide, ShowStandingRow } from '../model';
import { describeInsert, type InsertContext, type InsertFantasyTeam, type InsertPerson } from './insertContent';

/**
 * Daten für die fünf Vollbild-Szenen (sketch-v15): Siegchance-Swing, Führungswechsel,
 * Vorentscheidung, Playoff-Rennen, Big Play. Jede Szene ist im Team gefärbt, das profitiert, und zeigt
 * nur echte Werte (Vorher-Stand statt Hochzählen ab 0). Rein und testbar; Bewegung macht SceneInsert.
 */

export type SceneEvent = LiveEventOf<'winProbSwing' | 'leadChange' | 'matchupDecided' | 'playoffRace' | 'bigPlay'>;

const SCENE_TYPES = new Set<LiveEvent['type']>(['winProbSwing', 'leadChange', 'matchupDecided', 'playoffRace', 'bigPlay']);

export function isSceneEvent(event: LiveEvent): event is SceneEvent {
  return SCENE_TYPES.has(event.type);
}

export interface SceneCause {
  label: string;
  person: InsertPerson | null;
  points: number | null;
}

export interface SceneRun {
  /** Yards ab der eigenen Endzone der Offense (0..100). */
  fromYard: number;
  toYard: number;
  yards: number;
}

export interface PlayoffSceneRow {
  rosterId: number;
  teamName: string;
  avatarUrl: string | null;
  accent: string;
  record: string;
  seedBefore: number;
  seedAfter: number;
}

export type SceneContent =
  | { kind: 'swing'; gainer: InsertFantasyTeam; other: InsertFantasyTeam; from: number; to: number; cause: SceneCause | null }
  | { kind: 'lead'; leader: InsertFantasyTeam; trailer: InsertFantasyTeam; from: [number, number]; to: [number, number]; flipCount: number; cause: SceneCause | null }
  | { kind: 'decided'; leader: InsertFantasyTeam; trailer: InsertFantasyTeam; best: number; winProbability: number | null }
  | { kind: 'playoff'; team: InsertFantasyTeam; change: LiveEventOf<'playoffRace'>['change']; seedFrom: number; seedTo: number; rows: PlayoffSceneRow[]; cutAfterSeed: number }
  | { kind: 'bigPlay'; playKind: BigPlayKind; person: InsertPerson | null; team: InsertFantasyTeam | null; points: number | null; nflTeam: string | null; teamColors: [string, string]; run: SceneRun | null };

/** Wie lange ein Ereignis vor dem Alert als dessen Ursache gilt. */
const CAUSE_WINDOW_MS = 3 * 60 * 1000;

const CAUSE_LABEL: Record<BigPlayKind, string> = { INT: 'Interception', FUMBLE_LOST: 'Fumble', LONG_PLAY: 'Big Play' };

const RUN_TO_SPOT = /\bto (?:([A-Z]{2,3}) )?(\d{1,2}) for (-?\d+) yards?/;
const RUN_TOUCHDOWN = /\bfor (\d+) yards?,? TOUCHDOWN/i;

/** Laufweg aus dem ESPN-Text ("to BUF 9 for 69 yards"); null, wenn er sich nicht eindeutig verorten lässt. */
export function parseRun(playText: string, offenseTeam: string | null): SceneRun | null {
  const spot = RUN_TO_SPOT.exec(playText);
  if (spot) {
    const [, spotTeam, spotYard, gained] = spot;
    const yards = Number(gained);
    const yardLine = Number(spotYard);
    if (spotTeam && !offenseTeam) return null;
    const toYard = !spotTeam ? 50 : espnTeamToSleeperTeam(spotTeam) === offenseTeam ? yardLine : 100 - yardLine;
    const fromYard = toYard - yards;
    return yards > 0 && fromYard >= 0 && toYard <= 100 ? { fromYard, toYard, yards } : null;
  }
  const touchdown = RUN_TOUCHDOWN.exec(playText);
  if (touchdown) {
    const yards = Number(touchdown[1]);
    return yards > 0 && yards <= 100 ? { fromYard: 100 - yards, toYard: 100, yards } : null;
  }
  return null;
}

function record(row: ShowStandingRow): string {
  return `${row.wins}-${row.losses}${row.ties > 0 ? `-${row.ties}` : ''}`;
}

/** Letzter Touchdown/Big Play desselben Teams kurz vor dem Alert: der Grund für Wechsel und Swing. */
function findCause(event: LiveEvent, rosterId: number, context: InsertContext): SceneCause | null {
  const candidate = context.model.recentEvents
    .filter(
      (other) =>
        (other.type === 'touchdown' || other.type === 'bigPlay') &&
        other.matchupId === event.matchupId &&
        other.rosterIds[0] === rosterId &&
        other.occurredAt <= event.occurredAt &&
        event.occurredAt - other.occurredAt <= CAUSE_WINDOW_MS,
    )
    .sort((first, second) => second.occurredAt - first.occurredAt)[0];
  if (!candidate || (candidate.type !== 'touchdown' && candidate.type !== 'bigPlay')) return null;
  const content = describeInsert(candidate, context);
  return { label: candidate.type === 'touchdown' ? 'Touchdown' : CAUSE_LABEL[candidate.kind], person: content.person, points: candidate.points };
}

function sideOf(context: InsertContext, rosterId: number): ShowSide | null {
  for (const matchup of context.model.matchups) {
    for (const side of matchup.sides) if (side?.rosterId === rosterId) return side;
  }
  return null;
}

/** Fünf bis sieben Plätze um die Playoff-Linie, alter und neuer Platz des Teams immer dabei. */
function playoffRows(standings: ShowStandingRow[], rosterId: number, seedFrom: number, seedTo: number, cut: number): PlayoffSceneRow[] {
  const low = Math.max(1, Math.min(cut - 2, seedFrom, seedTo));
  const high = Math.min(standings.length, Math.max(cut + 2, seedFrom, seedTo), low + 6);
  return [...standings]
    .sort((first, second) => first.seed - second.seed)
    .filter((row) => row.seed >= low && row.seed <= high)
    .map((row) => {
      let seedBefore = row.seed;
      if (row.rosterId === rosterId) seedBefore = seedFrom;
      else if (seedFrom > seedTo && row.seed > seedTo && row.seed <= seedFrom) seedBefore = row.seed - 1;
      else if (seedFrom < seedTo && row.seed < seedTo && row.seed >= seedFrom) seedBefore = row.seed + 1;
      return { rosterId: row.rosterId, teamName: row.teamName, avatarUrl: row.avatarUrl, accent: fantasyAccent(row.rosterId), record: record(row), seedBefore, seedAfter: row.seed };
    });
}

export function describeScene(event: SceneEvent, context: InsertContext): SceneContent {
  const content = describeInsert(event, context);
  const main = content.fantasy;
  const other = content.opponent;
  switch (event.type) {
    case 'winProbSwing':
      if (!main || !other) throw new Error('Swing ohne beide Teams');
      return { kind: 'swing', gainer: main, other, from: event.from, to: event.to, cause: findCause(event, main.rosterId, context) };
    case 'leadChange':
      if (!main || !other) throw new Error('Führungswechsel ohne beide Teams');
      return {
        kind: 'lead',
        leader: main,
        trailer: other,
        from: event.previousScores ?? event.scores,
        to: event.scores,
        flipCount: event.flipCount,
        cause: findCause(event, main.rosterId, context),
      };
    case 'matchupDecided':
      if (!main || !other) throw new Error('Vorentscheidung ohne beide Teams');
      return { kind: 'decided', leader: main, trailer: other, best: other.points + event.remainingUpside, winProbability: sideOf(context, main.rosterId)?.winProbability ?? null };
    case 'playoffRace': {
      if (!main) throw new Error('Playoff-Alert ohne Team');
      const row = context.model.standings.find((standing) => standing.rosterId === main.rosterId);
      const seedTo = event.seed ?? row?.seed ?? 0;
      const seedFrom = row ? seedTo + row.seedDelta : seedTo;
      return {
        kind: 'playoff',
        team: main,
        change: event.change,
        seedFrom,
        seedTo,
        rows: playoffRows(context.model.standings, main.rosterId, seedFrom, seedTo, context.model.playoffTeams),
        cutAfterSeed: context.model.playoffTeams,
      };
    }
    case 'bigPlay': {
      const colors = content.nflTeam ? projectorTeamColors(content.nflTeam) : null;
      return {
        kind: 'bigPlay',
        playKind: event.kind,
        person: content.person,
        team: main,
        points: event.points,
        nflTeam: content.nflTeam,
        teamColors: [colors?.primary ?? content.primary, main?.accent ?? content.secondary],
        run: event.kind === 'LONG_PLAY' ? parseRun(event.playText, content.nflTeam) : null,
      };
    }
  }
}
