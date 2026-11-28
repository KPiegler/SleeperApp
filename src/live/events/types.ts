export type LiveEventType =
  | 'touchdown'
  | 'bigPlay'
  | 'leadChange'
  | 'matchupFinal'
  | 'matchupDecided'
  | 'winProbSwing'
  | 'playerMilestone'
  | 'teamMilestone'
  | 'benchShame'
  | 'exPlayer'
  | 'seasonRecord'
  | 'playoffRace';

/**
 * Gewicht eines Inserts: `takeover` = Vollbild-Moment (TD, Rekord, Endstand, Playoffs gesichert);
 * `lowerThird` (Führungswechsel, Meilenstein) und `cornerBug` (Bank, Siegchance-Swing) erscheinen
 * beide als großes Panel-Insert und unterscheiden sich nur in Anzeigedauer und Sound.
 */
export type InsertStyle = 'takeover' | 'lowerThird' | 'cornerBug';

export type BigPlayKind = 'INT' | 'FUMBLE_LOST' | 'LONG_PLAY';

export interface LiveEventBase {
  /** Stabil über Polls hinweg - gleicher Auslöser ergibt gleiche ID (Dedupe, Persistenz). */
  id: string;
  type: LiveEventType;
  priority: number;
  style: InsertStyle;
  /** Zeitpunkt laut Datenquelle (Simulation: virtuelle Zeit) in ms. */
  occurredAt: number;
  matchupId: number | null;
  /** Beteiligte Fantasy-Teams, das "Haupt"-Team zuerst. */
  rosterIds: number[];
  playerId?: string;
  /** Sleeper-Kürzel des NFL-Teams (Farben/Logo). */
  nflTeam?: string;
  /** Kurze Schlagzeile, Großbuchstaben-tauglich, z.B. "FÜHRUNGSWECHSEL". */
  headline: string;
  /** Eine Zeile Kontext, z.B. "Lisa übernimmt: 98,40 – 97,10". */
  detail: string;
}

export type LiveEvent =
  | (LiveEventBase & {
      type: 'touchdown';
      playText: string;
      points: number | null;
      /** Alle beteiligten Starter (Passer + Fänger); fehlt bei älteren gespeicherten Events. */
      involvedPlayerIds?: string[];
      /** stat = Sleeper-Socket (TD-Zähler +1, sofort), play = ESPN-Play-by-play (mit Spielzug-Text). Fehlt = play. */
      source?: 'stat' | 'play';
    })
  | (LiveEventBase & { type: 'bigPlay'; kind: BigPlayKind; playText: string; points: number | null })
  | (LiveEventBase & {
      type: 'leadChange';
      scores: [number, number];
      /** Stand vor dem Wechsel, gleiche Reihenfolge (neuer Führender zuerst); fehlt bei älteren gespeicherten Events. */
      previousScores?: [number, number];
      flipCount: number;
    })
  | (LiveEventBase & { type: 'matchupFinal'; scores: [number, number]; margin: number; mvpPlayerId: string | null })
  | (LiveEventBase & { type: 'matchupDecided'; deficit: number; remainingUpside: number })
  | (LiveEventBase & { type: 'winProbSwing'; from: number; to: number })
  | (LiveEventBase & { type: 'playerMilestone'; threshold: number; points: number })
  | (LiveEventBase & { type: 'teamMilestone'; threshold: number; points: number })
  | (LiveEventBase & { type: 'benchShame'; benchPoints: number; starterId: string; starterPoints: number })
  | (LiveEventBase & { type: 'exPlayer'; formerRosterId: number; how: 'dropped' | 'traded'; week: number; points: number | null })
  | (LiveEventBase & { type: 'seasonRecord'; record: 'teamHigh' | 'playerHigh'; value: number; previous: number })
  | (LiveEventBase & {
      type: 'playoffRace';
      /** reorder = Tabelle stellt sich um (ohne Playoff-Status-Wechsel nach Haltezeit). */
      change: 'in' | 'out' | 'clinched' | 'eliminated' | 'reorder';
      seed: number | null;
      /** rosterIds vorher/nachher (Platz 1 zuerst); gesetzt bei reorder. */
      previousOrder?: number[];
      nextOrder?: number[];
    });

export type LiveEventOf<T extends LiveEventType> = Extract<LiveEvent, { type: T }>;
