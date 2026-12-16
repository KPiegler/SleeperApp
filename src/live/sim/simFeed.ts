import type { EspnPlay, EspnScoreboard, EspnScoringPlay, EspnSummary } from '../../api/espn';
import type { SleeperMatchup, WeekStats } from '../../api/types';
import { TOUCHDOWN_STATS } from '../events/statTouchdowns';
import type { LiveFeed } from '../feed/types';
import { pointsAt } from './pointsTimeline';
import type { GameDayRecording, RecordedGame, RecordedPlay } from './recording';
import type { SimClock } from './simClock';

/** Künstliche Ereignisse, die Szenarien in die laufende Simulation einspielen. */
export type SimInjection =
  | { kind: 'play'; eventId: string; play: RecordedPlay; pointsDelta?: Record<string, number> }
  | { kind: 'espnOffline'; from: number; until: number }
  | { kind: 'sleeperOffline'; from: number; until: number };

export interface SimFeed extends LiveFeed {
  kind: 'sim';
  recording: GameDayRecording;
  clock: SimClock;
  inject(injection: SimInjection): void;
  clearInjections(): void;
}

/** In der Simulation reicht ein kurzes Intervall - die Daten sind lokal, kein API-Limit. */
const SIM_POLL_INTERVAL_MS = 2_000;
const RED_ZONE_YARDS = 20;

const isTouchdownStat = (key: string) => (TOUCHDOWN_STATS as readonly string[]).includes(key);

export function createSimFeed(recording: GameDayRecording, clock: SimClock, fallback: LiveFeed): SimFeed {
  const injections: SimInjection[] = [];

  const offline = (kind: 'espnOffline' | 'sleeperOffline', t: number) =>
    injections.some((i) => i.kind === kind && t >= i.from && t < i.until);

  const playsOf = (game: RecordedGame, t: number): RecordedPlay[] => {
    const injected = injections
      .filter((i): i is Extract<SimInjection, { kind: 'play' }> => i.kind === 'play' && i.eventId === game.eventId)
      .map((i) => i.play);
    return [...game.plays, ...injected].filter((p) => p.wallclock <= t).sort((a, b) => a.sequence - b.sequence);
  };

  const playerPoints = (playerId: string, t: number): number => {
    const timeline = recording.players[playerId];
    let points = timeline ? pointsAt(timeline, t) : 0;
    for (const i of injections) {
      if (i.kind === 'play' && i.play.wallclock <= t) points += i.pointsDelta?.[playerId] ?? 0;
    }
    return points;
  };

  const scoreboardAt = (t: number): EspnScoreboard => ({
    week: { number: recording.displayWeek },
    events: recording.games.map((game) => {
      const plays = playsOf(game, t);
      const last = plays[plays.length - 1];
      const state = t < game.plays[0].wallclock ? 'pre' : t >= game.end ? 'post' : 'in';
      const team = (side: 'home' | 'away') => {
        const recorded = game[side];
        return {
          id: recorded.id,
          homeAway: side,
          score: String(last ? (side === 'home' ? last.homeScore : last.awayScore) : 0),
          team: { abbreviation: recorded.espnAbbreviation, color: recorded.color, alternateColor: recorded.alternateColor },
        };
      };
      return {
        id: game.eventId,
        date: new Date(game.kickoff).toISOString(),
        status: {
          displayClock: last?.clock ?? '15:00',
          period: last?.period ?? 0,
          type: { state, shortDetail: state === 'post' ? 'Final' : state === 'pre' ? 'Pre' : `Q${last?.period ?? 1} ${last?.clock ?? ''}` },
        },
        competitions: [
          {
            competitors: [team('home'), team('away')],
            broadcasts: [{ names: game.broadcasts }],
            situation:
              state === 'in' && last
                ? {
                    possession: last.possessionTeamId ?? undefined,
                    yardsToEndzone: last.yardsToEndzone ?? undefined,
                    downDistanceText: last.downDistanceText ?? undefined,
                    isRedZone: last.yardsToEndzone != null && last.yardsToEndzone <= RED_ZONE_YARDS,
                    lastPlay: { type: { text: last.typeText } },
                  }
                : undefined,
          },
        ],
      };
    }),
  });

  const summaryAt = (eventId: string, t: number): EspnSummary => {
    const game = recording.games.find((g) => g.eventId === eventId);
    if (!game) return {};
    const plays = playsOf(game, t);
    const toEspn = (p: RecordedPlay): EspnPlay => ({
      id: p.id,
      type: { text: p.typeText },
      text: p.text,
      statYardage: p.statYardage ?? undefined,
      sequenceNumber: String(p.sequence),
      wallclock: new Date(p.wallclock).toISOString(),
      period: { number: p.period },
      clock: { displayValue: p.clock },
      homeScore: p.homeScore,
      awayScore: p.awayScore,
      scoringPlay: p.scoringPlay,
      end: {
        yardsToEndzone: p.yardsToEndzone ?? undefined,
        downDistanceText: p.downDistanceText ?? undefined,
        team: p.possessionTeamId ? { id: p.possessionTeamId } : undefined,
      },
    });

    const drives = new Map<number, RecordedPlay[]>();
    for (const p of plays) drives.set(p.driveIndex, [...(drives.get(p.driveIndex) ?? []), p]);
    const driveList = [...drives.entries()].sort(([a], [b]) => a - b).map(([, list]) => list);
    const current = driveList.pop();

    const scoringPlays: EspnScoringPlay[] = [];
    let previous: RecordedPlay | undefined;
    for (const p of plays) {
      if (p.scoringPlay) {
        const homeScored = p.homeScore > (previous?.homeScore ?? 0);
        scoringPlays.push({
          ...toEspn(p),
          text: p.scoringText ?? p.text,
          team: { abbreviation: (homeScored ? game.home : game.away).espnAbbreviation },
        });
      }
      previous = p;
    }

    return {
      scoringPlays,
      drives: {
        previous: driveList.map((list) => ({ team: { id: list[0].possessionTeamId ?? undefined }, plays: list.map(toEspn) })),
        current: current ? { team: { id: current[0].possessionTeamId ?? undefined }, plays: current.map(toEspn) } : undefined,
      },
    };
  };

  const matchupsAt = (t: number): SleeperMatchup[] =>
    recording.matchups.map((m) => {
      const players_points: Record<string, number> = {};
      for (const id of m.players ?? []) players_points[id] = playerPoints(id, t);
      const points = (m.starters ?? []).reduce((sum, id) => sum + (players_points[id] ?? 0), 0);
      return { ...m, players_points, points };
    });

  const weekStatsAt = (t: number): WeekStats => {
    const stats: WeekStats = {};
    for (const [playerId, finalLine] of Object.entries(recording.finalStats)) {
      const timeline = recording.players[playerId];
      if (!timeline) continue;
      const share = timeline.finalPoints !== 0 ? Math.min(1, Math.max(0, pointsAt(timeline, t) / timeline.finalPoints)) : 0;
      const line: Record<string, number> = {};
      for (const [key, value] of Object.entries(finalLine)) {
        // TD-Zähler nie anteilig: jedes +1 löst einen Touchdown-Alert aus, also erst beim echten Play.
        line[key] = isTouchdownStat(key)
          ? Math.min(value, timeline.touchdowns.filter((touchdown) => touchdown.stat === key && touchdown.t <= t).length)
          : Math.round(value * share);
      }
      stats[playerId] = line;
    }
    return stats;
  };

  const ifReachable = <T,>(kind: 'espnOffline' | 'sleeperOffline', produce: (t: number) => T): Promise<T> => {
    const t = clock.now();
    if (offline(kind, t)) return Promise.reject(new Error(`Simulation: ${kind === 'espnOffline' ? 'ESPN' : 'Sleeper'} offline`));
    return Promise.resolve(produce(t));
  };

  return {
    kind: 'sim',
    recording,
    clock,
    now: () => clock.now(),
    timeScale: () => {
      const state = clock.getState();
      return state.paused ? 0 : state.speed;
    },
    pollIntervals: { sleeperMs: SIM_POLL_INTERVAL_MS, espnMs: SIM_POLL_INTERVAL_MS },
    getMatchups: (leagueId, week) =>
      week === recording.displayWeek ? ifReachable('sleeperOffline', matchupsAt) : fallback.getMatchups(leagueId, week),
    getWeekStats: (season, week) =>
      week === recording.displayWeek ? ifReachable('sleeperOffline', weekStatsAt) : fallback.getWeekStats(season, week),
    getProjections: (season, week) =>
      week === recording.displayWeek ? Promise.resolve(recording.projections) : fallback.getProjections(season, week),
    getScoreboard: () => ifReachable('espnOffline', scoreboardAt),
    getSummary: (eventId) => ifReachable('espnOffline', (t) => summaryAt(eventId, t)),
    inject: (injection) => injections.push(injection),
    clearInjections: () => injections.splice(0, injections.length),
  };
}
