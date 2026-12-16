import { escapeRegExp, playersNamedInPlay, withoutNameSuffix } from '../../lib/bigPlays';
import type { RecordedGame, RecordedPlay } from './recording';

export interface TimelineStep {
  t: number;
  /** Kumulierte Fantasy-Punkte ab diesem Zeitpunkt. */
  points: number;
}

export interface PlayerTimeline {
  playerId: string;
  eventId: string | null;
  finalPoints: number;
  steps: TimelineStep[];
}

const LINEAR_STEPS = 24;
const TD_WEIGHT = 6;
const RECEPTION_WEIGHT = 0.5;
const YARD_WEIGHT = 0.1;
/** Werfer: Standard-Scoring 0,04 je Pass-Yard und 4 je Pass-TD - sonst überdecken die Yards die TDs. */
const PASS_YARD_WEIGHT = 0.04;
const PASS_TD_WEIGHT = 4;
const MIN_PLAY_WEIGHT = 0.2;

/** Grobe Gewichtung, wie viel ein Play zu den Punkten eines Spielers beigetragen hat (`passer`: er hat geworfen). */
function playWeight(play: RecordedPlay, passer: boolean): number {
  const yards = Math.max(0, play.statYardage ?? 0);
  let weight = yards * (passer ? PASS_YARD_WEIGHT : YARD_WEIGHT);
  if (/touchdown/i.test(play.typeText) || (play.scoringPlay && /\bTD\b|Touchdown|Yd (Rush|Run|pass)/i.test(play.text))) {
    weight += passer ? PASS_TD_WEIGHT : TD_WEIGHT;
  }
  if (/field goal/i.test(play.typeText) || /field goal/i.test(play.text)) weight += 3;
  if (play.typeText === 'Pass Reception' && !passer) weight += RECEPTION_WEIGHT;
  return Math.max(MIN_PLAY_WEIGHT, weight);
}

/**
 * Verteilt die echten Endpunkte eines Spielers auf seine Plays im Spielverlauf: Plays, in denen
 * er per Namens-Abgleich vorkommt, bekommen ein Gewicht (Yards, TD, Catch), die Summe wird auf die
 * echten Sleeper-Endpunkte skaliert. Ohne erkennbare Plays (Kicker-Sonderfälle, Defense) steigen
 * die Punkte gleichmäßig über die Spieldauer. Ergebnis: Zwischenstände wirken echt, der Endstand
 * stimmt exakt.
 */
export function buildPlayerTimeline({
  playerId,
  finalPoints,
  game,
  candidates,
}: {
  playerId: string;
  finalPoints: number;
  game: RecordedGame | null;
  candidates: Array<{ id: string; firstName: string; lastName: string }>;
}): PlayerTimeline {
  if (!game) {
    return { playerId, eventId: null, finalPoints, steps: [{ t: 0, points: finalPoints }] };
  }

  const self = candidates.find((candidate) => candidate.id === playerId);
  const passerPattern = self?.firstName && self.lastName
    ? new RegExp(`\\b${escapeRegExp(self.firstName[0])}\\.?\\s*${escapeRegExp(withoutNameSuffix(self.lastName))}\\s+pass\\b`, 'i')
    : null;
  const weighted: Array<{ t: number; weight: number }> = [];
  for (const play of game.plays) {
    const matched = playersNamedInPlay(play.text, candidates);
    if (matched.includes(playerId)) weighted.push({ t: play.wallclock, weight: playWeight(play, passerPattern?.test(play.text) ?? false) });
  }

  const steps: TimelineStep[] = [{ t: 0, points: 0 }];
  const totalWeight = weighted.reduce((sum, w) => sum + w.weight, 0);

  if (totalWeight > 0 && finalPoints !== 0) {
    let cumulativeWeight = 0;
    for (const { t, weight } of weighted) {
      cumulativeWeight += weight;
      steps.push({ t, points: (finalPoints * cumulativeWeight) / totalWeight });
    }
  } else if (finalPoints !== 0) {
    const duration = game.end - game.kickoff;
    for (let i = 1; i <= LINEAR_STEPS; i++) {
      steps.push({ t: game.kickoff + (duration * i) / LINEAR_STEPS, points: (finalPoints * i) / LINEAR_STEPS });
    }
  }

  return { playerId, eventId: game.eventId, finalPoints, steps };
}

/** Punkte eines Spielers zum Zeitpunkt t (Treppenfunktion über die Timeline). */
export function pointsAt(timeline: PlayerTimeline, t: number): number {
  let points = 0;
  for (const step of timeline.steps) {
    if (step.t > t) break;
    points = step.points;
  }
  return points;
}
