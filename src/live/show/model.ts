import type { BaseStanding } from '../events/standings';
import type { LiveEvent } from '../events/types';
import type { ProjectionPace } from '../model/projectionPace';

export type PlayerGameStatus = 'pre' | 'live' | 'done' | 'bye';

export interface ShowPlayer {
  playerId: string;
  name: string;
  /** Kurzform für enge Layouts, z.B. "T. Kelce". */
  shortName: string;
  position: string | null;
  /** Sleeper-Kürzel des NFL-Teams. */
  nflTeam: string | null;
  points: number;
  projection: number | null;
  status: PlayerGameStatus;
  /** Down & Distance, wenn das NFL-Team gerade in der Red Zone ist, sonst null. */
  redZone: string | null;
  /** Kompakte Live-Statlinie, z.B. "6 Rec · 84 Yds · 1 TD". */
  statLine: string | null;
  /** Spielstand-Kontext, z.B. "Q3 4:12" oder "So 19:00". */
  gameClock: string | null;
  /** Sleeper-CDN (Defense: Teamlogo); undokumentiert, daher mit Fallback. */
  headshotUrl: string | null;
  /** ESPN-Foto bzw. -Logo, falls das Sleeper-Bild nicht lädt. */
  headshotFallbackUrl: string | null;
  /**
   * Kann gerade punkten: Offense mit Ball bzw. Defense ohne Ball → true; eigene Einheit nicht auf
   * dem Feld → false (live, aber ruhiger darstellen); nicht live oder Ballbesitz unbekannt → null.
   */
  onField: boolean | null;
  /** Gerade gepunktet - für ein kurzes Highlight im Spotlight. */
  justScored: boolean;
  /** Deutlich über/unter der anteiligen Projektion (`projectionPace`); null = im Rahmen oder unbekannt. */
  pace: ProjectionPace | null;
  /** Trikotnummer - hilft, den Spieler im TV-Bild zu erkennen. */
  number: number | null;
}

export interface ShowSide {
  rosterId: number;
  teamName: string;
  ownerName: string;
  /** Team-Avatar aus Sleeper (Liga-spezifisches Teamlogo, sonst Profilbild). */
  avatarUrl: string | null;
  /** Profilbild des Owners in Sleeper. */
  ownerPhotoUrl: string | null;
  points: number;
  projected: number;
  /** 0..1, null wenn kein Gegner (Spielfrei). */
  winProbability: number | null;
  playersLeft: { pre: number; live: number; done: number };
  starters: ShowPlayer[];
  record: string;
  /** Platz in der Live-Tabelle "wenn es jetzt endet". */
  liveSeed: number | null;
}

export interface ShowLeverage {
  playerId: string;
  name: string;
  rosterId: number;
  /** Siegchance des Teams, wenn der Spieler seine Projektion übertrifft bzw. verfehlt. */
  highPct: number;
  lowPct: number;
  threshold: number;
}

export interface ShowMatchup {
  matchupId: number;
  sides: [ShowSide, ShowSide | null];
  /** 0 = Blowout, 1 = völlig offen (aus Siegchance). */
  closeness: number;
  livePlayers: number;
  finished: boolean;
  leverage: ShowLeverage | null;
}

/** `play` = Snap steht an; `break` = Timeout, Viertelende, nach Score/vor Kickoff; `halftime`. */
export type GamePhase = 'pre' | 'play' | 'break' | 'halftime' | 'post';

export interface ShowGameSituation {
  phase: GamePhase;
  period: number | null;
  /** Restzeit im Viertel in Sekunden. */
  clockSeconds: number | null;
  /** Sleeper-Kürzel des Teams mit Ball; null = unbekannt. */
  possession: string | null;
  yardsToEndzone: number | null;
  /** 1-4; null = kein Snap angesetzt oder unbekannt. */
  down: number | null;
  distance: number | null;
  goalToGo: boolean;
  /** Punkte der Offense minus Defense im NFL-Spiel. */
  offenseScoreDiff: number | null;
}

export interface ShowGame {
  eventId: string;
  home: { abbr: string; score: number };
  away: { abbr: string; score: number };
  state: 'pre' | 'in' | 'post';
  /** "Q3 4:12", "Final", "So 19:00". */
  label: string;
  /** Anstoß (ms); null = unbekannt. */
  kickoff: number | null;
  possession: string | null;
  redZone: boolean;
  downDistance: string | null;
  broadcast: string | null;
  /** Anzahl Liga-Starter in diesem Spiel. */
  leagueStarters: number;
  situation: ShowGameSituation;
}

export interface ShowStandingRow {
  rosterId: number;
  teamName: string;
  avatarUrl: string | null;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  seed: number;
  /** Veränderung gegenüber der Tabelle vor dem Spieltag (positiv = aufgestiegen). */
  seedDelta: number;
  inPlayoffs: boolean;
  /** Aktuelles Matchup läuft für dieses Team gerade auf Sieg. */
  winningNow: boolean | null;
}

export interface ShowDataStatus {
  source: 'live' | 'sim';
  lastUpdated: number | null;
  stale: boolean;
  /** Zeit laut Datenquelle (Simulation: virtuelle Uhr). */
  now: number;
}

export interface ShowModel {
  leagueName: string;
  leagueAvatarUrl: string | null;
  season: string;
  week: number;
  matchups: ShowMatchup[];
  games: ShowGame[];
  standings: ShowStandingRow[];
  playoffTeams: number;
  /** Letzter Hauptrunden-Spieltag: das Intro zeigt, was für die Playoffs auf dem Spiel steht. */
  finalRegularWeek: boolean;
  /** Tabelle vor dem Spieltag (ohne laufende Ergebnisse), Basis für die Playoff-Lage. */
  baseStandings: BaseStanding[];
  /** Neueste zuerst, für die Event-Timeline. */
  recentEvents: LiveEvent[];
  status: ShowDataStatus;
  /** Alle Spiele beendet - Recap kann laufen. */
  dayFinished: boolean;
}

/** Vom Owner hochgeladene Medien je Fantasy-Team (Object-URLs). */
export interface OwnerMedia {
  imageUrl: string | null;
  soundUrl: string | null;
}
