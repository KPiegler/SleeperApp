import type { PlayerLite, SleeperLeague, Team } from '../../api/types';
import { buildLiveGameIndex } from '../../lib/liveGames';
import { espnTeamToSleeperTeam } from '../../lib/nflTeamAliases';
import type { MeanVariance } from '../../lib/winProbability';
import { createDetectorContext } from '../events/context';
import { createEngineState, detectPlayEvents, detectSnapshotEvents } from '../events/detectors';
import { MomentQueue } from '../events/queue';
import type { DetectorSettings } from '../events/detectors';
import { processSummaryPlays } from '../events/playProcessing';
import { buildSnapshot } from '../events/snapshot';
import type { LiveSnapshot } from '../events/snapshot';
import type { LiveEvent, LiveEventType } from '../events/types';
import type { SeasonContext } from '../season/seasonContext';
import type { LiveFeed } from '../feed/types';
import type { GameDayRecording } from './recording';
import { SimClock } from './simClock';
import { createSimFeed } from './simFeed';

export interface AlertReport {
  total: number;
  byType: Partial<Record<LiveEventType, number>>;
  /** Ereignisse je Stunde (virtuelle Zeit), nur Stunden mit Ereignissen. */
  byHour: Array<{ hour: number; label: string; count: number }>;
  /** Dichtestes 10-Minuten-Fenster. */
  peak: { start: number; label: string; count: number } | null;
  /** Einblendungen mit smarten Alerts (ein Moment = eine Einblendung), gleiche Feed-Zeitachse. */
  inserts: number;
  events: LiveEvent[];
}

/** Ohne Echtzeit-Daten (Simulation pollt): großes Fenster wie live ohne Socket. */
const REPORT_WINDOW_MS = 30_000;

/** Wie viele Einblendungen die Ereignisse mit smarten Alerts ergeben (Feed-Zeit statt Echtzeit). */
export function countInserts(events: LiveEvent[], windowMs = REPORT_WINDOW_MS): number {
  const queue = new MomentQueue({ minGapMs: 0, maxWaitMs: Infinity, maxWaiting: Infinity, maxChips: 2, windowMs, smart: true });
  let inserts = 0;
  for (const event of [...events].sort((first, second) => first.occurredAt - second.occurredAt)) {
    // Läuft schon ein Moment länger als das Fenster, ist er vorbei: der nächste kommt dran.
    const active = queue.getActive();
    if (active && event.occurredAt - active.openedAt > windowMs) queue.finishActive(event.occurredAt);
    queue.enqueue([event], event.occurredAt);
    if (!queue.getActive() && queue.next(event.occurredAt)) inserts += 1;
  }
  while (queue.getActive() || queue.pending().length) {
    queue.finishActive(Infinity);
    if (queue.next(Infinity, { handoff: true })) inserts += 1;
  }
  return inserts;
}

const PEAK_WINDOW_MS = 10 * 60 * 1000;

function timeLabel(time: number): string {
  const date = new Date(time);
  return `${date.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')} ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * Spielt eine Aufzeichnung ohne UI in Schritten durch und sammelt alle Ereignisse, die die Show
 * erzeugt hätte - mit denselben Detektoren wie live. Beantwortet "wie viele Alerts kommen an
 * einem echten Spieltag und wann?".
 */
export async function runAlertReport({
  recording,
  league,
  teams,
  players,
  projections,
  seasonContext,
  settings,
  fallback,
  stepMs = 30_000,
  from = recording.start,
}: {
  recording: GameDayRecording;
  league: SleeperLeague;
  teams: Team[];
  players: Record<string, PlayerLite>;
  projections: Map<string, MeanVariance>;
  seasonContext: SeasonContext;
  settings: DetectorSettings;
  fallback: LiveFeed;
  stepMs?: number;
  from?: number;
}): Promise<AlertReport> {
  const clock = new SimClock(from, { start: recording.start, end: recording.end }, { paused: true });
  const feed = createSimFeed(recording, clock, fallback);
  const engine = createEngineState();
  const seen = new Set<string>();
  const baselined = new Set<string>();
  const settled = new Set<string>();
  const events: LiveEvent[] = [];
  let previous: LiveSnapshot | null = null;
  const week = recording.displayWeek;
  const params = { week, year: recording.season, seasontype: 2 as const };

  for (let time = from; time <= recording.end + stepMs; time += stepMs) {
    clock.seek(time);
    const [matchups, scoreboard] = await Promise.all([feed.getMatchups(league.league_id, week), feed.getScoreboard(params)]);
    const ctx = createDetectorContext({
      matchups,
      players,
      teams,
      seasonContext,
      playoffTeams: league.settings.playoff_teams ?? 6,
      settings,
      now: () => clock.now(),
    });

    const startingIds = new Set(matchups.flatMap((m) => (m.starters ?? []).filter((id) => id && id !== '0')));
    for (const event of scoreboard.events) {
      const state = event.status.type.state;
      if (state === 'pre' || settled.has(event.id)) continue;
      if (state === 'post') settled.add(event.id);
      const eventTeams = event.competitions[0].competitors.map((c) => espnTeamToSleeperTeam(c.team.abbreviation));
      const candidates = [...startingIds]
        .filter((id) => eventTeams.includes(players[id]?.team ?? ''))
        .map((id) => ({ id, firstName: players[id]?.first_name ?? '', lastName: players[id]?.last_name ?? '' }));
      if (candidates.length === 0) continue;
      const summary = await feed.getSummary(event.id);
      const plays = processSummaryPlays({
        eventId: event.id,
        summary,
        seen,
        baselined,
        candidates,
        scoring: league.scoring_settings,
        now: clock.now(),
        sessionStart: from,
        pollSpanMs: stepMs,
      });
      events.push(...detectPlayEvents(plays, startingIds, ctx, engine));
    }

    const next = buildSnapshot({ at: time, matchups, players, liveIndex: buildLiveGameIndex(scoreboard), scoreboardAvailable: true, projections });
    events.push(...detectSnapshotEvents(previous, next, ctx, engine));
    previous = next;
  }

  const byType: AlertReport['byType'] = {};
  const hours = new Map<number, number>();
  for (const event of events) {
    byType[event.type] = (byType[event.type] ?? 0) + 1;
    const hour = Math.floor(event.occurredAt / 3_600_000) * 3_600_000;
    hours.set(hour, (hours.get(hour) ?? 0) + 1);
  }
  const sorted = [...events].sort((a, b) => a.occurredAt - b.occurredAt);
  let peak: AlertReport['peak'] = null;
  for (let index = 0, windowStart = 0; index < sorted.length; index++) {
    while (sorted[index].occurredAt - sorted[windowStart].occurredAt > PEAK_WINDOW_MS) windowStart++;
    const count = index - windowStart + 1;
    if (!peak || count > peak.count) peak = { start: sorted[windowStart].occurredAt, label: timeLabel(sorted[windowStart].occurredAt), count };
  }

  return {
    total: events.length,
    byType,
    byHour: [...hours.entries()].sort(([a], [b]) => a - b).map(([hour, count]) => ({ hour, label: timeLabel(hour), count })),
    peak,
    inserts: countInserts(events),
    events: sorted,
  };
}
