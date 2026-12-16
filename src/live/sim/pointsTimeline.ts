import { escapeRegExp, playersNamedInPlay } from '../../lib/bigPlays';
import type { TouchdownStat } from '../events/types';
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
  /** Echte TD-Zeitpunkte je Sleeper-Zähler: die Show liest jedes +1 als Touchdown (detectStatTouchdowns). */
  touchdowns: Array<{ t: number; stat: TouchdownStat }>;
}

/** Vergleichbar ohne Namenszusatz und Punkte: "KC Concepcion Jr." ~ "KC Concepcion". */
export const comparableName = (name: string) => name.toLowerCase().replace(/[.']/g, '').replace(/\s+(jr|sr|ii|iii|iv|v)$/, '').trim();

type Candidate = { id: string; firstName: string; lastName: string };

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

/** ESPN-Scoring-Text: "X 8 Yd pass from Y (Kick)", "X 1 Yd Rush (Kick)", "X 73 Yd Interception Return (Kick)". */
function touchdownsOf(playerId: string, fullName: string | null, game: RecordedGame, candidates: Candidate[]): PlayerTimeline['touchdowns'] {
  const touchdowns: PlayerTimeline['touchdowns'] = [];
  let homeScore = 0;
  for (const play of game.plays) {
    const scoringTeam = (play.homeScore > homeScore ? game.home : game.away).abbreviation;
    homeScore = play.homeScore;
    if (!play.scoringPlay && !play.scoringText) continue;
    const description = (play.scoringText ?? play.text).split(' (')[0];
    const [scorer, passer] = description.split(' pass from ');
    const credit = (...stats: TouchdownStat[]) => touchdowns.push(...stats.map((stat) => ({ t: play.wallclock, stat })));
    // Wortanfang statt Gleichheit: ESPN hängt manchmal einen Namenszusatz an ("Joe Milton III", Sleeper "Joe Milton").
    const names = (text: string) => fullName !== null && `${text} `.startsWith(`${fullName} `);
    const scored = names(scorer);
    if (passer !== undefined) {
      if (scored) credit('rec_td');
      if (names(passer)) credit('pass_td');
    } else if (/ Yd (Run|Rush)\b/i.test(scorer)) {
      if (scored) credit('rush_td');
    } else if (play.typeText === 'Rushing Touchdown' && fullName) {
      // Bei ausführlichen Plays steht der Läufer nach optionalen Angaben wie "(No Huddle)".
      const runner = description.match(/^(?:\([^)]+\)\s*)*([A-Z]\.[\w'-]+)\s/)?.[1];
      if (!runner) continue;
      const matches = candidates.filter((c) => `${c.firstName[0]}.${c.lastName}` === runner);
      if (matches.length === 1 && matches[0].id === playerId) credit('rush_td');
    } else if (play.typeText === 'Passing Touchdown' && fullName && description.includes(' complete pass to ')) {
      // Bei einem Lateral erhält der letzte Ballträger den TD, nicht der erste Empfänger.
      const [thrower, receivers] = description.split(' complete pass to ');
      const recipient = receivers.split(', lateral to ').pop()?.split(' for ')[0];
      const name = comparableName(fullName);
      if (comparableName(thrower) === name) credit('pass_td');
      if (recipient && comparableName(recipient) === name) credit('rec_td');
    } else if (/ (Return|Recovery)\b/i.test(scorer) && (scored || playerId === scoringTeam)) {
      // Welcher Zähler bei Kick-/Punt-Returns zählt, entscheidet die echte Endstatistik (siehe simFeed).
      if (/Interception|Fumble/i.test(scorer)) credit('def_td');
      else credit('def_st_td', 'st_td');
    }
  }
  return touchdowns;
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
  espnName,
}: {
  playerId: string;
  finalPoints: number;
  game: RecordedGame | null;
  candidates: Candidate[];
  /** ESPNs Schreibweise aus dem Box-Score, wie sie im Scoring-Text steht (Sleeper weicht ab: "KC Concepcion Jr."). */
  espnName?: string | null;
}): PlayerTimeline {
  if (!game) {
    return { playerId, eventId: null, finalPoints, steps: [{ t: 0, points: finalPoints }], touchdowns: [] };
  }

  const self = candidates.find((candidate) => candidate.id === playerId);
  const passerPattern = self?.firstName && self.lastName
    ? new RegExp(`\\b${escapeRegExp(self.firstName[0])}\\.?\\s*${escapeRegExp(self.lastName)}\\s+pass\\b`, 'i')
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

  const touchdowns = touchdownsOf(playerId, espnName !== undefined ? espnName : self ? `${self.firstName} ${self.lastName}` : null, game, candidates);
  return { playerId, eventId: game.eventId, finalPoints, steps, touchdowns };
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
