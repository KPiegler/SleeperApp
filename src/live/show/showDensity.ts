/**
 * Dichte für Konferenz-Widgets und Spotlight-Spalten. Alle Maße in Show-Einheiten (--u = Höhe / 1080),
 * damit das Ergebnis auf 720p, 1080p und 1440p gleich ist. Schrift wird nie unter die Lesbarkeitsgrenze
 * verkleinert (Info 18, Meta 15, nie unter 14): Platz entsteht durch kleinere Fotos, weniger
 * Zeilenabstand und - nur im Notfall - Zeilen statt Foto-Reihen. Niemand wird abgeschnitten.
 */

export type CardDensity = 'roomy' | 'compact' | 'tight';

/**
 * Konferenz-Widget, eine Team-Spalte (sketch-v11): Foto-Reihen für Spieler auf dem Feld, darunter
 * Zeilen (Seitenlinie, fertig, offen). Muss zu show.css (.ls-wrow, .ls-wlist .ls-line) passen.
 */
export const WIDGET_METRICS = {
  /** Reihe inkl. Abstand; im Browser gemessen 39,2 (2026-11-27), aufgerundet. */
  row: 40,
  /** Zeile 18 × 1.4; gemessen 25,2, aufgerundet. */
  line: 26,
  /** Trennlinie + Abstände vor und zwischen den Zeilengruppen. */
  overhead: 14,
};

/** Gewachsenes Widget (sketch-v16): zweizeilige Reihe (Foto 40) bzw. gedämpfte Seitenlinien-Reihe (Foto 30). */
export const GROWN_WIDGET_METRICS = {
  detailedRow: 58,
  idleRow: 40,
};

/**
 * Gewachsenes Widget: erst alle Spieler auf dem Feld zweizeilig, dann die Seitenlinie als Reihen;
 * passt es nicht, fällt zuerst die Seitenlinie auf Zeilen zurück, dann die zweizeiligen Reihen.
 */
export function grownSideLayout(onField: number, idle: number, lines: number, budget: number): { detailedCount: number; idleRowCount: number } {
  const height = (detailed: number, idleRows: number) =>
    detailed * GROWN_WIDGET_METRICS.detailedRow + idleRows * GROWN_WIDGET_METRICS.idleRow + (onField - detailed + idle - idleRows + lines) * WIDGET_METRICS.line + WIDGET_METRICS.overhead;
  let detailedCount = onField;
  let idleRowCount = idle;
  while (idleRowCount > 0 && height(detailedCount, idleRowCount) > budget) idleRowCount -= 1;
  while (detailedCount > 0 && height(detailedCount, idleRowCount) > budget) detailedCount -= 1;
  return { detailedCount, idleRowCount };
}

/** Fallback, bis die Spaltenhöhe gemessen ist (1080er-Einheiten). */
export const WIDGET_SIDE_BUDGET = 330;

/** So viele Spieler auf dem Feld bekommen eine Foto-Reihe; der Rest steht als Zeile drin. */
export function widgetSideLayout(onField: number, lines: number, budget: number = WIDGET_SIDE_BUDGET): { rowCount: number } {
  const height = (rows: number) => rows * WIDGET_METRICS.row + (onField - rows + lines) * WIDGET_METRICS.line + WIDGET_METRICS.overhead;
  let rowCount = onField;
  while (rowCount > 0 && height(rowCount) > budget) rowCount -= 1;
  return { rowCount };
}

/**
 * Spotlight-Spalten: Live-Reihe, Seitenlinien-Reihe (H6) bzw. kleine Zeile inkl. Abstand. Muss zu
 * show.css (.ls-spot.is-<density>) passen.
 * | roomy   | Foto 52, Proj. sichtbar, Zeilen 18 / 1.75 |
 * | compact | Foto 40, Proj. sichtbar, Zeilen 18 / 1.5  |
 * | tight   | Foto 30, ohne Proj., Zeilen 18 / 1.3      |
 */
export const SPOTLIGHT_DENSITY_METRICS: Record<CardDensity, { row: number; idle: number; line: number }> = {
  roomy: { row: 76, idle: 52, line: 32 },
  compact: { row: 65, idle: 46, line: 27 },
  tight: { row: 56, idle: 40, line: 24 },
};

/** Überschrift "Live · Gegner hat den Ball" über den Seitenlinien-Reihen. */
export const SPOTLIGHT_IDLE_LABEL = 24;

/** Fallback, bis die Spaltenhöhe gemessen ist (1080er-Einheiten, Trennlinie abgezogen). */
export const SPOTLIGHT_LIST_BUDGET = 606;

/** Trennlinie zur Restliste (Abstand 4 + Polster 8 + Linie). Keine Überschrift: Team + "N live" stehen im Kopf (Owner 2026-11-28). */
export const SPOTLIGHT_LIST_OVERHEAD = 14;

const ORDER: CardDensity[] = ['roomy', 'compact', 'tight'];

/** Größte Stufe, in die beide Spotlight-Spalten passen; `budget` = gemessene Spaltenhöhe minus Overhead. */
export function spotlightDensity(
  columns: Array<{ live: number; idle: number; rest: number }>,
  budget: number = SPOTLIGHT_LIST_BUDGET,
): CardDensity {
  const fits = (density: CardDensity) =>
    columns.every(({ live, idle, rest }) => {
      const metrics = SPOTLIGHT_DENSITY_METRICS[density];
      const idleHeight = idle > 0 ? SPOTLIGHT_IDLE_LABEL + idle * metrics.idle : 0;
      return live * metrics.row + idleHeight + rest * metrics.line <= budget;
    });
  return ORDER.find(fits) ?? 'tight';
}
