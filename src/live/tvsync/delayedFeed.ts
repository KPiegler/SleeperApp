import type { EspnScoreboard, EspnSummary } from '../../api/espn';
import type { SleeperMatchup, WeekStats } from '../../api/types';
import type { FeedChange, LiveFeed, ScoreboardParams } from '../feed/types';
import type { BufferPersistence, SerializedBuffer } from './bufferStore';
import { PlayLog } from './playLog';
import { KeyedTimeline, SnapshotTimeline } from './timeline';
import type { TvClock } from './tvClock';

const TICK_MS = 500;
const PERSIST_EVERY_MS = 10_000;

export interface DelayedFeedStatus {
  /** Die Show wartet auf Daten, die der TV noch nicht gezeigt hat (Kaltstart ohne Puffer). */
  waiting: boolean;
  /** Bis der erste gepufferte Stand im TV fällig ist (nur beim Warten bekannt). */
  waitingRemainingMs: number | null;
}

export interface DelayedFeed extends LiveFeed {
  kind: 'live';
  clock: TvClock;
  status(): DelayedFeedStatus;
  onStatus(listener: () => void): () => void;
  /** Neuester, NICHT verzögerter Scoreboard-Stand - nur für die Spielauswahl der Messung (ohne Punkte zeigen). */
  latestScoreboard(): EspnScoreboard | undefined;
  /** Neuestes, NICHT verzögertes Play-by-Play - nur für die Messung (Snap-Zuordnung). */
  latestSummary(eventId: string): EspnSummary | null;
  /** Spiel fürs Messen mitschneiden, auch ohne Liga-Starter darin. */
  trackGame(eventId: string): Promise<void>;
  close(): void;
}

interface Waiter {
  check(): boolean;
  reject(error: Error): void;
}

const scoreboardKey = (params: ScoreboardParams) => `${params.week}:${params.year}:${params.seasontype}`;

/**
 * Hält die gesamte Live-Datenquelle um die TV-Verzögerung zurück: ein Mitschnitt fragt die echte
 * Quelle im Hintergrund ab und puffert jede Antwort; Show, Regie, Alerts und Ton lesen nur den Stand
 * zur TV-Zeit (`clock.now()`). Nur die laufende Woche wird verzögert, Vorwochen/Projektionen nicht.
 */
export function createDelayedFeed(options: {
  base: LiveFeed;
  clock: TvClock;
  liveWeek: { season: string; week: number };
  /** Spieltag des Puffers (Liga, Saison, Woche) - ein anderer Spieltag verwirft den gespeicherten. */
  scope: string;
  revealAfterSnapMs: () => number;
  persistence?: BufferPersistence;
  realNow?: () => number;
}): DelayedFeed {
  const { base, clock, liveWeek, scope, revealAfterSnapMs, persistence } = options;
  const realNow = options.realNow ?? Date.now;

  const scoreboards = new Map<string, SnapshotTimeline<EspnScoreboard>>();
  const matchups = new Map<string, SnapshotTimeline<SleeperMatchup[]>>();
  const weekStats = new Map<string, KeyedTimeline<Record<string, number>>>();
  const playLogs = new Map<string, PlayLog>();

  /** Was der Mitschnitt regelmäßig abfragt (gelernt aus den Anfragen der Show). */
  const trackedScoreboards = new Map<string, ScoreboardParams>();
  const trackedMatchups = new Map<string, { leagueId: string; week: number }>();
  const trackedStats = new Map<string, { season: string; week: number }>();
  const trackedGames = new Set<string>();
  const finishedGames = new Set<string>();
  const finalFetched = new Set<string>();
  const inFlight = new Map<string, Promise<void>>();

  const listeners = new Set<(change: FeedChange) => void>();
  const statusListeners = new Set<() => void>();
  const waiters = new Set<Waiter>();
  let closed = false;
  let dirty = false;
  let lastPersist = realNow();
  let lastStatsSignature = '';
  let lastPlaysSignature = '';
  let lastStatusSignature = '';

  const ready: Promise<void> = (persistence?.load(scope, realNow()) ?? Promise.resolve(null))
    .then((stored) => {
      if (stored) restore(stored);
    })
    .catch(() => {
      // Kein Puffer lesbar: Kaltstart, die Show wartet einmal die Verzögerung ab.
    });

  function restore(stored: SerializedBuffer) {
    for (const [key, entries] of Object.entries(stored.scoreboards)) scoreboards.set(key, SnapshotTimeline.restore(entries));
    for (const [key, entries] of Object.entries(stored.matchups)) matchups.set(key, SnapshotTimeline.restore(entries));
    for (const [key, serialized] of Object.entries(stored.weekStats)) weekStats.set(key, KeyedTimeline.restore(serialized));
  }

  const getOrCreate = <K, V>(map: Map<K, V>, key: K, create: () => V): V => {
    let value = map.get(key);
    if (!value) map.set(key, (value = create()));
    return value;
  };

  /** Eine Abfrage je Schlüssel gleichzeitig; Fehler bleiben still, der nächste Durchlauf versucht es neu. */
  const once = (key: string, load: () => Promise<void>): Promise<void> => {
    const running = inFlight.get(key);
    if (running) return running;
    const promise = load().finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };

  const afterRecord = (changed: boolean) => {
    if (changed) dirty = true;
    tick();
  };

  const recordScoreboard = (key: string, params: ScoreboardParams) =>
    once(`scoreboard:${key}`, async () => {
      const board = await base.getScoreboard(params);
      afterRecord(getOrCreate(scoreboards, key, () => new SnapshotTimeline()).record(realNow(), board));
    });

  const recordMatchups = (key: string, leagueId: string, week: number) =>
    once(`matchups:${key}`, async () => {
      const value = await base.getMatchups(leagueId, week);
      afterRecord(getOrCreate(matchups, key, () => new SnapshotTimeline()).record(realNow(), value));
    });

  const recordStats = (key: string, season: string, week: number) =>
    once(`stats:${key}`, async () => {
      const value = await base.getWeekStats(season, week);
      afterRecord(getOrCreate(weekStats, key, () => new KeyedTimeline()).record(realNow(), value));
    });

  const recordSummary = (eventId: string) =>
    once(`summary:${eventId}`, async () => {
      const summary = await base.getSummary(eventId);
      getOrCreate(playLogs, eventId, () => new PlayLog(revealAfterSnapMs)).record(summary, realNow());
      tick();
    });

  const quietly = (promise: Promise<void>) => {
    promise.catch(() => {
      // Inoffizielle APIs: ein Fehlschlag wartet auf den nächsten Durchlauf.
    });
  };

  const refreshSleeper = () => {
    for (const [key, args] of trackedMatchups) quietly(recordMatchups(key, args.leagueId, args.week));
    for (const [key, args] of trackedStats) quietly(recordStats(key, args.season, args.week));
  };

  const refreshEspn = () => {
    for (const [key, params] of trackedScoreboards) {
      quietly(
        recordScoreboard(key, params).then(() => {
          const board = scoreboards.get(key)?.latest();
          for (const event of board?.events ?? []) if (event.status.type.state === 'post') finishedGames.add(event.id);
        }),
      );
    }
    for (const eventId of trackedGames) {
      // Fertige Spiele ein letztes Mal abholen (Schluss-Plays), danach ruhen lassen.
      if (finalFetched.has(eventId)) continue;
      if (finishedGames.has(eventId)) finalFetched.add(eventId);
      quietly(recordSummary(eventId));
    }
  };

  /** Löst wartende Anfragen auf, sobald der TV den ersten gepufferten Stand erreicht. */
  const waitFor = <T>(read: () => T | undefined): Promise<T> => {
    const immediate = read();
    if (immediate !== undefined) return Promise.resolve(immediate);
    return new Promise<T>((resolve, reject) => {
      const waiter: Waiter = {
        check: () => {
          const value = read();
          if (value === undefined) return false;
          resolve(value);
          return true;
        },
        reject,
      };
      waiters.add(waiter);
      emitStatus();
    });
  };

  const status = (): DelayedFeedStatus => {
    if (waiters.size === 0) return { waiting: false, waitingRemainingMs: null };
    const now = clock.now();
    const pending = [...scoreboards.values(), ...matchups.values(), ...weekStats.values()]
      .filter((timeline) => timeline.at(now) === undefined)
      .map((timeline) => timeline.earliest())
      .filter((earliest): earliest is number => earliest !== null);
    return { waiting: true, waitingRemainingMs: pending.length > 0 ? Math.max(0, Math.min(...pending) - now) : null };
  };

  function emitStatus() {
    const current = status();
    const signature = `${current.waiting}:${current.waitingRemainingMs === null ? '' : Math.ceil(current.waitingRemainingMs / 1000)}`;
    if (signature === lastStatusSignature) return;
    lastStatusSignature = signature;
    statusListeners.forEach((listener) => listener());
  }

  const persist = (force = false) => {
    if (!persistence || (!dirty && !force)) return;
    if (!force && realNow() - lastPersist < PERSIST_EVERY_MS) return;
    dirty = false;
    lastPersist = realNow();
    const buffer: SerializedBuffer = { scoreboards: {}, matchups: {}, weekStats: {} };
    for (const [key, timeline] of scoreboards) buffer.scoreboards[key] = timeline.serialize();
    for (const [key, timeline] of matchups) buffer.matchups[key] = timeline.serialize();
    for (const [key, timeline] of weekStats) {
      const serialized = timeline.serialize();
      if (serialized) buffer.weekStats[key] = serialized;
    }
    persistence.save(scope, buffer, lastPersist).catch(() => {
      dirty = true;
    });
  };

  /** Herzschlag: Neues zur TV-Zeit melden, Wartende bedienen, Altes verwerfen, Puffer sichern. */
  function tick() {
    if (closed) return;
    const now = clock.now();
    for (const waiter of [...waiters]) if (waiter.check()) waiters.delete(waiter);

    const statsSignature = [...[...matchups].map(([key, t]) => `${key}=${t.versionAt(now)}`), ...[...weekStats].map(([key, t]) => `${key}=${t.versionAt(now)}`)].join('|');
    const playsSignature = [...[...scoreboards].map(([key, t]) => `${key}=${t.versionAt(now)}`), ...[...playLogs].map(([key, log]) => `${key}=${log.versionAt(now)}`)].join('|');
    const statsChanged = statsSignature !== lastStatsSignature;
    const playsChanged = playsSignature !== lastPlaysSignature;
    lastStatsSignature = statsSignature;
    lastPlaysSignature = playsSignature;
    if (statsChanged) listeners.forEach((listener) => listener('stats'));
    if (playsChanged) listeners.forEach((listener) => listener('plays'));

    for (const timeline of [...scoreboards.values(), ...matchups.values(), ...weekStats.values()]) timeline.prune(now);
    emitStatus();
    persist();
  }

  const isLiveWeek = (season: string, week: number) => season === liveWeek.season && week === liveWeek.week;

  const timers = [
    setInterval(tick, TICK_MS),
    setInterval(refreshSleeper, base.pollIntervals.sleeperMs),
    setInterval(refreshEspn, base.pollIntervals.espnMs),
  ];
  const unsubscribeBase = base.subscribe?.((change) => {
    if (change === 'stats') refreshSleeper();
    else refreshEspn();
  });
  const unsubscribeClock = clock.subscribe(() => tick());
  const flush = () => persist(true);
  globalThis.addEventListener?.('pagehide', flush);

  const feed: DelayedFeed = {
    kind: 'live',
    clock,
    now: () => clock.now(),
    timeScale: () => (clock.getState().paused ? 0 : 1),
    pollIntervals: base.pollIntervals,

    async getMatchups(leagueId, week) {
      if (week !== liveWeek.week) return base.getMatchups(leagueId, week);
      await ready;
      const key = `${leagueId}:${week}`;
      if (!trackedMatchups.has(key)) {
        trackedMatchups.set(key, { leagueId, week });
        quietly(recordMatchups(key, leagueId, week));
      }
      return waitFor(() => matchups.get(key)?.at(clock.now()));
    },

    async getWeekStats(season, week): Promise<WeekStats> {
      if (!isLiveWeek(season, week)) return base.getWeekStats(season, week);
      await ready;
      const key = `${season}:${week}`;
      if (!trackedStats.has(key)) {
        trackedStats.set(key, { season, week });
        quietly(recordStats(key, season, week));
      }
      return waitFor(() => weekStats.get(key)?.at(clock.now()));
    },

    getProjections: (season, week) => base.getProjections(season, week),

    async getScoreboard(params) {
      if (!isLiveWeek(params.year, params.week)) return base.getScoreboard(params);
      await ready;
      const key = scoreboardKey(params);
      if (!trackedScoreboards.has(key)) {
        trackedScoreboards.set(key, params);
        quietly(recordScoreboard(key, params));
      }
      return waitFor(() => scoreboards.get(key)?.at(clock.now()));
    },

    async getSummary(eventId) {
      await feed.trackGame(eventId);
      const value = playLogs.get(eventId)?.at(clock.now());
      if (!value) throw new Error('Play-by-Play noch nicht verfügbar.');
      return value;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    status,
    onStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },

    latestScoreboard() {
      const key = trackedScoreboards.keys().next().value;
      return key === undefined ? undefined : scoreboards.get(key)?.latest();
    },

    latestSummary: (eventId) => playLogs.get(eventId)?.latest() ?? null,

    async trackGame(eventId) {
      await ready;
      trackedGames.add(eventId);
      if (!playLogs.get(eventId)?.hasData()) await recordSummary(eventId);
    },

    close() {
      if (closed) return;
      persist(true);
      closed = true;
      timers.forEach((timer) => clearInterval(timer));
      unsubscribeBase?.();
      unsubscribeClock();
      globalThis.removeEventListener?.('pagehide', flush);
      const error = new Error('TV-Sync beendet.');
      waiters.forEach((waiter) => waiter.reject(error));
      waiters.clear();
      listeners.clear();
      statusListeners.clear();
    },
  };
  return feed;
}
