/** Wer bestimmt, was auf dem Screen läuft: die Regie (auto) oder fest eine Ansicht. */
export type ShowMode = 'auto' | 'spotlight' | 'conference' | 'ticker';

/** Ticker: alle Spieler aller Matchups in Spalten (feste Ansicht, nie von der Auto-Regie gewählt). */
export type DirectorView = 'spotlight' | 'conference' | 'ticker';

export interface DirectorState {
  mode: ShowMode;
  /** Was gerade zu sehen ist. */
  view: DirectorView;
  /** Matchup im Spotlight (bzw. als nächstes, während die Konferenz läuft). */
  matchupId: number | null;
  /** Kurzer Grund je Matchup, z.B. "Touchdown Kelce · vor 40 s", "Knapp · 2,20 Pkt.", "Final". */
  reasonByMatchup: Record<number, string>;
  /** Reihenfolge der nächsten Spotlight-Matchups (für "gleich im Spotlight"). */
  upNext: number[];
  /** Matchup fest angepinnt bis (Echtzeit-ms), sonst null. */
  pinnedUntil: number | null;
  /** Nur Auto: warum diese Ansicht, z.B. "1st & Goal Kelce", "Mehrere gleich spannend", "Halbzeit". */
  viewReason: string | null;
  /** Offene Matchups, in denen gerade niemand punkten kann (Konferenz klappt sie ein); leer, wenn das überall so ist. */
  inactive: number[];
}

export type DirectorCommand =
  | { type: 'setMode'; mode: ShowMode }
  | { type: 'focus'; matchupId: number }
  | { type: 'focusIndex'; index: number }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'togglePin' };
