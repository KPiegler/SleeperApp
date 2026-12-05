/**
 * Liegt ein Spieler über oder unter seiner Projektion? Die Projektion gilt fürs ganze Spiel, also
 * wird sie anteilig zur gespielten Zeit verglichen. Bewusst grob (leichte Andeutung in der Show):
 * nur deutliche Abweichungen zählen, früh im Spiel gar nichts.
 */

export type ProjectionPace = 'ahead' | 'behind';

const QUARTER_SECONDS = 15 * 60;
const REGULATION_QUARTERS = 4;
/** Vorher ist ein einzelner Spielzug zu viel Ausschlag. */
const MIN_ELAPSED = 0.15;
const PACE_RATIO = 0.25;
/** Kicker und kleine Projektionen sollen nicht schon bei einem Punkt Abstand kippen. */
const MIN_POINT_GAP = 2;

/** Anteil der regulären Spielzeit (0–1) aus Viertel und Restzeit; Overtime = 1. */
export function gameElapsed(period: number | null, clockSeconds: number | null): number | null {
  if (period == null || clockSeconds == null) return null;
  if (period > REGULATION_QUARTERS) return 1;
  const played = (period - 1) * QUARTER_SECONDS + (QUARTER_SECONDS - clockSeconds);
  return Math.min(1, Math.max(0, played / (REGULATION_QUARTERS * QUARTER_SECONDS)));
}

export function projectionPace({
  points,
  projection,
  elapsed,
}: {
  points: number;
  projection: number | null;
  /** Gespielter Anteil (fertig = 1); null = unbekannt bzw. noch nicht gestartet. */
  elapsed: number | null;
}): ProjectionPace | null {
  if (projection == null || projection <= 0 || elapsed == null || elapsed < MIN_ELAPSED) return null;
  const expected = projection * elapsed;
  const gap = points - expected;
  if (Math.abs(gap) < MIN_POINT_GAP) return null;
  if (gap >= expected * PACE_RATIO) return 'ahead';
  if (gap <= -expected * PACE_RATIO) return 'behind';
  return null;
}
