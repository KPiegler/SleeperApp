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

export interface PlayoffMover {
  team: InsertFantasyTeam;
  direction: 'up' | 'down';
  /** rein/raus = über die Playoff-Linie, sicher = Playoffs gesichert, sonst klettert/fällt. */
  label: 'rein' | 'raus' | 'sicher' | 'vorbei' | 'klettert' | 'fällt';
  seedFrom: number;
  seedTo: number;
}

export type SceneContent =
  | { kind: 'swing'; gainer: InsertFantasyTeam; other: InsertFantasyTeam; from: number; to: number; cause: SceneCause | null }
  | { kind: 'lead'; leader: InsertFantasyTeam; trailer: InsertFantasyTeam; from: [number, number]; to: [number, number]; flipCount: number; cause: SceneCause | null }
  | { kind: 'decided'; leader: InsertFantasyTeam; trailer: InsertFantasyTeam; best: number; winProbability: number | null }
  | { kind: 'playoff'; team: InsertFantasyTeam; word: string; kicker: string; movers: PlayoffMover[]; rows: PlayoffSceneRow[]; cutAfterSeed: number }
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

const MAX_MOVERS = 3;
const MAX_ROWS = 8;

function teamOfRow(row: ShowStandingRow, context: InsertContext): InsertFantasyTeam {
  const side = sideOf(context, row.rosterId);
  return {
    rosterId: row.rosterId,
    teamName: row.teamName,
    ownerName: side?.ownerName ?? row.teamName,
    imageUrl: row.avatarUrl,
    accent: fantasyAccent(row.rosterId),
    points: side?.points ?? 0,
  };
}

/**
 * Ein Tabellen-Moment für alle Playoff-Wechsel eines Moments (Owner 2026-11-28, Entscheidung 1.2):
 * vorher = älteste Tabellen-Umstellung des Moments, sonst Stand vor dem Spieltag; nachher = Live-Tabelle.
 */
function playoffScene(members: LiveEventOf<'playoffRace'>[], context: InsertContext): Extract<SceneContent, { kind: 'playoff' }> {
  const standings = [...context.model.standings].sort((first, second) => first.seed - second.seed);
  const cut = context.model.playoffTeams;
  const reorder = members.find((member) => member.previousOrder?.length === standings.length);
  const seedBefore = new Map<number, number>(
    reorder?.previousOrder ? reorder.previousOrder.map((rosterId, index) => [rosterId, index + 1]) : standings.map((row) => [row.rosterId, row.seed + row.seedDelta]),
  );
  const before = (row: ShowStandingRow) => seedBefore.get(row.rosterId) ?? row.seed;
  // Fest (sicher/vorbei) schlägt Stand-jetzt (rein/raus), egal in welcher Reihenfolge die Ereignisse kamen.
  const statusOf = new Map<number, LiveEventOf<'playoffRace'>['change']>();
  for (const member of members) {
    if (member.change === 'reorder') continue;
    const current = statusOf.get(member.rosterIds[0]);
    if (current === 'clinched' || current === 'eliminated') continue;
    statusOf.set(member.rosterIds[0], member.change);
  }

  const moved = standings.filter((row) => before(row) !== row.seed || statusOf.has(row.rosterId));
  const crossed = (row: ShowStandingRow) => (before(row) <= cut) !== (row.seed <= cut);
  const movers: PlayoffMover[] = [...moved]
    .sort((first, second) => Number(statusOf.has(second.rosterId)) - Number(statusOf.has(first.rosterId)) || Number(crossed(second)) - Number(crossed(first)) || Math.abs(before(second) - second.seed) - Math.abs(before(first) - first.seed))
    .slice(0, MAX_MOVERS)
    .map((row) => {
      const status = statusOf.get(row.rosterId);
      const direction: PlayoffMover['direction'] = status === 'out' || status === 'eliminated' || (!status && row.seed > before(row)) ? 'down' : 'up';
      const label: PlayoffMover['label'] =
        status === 'clinched' ? 'sicher' : status === 'eliminated' ? 'vorbei' : status === 'in' || (crossed(row) && direction === 'up') ? 'rein' : status === 'out' || crossed(row) ? 'raus' : direction === 'up' ? 'klettert' : 'fällt';
      return { team: teamOfRow(row, context), direction, label, seedFrom: before(row), seedTo: row.seed };
    })
    // Aufsteiger zuerst: so liest es sich wie die Tabelle.
    .sort((first, second) => (first.direction === second.direction ? 0 : first.direction === 'up' ? -1 : 1));

  const seats = movers.flatMap((mover) => [mover.seedFrom, mover.seedTo]);
  let low = Math.max(1, Math.min(cut - 2, ...seats));
  let high = Math.min(standings.length, Math.max(cut + 2, ...seats));
  if (high - low + 1 > MAX_ROWS) {
    low = Math.max(1, cut - Math.floor(MAX_ROWS / 2) + 1);
    high = Math.min(standings.length, low + MAX_ROWS - 1);
  }
  const rows = standings
    .filter((row) => (row.seed >= low && row.seed <= high) || (before(row) >= low && before(row) <= high))
    .map((row) => ({ rosterId: row.rosterId, teamName: row.teamName, avatarUrl: row.avatarUrl, accent: fantasyAccent(row.rosterId), record: record(row), seedBefore: before(row), seedAfter: row.seed }));

  const labels = new Set(movers.map((mover) => mover.label));
  const clinched = members.filter((member) => member.change === 'clinched');
  const word = labels.has('sicher')
    ? clinched.every((member) => member.goal === 'bye')
      ? 'Freilos sicher'
      : 'Playoffs sicher'
    : labels.has('vorbei') && !labels.has('rein')
      ? 'Playoffs vorbei'
      : labels.has('rein') && labels.has('raus')
        ? 'Neue Playoff-Plätze'
        : labels.has('rein')
          ? 'Rein in die Playoffs'
          : labels.has('raus')
            ? 'Raus aus den Playoffs'
            : 'Tabelle in Bewegung';
  const hero = movers[0]?.team ?? teamOfRow(standings[0], context);
  // Am letzten Spieltag steht in der Kicker-Zeile, welches Ergebnis es entschieden hat (sketch-v23 Grund-Streifen).
  const reason = members.find((member) => member.rosterIds[0] === hero.rosterId && member.reason)?.reason;
  const kicker = reason
    ? `${hero.teamName} · ${reason}`
    : movers.length === 1
      ? `${hero.ownerName} · ${hero.teamName}`
      : `Playoff-Rennen · ${movers.length} Wechsel`;
  return { kind: 'playoff', team: hero, word, kicker, movers, rows, cutAfterSeed: cut };
}

/** members: alle Ereignisse des Moments (Playoff-Szene zeigt jeden Wechsel); fehlt = nur das Ereignis selbst. */
export function describeScene(event: SceneEvent, context: InsertContext, members: LiveEvent[] = [event]): SceneContent {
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
    case 'playoffRace':
      return playoffScene(
        members.filter((member): member is LiveEventOf<'playoffRace'> => member.type === 'playoffRace'),
        context,
      );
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
