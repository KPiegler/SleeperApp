import type { ShowMatchup } from './model';

export interface RotationParams {
  minSec: number;
  maxSec: number;
}

export type SpotlightSlot = { kind: 'matchup'; matchupId: number } | { kind: 'standings' };

export interface RotationState {
  slot: SpotlightSlot | null;
  /** Matchup-Slots seit dem letzten Tabellen-Slot. */
  matchupsSinceStandings: number;
  /** Zuletzt gezeigtes Matchup, damit es nach der Tabelle reihum weitergeht. */
  lastMatchupId?: number;
}

export interface RotationOptions {
  /** Nach so vielen Matchups kommt die Playoff-Tabelle ins Spotlight; null = nie. */
  standingsEvery: number | null;
}

/** Ab so vielen Live-Spielern zählt ein Matchup als maximal "heiß". */
const LIVE_PLAYERS_SATURATION = 6;
const CLOSENESS_SHARE = 0.65;
export const STANDINGS_DWELL_SEC = 14;

/** Anteil der Starter, die schon gespielt haben oder gerade spielen; ohne Zählung voll gewertet. */
function playedShare(matchup: ShowMatchup): number {
  let started = 0;
  let total = 0;
  for (const side of matchup.sides) {
    if (!side) continue;
    started += side.playersLeft.live + side.playersLeft.done;
    total += side.playersLeft.pre + side.playersLeft.live + side.playersLeft.done;
  }
  return total > 0 ? started / total : 1;
}

/** Vor Kickoff ist jedes Matchup ein Münzwurf: Spannung zählt erst mit dem Spielverlauf voll. */
const MIN_CLOSENESS_FACTOR = 0.35;

/** 0..1: wie sehr ein Matchup das Spotlight verdient. Enge Spiele zählen mehr als reine Live-Action. */
export function spotlightWeight(matchup: ShowMatchup): number {
  if (matchup.finished || matchup.sides[1] == null) return 0;
  const closeness = Math.min(Math.max(matchup.closeness, 0), 1);
  const progressFactor = MIN_CLOSENESS_FACTOR + (1 - MIN_CLOSENESS_FACTOR) * playedShare(matchup);
  const action = Math.min(matchup.livePlayers, LIVE_PLAYERS_SATURATION) / LIVE_PLAYERS_SATURATION;
  return CLOSENESS_SHARE * closeness * progressFactor + (1 - CLOSENESS_SHARE) * action;
}

export function dwellSeconds(matchup: ShowMatchup, params: RotationParams): number {
  const minSec = Math.min(params.minSec, params.maxSec);
  const maxSec = Math.max(params.minSec, params.maxSec);
  return Math.round(minSec + (maxSec - minSec) * spotlightWeight(matchup));
}

/** Beendete Matchups fliegen raus, solange noch irgendwo gespielt wird. */
export function rotationCandidates(matchups: ShowMatchup[]): ShowMatchup[] {
  const open = matchups.filter((matchup) => !matchup.finished);
  return open.length > 0 ? open : matchups;
}

function firstMatchupSlot(candidates: ShowMatchup[]): SpotlightSlot | null {
  if (candidates.length === 0) return null;
  const hottest = candidates.reduce((best, matchup) => (spotlightWeight(matchup) > spotlightWeight(best) ? matchup : best));
  return { kind: 'matchup', matchupId: hottest.matchupId };
}

/**
 * Reihum durch die Kandidaten (feste Reihenfolge = vorhersehbar für die Gäste), die Verweildauer
 * gewichtet nach Spannung. Alle `standingsEvery` Matchups schiebt sich die Playoff-Tabelle dazwischen.
 */
export function advanceRotation(
  state: RotationState,
  matchups: ShowMatchup[],
  options: RotationOptions,
): RotationState {
  const candidates = rotationCandidates(matchups).slice().sort((left, right) => left.matchupId - right.matchupId);
  const { slot } = state;

  if (slot == null) {
    const first = firstMatchupSlot(candidates);
    return {
      slot: first,
      matchupsSinceStandings: first ? 1 : 0,
      lastMatchupId: first?.kind === 'matchup' ? first.matchupId : undefined,
    };
  }

  if (
    options.standingsEvery != null &&
    slot.kind === 'matchup' &&
    state.matchupsSinceStandings >= options.standingsEvery
  ) {
    return { slot: { kind: 'standings' }, matchupsSinceStandings: 0, lastMatchupId: slot.matchupId };
  }

  if (candidates.length === 0) return { slot: null, matchupsSinceStandings: 0 };

  // Nach der Tabelle bzw. dem letzten Matchup geht es beim nächsthöheren Matchup weiter.
  const lastMatchupId = slot.kind === 'matchup' ? slot.matchupId : state.lastMatchupId ?? -Infinity;
  const next = candidates.find((matchup) => matchup.matchupId > lastMatchupId) ?? candidates[0];
  return {
    slot: { kind: 'matchup', matchupId: next.matchupId },
    matchupsSinceStandings: state.matchupsSinceStandings + 1,
    lastMatchupId: next.matchupId,
  };
}

export function slotDwellSeconds(slot: SpotlightSlot, matchups: ShowMatchup[], params: RotationParams): number {
  if (slot.kind === 'standings') return Math.max(params.minSec, STANDINGS_DWELL_SEC);
  const matchup = matchups.find((candidate) => candidate.matchupId === slot.matchupId);
  return matchup ? dwellSeconds(matchup, params) : params.minSec;
}

export function slotKey(slot: SpotlightSlot): string {
  return slot.kind === 'standings' ? 'standings' : `matchup-${slot.matchupId}`;
}

/** Insert mit Matchup-Bezug: Spotlight springt sofort dorthin, die Reihum-Reihenfolge läuft danach weiter. */
export function jumpToMatchup(state: RotationState, matchupId: number): RotationState {
  return {
    slot: { kind: 'matchup', matchupId },
    matchupsSinceStandings: state.matchupsSinceStandings,
    lastMatchupId: matchupId,
  };
}
