import type { EspnScoreboard, EspnSummary } from '../../api/espn';
import type { SleeperMatchup, SleeperProjection, WeekStats } from '../../api/types';

export interface ScoreboardParams {
  week: number;
  year: string;
  seasontype: 2 | 3;
}

/**
 * Einheitliche Datenquelle für die Watchparty: echte Sleeper/ESPN-Daten oder die Simulation
 * eines vergangenen Spieltags. Die Seite und alle Live-Features sprechen nur mit dieser
 * Schnittstelle - was in der Simulation funktioniert, läuft damit live über denselben Code.
 */
export interface LiveFeed {
  kind: 'live' | 'sim';
  /** Aktuelle Zeit der Datenquelle in ms (Simulation: virtuelle Uhr). */
  now(): number;
  /** Wie viel Feed-Zeit pro Echtzeit vergeht (live 1, Simulation = Tempo). */
  timeScale(): number;
  /** Abfrage-Intervalle in Echtzeit-ms. */
  pollIntervals: { sleeperMs: number; espnMs: number };
  getMatchups(leagueId: string, week: number): Promise<SleeperMatchup[]>;
  getWeekStats(season: string, week: number): Promise<WeekStats>;
  getProjections(season: string, week: number): Promise<SleeperProjection[]>;
  getScoreboard(params: ScoreboardParams): Promise<EspnScoreboard>;
  getSummary(eventId: string): Promise<EspnSummary>;
  /**
   * Optional: Push-Quelle meldet neue Daten, damit nicht bis zum nächsten Intervall gewartet wird.
   * `stats` = Sleeper-Matchups/Stats neu abfragen, `plays` = Spielgeschehen (ESPN) neu abfragen.
   */
  subscribe?(listener: (change: FeedChange) => void): () => void;
  /** Optional: true, solange Push-Daten in Echtzeit kommen (Sleeper-Socket verbunden). */
  realtime?(): boolean;
  /**
   * Optional (Push-Quelle): woher der neueste Push-Stand je Spieler stammt. Damit gibt die TV-Sync Punkte
   * zusammen mit ihrem Spielzug frei statt erst nach ihrem Eingang.
   */
  statOrigins?(week: number): ReadonlyMap<string, StatOrigin>;
}

export interface StatOrigin {
  /** Eingang des Push-Stands (Echtzeit-ms). */
  receivedAt: number;
  /**
   * Start des letzten Spielzugs im Spiel des Spielers, der beim Eingang schon lief: der Stand stammt aus
   * diesem oder einem früheren Spielzug, nie aus einem späteren. null = kein passender Spielzug bekannt.
   */
  playStartedAt: number | null;
}

export type FeedChange = 'stats' | 'plays';

/** Spieltag, den die Watchparty anzeigt (Live: aus Sleepers NFL-State, Simulation: aus der Aufzeichnung). */
export interface FeedWeek {
  season: string;
  week: number;
  seasonType: 'regular' | 'post';
}
