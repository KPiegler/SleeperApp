import type { LiveEventOf } from '../events/types';
import type { ShowMatchup, ShowModel, ShowPlayer, ShowSide, ShowStandingRow } from './model';
import { normalizeProbability } from './format';

export interface MatchupResult {
  matchupId: number;
  winner: ShowSide;
  loser: ShowSide;
  margin: number;
  tie: boolean;
}

export type RecapSlide =
  | { kind: 'winners'; results: MatchupResult[] }
  | { kind: 'bestPlayer'; player: ShowPlayer; side: ShowSide }
  | { kind: 'closestWin'; result: MatchupResult }
  | { kind: 'biggestSwing'; side: ShowSide; from: number; to: number }
  | { kind: 'playoffPicture'; standings: ShowStandingRow[]; playoffTeams: number }
  | { kind: 'records'; events: LiveEventOf<'seasonRecord'>[] }
  | { kind: 'exPlayer'; events: LiveEventOf<'exPlayer'>[] }
  | { kind: 'outro'; leagueName: string; week: number };

export type RecapSlideKind = RecapSlide['kind'];

const MAX_LIST_EVENTS = 3;

export function matchupResult(matchup: ShowMatchup): MatchupResult | null {
  const [first, second] = matchup.sides;
  if (!second) return null;
  const firstWins = first.points >= second.points;
  const winner = firstWins ? first : second;
  const loser = firstWins ? second : first;
  const margin = Math.abs(first.points - second.points);
  return { matchupId: matchup.matchupId, winner, loser, margin, tie: margin === 0 };
}

function findSide(model: ShowModel, rosterId: number): { side: ShowSide; opponent: ShowSide | null } | null {
  for (const matchup of model.matchups) {
    const [first, second] = matchup.sides;
    if (first.rosterId === rosterId) return { side: first, opponent: second };
    if (second?.rosterId === rosterId) return { side: second, opponent: first };
  }
  return null;
}

function bestPlayerSlide(model: ShowModel): RecapSlide | null {
  let best: { player: ShowPlayer; side: ShowSide } | null = null;
  for (const matchup of model.matchups) {
    for (const side of matchup.sides) {
      if (!side) continue;
      for (const player of side.starters) {
        if (!best || player.points > best.player.points) best = { player, side };
      }
    }
  }
  return best && best.player.points > 0 ? { kind: 'bestPlayer', ...best } : null;
}

/**
 * Größter Swing, immer aus Sicht des Teams, dessen Chance gestiegen ist: der Recap feiert das
 * Comeback statt den Absturz des Gegners.
 */
function biggestSwingSlide(model: ShowModel): RecapSlide | null {
  const swings = model.recentEvents.filter(
    (event): event is LiveEventOf<'winProbSwing'> => event.type === 'winProbSwing',
  );
  let best: { side: ShowSide; from: number; to: number; size: number } | null = null;
  for (const swing of swings) {
    const rosterId = swing.rosterIds[0];
    if (rosterId == null) continue;
    const found = findSide(model, rosterId);
    if (!found) continue;
    const from = normalizeProbability(swing.from);
    const to = normalizeProbability(swing.to);
    const size = Math.abs(to - from);
    const rising =
      to >= from
        ? { side: found.side, from, to }
        : found.opponent
          ? { side: found.opponent, from: 1 - from, to: 1 - to }
          : null;
    if (rising && (!best || size > best.size)) best = { ...rising, size };
  }
  return best ? { kind: 'biggestSwing', side: best.side, from: best.from, to: best.to } : null;
}

/**
 * Slides für das Spieltags-Zeugnis. Nur positive Momente: kein Verlierer, keine Bank-Schande.
 * Slides ohne Daten (keine Rekorde, keine Ex-Spieler) entfallen; das Outro kommt immer.
 */
export function buildRecapSlides(model: ShowModel): RecapSlide[] {
  const slides: RecapSlide[] = [];
  const results = model.matchups
    .map(matchupResult)
    .filter((result): result is MatchupResult => result != null);

  if (results.length > 0) slides.push({ kind: 'winners', results });

  const bestPlayer = bestPlayerSlide(model);
  if (bestPlayer) slides.push(bestPlayer);

  const decided = results.filter((result) => !result.tie);
  if (decided.length > 1) {
    const closest = decided.reduce((tightest, result) => (result.margin < tightest.margin ? result : tightest));
    slides.push({ kind: 'closestWin', result: closest });
  }

  const swing = biggestSwingSlide(model);
  if (swing) slides.push(swing);

  if (model.standings.length > 0) {
    const standings = model.standings.slice().sort((left, right) => left.seed - right.seed);
    slides.push({ kind: 'playoffPicture', standings, playoffTeams: model.playoffTeams });
  }

  const records = model.recentEvents
    .filter((event): event is LiveEventOf<'seasonRecord'> => event.type === 'seasonRecord')
    .slice(0, MAX_LIST_EVENTS);
  if (records.length > 0) slides.push({ kind: 'records', events: records });

  const exPlayerEvents = model.recentEvents
    .filter((event): event is LiveEventOf<'exPlayer'> => event.type === 'exPlayer')
    .slice(0, MAX_LIST_EVENTS);
  if (exPlayerEvents.length > 0) slides.push({ kind: 'exPlayer', events: exPlayerEvents });

  slides.push({ kind: 'outro', leagueName: model.leagueName, week: model.week });
  return slides;
}
