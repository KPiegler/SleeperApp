import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EspnScoreboard } from '../api/espn';
import { sleeper } from '../api/sleeper';
import { getPlayersFor } from '../api/playersCache';
import type { PlayerLite, SleeperMatchup, SleeperTransaction, WeekStats } from '../api/types';
import { useLeagueData } from '../context/LeagueDataContext';
import { computeFantasyPoints } from '../lib/scoring';
import { buildLiveGameIndex } from '../lib/liveGames';
import { espnTeamToSleeperTeam } from '../lib/nflTeamAliases';
import { applyPositionVarianceFloor, buildProjections, meanVariance, playerWeeklyPoints } from '../lib/winProbability';
import type { MeanVariance } from '../lib/winProbability';
import { createDetectorContext } from './events/context';
import { createEngineState, detectPlayEvents, detectSnapshotEvents } from './events/detectors';
import type { DetectorContext, EngineState } from './events/detectors';
import { processSummaryPlays } from './events/playProcessing';
import type { AlertMoment } from './events/moments';
import { MomentQueue, type MomentQueueOptions } from './events/queue';
import { detectStatTouchdowns } from './events/statTouchdowns';
import { buildSnapshot } from './events/snapshot';
import type { LiveSnapshot } from './events/snapshot';
import { computeLiveStandings } from './events/standings';
import type { LiveEvent } from './events/types';
import type { FeedWeek, LiveFeed } from './feed/types';
import { buildShowModel } from './model/buildShowModel';
import { computeSeasonContext } from './season/seasonContext';
import type { SeasonContext } from './season/seasonContext';
import { getParam, isEnabled, useFeatureSettings } from './settings/store';
import type { FeatureId } from './settings/registry';
import { buildPreview } from './sim/scenarios';
import { clearGameDay, loadGameDay, saveGameDay } from './state/gameDayStore';
import type { GameDayKey } from './state/gameDayStore';
import type { ShowModel } from './show/model';

const QUEUE_TICK_MS = 250;
const PERSIST_THROTTLE_MS = 3_000;
const BASE_QUEUE = { minGapMs: 1_200, maxWaitMs: 90_000 };
const PLAIN_MAX_WAITING = 12;

/** Warteschlangen-Einstellungen aus dem Feature „Smarte Alerts“; Fenster kurz bei Echtzeit-Daten, sonst lang. */
function queueOptions(realtime: boolean): MomentQueueOptions {
  const smart = isEnabled('smartAlerts');
  return {
    ...BASE_QUEUE,
    smart,
    maxChips: smart ? getParam<number>('smartAlerts', 'maxChips') : 0,
    maxWaiting: smart ? getParam<number>('smartAlerts', 'maxWaiting') : PLAIN_MAX_WAITING,
    windowMs: getParam<number>('smartAlerts', realtime ? 'windowLiveSec' : 'windowFallbackSec') * 1000,
  };
}

export interface LiveShowController {
  model: ShowModel | null;
  loading: boolean;
  error: string | null;
  /** Laufende Einblendung (ein Moment: Schlagzeile + Zusatzinfos), neue Revision bei jeder Anreicherung. */
  activeInsert: AlertMoment | null;
  /** Einblendung ist abgelaufen: nächster Moment schließt direkt an (smarte Alerts) oder es folgt die Pause. */
  finishInsert(): void;
  /** Vorschau eines Features; liefert eine Phasen-Anfrage (Intro/Recap) zurück, falls nötig. */
  preview(scenarioId: string): 'intro' | 'recap' | null;
  /** Spieltag-Gedächtnis löschen (z.B. Simulation neu starten oder zurückspulen). */
  reset(): void;
  /** Alle bisher erkannten Ereignisse (neueste zuerst), z.B. für den Alert-Report. */
  history: LiveEvent[];
  /** Spieler-Metadaten inkl. nachgeladener (z.B. Spieler vergangener Wochen in der Simulation). */
  players: Record<string, PlayerLite>;
}

const settingsAdapter = {
  isEnabled: (id: FeatureId) => isEnabled(id),
  getParam: <T,>(id: FeatureId, key: string) => getParam(id, key) as unknown as T,
};

/**
 * Herz der Live-Show: pollt die Datenquelle (live oder Simulation), erkennt Ereignisse, verwaltet
 * die Insert-Warteschlange, merkt sich den Spieltag über Reloads hinweg und baut das ShowModel.
 */
export function useLiveShow(feed: LiveFeed, feedWeek: FeedWeek | null): LiveShowController {
  const { league, teams, players: rosterPlayers, usersById } = useLeagueData();
  useFeatureSettings();

  const [matchups, setMatchups] = useState<SleeperMatchup[]>([]);
  const [weekStats, setWeekStats] = useState<WeekStats>({});
  const [scoreboard, setScoreboard] = useState<EspnScoreboard | null>(null);
  const [extraPlayers, setExtraPlayers] = useState<Record<string, PlayerLite>>({});
  const [projections, setProjections] = useState<Map<string, MeanVariance>>(new Map());
  const [seasonContext, setSeasonContext] = useState<SeasonContext | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeInsert, setActiveInsert] = useState<AlertMoment | null>(null);
  const [history, setHistory] = useState<LiveEvent[]>([]);
  const [lastSleeperOk, setLastSleeperOk] = useState<number | null>(null);
  const [lastEspnOk, setLastEspnOk] = useState<number | null>(null);
  const [forcedStaleUntil, setForcedStaleUntil] = useState(0);
  const [clockTick, setClockTick] = useState(0);
  const [snapshotPair, setSnapshotPair] = useState<{ current: LiveSnapshot | null; previous: LiveSnapshot | null }>({ current: null, previous: null });

  const players = useMemo(() => ({ ...extraPlayers, ...rosterPlayers }), [extraPlayers, rosterPlayers]);
  const mountedAt = useRef(Date.now());
  const queueRef = useRef(new MomentQueue(queueOptions(false)));
  const previousStatsRef = useRef<WeekStats | null>(null);
  const engineRef = useRef<EngineState>(createEngineState());
  const seenPlaysRef = useRef(new Set<string>());
  const baselinedRef = useRef(new Set<string>());
  const settledRef = useRef(new Set<string>());
  const inFlightRef = useRef(new Set<string>());
  const lastPersistRef = useRef(0);
  const currentSnapshotRef = useRef<LiveSnapshot | null>(null);
  /** Feed-Zeit, ab der Plays als live erlebt gelten - vorher Geschehenes löst keine Alerts aus. */
  const sessionStartRef = useRef(feed.now());

  const gameDayKey: GameDayKey | null = useMemo(
    () => (league && feedWeek ? { source: feed.kind, leagueId: league.league_id, season: feedWeek.season, week: feedWeek.week } : null),
    [feed.kind, league, feedWeek],
  );

  // Spieltag-Gedächtnis nach Reload wiederherstellen, damit nichts doppelt eingeblendet wird.
  useEffect(() => {
    queueRef.current.reset();
    engineRef.current = createEngineState();
    seenPlaysRef.current = new Set();
    baselinedRef.current = new Set();
    settledRef.current = new Set();
    currentSnapshotRef.current = null;
    previousStatsRef.current = null;
    sessionStartRef.current = feed.now();
    setSnapshotPair({ current: null, previous: null });
    if (!gameDayKey) return;
    const restored = loadGameDay(gameDayKey);
    if (restored) {
      engineRef.current = restored.engine;
      seenPlaysRef.current = restored.seenPlayIds;
      baselinedRef.current = restored.baselinedEvents;
      queueRef.current.restoreHistory(restored.history);
    }
    setHistory(queueRef.current.history());
    // feed.now() nur als Startzeitpunkt beim Wechsel des Spieltags.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameDayKey]);

  const persist = useCallback(
    (force = false) => {
      if (!gameDayKey) return;
      const now = Date.now();
      if (!force && now - lastPersistRef.current < PERSIST_THROTTLE_MS) return;
      lastPersistRef.current = now;
      saveGameDay(gameDayKey, {
        engine: engineRef.current,
        seenPlayIds: seenPlaysRef.current,
        baselinedEvents: baselinedRef.current,
        history: queueRef.current.history(),
      });
    },
    [gameDayKey],
  );

  // Einmalig je Spieltag: Saison-Kontext, Projektionen und Streuung, fehlende Spieler-Metadaten.
  useEffect(() => {
    if (!league || !feedWeek) return;
    let cancelled = false;
    const { season, week } = feedWeek;
    const earlierWeeks = Array.from({ length: Math.max(0, week - 1) }, (_, i) => i + 1);

    Promise.all([
      Promise.all(earlierWeeks.map((w) => feed.getMatchups(league.league_id, w).then((m) => [w, m] as const))),
      Promise.all(
        Array.from({ length: week }, (_, i) => i + 1).map((w) =>
          sleeper
            .getTransactions(league.league_id, w)
            .then((list) => list.map((t): SleeperTransaction & { week: number } => ({ ...t, week: w })))
            .catch(() => []),
        ),
      ),
      Promise.all(earlierWeeks.map((w) => feed.getWeekStats(season, w))),
      feed.getProjections(season, week).catch(() => []),
      feed.getMatchups(league.league_id, week),
    ])
      .then(async ([matchupWeeks, transactionWeeks, statsWeeks, projectionList, currentMatchups]) => {
        const neededIds = new Set<string>();
        for (const m of currentMatchups) for (const id of m.players ?? []) neededIds.add(id);
        const missing = [...neededIds].filter((id) => !rosterPlayers[id]);
        const fetched: Record<string, PlayerLite> = missing.length ? await getPlayersFor([...neededIds]).catch(() => ({})) : {};
        if (cancelled) return;
        setExtraPlayers(fetched);
        const allPlayers = { ...fetched, ...rosterPlayers };

        setSeasonContext(
          computeSeasonContext({
            displayWeek: week,
            playoffWeekStart: league.settings.playoff_week_start ?? 15,
            rosterIds: teams.map((t) => t.rosterId),
            matchupsByWeek: new Map(matchupWeeks),
            transactions: transactionWeeks.flat(),
          }),
        );

        const seasonStats = new Map<string, MeanVariance>();
        const positions = new Map<string, string | null | undefined>();
        for (const id of neededIds) {
          seasonStats.set(id, meanVariance(playerWeeklyPoints(id, statsWeeks, league.scoring_settings)));
          positions.set(id, allPlayers[id]?.position);
        }
        const projectedPoints = new Map<string, number>();
        for (const p of projectionList) projectedPoints.set(p.player_id, computeFantasyPoints(p.stats ?? undefined, league.scoring_settings));
        setProjections(buildProjections(applyPositionVarianceFloor(seasonStats, positions), projectedPoints, 'sleeper_projection'));
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Saisondaten konnten nicht geladen werden.');
      });
    return () => {
      cancelled = true;
    };
  }, [feed, league, feedWeek, teams, rosterPlayers]);

  // Refs mit dem jeweils neuesten Stand, damit die Poll-Intervalle nicht bei jedem Update neu starten.
  const latest = useRef({ matchups, players, projections, seasonContext, league });
  latest.current = { matchups, players, projections, seasonContext, league };

  const buildContext = useCallback((): DetectorContext | null => {
    const { matchups: currentMatchups, players: allPlayers, seasonContext: context, league: currentLeague } = latest.current;
    if (!currentLeague) return null;
    return createDetectorContext({
      matchups: currentMatchups,
      players: allPlayers,
      teams,
      seasonContext: context,
      playoffTeams: currentLeague.settings.playoff_teams ?? 6,
      settings: settingsAdapter,
      now: () => feed.now(),
    });
  }, [feed, teams]);

  const enqueue = useCallback(
    (events: LiveEvent[]) => {
      if (events.length === 0) return;
      queueRef.current.enqueue(events, Date.now());
      setHistory(queueRef.current.history());
      persist();
    },
    [persist],
  );

  // Sleeper: Matchups + Wochen-Stats.
  useEffect(() => {
    if (!league || !feedWeek) return;
    let cancelled = false;
    const tick = () => {
      if (document.hidden && feed.kind === 'live') return;
      Promise.all([feed.getMatchups(league.league_id, feedWeek.week), feed.getWeekStats(feedWeek.season, feedWeek.week)])
        .then(([matchupData, statsData]) => {
          if (cancelled) return;
          // Socket-Touchdowns: TD-Zähler eines Starters steigt → Moment öffnet sofort (ESPN reicht später an).
          const context = buildContext();
          const starters = new Set(matchupData.flatMap((matchup) => matchup.starters ?? []).filter((id) => id && id !== '0'));
          if (context) enqueue(detectStatTouchdowns(previousStatsRef.current, statsData, starters, league.scoring_settings, context, engineRef.current));
          previousStatsRef.current = statsData;
          setMatchups(matchupData);
          setWeekStats(statsData);
          setLastSleeperOk(Date.now());
          setError(null);
        })
        .catch(() => {
          // Fehlschlag: alte Daten bleiben stehen, Status-Badge warnt, nächster Versuch folgt.
        });
    };
    tick();
    const id = setInterval(tick, feed.pollIntervals.sleeperMs);
    const unsubscribe = feed.subscribe?.((change) => {
      if (change === 'stats') tick();
    });
    const onOnline = () => tick();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onOnline);
    return () => {
      cancelled = true;
      clearInterval(id);
      unsubscribe?.();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onOnline);
    };
  }, [feed, league, feedWeek, buildContext, enqueue]);

  // ESPN: Scoreboard + Play-by-Play der laufenden Spiele mit Liga-Startern.
  useEffect(() => {
    if (!league || !feedWeek) return;
    let cancelled = false;
    const params = { week: feedWeek.week, year: feedWeek.season, seasontype: feedWeek.seasonType === 'post' ? (3 as const) : (2 as const) };

    const fetchPlays = (board: EspnScoreboard) => {
      const { matchups: currentMatchups, players: allPlayers } = latest.current;
      const startingIds = new Set<string>();
      for (const m of currentMatchups) for (const id of m.starters ?? []) if (id && id !== '0') startingIds.add(id);
      const startingTeams = new Set([...startingIds].map((id) => allPlayers[id]?.team).filter(Boolean));

      for (const event of board.events) {
        const eventTeams = (event.competitions?.[0]?.competitors ?? []).map((c) => espnTeamToSleeperTeam(c.team.abbreviation));
        if (!eventTeams.some((t) => startingTeams.has(t))) continue;
        const state = event.status.type.state;
        if (state === 'pre' || (state === 'post' && settledRef.current.has(event.id))) continue;
        if (inFlightRef.current.has(event.id)) continue;
        inFlightRef.current.add(event.id);

        const candidates = [...startingIds]
          .filter((id) => eventTeams.includes(allPlayers[id]?.team ?? ''))
          .map((id) => ({ id, firstName: allPlayers[id]?.first_name ?? '', lastName: allPlayers[id]?.last_name ?? '' }));

        feed
          .getSummary(event.id)
          .then((summary) => {
            if (cancelled || !latest.current.league) return;
            if (state === 'post') settledRef.current.add(event.id);
            const plays = processSummaryPlays({
              eventId: event.id,
              summary,
              seen: seenPlaysRef.current,
              baselined: baselinedRef.current,
              candidates,
              scoring: latest.current.league.scoring_settings,
              now: feed.now(),
              sessionStart: sessionStartRef.current,
              pollSpanMs: feed.pollIntervals.espnMs * feed.timeScale(),
            });
            const context = buildContext();
            if (context) enqueue(detectPlayEvents(plays, startingIds, context, engineRef.current));
            persist();
          })
          .catch(() => {
            // Inoffizielle ESPN-API - ein Fehlschlag pausiert nur bis zum nächsten Tick.
          })
          .finally(() => inFlightRef.current.delete(event.id));
      }
    };

    const tick = () => {
      if (document.hidden && feed.kind === 'live') return;
      feed
        .getScoreboard(params)
        .then((board) => {
          if (cancelled) return;
          setScoreboard(board);
          setLastEspnOk(Date.now());
          fetchPlays(board);
        })
        .catch(() => {
          // Status-Badge zeigt veraltete Daten an.
        });
    };
    tick();
    const id = setInterval(tick, feed.pollIntervals.espnMs);
    const unsubscribe = feed.subscribe?.((change) => {
      if (change === 'plays') tick();
    });
    window.addEventListener('online', tick);
    return () => {
      cancelled = true;
      clearInterval(id);
      unsubscribe?.();
      window.removeEventListener('online', tick);
    };
  }, [feed, league, feedWeek, buildContext, enqueue, persist]);

  // Snapshot je Datenupdate → Fantasy-Ereignisse (alt vs. neu).
  const liveIndex = useMemo(() => (scoreboard ? buildLiveGameIndex(scoreboard) : new Map()), [scoreboard]);
  useEffect(() => {
    if (matchups.length === 0 || !seasonContext) return;
    const next = buildSnapshot({ at: feed.now(), matchups, players, liveIndex, scoreboardAvailable: scoreboard !== null, projections });
    const previous = currentSnapshotRef.current;
    currentSnapshotRef.current = next;
    const context = buildContext();
    if (context) enqueue(detectSnapshotEvents(previous, next, context, engineRef.current));
    setSnapshotPair({ previous, current: next });
  }, [matchups, players, liveIndex, scoreboard, projections, seasonContext, feed, buildContext, enqueue]);

  // Warteschlange abarbeiten + Uhr für Status/Stale-Badge.
  useEffect(() => {
    const id = setInterval(() => {
      const queue = queueRef.current;
      queue.configure(queueOptions(feed.realtime?.() ?? false));
      const active = queue.getActive();
      if (!active) {
        const next = queue.next(Date.now());
        if (next) setActiveInsert(next);
      } else {
        // Anreicherung des laufenden Moments (Chip, Upgrade, Spielzug-Text) sofort zeigen.
        setActiveInsert((shown) => (shown?.id === active.id && shown.revision === active.revision ? shown : active));
      }
      setClockTick((t) => (t + 1) % 1_000_000);
    }, QUEUE_TICK_MS);
    return () => clearInterval(id);
  }, [feed]);

  const finishInsert = useCallback(() => {
    const queue = queueRef.current;
    const now = Date.now();
    queue.finishActive(now);
    // Smarte Alerts: direkter Übergang zum nächsten Moment statt Ausblenden → Pause → Einblenden.
    setActiveInsert(isEnabled('smartAlerts') ? queue.next(now, { handoff: true }) : null);
  }, []);

  const preview = useCallback(
    (scenarioId: string): 'intro' | 'recap' | null => {
      const context = buildContext();
      if (!context) return null;
      const action = buildPreview(scenarioId, snapshotPair.current, context, Date.now());
      if (!action) return null;
      if (action.kind === 'phase') return action.phase;
      if (action.kind === 'stale') {
        setForcedStaleUntil(Date.now() + action.seconds * 1000);
        return null;
      }
      queueRef.current.enqueue(action.events, Date.now());
      return null;
    },
    [buildContext, snapshotPair],
  );

  const reset = useCallback(() => {
    if (gameDayKey) clearGameDay(gameDayKey);
    queueRef.current.reset();
    engineRef.current = createEngineState();
    seenPlaysRef.current = new Set();
    baselinedRef.current = new Set();
    settledRef.current = new Set();
    setActiveInsert(null);
    setHistory([]);
    currentSnapshotRef.current = null;
    previousStatsRef.current = null;
    sessionStartRef.current = feed.now();
    setSnapshotPair({ current: null, previous: null });
  }, [gameDayKey, feed]);

  useEffect(() => {
    const onUnload = () => persist(true);
    window.addEventListener('pagehide', onUnload);
    return () => window.removeEventListener('pagehide', onUnload);
  }, [persist]);

  const model = useMemo(() => {
    if (!league || !feedWeek || !seasonContext || !snapshotPair.current) return null;
    const now = Date.now();
    const staleAfterMs = (isEnabled('staleBadge') ? getParam<number>('staleBadge', 'afterSec') : Infinity) * 1000;
    const oldest = Math.min(lastSleeperOk ?? mountedAt.current, lastEspnOk ?? mountedAt.current);
    return buildShowModel({
      league,
      week: feedWeek.week,
      teams,
      usersById,
      players,
      snapshot: snapshotPair.current,
      previousSnapshot: snapshotPair.previous,
      scoreboard,
      weekStats,
      projections,
      baseStandings: seasonContext.baseStandings,
      liveStandings: computeLiveStandings(seasonContext.baseStandings, snapshotPair.current),
      recentEvents: history,
      status: {
        source: feed.kind,
        lastUpdated: lastSleeperOk,
        stale: now < forcedStaleUntil || now - oldest > staleAfterMs,
        now: feed.now(),
      },
      showLeverage: isEnabled('leverageSpotlight'),
    });
    // clockTick hält Status/Uhr aktuell, ohne dass sich Daten ändern müssen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league, feedWeek, seasonContext, snapshotPair, teams, usersById, players, scoreboard, weekStats, projections, history, lastSleeperOk, lastEspnOk, forcedStaleUntil, feed, Math.floor(clockTick / 4)]);

  return {
    model,
    loading: !model && !error,
    error,
    activeInsert,
    finishInsert,
    preview,
    reset,
    history,
    players,
  };
}
