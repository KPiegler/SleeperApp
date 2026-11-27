import type { PlayerLite, SleeperLeague, Team } from '../../api/types';
import { buildLiveGameIndex } from '../../lib/liveGames';
import { espnTeamToSleeperTeam } from '../../lib/nflTeamAliases';
import type { MeanVariance } from '../../lib/winProbability';
import { createDetectorContext } from '../events/context';
import { createEngineState, detectPlayEvents, detectSnapshotEvents } from '../events/detectors';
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
  events: LiveEvent[];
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
      // Vor dem ersten Poll gab es noch keinen Spielstand - Basislinie leer, damit ab Anpfiff alles zählt.
      if (!baselined.has(event.id)) baselined.add(event.id);
      const summary = await feed.getSummary(event.id);
      const plays = processSummaryPlays({ eventId: event.id, summary, seen, baselined, candidates, scoring: league.scoring_settings, now: clock.now() });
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
    events: sorted,
  };
}
