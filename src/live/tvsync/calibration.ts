import type { EspnSummary } from '../../api/espn';
import { drivePlays } from './playLog';

/**
 * Messung der TV-Verzögerung am Snap: Nutzer tippt im Moment des Snaps und nennt Viertel + Uhr
 * aus der TV-Einblendung. ESPN-Plays tragen `wallclock` ≈ Snap-Zeitpunkt und die Spieluhr beim Snap
 * (aus einem Spiel abgeleitet, noch nicht live bestätigt - `.scratch/tv-sync/RESEARCH-tv-sync-anti-spoiler.md` §1c).
 * Verzögerung = Tippzeit − wallclock des passenden Plays.
 */

export interface SnapPlay {
  playId: string;
  snapAt: number;
  period: number;
  clock: string;
  clockSeconds: number;
  /** Lage vor dem Snap, z.B. "1st & 10 at CHI 40" - im TV bereits sichtbar, kein Spoiler. */
  situation: string | null;
  typeText: string;
}

export interface CombinedDelay {
  delayMs: number;
  used: number[];
  discarded: number[];
}

/** Toleranz beim Abgleich der abgelesenen Uhr (Ablesen + Sekundenauflösung). */
export const CLOCK_TOLERANCE_SEC = 3;
/** Ausreißer gegenüber dem Median werden verworfen (falscher Snap getippt). */
export const OUTLIER_MS = 3_000;

const NON_SNAP_PLAY = /timeout|end (of )?(period|quarter|half|game|regulation)|two-minute|official|coin toss|penalty/i;

/** "6:15" → 375, "0:42"/"42" → 42; ungültig → null. */
export function parseGameClock(text: string): number | null {
  const match = /^\s*(?:(\d{1,2}):)?(\d{1,2})\s*$/.exec(text);
  if (!match) return null;
  const minutes = Number(match[1] ?? 0);
  const seconds = Number(match[2]);
  if (seconds >= 60 || minutes > 15 || minutes * 60 + seconds > 900) return null;
  return minutes * 60 + seconds;
}

export function formatGameClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

export function periodLabel(period: number): string {
  return period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `OT${period - 4}`;
}

/** Alle echten Snaps (keine Timeouts, Viertelenden, Strafen ohne Snap) in Spielreihenfolge. */
export function snapPlays(summary: EspnSummary): SnapPlay[] {
  const plays = drivePlays(summary);
  const result: SnapPlay[] = [];
  plays.forEach((play, index) => {
    const snapAt = play.wallclock ? Date.parse(play.wallclock) : Number.NaN;
    const clockSeconds = play.clock ? parseGameClock(play.clock.displayValue) : null;
    if (!Number.isFinite(snapAt) || clockSeconds === null || !play.period || NON_SNAP_PLAY.test(play.type.text)) return;
    result.push({
      playId: play.id,
      snapAt,
      period: play.period.number,
      clock: play.clock?.displayValue ?? formatGameClock(clockSeconds),
      clockSeconds,
      situation: play.start?.downDistanceText ?? plays[index - 1]?.end?.downDistanceText ?? null,
      typeText: play.type.text,
    });
  });
  return result.sort((a, b) => a.snapAt - b.snapAt);
}

/**
 * Snaps, die zur abgelesenen TV-Uhr passen, beste zuerst. Nur Snaps vor dem Tippen kommen infrage
 * (der TV hinkt hinterher, nie voraus). Mehrere Treffer (Uhr stand) → Nutzer wählt per Spielsituation.
 */
export function matchSnap(summary: EspnSummary, reading: { period: number; clockSeconds: number; tapAt: number }, toleranceSec = CLOCK_TOLERANCE_SEC): SnapPlay[] {
  return snapPlays(summary)
    .filter((snap) => snap.period === reading.period && snap.snapAt <= reading.tapAt && Math.abs(snap.clockSeconds - reading.clockSeconds) <= toleranceSec)
    .sort((a, b) => Math.abs(a.clockSeconds - reading.clockSeconds) - Math.abs(b.clockSeconds - reading.clockSeconds) || b.snapAt - a.snapAt);
}

/** Median aller Messungen ohne Ausreißer; `null` ohne Messung. */
export function combineSamples(samples: number[], outlierMs = OUTLIER_MS): CombinedDelay | null {
  if (samples.length === 0) return null;
  const first = median(samples);
  const used = samples.filter((sample) => Math.abs(sample - first) <= outlierMs);
  const discarded = samples.filter((sample) => Math.abs(sample - first) > outlierMs);
  return { delayMs: Math.round(median(used.length > 0 ? used : samples)), used, discarded };
}

/**
 * Nächster Snap für die Ein-Tipp-Nachmessung: der erste Snap nach der TV-Zeit, sofern der TV den
 * vorigen Spielzug schon gezeigt hat (sonst wäre die angezeigte Lage dessen Ergebnis = Spoiler).
 */
export function upcomingSnap(summary: EspnSummary, tvTime: number, revealAfterSnapMs: number): SnapPlay | null {
  const snaps = snapPlays(summary);
  const nextIndex = snaps.findIndex((snap) => snap.snapAt > tvTime);
  if (nextIndex < 0) return null;
  const previous = snaps[nextIndex - 1];
  if (previous && previous.snapAt + revealAfterSnapMs > tvTime) return null;
  return snaps[nextIndex];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
