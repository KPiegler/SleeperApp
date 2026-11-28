import type { EspnPlay, EspnSummary } from '../../api/espn';

/**
 * Play-by-Play eines Spiels für die TV-Sync. ESPN liefert die komplette Historie mit `wallclock`
 * (≈ Zeitpunkt des Snaps), deshalb lässt sich exakt rekonstruieren, was der TV gerade gezeigt hat:
 * ein Play erscheint erst `revealAfterSnapMs` nach seinem Snap (der Spielzug muss im TV erst laufen).
 * Plays ohne `wallclock` gelten ab ihrem ersten Eingang (konservativ).
 */
export class PlayLog {
  private summary: EspnSummary | null = null;
  private readonly firstSeen = new Map<string, number>();
  private cache: { summary: EspnSummary; revealed: number; value: EspnSummary } | null = null;

  constructor(private readonly revealAfterSnapMs: () => number) {}

  hasData(): boolean {
    return this.summary !== null;
  }

  latest(): EspnSummary | null {
    return this.summary;
  }

  record(summary: EspnSummary, receivedAt: number): void {
    this.summary = summary;
    for (const play of allPlays(summary)) if (!this.firstSeen.has(play.id)) this.firstSeen.set(play.id, receivedAt);
  }

  /** Zeitpunkt (Feed-Zeit), ab dem das Play im TV zu sehen war. */
  revealTime(play: EspnPlay): number {
    const snap = play.wallclock ? Date.parse(play.wallclock) : Number.NaN;
    if (Number.isFinite(snap)) return snap + this.revealAfterSnapMs();
    return this.firstSeen.get(play.id) ?? Number.POSITIVE_INFINITY;
  }

  /** Summary, wie sie zur TV-Zeit `time` aussah; gleiche Identität, solange nichts Neues fällig ist. */
  at(time: number): EspnSummary | undefined {
    const summary = this.summary;
    if (!summary) return undefined;
    const visible = (play: EspnPlay) => this.revealTime(play) <= time;
    const revealed = allPlays(summary).filter(visible).length;
    if (this.cache && this.cache.summary === summary && this.cache.revealed === revealed) return this.cache.value;

    const drivePlayIds = new Set(drivePlays(summary).map((play) => play.id));
    const visibleDriveIds = new Set(drivePlays(summary).filter(visible).map((play) => play.id));
    const previous = (summary.drives?.previous ?? [])
      .map((drive) => ({ ...drive, plays: drive.plays.filter(visible) }))
      .filter((drive) => drive.plays.length > 0);
    const currentPlays = summary.drives?.current?.plays.filter(visible) ?? [];
    const value: EspnSummary = {
      ...summary,
      // Scoring-Plays haben keine eigene wallclock - sie folgen dem gleichnamigen Drive-Play.
      scoringPlays: summary.scoringPlays?.filter((play) => (drivePlayIds.has(play.id) ? visibleDriveIds.has(play.id) : visible(play))),
      drives: summary.drives
        ? {
            previous,
            current: summary.drives.current && currentPlays.length > 0 ? { ...summary.drives.current, plays: currentPlays } : undefined,
          }
        : undefined,
    };
    this.cache = { summary, revealed, value };
    return value;
  }

  /** Nächster Zeitpunkt nach `time`, zu dem ein weiteres Play sichtbar wird. */
  nextRevealAfter(time: number): number | null {
    if (!this.summary) return null;
    let next: number | null = null;
    for (const play of allPlays(this.summary)) {
      const at = this.revealTime(play);
      if (at > time && Number.isFinite(at) && (next === null || at < next)) next = at;
    }
    return next;
  }

  /** Anzahl sichtbarer Plays - ändert sie sich, gibt es Neues für die Show. */
  versionAt(time: number): number {
    return this.summary ? allPlays(this.summary).filter((play) => this.revealTime(play) <= time).length : 0;
  }
}

export function drivePlays(summary: EspnSummary): EspnPlay[] {
  return [...(summary.drives?.previous?.flatMap((drive) => drive.plays) ?? []), ...(summary.drives?.current?.plays ?? [])];
}

function allPlays(summary: EspnSummary): EspnPlay[] {
  return [...drivePlays(summary), ...(summary.scoringPlays ?? [])];
}
