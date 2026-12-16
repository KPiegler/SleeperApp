const BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
const ATHLETES_BASE = 'https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes';

export interface EspnSituation {
  isRedZone?: boolean;
  possession?: string;
  downDistanceText?: string;
  /** Nur in Play-Daten (Summary/Simulation); das Live-Scoreboard liefert stattdessen `yardLine`. */
  yardsToEndzone?: number;
  /** 1-4; -1 = kein Snap angesetzt (nach Score, vor Kickoff). */
  down?: number;
  distance?: number;
  /** 0-100 ab der Goal Line des Heimteams (live verifiziert 27.11.2026). */
  yardLine?: number;
  lastPlay?: { type?: { text?: string } };
}

export interface EspnCompetitor {
  id?: string;
  homeAway?: 'home' | 'away';
  score?: string;
  team: { abbreviation: string; color?: string; alternateColor?: string };
}

export interface EspnScoreboardEvent {
  id: string;
  date?: string;
  status: {
    displayClock?: string;
    /** Restzeit im Viertel in Sekunden. */
    clock?: number;
    period?: number;
    /** `name` z.B. STATUS_IN_PROGRESS, STATUS_END_PERIOD, STATUS_HALFTIME, STATUS_FINAL. */
    type: { state: 'pre' | 'in' | 'post'; name?: string; shortDetail?: string };
  };
  competitions: Array<{
    competitors: EspnCompetitor[];
    situation?: EspnSituation;
    broadcasts?: Array<{ names?: string[] }>;
  }>;
}

export interface EspnScoreboard {
  week: { number: number };
  events: EspnScoreboardEvent[];
}

export interface EspnFieldPosition {
  yardsToEndzone?: number;
  downDistanceText?: string;
  team?: { id?: string };
}

export interface EspnPlay {
  id: string;
  type: { text: string };
  text: string;
  statYardage?: number;
  sequenceNumber?: string;
  wallclock?: string;
  period?: { number: number };
  clock?: { displayValue: string };
  homeScore?: number;
  awayScore?: number;
  scoringPlay?: boolean;
  start?: EspnFieldPosition;
  end?: EspnFieldPosition;
  /** Nur bei Scoring-Plays: das Team, das gepunktet hat. */
  team?: { abbreviation: string };
}

export interface EspnScoringPlay extends EspnPlay {
  team: { abbreviation: string };
}

export interface EspnSummary {
  scoringPlays?: EspnScoringPlay[];
  boxscore?: {
    players?: Array<{ statistics?: Array<{ athletes?: Array<{ athlete?: { id: string; displayName: string } }> }> }>;
  };
  drives?: {
    previous?: Array<{ team?: { id?: string; abbreviation?: string }; plays: EspnPlay[] }>;
    current?: { team?: { id?: string; abbreviation?: string }; plays: EspnPlay[] };
  };
}

export interface EspnGamelogEvent {
  week: number;
  team?: { abbreviation: string };
}

export interface EspnGamelog {
  events: Record<string, EspnGamelogEvent>;
}

const REQUEST_TIMEOUT_MS = 10_000;

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`ESPN API Fehler ${res.status} bei ${url}`);
  }
  return res.json() as Promise<T>;
}

/**
 * Inoffizielle, undokumentierte ESPN-Endpunkte (kein eigenes Backend nötig, CORS-offen).
 * Liefert Live-Spielstatus und Play-by-Play, die Sleeper nicht bereitstellt. Keine SLA – kann
 * sich jederzeit ohne Vorwarnung ändern.
 */
export const espn = {
  /**
   * Ohne Parameter rät ESPN selbst, welche Woche "aktuell" ist - das kann von Sleepers eigener
   * Wochen-Zählung abweichen (z.B. Sleeper zeigt schon die kommende Woche, ESPN noch die gerade
   * abgeschlossene). Woche/Jahr/Saisonphase deshalb immer explizit von Sleeper übernehmen, nicht
   * auf ESPNs Default verlassen.
   */
  getScoreboard: (params?: { week: number; year: string; seasontype: 2 | 3 }) =>
    getJSON<EspnScoreboard>(
      params
        ? `${BASE}/scoreboard?week=${params.week}&year=${params.year}&seasontype=${params.seasontype}`
        : `${BASE}/scoreboard`,
    ),
  getSummary: (eventId: string) => getJSON<EspnSummary>(`${BASE}/summary?event=${eventId}`),
  /** Pro-Spiel-Historie eines Spielers inkl. NFL-Team zu jeder Woche - deckt unterjährige Trades ab. */
  getGamelog: (espnId: string) => getJSON<EspnGamelog>(`${ATHLETES_BASE}/${espnId}/gamelog`),
};
