import type { AlertMoment } from '../../events/moments';

/**
 * Übergänge zwischen Einblendungen (Sketch v17, Owner-OK 2026-11-28, FEEDBACK-1 L1):
 * - enrich: gleicher Moment, nur Chips/Text neu → Chip dockt an, nichts sonst bewegt sich
 * - upgrade: wichtigeres Ereignis übernimmt → Platte wischt durch, alter Titel fliegt in den ersten Chip
 * - swap: nächster Moment, gleiche Art → Rahmen bleibt, Inhalt tauscht
 * - stinger/wipe: nächster Moment, andere Art → Türen (Matchup) bzw. Band (ohne Matchup) decken ab, Tausch darunter
 */
export type InsertTransition = 'enter' | 'enrich' | 'upgrade' | 'swap' | 'stinger' | 'wipe';

/** Wie die alte Einblendung geht: out = ausblenden, swap = Inhalt fällt/gleitet weg, cover = verschwindet unter der Abdeckung. */
export type InsertExit = 'out' | 'swap' | 'cover';

/** Wie die neue kommt: fresh = normaler Aufbau, swap = in den stehenden Rahmen, reveal = nach der Abdeckung. */
export type InsertEntrance = 'fresh' | 'swap' | 'reveal';

export type InsertFamily = 'takeover' | 'scene' | 'panel';

/** Ab hier ist der Screen bedeckt (Upgrade-Platte, Stinger-Türen: TRANSITION_TIMING.stinger.coverMs). */
export const COVER_MS = 380;
/** Platte steht kurz, bevor sie nach rechts aufreißt. */
export const COVER_HOLD_MS = 90;
/** Jeder Chip verlängert die Einblendung, gedeckelt (Entscheidung 3.1). */
export const CHIP_EXTRA_MS = 2_000;
export const MAX_INSERT_MS = 12_000;

export function insertExit(value: InsertExit | undefined): InsertExit {
  return value ?? 'out';
}

export function exitFor(transition: InsertTransition): InsertExit {
  if (transition === 'swap') return 'swap';
  if (transition === 'upgrade' || transition === 'stinger' || transition === 'wipe') return 'cover';
  return 'out';
}

export function entranceFor(transition: InsertTransition): InsertEntrance {
  if (transition === 'swap') return 'swap';
  if (transition === 'upgrade' || transition === 'stinger' || transition === 'wipe') return 'reveal';
  return 'fresh';
}

/** Welche Art Übergang zwischen der gezeigten und der neuen Einblendung läuft. */
export function classifyTransition(
  shown: { moment: AlertMoment; family: InsertFamily } | null,
  next: { moment: AlertMoment; family: InsertFamily },
): InsertTransition {
  if (!shown) return 'enter';
  if (shown.moment.id === next.moment.id) return shown.moment.headline.id === next.moment.headline.id ? 'enrich' : 'upgrade';
  if (shown.family === next.family) return 'swap';
  return next.moment.headline.matchupId != null ? 'stinger' : 'wipe';
}

/** Standzeit: Grunddauer der Schlagzeile + 2 s je Chip, höchstens 12 s. */
export function momentDurationMs(baseMs: number, chipCount: number): number {
  return Math.min(MAX_INSERT_MS, Math.max(baseMs, baseMs + chipCount * CHIP_EXTRA_MS));
}
