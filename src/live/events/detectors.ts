import { computeFinalWeekStakes, pairingsOf } from '../playoffs/playoffStakes';
import type { BigPlay } from '../../lib/bigPlays';
import type { FeatureId } from '../settings/registry';
import { computeLiveStandings } from './standings';
import type { BaseStanding } from './standings';
import type { LiveSnapshot, SnapshotMatchup, SnapshotSide } from './snapshot';
import { playFromEspn } from './touchdownPlay';
import type { LiveEvent, LiveEventOf, TouchdownPlay } from './types';

export interface DetectorSettings {
  isEnabled(id: FeatureId): boolean;
  getParam<T>(id: FeatureId, key: string): T;
}

export interface FormerOwner {
  rosterId: number;
  how: 'dropped' | 'traded';
  week: number;
}

export interface SeasonRecords {
  teamHigh: { value: number; rosterId: number; week: number } | null;
  playerHigh: { value: number; playerId: string; week: number } | null;
}

export interface DetectorContext {
  settings: DetectorSettings;
  teamName(rosterId: number): string;
  playerName(playerId: string): string;
  playerTeam(playerId: string): string | null;
  playerPosition(playerId: string): string | null;
  rosterOfPlayer(playerId: string): number | null;
  matchupOfRoster(rosterId: number): number | null;
  seasonRecords: SeasonRecords;
  /** Spieler, die ein anderes Team diese Saison gedroppt/weggetradet hat (aktueller Besitzer ist ein anderer). */
  formerOwners: Map<string, FormerOwner>;
  baseStandings: BaseStanding[];
  playoffTeams: number;
  isFinalRegularWeek: boolean;
  now(): number;
}

/** Gedächtnis der Event-Erkennung über Polls hinweg (persistierbar, damit nach Reload nichts doppelt kommt). */
export interface EngineState {
  fired: Set<string>;
  flips: Record<number, number>;
  winProbHistory: Record<number, Array<{ t: number; p: number }>>;
  swingCooldownUntil: Record<number, number>;
  /** Zuletzt angesagter Playoff-Status je Team (true = drin). */
  raceStatus: Record<number, boolean>;
  /** Noch nicht angesagte Statuswechsel - erst wenn sie lange genug halten. */
  racePending: Record<number, { inPlayoffs: boolean; since: number }>;
  /** Zuletzt gesehene Tabellen-Reihenfolge (rosterIds) und wann die Tabelle zuletzt groß kam (Feed-ms). */
  tableOrder: number[] | null;
  tableShownAt: number | null;
}

export function createEngineState(): EngineState {
  return { fired: new Set(), flips: {}, winProbHistory: {}, swingCooldownUntil: {}, raceStatus: {}, racePending: {}, tableOrder: null, tableShownAt: null };
}

export const PRIORITY = {
  touchdown: 100,
  matchupFinal: 90,
  playoffRace: 85,
  seasonRecord: 85,
  leadChange: 80,
  matchupDecided: 75,
  exPlayer: 70,
  winProbSwing: 60,
  playerMilestone: 55,
  teamMilestone: 50,
  benchShame: 40,
  bigPlay: 35,
  /** Tabelle stellt sich um, ohne dass jemand über die Linie ist (unter Bank-Check). */
  playoffTable: 30,
} as const;

const SWING_WINDOW_MS = 15 * 60 * 1000;
/** Standard-Abstand zwischen zwei großen Tabellen-Momenten (Feature-Parameter playoffRace.tableCooldownSec). */
const TABLE_COOLDOWN_SEC = 45;
/** Ein Playoff-Platzwechsel muss so lange halten, bevor er angesagt wird (kein Hin-und-Her). */
const RACE_HOLD_MS = 15 * 60 * 1000;
const SWING_COOLDOWN_MS = 10 * 60 * 1000;
const DECIDED_SIGMAS = 2;

export function formatPoints(points: number): string {
  return points.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPct(probability: number): string {
  return `${Math.round(probability * 100)} %`;
}

export function once(state: EngineState, key: string): boolean {
  if (state.fired.has(key)) return false;
  state.fired.add(key);
  return true;
}

function leaderOf(matchup: SnapshotMatchup, minMargin: number): number | null {
  const [sideA, sideB] = matchup.sides;
  if (!sideB) return null;
  if (sideA.points - sideB.points > minMargin) return sideA.rosterId;
  if (sideB.points - sideA.points > minMargin) return sideB.rosterId;
  return null;
}

function detectLeadChange(prev: SnapshotMatchup, next: SnapshotMatchup, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const minMargin = ctx.settings.getParam<number>('leadChange', 'minMargin') ?? 0;
  const before = leaderOf(prev, minMargin);
  const after = leaderOf(next, minMargin);
  if (before === null || after === null || before === after) return [];
  const flipCount = (state.flips[next.matchupId] ?? 0) + 1;
  state.flips[next.matchupId] = flipCount;
  const [sideA, sideB] = next.sides as [SnapshotSide, SnapshotSide];
  const leader = sideA.rosterId === after ? sideA : sideB;
  const trailer = leader === sideA ? sideB : sideA;
  const pointsBefore = (rosterId: number) => prev.sides.find((side) => side?.rosterId === rosterId)?.points ?? 0;
  return [
    {
      id: `lead:${next.matchupId}:${flipCount}`,
      type: 'leadChange',
      priority: PRIORITY.leadChange,
      style: 'lowerThird',
      occurredAt: at,
      matchupId: next.matchupId,
      rosterIds: [leader.rosterId, trailer.rosterId],
      headline: flipCount >= 3 ? 'PING-PONG-MATCH' : 'FÜHRUNGSWECHSEL',
      detail: `${ctx.teamName(leader.rosterId)} übernimmt: ${formatPoints(leader.points)} – ${formatPoints(trailer.points)}`,
      scores: [leader.points, trailer.points],
      previousScores: [pointsBefore(leader.rosterId), pointsBefore(trailer.rosterId)],
      flipCount,
    },
  ];
}

function detectFinal(next: SnapshotMatchup, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const [sideA, sideB] = next.sides;
  if (!sideB || !sideA.finished || !sideB.finished) return [];
  if (!once(state, `final:${next.matchupId}`)) return [];
  const winner = sideA.points >= sideB.points ? sideA : sideB;
  const loser = winner === sideA ? sideB : sideA;
  let mvp: { id: string; points: number } | null = null;
  for (const s of [sideA, sideB]) {
    for (const id of s.starters) {
      const points = s.playerPoints[id] ?? 0;
      if (!mvp || points > mvp.points) mvp = { id, points };
    }
  }
  return [
    {
      id: `final:${next.matchupId}`,
      type: 'matchupFinal',
      priority: PRIORITY.matchupFinal,
      style: 'takeover',
      occurredAt: at,
      matchupId: next.matchupId,
      rosterIds: [winner.rosterId, loser.rosterId],
      headline: 'FINAL',
      detail: `${ctx.teamName(winner.rosterId)} ${formatPoints(winner.points)} – ${formatPoints(loser.points)} ${ctx.teamName(loser.rosterId)}${
        mvp ? ` · MVP: ${ctx.playerName(mvp.id)} ${formatPoints(mvp.points)}` : ''
      }`,
      scores: [winner.points, loser.points],
      margin: Math.round((winner.points - loser.points) * 100) / 100,
      mvpPlayerId: mvp?.id ?? null,
    },
  ];
}

function detectDecided(next: SnapshotMatchup, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const [sideA, sideB] = next.sides;
  if (!sideB || (sideA.finished && sideB.finished)) return [];
  const leader = sideA.points >= sideB.points ? sideA : sideB;
  const trailer = leader === sideA ? sideB : sideA;
  // Ohne Streuung (keine Projektionen/Historie) ist eine Vorentscheidung nicht seriös bestimmbar.
  if (!leader.started || trailer.finished || trailer.projectedVariance <= 0) return [];
  const upside = trailer.projectedMean + DECIDED_SIGMAS * Math.sqrt(trailer.projectedVariance);
  if (upside >= leader.points) return [];
  if (!once(state, `decided:${next.matchupId}`)) return [];
  const deficit = leader.points - trailer.points;
  const remainingUpside = Math.max(0, upside - trailer.points);
  return [
    {
      id: `decided:${next.matchupId}`,
      type: 'matchupDecided',
      priority: PRIORITY.matchupDecided,
      style: 'lowerThird',
      occurredAt: at,
      matchupId: next.matchupId,
      rosterIds: [leader.rosterId, trailer.rosterId],
      headline: 'VORENTSCHEIDUNG',
      detail: `${ctx.teamName(leader.rosterId)} führt mit ${formatPoints(deficit)} – realistisch möglich noch ${formatPoints(remainingUpside)}`,
      deficit,
      remainingUpside,
    },
  ];
}

function detectSwing(next: SnapshotMatchup, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const [sideA, sideB] = next.sides;
  if (!sideB || sideA.winProbability === null) return [];
  const history = (state.winProbHistory[next.matchupId] ?? []).filter((h) => at - h.t <= SWING_WINDOW_MS);
  history.push({ t: at, p: sideA.winProbability });
  state.winProbHistory[next.matchupId] = history;
  if (at < (state.swingCooldownUntil[next.matchupId] ?? -Infinity)) return [];

  const minSwing = (ctx.settings.getParam<number>('winProbSwing', 'minSwingPct') ?? 25) / 100;
  const current = sideA.winProbability;
  let reference: number | null = null;
  for (const h of history) {
    if (Math.abs(h.p - current) >= minSwing && (reference === null || Math.abs(h.p - current) > Math.abs(reference - current))) {
      reference = h.p;
    }
  }
  if (reference === null) return [];

  state.swingCooldownUntil[next.matchupId] = at + SWING_COOLDOWN_MS;
  state.winProbHistory[next.matchupId] = [{ t: at, p: current }];
  const aGained = current > reference;
  const gainer = aGained ? sideA : sideB;
  const other = aGained ? sideB : sideA;
  const from = aGained ? reference : 1 - reference;
  const to = aGained ? current : 1 - current;
  return [
    {
      id: `swing:${next.matchupId}:${at}`,
      type: 'winProbSwing',
      priority: PRIORITY.winProbSwing,
      style: 'cornerBug',
      occurredAt: at,
      matchupId: next.matchupId,
      rosterIds: [gainer.rosterId, other.rosterId],
      headline: 'SIEGCHANCE',
      detail: `${ctx.teamName(gainer.rosterId)}: ${formatPct(from)} → ${formatPct(to)}`,
      from: Math.round(from * 1000) / 1000,
      to: Math.round(to * 1000) / 1000,
    },
  ];
}

function highestCrossed(before: number, after: number, thresholds: number[]): number[] {
  return thresholds.filter((th) => before < th && after >= th).sort((a, b) => a - b);
}

function detectPlayerMilestones(prevSide: SnapshotSide | undefined, side: SnapshotSide, matchupId: number, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const thresholds = ctx.settings.getParam<number[]>('playerMilestone', 'thresholds') ?? [];
  const events: LiveEvent[] = [];
  for (const id of side.starters) {
    const after = side.playerPoints[id] ?? 0;
    const before = prevSide?.playerPoints[id] ?? 0;
    const crossed = highestCrossed(before, after, thresholds).filter((th) => once(state, `pm:${id}:${th}`));
    const top = crossed[crossed.length - 1];
    if (top === undefined) continue;
    const flames = Math.max(1, thresholds.indexOf(top) + 1);
    events.push({
      id: `pm:${id}:${top}`,
      type: 'playerMilestone',
      priority: PRIORITY.playerMilestone + flames,
      style: 'lowerThird',
      occurredAt: at,
      matchupId,
      rosterIds: [side.rosterId],
      playerId: id,
      nflTeam: ctx.playerTeam(id) ?? undefined,
      headline: `${'🔥'.repeat(Math.min(flames, 3))} ${top} PUNKTE`,
      detail: `${ctx.playerName(id)} · ${formatPoints(after)} Pkt. für ${ctx.teamName(side.rosterId)}`,
      threshold: top,
      points: after,
    });
  }
  return events;
}

function detectTeamMilestone(prevSide: SnapshotSide | undefined, side: SnapshotSide, matchupId: number, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const thresholds = ctx.settings.getParam<number[]>('teamMilestone', 'thresholds') ?? [];
  const crossed = highestCrossed(prevSide?.points ?? 0, side.points, thresholds).filter((th) => once(state, `tm:${side.rosterId}:${th}`));
  const top = crossed[crossed.length - 1];
  if (top === undefined) return [];
  return [
    {
      id: `tm:${side.rosterId}:${top}`,
      type: 'teamMilestone',
      priority: PRIORITY.teamMilestone,
      style: 'cornerBug',
      occurredAt: at,
      matchupId,
      rosterIds: [side.rosterId],
      headline: top === 100 ? '💯 DREISTELLIG' : `${top}+ PUNKTE`,
      detail: `${ctx.teamName(side.rosterId)} knackt die ${top}`,
      threshold: top,
      points: side.points,
    },
  ];
}

function detectBenchShame(side: SnapshotSide, matchupId: number, at: number, snapshot: LiveSnapshot, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const minDiff = ctx.settings.getParam<number>('benchShame', 'minDiff') ?? 8;
  const events: LiveEvent[] = [];
  for (const benchId of side.bench) {
    const position = ctx.playerPosition(benchId);
    if (!position) continue;
    const benchPoints = side.playerPoints[benchId] ?? 0;
    let weakest: { id: string; points: number } | null = null;
    for (const starterId of side.starters) {
      if (ctx.playerPosition(starterId) !== position || snapshot.playerStatus[starterId] !== 'done') continue;
      const points = side.playerPoints[starterId] ?? 0;
      if (!weakest || points < weakest.points) weakest = { id: starterId, points };
    }
    if (!weakest || benchPoints - weakest.points < minDiff) continue;
    if (!once(state, `bench:${benchId}`)) continue;
    events.push({
      id: `bench:${benchId}`,
      type: 'benchShame',
      priority: PRIORITY.benchShame,
      style: 'cornerBug',
      occurredAt: at,
      matchupId,
      rosterIds: [side.rosterId],
      playerId: benchId,
      nflTeam: ctx.playerTeam(benchId) ?? undefined,
      headline: '🪑 BANK-CHECK',
      detail: `${ctx.playerName(benchId)} auf der Bank: ${formatPoints(benchPoints)} · ${ctx.playerName(weakest.id)} in der Startelf: ${formatPoints(weakest.points)}`,
      benchPoints,
      starterId: weakest.id,
      starterPoints: weakest.points,
    });
  }
  return events;
}

function detectRecords(prevSide: SnapshotSide | undefined, side: SnapshotSide, matchupId: number, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const events: LiveEvent[] = [];
  const teamHigh = ctx.seasonRecords.teamHigh;
  if (teamHigh && (prevSide?.points ?? 0) <= teamHigh.value && side.points > teamHigh.value && once(state, 'record:team')) {
    events.push({
      id: 'record:team',
      type: 'seasonRecord',
      priority: PRIORITY.seasonRecord,
      style: 'takeover',
      occurredAt: at,
      matchupId,
      rosterIds: [side.rosterId],
      headline: 'NEUER SAISONREKORD',
      detail: `${ctx.teamName(side.rosterId)} ${formatPoints(side.points)} (bisher ${formatPoints(teamHigh.value)}, Woche ${teamHigh.week})`,
      record: 'teamHigh',
      value: side.points,
      previous: teamHigh.value,
    });
  }
  const playerHigh = ctx.seasonRecords.playerHigh;
  if (playerHigh) {
    for (const id of side.starters) {
      const before = prevSide?.playerPoints[id] ?? 0;
      const after = side.playerPoints[id] ?? 0;
      if (before <= playerHigh.value && after > playerHigh.value && once(state, `record:player:${id}`)) {
        events.push({
          id: `record:player:${id}`,
          type: 'seasonRecord',
          priority: PRIORITY.seasonRecord,
          style: 'takeover',
          occurredAt: at,
          matchupId,
          rosterIds: [side.rosterId],
          playerId: id,
          nflTeam: ctx.playerTeam(id) ?? undefined,
          headline: 'BESTES SPIEL DER SAISON',
          detail: `${ctx.playerName(id)} ${formatPoints(after)} (bisher ${formatPoints(playerHigh.value)}, Woche ${playerHigh.week})`,
          record: 'playerHigh',
          value: after,
          previous: playerHigh.value,
        });
      }
    }
  }
  return events;
}

function detectPlayoffRace(prev: LiveSnapshot | null, next: LiveSnapshot, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  if (ctx.baseStandings.length === 0) return [];
  const standings = computeLiveStandings(ctx.baseStandings, next);
  const table = detectTableReorder(standings, next.at, ctx, state);
  // Locks zuerst: ein Team, dessen Playoff-Frage fest steht, bekommt kein zusätzliches rein/raus mehr.
  const locks = ctx.isFinalRegularWeek ? detectFinalWeekLocks(prev, next, ctx, state, standings) : [];
  const locked = (rosterId: number) => state.fired.has(`lock:${rosterId}:playoffs`) || state.fired.has(`lock:${rosterId}:out`);
  const entering: LiveEvent[] = [];
  const leaving: LiveEvent[] = [];

  for (const row of standings) {
    const inNow = row.seed <= ctx.playoffTeams;
    const base = {
      priority: PRIORITY.playoffRace,
      occurredAt: next.at,
      matchupId: ctx.matchupOfRoster(row.rosterId),
      rosterIds: [row.rosterId],
      seed: row.seed,
    };

    if (locked(row.rosterId)) {
      delete state.racePending[row.rosterId];
      continue;
    }
    const announced = state.raceStatus[row.rosterId];
    if (announced === undefined) {
      state.raceStatus[row.rosterId] = inNow;
      continue;
    }
    if (announced === inNow) {
      delete state.racePending[row.rosterId];
      continue;
    }
    const pending = state.racePending[row.rosterId];
    if (!pending || pending.inPlayoffs !== inNow) {
      state.racePending[row.rosterId] = { inPlayoffs: inNow, since: next.at };
      continue;
    }
    if (next.at - pending.since < RACE_HOLD_MS) continue;

    state.raceStatus[row.rosterId] = inNow;
    delete state.racePending[row.rosterId];
    const event: LiveEvent = {
      ...base,
      id: `race:${row.rosterId}:${inNow ? 'in' : 'out'}:${next.at}`,
      type: 'playoffRace',
      style: 'lowerThird',
      change: inNow ? 'in' : 'out',
      headline: inNow ? '↗ PLAYOFF-PLATZ' : '↘ PLAYOFF-RENNEN',
      detail: inNow
        ? `${ctx.teamName(row.rosterId)} springt auf Platz ${row.seed} – Stand jetzt in den Playoffs`
        : `${ctx.teamName(row.rosterId)} rutscht auf Platz ${row.seed} – noch ist alles drin`,
    };
    (inNow ? entering : leaving).push(event);
  }
  return [...locks, ...entering, ...leaving, ...table];
}

const finishedSides = (snapshot: LiveSnapshot | null) =>
  new Map(
    (snapshot?.matchups ?? [])
      .filter((matchup) => matchup.sides[1] && matchup.sides.every((side) => side?.finished))
      .flatMap((matchup) => matchup.sides.map((side) => [side!.rosterId, side!.points] as const)),
  );

/** Wer im Ausgang neu beendeter Matchups verloren hat: „Greifer verlieren“ als Grund für einen Clinch. */
function finishedReason(prev: LiveSnapshot | null, next: LiveSnapshot, ctx: DetectorContext, rosterId: number): string | undefined {
  const before = finishedSides(prev);
  const parts = next.matchups
    .filter((matchup) => matchup.sides[1] && matchup.sides.every((side) => side?.finished) && !before.has(matchup.sides[0].rosterId))
    .map((matchup) => {
      const [first, second] = matchup.sides as [SnapshotMatchup['sides'][0], NonNullable<SnapshotMatchup['sides'][1]>];
      const [winner, loser] = first.points > second.points ? [first, second] : [second, first];
      if (winner.rosterId === rosterId) return `Sieg gegen ${ctx.teamName(loser.rosterId)}`;
      if (loser.rosterId === rosterId) return `Niederlage gegen ${ctx.teamName(winner.rosterId)}`;
      return `${ctx.teamName(loser.rosterId)} verliert`;
    });
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/**
 * Letzter Hauptrunden-Spieltag: Playoffs/Freilos sicher oder raus, sobald es mathematisch fest steht (beendete
 * Matchups fix, Rest durchgespielt). Nur Wechsel gegenüber der Lage vor dem Spieltag, je Team und Ziel einmal.
 */
function detectFinalWeekLocks(prev: LiveSnapshot | null, next: LiveSnapshot, ctx: DetectorContext, state: EngineState, standings: Array<{ rosterId: number; seed: number }>): LiveEvent[] {
  const pairings = pairingsOf(next.matchups);
  const finals = finishedSides(next);
  if (finals.size === 0) return [];
  const before = computeFinalWeekStakes(ctx.baseStandings, pairings, ctx.playoffTeams);
  const now = computeFinalWeekStakes(ctx.baseStandings, pairings, ctx.playoffTeams, finals);
  const events: LiveEvent[] = [];
  // Erster Snapshot (Reload, zweites Gerät, Show-Start am Montag): Bekanntes still übernehmen wie beim Rennen.
  const silent = prev === null;
  for (const [rosterId, stakes] of now) {
    const seed = standings.find((row) => row.rosterId === rosterId)?.seed ?? null;
    const base = { type: 'playoffRace' as const, style: 'takeover' as const, priority: PRIORITY.playoffRace, occurredAt: next.at, matchupId: ctx.matchupOfRoster(rosterId), rosterIds: [rosterId], seed };
    const reason = () => finishedReason(prev, next, ctx, rosterId);
    const name = ctx.teamName(rosterId);
    const previous = before.get(rosterId);
    if (stakes.playoffs !== previous?.playoffs && stakes.playoffs === 'clinched' && once(state, `lock:${rosterId}:playoffs`) && !silent) {
      events.push({ ...base, id: `lock:${rosterId}:playoffs`, change: 'clinched', goal: 'playoffs', reason: reason(), headline: 'PLAYOFFS!', detail: `${name} ist sicher in den Playoffs` });
    }
    if (stakes.playoffs !== previous?.playoffs && stakes.playoffs === 'eliminated' && once(state, `lock:${rosterId}:out`) && !silent) {
      events.push({ ...base, id: `lock:${rosterId}:out`, change: 'eliminated', reason: reason(), headline: 'RAUS', detail: `${name} kann die Playoffs nicht mehr erreichen` });
    }
    if (stakes.bye !== previous?.bye && stakes.bye === 'clinched' && once(state, `lock:${rosterId}:bye`) && !silent) {
      events.push({ ...base, id: `lock:${rosterId}:bye`, change: 'clinched', goal: 'bye', reason: reason(), headline: 'FREILOS!', detail: `${name} hat das Freilos sicher` });
    }
  }
  return events;
}

/**
 * Tabelle stellt sich um: sofort ein Moment mit alter und neuer Reihenfolge (die Szene zeigt jeden Wechsel),
 * dann Ruhe für den Cooldown; dazwischen zieht nur die Seitentabelle still um.
 */
function detectTableReorder(standings: Array<{ rosterId: number; seed: number }>, at: number, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const nextOrder = [...standings].sort((left, right) => left.seed - right.seed).map((row) => row.rosterId);
  const previousOrder = state.tableOrder;
  state.tableOrder = nextOrder;
  if (!previousOrder || previousOrder.length !== nextOrder.length || previousOrder.every((rosterId, index) => nextOrder[index] === rosterId)) return [];
  const cooldownMs = (ctx.settings.getParam<number | undefined>('playoffRace', 'tableCooldownSec') ?? TABLE_COOLDOWN_SEC) * 1000;
  if (state.tableShownAt != null && at - state.tableShownAt < cooldownMs) return [];
  state.tableShownAt = at;
  const climb = (rosterId: number) => previousOrder.indexOf(rosterId) - nextOrder.indexOf(rosterId);
  const hero = [...nextOrder].sort((left, right) => climb(right) - climb(left))[0];
  return [
    {
      id: `table:${at}`,
      type: 'playoffRace',
      change: 'reorder',
      priority: PRIORITY.playoffTable,
      style: 'lowerThird',
      occurredAt: at,
      matchupId: ctx.matchupOfRoster(hero),
      rosterIds: [hero],
      seed: nextOrder.indexOf(hero) + 1,
      previousOrder,
      nextOrder,
      headline: 'PLAYOFF-RENNEN',
      detail: `${ctx.teamName(hero)} klettert auf Platz ${nextOrder.indexOf(hero) + 1}`,
    },
  ];
}

/** Vergleicht zwei Snapshots und liefert alle neuen Fantasy-Ereignisse (je Feature schaltbar). */
export function detectSnapshotEvents(prev: LiveSnapshot | null, next: LiveSnapshot, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const enabled = (id: FeatureId) => ctx.settings.isEnabled(id);
  const events: LiveEvent[] = [];

  for (const matchup of next.matchups) {
    const prevMatchup = prev?.matchups.find((m) => m.matchupId === matchup.matchupId);
    if (enabled('winProbSwing')) events.push(...detectSwing(matchup, next.at, ctx, state));
    if (!prevMatchup) continue;
    if (enabled('leadChange')) events.push(...detectLeadChange(prevMatchup, matchup, next.at, ctx, state));
    if (enabled('matchupFinal')) events.push(...detectFinal(matchup, next.at, ctx, state));
    if (enabled('matchupDecided')) events.push(...detectDecided(matchup, next.at, ctx, state));
    matchup.sides.forEach((side, index) => {
      if (!side) return;
      const prevSide = prevMatchup.sides[index] ?? undefined;
      if (enabled('playerMilestone')) events.push(...detectPlayerMilestones(prevSide, side, matchup.matchupId, next.at, ctx, state));
      if (enabled('teamMilestone')) events.push(...detectTeamMilestone(prevSide, side, matchup.matchupId, next.at, ctx, state));
      if (enabled('benchShame')) events.push(...detectBenchShame(side, matchup.matchupId, next.at, next, ctx, state));
      if (enabled('seasonRecord')) events.push(...detectRecords(prevSide, side, matchup.matchupId, next.at, ctx, state));
    });
  }

  if (enabled('playoffRace')) events.push(...detectPlayoffRace(prev, next, ctx, state));
  return events;
}

const BIG_PLAY_LABEL: Record<'INT' | 'FUMBLE_LOST' | 'LONG_PLAY', string> = {
  INT: '🔁 INTERCEPTION',
  FUMBLE_LOST: '💥 FUMBLE',
  LONG_PLAY: '📈 BIG PLAY',
};

/** Neue Plays aus dem Play-by-Play → Touchdown-, Big-Play- und Ex-Spieler-Ereignisse (nur für Starter). */
/** Spielzug-Story aus dem ESPN-Play (Art, Yards, Startpunkt, Rollen); fehlt, wenn der Typ unbekannt ist. */
function touchdownPlayOf(play: BigPlay): { play?: TouchdownPlay } {
  const base = playFromEspn({
    rawType: play.rawType,
    scoringPlay: play.scoringPlay === true,
    statYardage: play.statYardage,
    startYardsToEndzone: play.startYardsToEndzone ?? null,
    scoringTeam: play.scoringTeam ?? null,
  });
  return base ? { play: { ...base, ...play.roles } } : {};
}

export function detectPlayEvents(plays: BigPlay[], startingPlayerIds: Set<string>, ctx: DetectorContext, state: EngineState): LiveEvent[] {
  const events: LiveEvent[] = [];
  const at = ctx.now();
  const minYards = ctx.settings.getParam<number>('bigPlay', 'minYards') ?? 20;

  for (const play of plays) {
    const starters = play.matchedPlayerIds.filter((id) => startingPlayerIds.has(id));
    if (starters.length === 0) continue;
    const hero = [...starters].sort((a, b) => (play.pointsByPlayerId[b] ?? 0) - (play.pointsByPlayerId[a] ?? 0))[0];
    const rosterId = ctx.rosterOfPlayer(hero);
    if (rosterId === null) continue;
    const points = play.pointsByPlayerId[hero] ?? null;
    const shared = {
      occurredAt: at,
      matchupId: ctx.matchupOfRoster(rosterId),
      playerId: hero,
      nflTeam: ctx.playerTeam(hero) ?? undefined,
    };

    if (play.category === 'TD') {
      if (ctx.settings.isEnabled('touchdown')) {
        const others = starters.filter((id) => id !== hero).map((id) => ctx.playerName(id));
        const touchdown: LiveEventOf<'touchdown'> = {
          ...shared,
          id: `td:${play.id}`,
          type: 'touchdown',
          priority: PRIORITY.touchdown,
          style: 'takeover',
          rosterIds: [rosterId],
          headline: 'TOUCHDOWN',
          detail: `${ctx.playerName(hero)}${points !== null ? ` +${formatPoints(points)} Pkt.` : ''} für ${ctx.teamName(rosterId)}${
            others.length ? ` · auch dabei: ${others.join(', ')}` : ''
          }`,
          playText: play.text,
          points,
          involvedPlayerIds: starters,
          source: 'play',
          pointsByPlayer: Object.fromEntries(starters.map((id) => [id, play.pointsByPlayerId[id] ?? 0])),
          ...touchdownPlayOf(play),
        };
        events.push(touchdown);
      }
    } else if (ctx.settings.isEnabled('bigPlay')) {
      if (play.category === 'LONG_PLAY' && (play.statYardage ?? 0) < minYards) continue;
      events.push({
        ...shared,
        id: `big:${play.id}`,
        type: 'bigPlay',
        priority: PRIORITY.bigPlay,
        style: 'lowerThird',
        rosterIds: [rosterId],
        headline: BIG_PLAY_LABEL[play.category],
        detail: `${ctx.playerName(hero)}${points !== null ? ` ${points > 0 ? '+' : ''}${formatPoints(points)} Pkt.` : ''} · ${ctx.teamName(rosterId)}`,
        kind: play.category,
        playText: play.text,
        points,
      });
    }

    const former = ctx.formerOwners.get(hero);
    const storyWorthy = play.category === 'TD' || (play.category === 'LONG_PLAY' && (play.statYardage ?? 0) >= minYards);
    if (former && former.rosterId !== rosterId && storyWorthy && ctx.settings.isEnabled('exPlayer') && once(state, `ex:${hero}`)) {
      events.push({
        ...shared,
        id: `ex:${play.id}`,
        type: 'exPlayer',
        priority: PRIORITY.exPlayer,
        style: 'lowerThird',
        rosterIds: [rosterId, former.rosterId],
        headline: '💀 DER EX HAT GETROFFEN',
        detail: `${ctx.teamName(former.rosterId)} hat ${ctx.playerName(hero)} in Woche ${former.week} ${
          former.how === 'dropped' ? 'gedroppt' : 'weggetradet'
        } – jetzt punktet er für ${ctx.teamName(rosterId)}`,
        formerRosterId: former.rosterId,
        how: former.how,
        week: former.week,
        points,
      });
    }
  }
  return events;
}
