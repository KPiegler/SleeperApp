import type { BigPlayKind, LiveEvent, LiveEventType } from '../../events/types';
import { sleeperHeadshotUrl } from '../../../lib/sleeperMedia';
import { espnHeadshotUrl, espnTeamLogoUrl } from '../../../lib/espnMedia';
import type { OwnerMedia, ShowModel, ShowSide } from '../model';
import { fantasyAccent, formatPoints, projectorTeamColors } from '../format';

export interface ShowPlayerInfo {
  first_name: string;
  last_name: string;
  team: string | null;
  espn_id: string | null;
  position: string | null;
}

export type ShowPlayersMap = Record<string, ShowPlayerInfo>;

export type InsertIcon =
  | 'football'
  | 'swap'
  | 'flame'
  | 'bolt'
  | 'ghost'
  | 'lock'
  | 'gauge'
  | 'hundred'
  | 'chair'
  | 'crown'
  | 'trophy'
  | 'ladder'
  | 'interception'
  | 'fumble'
  | 'target'
  | 'alert'
  | 'check'
  | 'cross';

export interface InsertPerson {
  playerId: string;
  name: string;
  /** Trikotnummer, wenn der Spieler im Spieltag steht. */
  number: number | null;
  position: string | null;
  nflTeam: string | null;
  headshotUrl: string | null;
  /** ESPN-Ersatz, falls das Sleeper-Bild nicht lädt (dieselbe Kette wie in den Spielerzeilen). */
  headshotFallbackUrl: string | null;
}

export interface InsertFantasyTeam {
  rosterId: number;
  teamName: string;
  ownerName: string;
  /** Owner-Upload > Owner-Foto > Team-Avatar (je nach ownerWalkup). */
  imageUrl: string | null;
  accent: string;
  points: number;
}

export interface InsertContent {
  type: LiveEventType;
  /** Kleine Zeile über allem, z.B. "FANTASY TOUCHDOWN". */
  kicker: string;
  /** Das riesige Kinetik-Wort im Vollbild. */
  bigWord: string;
  headline: string;
  detail: string;
  icon: InsertIcon;
  /** Hauptfarbe (NFL-Team oder Ereignis-Ton) und Begleitfarbe. */
  primary: string;
  secondary: string;
  person: InsertPerson | null;
  nflTeam: string | null;
  nflLogoUrl: string | null;
  fantasy: InsertFantasyTeam | null;
  opponent: InsertFantasyTeam | null;
  /** Zahl, die im Insert hochzählt, mit Einheit. */
  counter: { value: number; prefix: string; suffix: string; decimals: number } | null;
}

export interface InsertContext {
  model: ShowModel;
  players: ShowPlayersMap;
  ownerMedia: Map<number, OwnerMedia>;
  ownerWalkup: boolean;
}

/** Ton-Farben je Ereignis, damit Führungswechsel, Meilenstein und Ex-Spieler auf einen Blick unterscheidbar sind. */
const TONE_COLORS: Record<LiveEventType, string> = {
  touchdown: '#22c55e',
  bigPlay: '#f97316',
  leadChange: '#6366f1',
  matchupFinal: '#facc15',
  matchupDecided: '#2dd4bf',
  winProbSwing: '#22d3ee',
  playerMilestone: '#f97316',
  teamMilestone: '#a3e635',
  benchShame: '#facc15',
  exPlayer: '#d946ef',
  seasonRecord: '#fbbf24',
  playoffRace: '#818cf8',
};

export function findSide(model: ShowModel, rosterId: number | undefined): { side: ShowSide; opponent: ShowSide | null } | null {
  if (rosterId == null) return null;
  for (const matchup of model.matchups) {
    const [first, second] = matchup.sides;
    if (first.rosterId === rosterId) return { side: first, opponent: second };
    if (second?.rosterId === rosterId) return { side: second, opponent: first };
  }
  return null;
}

function sideImageUrl(side: ShowSide, ownerMedia: Map<number, OwnerMedia>, ownerWalkup: boolean): string | null {
  if (ownerWalkup) {
    return ownerMedia.get(side.rosterId)?.imageUrl ?? side.ownerPhotoUrl ?? side.avatarUrl;
  }
  return side.avatarUrl ?? side.ownerPhotoUrl;
}

export function toFantasyTeam(side: ShowSide | null, context: InsertContext): InsertFantasyTeam | null {
  if (!side) return null;
  return {
    rosterId: side.rosterId,
    teamName: side.teamName,
    ownerName: side.ownerName,
    imageUrl: sideImageUrl(side, context.ownerMedia, context.ownerWalkup),
    accent: fantasyAccent(side.rosterId),
    points: side.points,
  };
}

export function findPerson(playerId: string | undefined, context: InsertContext): InsertPerson | null {
  if (!playerId) return null;
  for (const matchup of context.model.matchups) {
    for (const side of matchup.sides) {
      const starter = side?.starters.find((player) => player.playerId === playerId);
      if (starter) {
        const fallbackEspnId = context.players[playerId]?.espn_id;
        return {
          playerId,
          name: starter.name,
          number: starter.number,
          position: starter.position,
          nflTeam: starter.nflTeam,
          headshotUrl: starter.headshotUrl ?? espnHeadshotUrl(fallbackEspnId),
          headshotFallbackUrl: starter.headshotFallbackUrl ?? espnHeadshotUrl(fallbackEspnId),
        };
      }
    }
  }
  const player = context.players[playerId];
  if (!player) return null;
  return {
    playerId,
    name: `${player.first_name} ${player.last_name}`,
    number: null,
    position: player.position,
    nflTeam: player.team,
    headshotUrl: sleeperHeadshotUrl(playerId),
    headshotFallbackUrl: espnHeadshotUrl(player.espn_id),
  };
}

function pointsCounter(value: number | null, prefix = '+'): InsertContent['counter'] {
  if (value == null) return null;
  return { value, prefix: value < 0 ? '' : prefix, suffix: 'PKT', decimals: 2 };
}

const BIG_PLAY_WORD: Record<BigPlayKind, string> = {
  INT: 'INTERCEPTION',
  FUMBLE_LOST: 'FUMBLE',
  LONG_PLAY: 'BIG PLAY',
};

const PLAYOFF_WORD = {
  in: 'PLAYOFFS',
  out: 'PLAYOFF-RENNEN',
  clinched: 'PLAYOFFS',
  eliminated: 'SAISONFINALE',
  reorder: 'PLAYOFF-RENNEN',
} as const;

/**
 * Übersetzt ein LiveEvent in alles, was ein Insert anzeigt: Farben, Icon, Personen, Zähler.
 * Rein und testbar, die Komponenten kümmern sich nur noch um Bewegung.
 */
export function describeInsert(event: LiveEvent, context: InsertContext): InsertContent {
  const mainSide = findSide(context.model, event.rosterIds[0]);
  const secondRosterId = event.rosterIds[1];
  const opponentSide = secondRosterId != null ? findSide(context.model, secondRosterId)?.side ?? null : mainSide?.opponent ?? null;
  const person = findPerson(event.playerId, context);
  const nflTeam = event.nflTeam ?? person?.nflTeam ?? null;
  const fantasy = toFantasyTeam(mainSide?.side ?? null, context);
  const opponent = toFantasyTeam(opponentSide, context);
  const tone = TONE_COLORS[event.type];
  const teamColors = nflTeam ? projectorTeamColors(nflTeam) : null;
  const fantasyColor = fantasy?.accent ?? tone;

  const base: InsertContent = {
    type: event.type,
    kicker: event.headline,
    bigWord: event.headline,
    headline: event.headline,
    detail: event.detail,
    icon: 'football',
    primary: teamColors?.primary ?? fantasyColor,
    secondary: teamColors?.secondary ?? tone,
    person,
    nflTeam,
    nflLogoUrl: espnTeamLogoUrl(nflTeam),
    fantasy,
    opponent,
    counter: null,
  };

  switch (event.type) {
    case 'touchdown':
      return { ...base, kicker: 'FANTASY TOUCHDOWN', bigWord: 'TOUCHDOWN', icon: 'football', counter: pointsCounter(event.points) };
    case 'bigPlay':
      return {
        ...base,
        kicker: 'BIG PLAY',
        bigWord: BIG_PLAY_WORD[event.kind],
        icon: event.kind === 'INT' ? 'interception' : event.kind === 'FUMBLE_LOST' ? 'fumble' : 'bolt',
        counter: pointsCounter(event.points),
      };
    case 'leadChange':
      return {
        ...base,
        kicker: event.flipCount >= 3 ? `PING-PONG · ${event.flipCount}. WECHSEL` : 'FÜHRUNGSWECHSEL',
        bigWord: 'FÜHRUNG',
        icon: 'swap',
        primary: fantasyColor,
        secondary: opponent?.accent ?? tone,
      };
    case 'matchupFinal':
      return {
        ...base,
        kicker: 'ENDSTAND',
        bigWord: 'FINAL',
        icon: 'trophy',
        primary: fantasyColor,
        secondary: opponent?.accent ?? tone,
        person: event.mvpPlayerId ? findPerson(event.mvpPlayerId, context) : null,
        nflTeam: null,
        nflLogoUrl: null,
        counter: { value: event.margin, prefix: '+', suffix: 'PKT VORSPRUNG', decimals: 2 },
      };
    case 'matchupDecided':
      return { ...base, kicker: 'VORENTSCHEIDUNG', bigWord: 'ENTSCHIEDEN', icon: 'lock', primary: fantasyColor, secondary: tone };
    case 'winProbSwing':
      return { ...base, kicker: 'SIEGCHANCE', bigWord: 'SWING', icon: 'gauge', primary: tone, secondary: fantasyColor };
    case 'playerMilestone':
      return {
        ...base,
        kicker: `${event.threshold} PUNKTE`,
        bigWord: `${event.threshold}+`,
        icon: 'flame',
        primary: tone,
        secondary: teamColors?.primary ?? fantasyColor,
        counter: { value: event.points, prefix: '', suffix: 'PKT', decimals: 2 },
      };
    case 'teamMilestone':
      return {
        ...base,
        kicker: 'TEAM-MEILENSTEIN',
        bigWord: `${event.threshold}`,
        icon: 'hundred',
        primary: fantasyColor,
        secondary: tone,
        counter: { value: event.points, prefix: '', suffix: 'PKT', decimals: 2 },
      };
    case 'benchShame':
      return {
        ...base,
        kicker: 'BANK-CHECK',
        bigWord: 'BANK',
        icon: 'chair',
        primary: tone,
        secondary: fantasyColor,
        counter: { value: event.benchPoints, prefix: '', suffix: 'PKT AUF DER BANK', decimals: 2 },
      };
    case 'exPlayer':
      return {
        ...base,
        kicker: event.how === 'traded' ? `WEGGETRADET IN WOCHE ${event.week}` : `GEDROPPT IN WOCHE ${event.week}`,
        bigWord: 'DER EX',
        icon: 'ghost',
        primary: tone,
        secondary: teamColors?.primary ?? fantasyColor,
        counter: pointsCounter(event.points),
      };
    case 'seasonRecord':
      return {
        ...base,
        kicker: event.record === 'teamHigh' ? 'TEAM-SAISONREKORD' : 'SPIELER-SAISONREKORD',
        bigWord: 'REKORD',
        icon: 'crown',
        primary: tone,
        secondary: event.record === 'teamHigh' ? fantasyColor : teamColors?.primary ?? fantasyColor,
        counter: { value: event.value, prefix: '', suffix: `PKT · BISHER ${formatPoints(event.previous)}`, decimals: 2 },
      };
    case 'playoffRace':
      return {
        ...base,
        kicker: event.seed != null ? `PLATZ ${event.seed}` : 'PLAYOFF-RENNEN',
        bigWord: PLAYOFF_WORD[event.change],
        icon: 'ladder',
        primary: fantasyColor,
        secondary: tone,
      };
  }
}
