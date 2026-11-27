/**
 * Konferenz-Karten zeigen alle Starter beider Teams: Live-Spieler als Chips, der Rest als kleine
 * Zeilen. Fünf Karten × 20 Spieler müssen ohne Scrollen passen, also wählt jede Karte die größte
 * Dichte, die in ihr Höhenbudget passt. Alle Maße in Show-Einheiten (--u = Höhe / 1080), damit das
 * Ergebnis auf 720p, 1080p und 1440p gleich ist.
 */

export type CardDensity = 'roomy' | 'compact' | 'tight';

interface DensityMetrics {
  /** Chip-Höhe inkl. Abstand. */
  chip: number;
  /** Höhe einer kleinen Zeile. */
  line: number;
  /** Platz für Spieler: Karte minus Kopf, Balken, Fußzeile. */
  budget: number;
}

/** Muss zu den Maßen in show.css (.ls-card.is-<density>, .ls-spot.is-<density>) passen. */
export const CARD_DENSITY_METRICS: Record<CardDensity, DensityMetrics> = {
  roomy: { chip: 54, line: 24, budget: 450 },
  compact: { chip: 45, line: 19, budget: 450 },
  // Kopf der Karte schrumpft in "tight" (Score 40 statt 52), dafür mehr Platz für Spieler.
  tight: { chip: 34, line: 16, budget: 476 },
};

/** "Live"-Überschrift und Trennlinie zur Restliste. */
const SECTION_OVERHEAD = 34;

const ORDER: CardDensity[] = ['roomy', 'compact', 'tight'];

function needed(chips: number, lines: number, metrics: DensityMetrics): number {
  return SECTION_OVERHEAD + chips * metrics.chip + lines * metrics.line;
}

export interface CardLayout {
  density: CardDensity;
  /** So viele Live-Spieler bekommen einen Chip; weitere Live-Spieler stehen als kleine Zeile drin. */
  chipCount: number;
}

export function conferenceCardLayout(liveCount: number, restCount: number): CardLayout {
  for (const density of ORDER) {
    if (needed(liveCount, restCount, CARD_DENSITY_METRICS[density]) <= CARD_DENSITY_METRICS[density].budget) {
      return { density, chipCount: liveCount };
    }
  }
  // Fast alle live (Sonntag 19:00): Chips so weit es geht, der Rest als Zeile - nie abgeschnitten.
  const tight = CARD_DENSITY_METRICS.tight;
  let chipCount = liveCount;
  while (chipCount > 0 && needed(chipCount, liveCount - chipCount + restCount, tight) > tight.budget) chipCount -= 1;
  return { density: 'tight', chipCount };
}

/** Spotlight-Spalten: Live-Zeilen + kleine Zeilen eines Teams, 10 Starter. */
export const SPOTLIGHT_DENSITY_METRICS: Record<CardDensity, { row: number; line: number }> = {
  roomy: { row: 76, line: 32 },
  compact: { row: 60, line: 27 },
  tight: { row: 50, line: 23 },
};

/** Höhe der Spielerspalten im Spotlight (1080er-Einheiten), abzüglich Überschrift und Trennlinie. */
export const SPOTLIGHT_LIST_BUDGET = 560;

/** Dichteste Stufe wählen, die beide Spalten des Spotlights ohne Abschneiden fasst. */
export function spotlightDensity(columns: Array<{ live: number; rest: number }>): CardDensity {
  const fits = (density: CardDensity) =>
    columns.every(
      ({ live, rest }) =>
        live * SPOTLIGHT_DENSITY_METRICS[density].row + rest * SPOTLIGHT_DENSITY_METRICS[density].line <= SPOTLIGHT_LIST_BUDGET,
    );
  return ORDER.find(fits) ?? 'tight';
}
