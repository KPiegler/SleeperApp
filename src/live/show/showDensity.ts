/**
 * Dichtestufen für Konferenz-Karten und Spotlight-Spalten. Alle Maße in Show-Einheiten
 * (--u = Höhe / 1080), damit das Ergebnis auf 720p, 1080p und 1440p gleich ist. Schrift wird nie
 * unter die Lesbarkeitsgrenze verkleinert (Info 18, Meta 15, nie unter 14): Platz entsteht durch
 * Weglassen von Spalten, kleinere Fotos und weniger Zeilenabstand.
 *
 * Konferenz-Karte (alle 20 Starter):
 * | Stufe   | Chip                          | kleine Zeilen                                  |
 * | roomy   | Foto 34, Name + Uhr/Red Zone  | 1 Spalte: Pos · #Nr · Name · Punkte            |
 * | compact | Foto 28, nur Name             | 1 Spalte: #Nr · Name · Punkte (ohne Position)  |
 * | tight   | Foto 22, nur Name, Kopf klein | 2 Spalten je Team: Nachname · Punkte/Uhrzeit   |
 * Reicht auch "tight" nicht, bekommen die übrigen Live-Spieler eine Zeile statt eines Chips.
 *
 * Spotlight-Spalte (10 Starter eines Teams), gegen die gemessene Spaltenhöhe:
 * | roomy   | Foto 52, Proj. sichtbar, Zeilen 18 / 1.75 |
 * | compact | Foto 40, Proj. sichtbar, Zeilen 18 / 1.5  |
 * | tight   | Foto 30, ohne Proj., Zeilen 18 / 1.3      |
 */

export type CardDensity = 'roomy' | 'compact' | 'tight';

interface DensityMetrics {
  /** Chip-Höhe inkl. Abstand. */
  chip: number;
  /** Höhe einer kleinen Zeile. */
  line: number;
  /** Kleine Zeilen laufen in zwei Spalten je Team. */
  twoColumns: boolean;
  /** Platz für Spieler: Karte minus Kopf, Balken, Fußzeile. */
  budget: number;
}

/** Muss zu den Maßen in show.css (.ls-card.is-<density>) passen. */
export const CARD_DENSITY_METRICS: Record<CardDensity, DensityMetrics> = {
  roomy: { chip: 60, line: 26, twoColumns: false, budget: 450 },
  compact: { chip: 40, line: 23, twoColumns: false, budget: 450 },
  // Kopf der Karte schrumpft in "tight" (Score 40 statt 52), dafür mehr Platz für Spieler.
  tight: { chip: 36, line: 23, twoColumns: true, budget: 474 },
};

/** "Live"-Überschrift und Abstände der zwei Team-Blöcke. */
export const CARD_SECTION_OVERHEAD = 28;

const ORDER: CardDensity[] = ['roomy', 'compact', 'tight'];

/** Zeilenanzahl der kleinen Zeilen; bei zwei Spalten rundet jeder der zwei Team-Blöcke auf. */
export function cardLineRows(lines: number, metrics: DensityMetrics): number {
  return metrics.twoColumns ? Math.ceil(lines / 2) + 1 : lines;
}

export function cardPlayersHeight(chips: number, lines: number, density: CardDensity): number {
  const metrics = CARD_DENSITY_METRICS[density];
  return CARD_SECTION_OVERHEAD + chips * metrics.chip + cardLineRows(lines, metrics) * metrics.line;
}

export interface CardLayout {
  density: CardDensity;
  /** So viele Live-Spieler bekommen einen Chip; weitere Live-Spieler stehen als kleine Zeile drin. */
  chipCount: number;
}

export function conferenceCardLayout(liveCount: number, restCount: number): CardLayout {
  for (const density of ORDER) {
    if (cardPlayersHeight(liveCount, restCount, density) <= CARD_DENSITY_METRICS[density].budget) {
      return { density, chipCount: liveCount };
    }
  }
  // Fast alle live (Sonntag 19:00): Chips so weit es geht, der Rest als Zeile - nie abgeschnitten.
  let chipCount = liveCount;
  while (chipCount > 0 && cardPlayersHeight(chipCount, liveCount - chipCount + restCount, 'tight') > CARD_DENSITY_METRICS.tight.budget) {
    chipCount -= 1;
  }
  return { density: 'tight', chipCount };
}

/** Spotlight-Spalten: Live-Zeile bzw. kleine Zeile inkl. Abstand. Muss zu show.css (.ls-spot.is-<density>) passen. */
export const SPOTLIGHT_DENSITY_METRICS: Record<CardDensity, { row: number; line: number }> = {
  roomy: { row: 76, line: 32 },
  compact: { row: 65, line: 27 },
  tight: { row: 56, line: 24 },
};

/** Fallback, bis die Spaltenhöhe gemessen ist (1080er-Einheiten, Überschrift und Trennlinie abgezogen). */
export const SPOTLIGHT_LIST_BUDGET = 580;

/** Überschrift ("Team · N live") und Trennlinie zur Restliste. */
export const SPOTLIGHT_LIST_OVERHEAD = 40;

/** Größte Stufe, in die beide Spotlight-Spalten passen; `budget` = gemessene Spaltenhöhe minus Overhead. */
export function spotlightDensity(columns: Array<{ live: number; rest: number }>, budget: number = SPOTLIGHT_LIST_BUDGET): CardDensity {
  const fits = (density: CardDensity) =>
    columns.every(
      ({ live, rest }) =>
        live * SPOTLIGHT_DENSITY_METRICS[density].row + rest * SPOTLIGHT_DENSITY_METRICS[density].line <= budget,
    );
  return ORDER.find(fits) ?? 'tight';
}
