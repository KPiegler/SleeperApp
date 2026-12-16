import type { AlertMoment } from '../../events/moments';
import type { LiveEvent, LiveEventOf, TouchdownPlay } from '../../events/types';
import { withoutNameSuffix } from '../../../lib/bigPlays';
import { espnTeamLogoUrl } from '../../../lib/espnMedia';
import { projectorTeamColors } from '../format';
import type { ShowModel, ShowSide } from '../model';
import { findPerson, findSide, toFantasyTeam, type InsertContext, type InsertFantasyTeam, type InsertPerson } from './insertContent';

/**
 * Zweiter Beat im Takeover: der Spielzug hinter dem Moment (Owner 2026-11-28, sketch-v18). Rein und testbar;
 * `PlayStory.tsx` kümmert sich nur um Bewegung. null = kein Spielzug bekannt → nur Beat 1 wie bisher.
 */

export interface StoryPlayer {
  person: InsertPerson;
  /** Fantasy-Team, bei dem er startet; null = niemand. */
  fantasy: InsertFantasyTeam | null;
  points: number | null;
}

/** Wem der Werfer gehört, aus Sicht des Fängers. */
export type PassRelation = 'sameTeam' | 'opponent' | 'otherTeam' | 'unowned';

export interface StoryDefense {
  abbr: string;
  logoUrl: string | null;
  color: string;
}

export type RunVariant = 'run' | 'long' | 'goalLine' | 'qbRun';
export type ReturnVariant = 'interception' | 'fumble' | 'kick' | 'punt' | 'blocked';

export type PlayStory =
  | { kind: 'pass'; yards: number | null; passer: StoryPlayer; relation: PassRelation; heroPoints: number | null }
  | { kind: 'run'; variant: RunVariant; yards: number; fromYardsToEndzone: number }
  | { kind: 'return'; variant: ReturnVariant; yards: number }
  | { kind: 'double'; second: StoryPlayer }
  | { kind: 'interception'; target: InsertPerson | null; defense: StoryDefense | null }
  | { kind: 'fumble'; defense: StoryDefense | null }
  | { kind: 'bench'; starter: StoryPlayer; bench: StoryPlayer; difference: number };

/** Ab so vielen Yards ist ein Lauf ein "House Call" (Kamera fährt mit raus). */
export const LONG_RUN_YARDS = 40;
/** Bis zu so vielen Yards vor der Endzone ist es ein Goal-Line-TD (Mauer). */
export const GOAL_LINE_YARDS = 2;

/** Seite, bei der der Spieler in dieser Woche startet. */
function sideOfStarter(model: ShowModel, playerId: string): ShowSide | null {
  for (const matchup of model.matchups) {
    for (const side of matchup.sides) {
      if (side?.starters.some((player) => player.playerId === playerId)) return side;
    }
  }
  return null;
}

function storyPlayer(playerId: string, points: number | null, context: InsertContext, fantasySide?: ShowSide | null): StoryPlayer | null {
  const person = findPerson(playerId, context);
  if (!person) return null;
  const side = fantasySide === undefined ? sideOfStarter(context.model, playerId) : fantasySide;
  return { person, fantasy: toFantasyTeam(side, context), points };
}

/** Gegner im NFL-Spiel des Teams (Defense bei INT/Fumble). */
export function opponentDefense(model: ShowModel, nflTeam: string | null | undefined): StoryDefense | null {
  if (!nflTeam) return null;
  const game = model.games.find((candidate) => candidate.home.abbr === nflTeam || candidate.away.abbr === nflTeam);
  if (!game) return null;
  const abbr = game.home.abbr === nflTeam ? game.away.abbr : game.home.abbr;
  return { abbr, logoUrl: espnTeamLogoUrl(abbr), color: projectorTeamColors(abbr).primary };
}

const INTENDED_FOR = /intended for\s+([A-Z][a-z]?)\.\s?([A-Za-z'-]+)/;

/** Angepeilter Fänger einer Interception ("intended for Z.Ertz"), nur wenn eindeutig im selben NFL-Team. */
function interceptionTarget(playText: string, nflTeam: string | null | undefined, context: InsertContext): InsertPerson | null {
  const match = playText.match(INTENDED_FOR);
  if (!match || !nflTeam) return null;
  const [, initial, lastName] = match;
  const candidates = Object.entries(context.players).filter(
    ([, player]) => player.team === nflTeam && withoutNameSuffix(player.last_name).toLowerCase() === lastName.toLowerCase() && player.first_name.startsWith(initial),
  );
  return candidates.length === 1 ? findPerson(candidates[0][0], context) : null;
}

function runVariant(play: TouchdownPlay, rusherPosition: string | null): RunVariant {
  const from = play.fromYardsToEndzone ?? play.yards ?? 0;
  if (rusherPosition === 'QB') return 'qbRun';
  if (from <= GOAL_LINE_YARDS) return 'goalLine';
  if ((play.yards ?? from) >= LONG_RUN_YARDS) return 'long';
  return 'run';
}

const RETURN_VARIANT: Partial<Record<TouchdownPlay['kind'], ReturnVariant>> = {
  interceptionReturn: 'interception',
  fumbleReturn: 'fumble',
  kickReturn: 'kick',
  puntReturn: 'punt',
  blockedKick: 'blocked',
};

/** Zweiter TD desselben Fantasy-Teams im selben Moment (anderer Spieler, anderes Play). */
function secondTouchdown(moment: AlertMoment, headline: LiveEventOf<'touchdown'>): LiveEventOf<'touchdown'> | null {
  const involved = new Set(headline.involvedPlayerIds ?? [headline.playerId]);
  const other = moment.chips.find(
    (chip): chip is LiveEventOf<'touchdown'> => chip.type === 'touchdown' && chip.rosterIds[0] === headline.rosterIds[0] && chip.playerId != null && !involved.has(chip.playerId),
  );
  return other ?? null;
}

function touchdownStory(moment: AlertMoment, headline: LiveEventOf<'touchdown'>, context: InsertContext): PlayStory | null {
  const second = secondTouchdown(moment, headline);
  if (second?.playerId) {
    const player = storyPlayer(second.playerId, second.points, context);
    if (player) return { kind: 'double', second: player };
  }
  const play = headline.play;
  if (!play) return null;
  if (play.kind === 'pass' && play.passerId && play.passerId !== headline.playerId) {
    const passer = storyPlayer(play.passerId, headline.pointsByPlayer?.[play.passerId] ?? null, context);
    if (!passer) return null;
    const heroSide = findSide(context.model, headline.rosterIds[0]);
    const passerRoster = passer.fantasy?.rosterId;
    const relation: PassRelation =
      passerRoster == null ? 'unowned' : passerRoster === heroSide?.side.rosterId ? 'sameTeam' : passerRoster === heroSide?.opponent?.rosterId ? 'opponent' : 'otherTeam';
    return { kind: 'pass', yards: play.yards, passer, relation, heroPoints: headline.points };
  }
  if (play.kind === 'rush') {
    const from = play.fromYardsToEndzone ?? play.yards;
    if (from == null) return null;
    const rusher = findPerson(play.rusherId ?? headline.playerId, context);
    return { kind: 'run', variant: runVariant(play, rusher?.position ?? null), yards: play.yards ?? from, fromYardsToEndzone: from };
  }
  const variant = RETURN_VARIANT[play.kind];
  if (variant && play.yards != null) return { kind: 'return', variant, yards: play.yards };
  return null;
}

function benchStory(event: LiveEventOf<'benchShame'>, context: InsertContext): PlayStory | null {
  if (!event.playerId) return null;
  const side = findSide(context.model, event.rosterIds[0])?.side ?? null;
  const bench = storyPlayer(event.playerId, event.benchPoints, context, side);
  const starter = storyPlayer(event.starterId, event.starterPoints, context, side);
  if (!bench || !starter) return null;
  return { kind: 'bench', starter, bench, difference: Math.round((event.benchPoints - event.starterPoints) * 100) / 100 };
}

export function describeStory(moment: AlertMoment, context: InsertContext): PlayStory | null {
  const headline: LiveEvent = moment.headline;
  switch (headline.type) {
    case 'touchdown':
      return touchdownStory(moment, headline, context);
    case 'bigPlay':
      if (headline.kind === 'INT') return { kind: 'interception', target: interceptionTarget(headline.playText, headline.nflTeam, context), defense: opponentDefense(context.model, headline.nflTeam) };
      if (headline.kind === 'FUMBLE_LOST') return { kind: 'fumble', defense: opponentDefense(context.model, headline.nflTeam) };
      return null;
    case 'benchShame':
      return benchStory(headline, context);
    default:
      return null;
  }
}

/** INT, verlorener Fumble und Bank-Check laufen als Takeover mit Story statt als Szene/Panel (sketch-v18). */
export function isStoryTakeover(event: LiveEvent): boolean {
  return (event.type === 'bigPlay' && (event.kind === 'INT' || event.kind === 'FUMBLE_LOST')) || event.type === 'benchShame';
}

/** Chips neben der Story: was die Story schon groß zeigt (zweiter TD beim Doppelschlag), fällt als Chip weg. */
export function chipsBesideStory(story: PlayStory | null, chips: LiveEvent[]): LiveEvent[] {
  if (story?.kind !== 'double') return chips;
  const shown = story.second.person.playerId;
  return chips.filter((chip) => !(chip.type === 'touchdown' && chip.playerId === shown));
}
