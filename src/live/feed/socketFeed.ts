import type { SleeperLiveSocket, SleeperLiveStat, SleeperSocketStatus } from '../../api/sleeperSocket';
import type { WeekStats } from '../../api/types';
import { computeFantasyPoints } from '../../lib/scoring';
import { roundPoints, withPlayerPoints } from './matchupPoints';
import type { FeedChange, LiveFeed, StatOrigin } from './types';

/** Längste CDN-Cache-Zeit der Sleeper-REST-Stats (s-maxage=600): danach ist REST mindestens so aktuell wie ein alter Push. */
const OVERLAY_TTL_MS = 10 * 60 * 1000;
/** Pushes kommen im Spiel sekündlich - wie sleeper.com gebündelt weiterreichen. */
const STATS_FLUSH_MS = 1_000;
/** ESPN-Play-by-play höchstens so oft zusätzlich zum Intervall abfragen. */
const PLAYS_FLUSH_MS = 5_000;
/**
 * Ein Stat-Push gehört nur dann zu einem Spielzug, wenn dieser höchstens so lange zurückliegt (DEN@PIT 27.11.:
 * 310 von 333 Punkteänderungen kamen binnen 90 s). Später = Korrektur oder Pause, oder Spielzüge fehlen.
 */
const STAT_AFTER_PLAY_MAX_MS = 90_000;

export interface SocketFeed extends LiveFeed {
  kind: 'live';
  connection(): SleeperSocketStatus;
  onConnection(listener: () => void): () => void;
  close(): void;
}

interface OverlayEntry {
  stat: SleeperLiveStat;
  receivedAt: number;
  /** Siehe `StatOrigin.playStartedAt`; beim Eingang bestimmt, spätere Spielzüge ändern daran nichts. */
  playStartedAt: number | null;
}

interface CachedRequest<T> {
  at: number;
  promise: Promise<T>;
}

/**
 * Live-Datenquelle mit Sleeper-Socket: REST bleibt die Grundlage (Startzustand, Abgleich, Fallback),
 * Socket-Stats überlagern sie in Echtzeit. Fällt der Socket aus, liefert der Feed wieder reine REST-Daten.
 */
export function createSocketFeed(options: {
  base: LiveFeed;
  socket: SleeperLiveSocket;
  season: string;
  scoring: Record<string, number>;
  now?: () => number;
}): SocketFeed {
  const { base, socket, season, scoring } = options;
  const now = options.now ?? Date.now;
  const restCacheMs = base.pollIntervals.sleeperMs;
  /** Woche → Spieler → neuester Push. */
  const overlay = new Map<number, Map<string, OverlayEntry>>();
  /** Spiel → Spielzug → Startzeit (Genius-Kanal). */
  const playStarts = new Map<string, Map<string, number>>();
  const listeners = new Set<(change: FeedChange) => void>();
  const pending = new Map<FeedChange, ReturnType<typeof setTimeout>>();
  const restCache = new Map<string, CachedRequest<unknown>>();
  let wasLive = socket.status() === 'live';

  const notify = (change: FeedChange) => {
    if (pending.has(change)) return;
    const delay = change === 'stats' ? STATS_FLUSH_MS : PLAYS_FLUSH_MS;
    pending.set(
      change,
      setTimeout(() => {
        pending.delete(change);
        listeners.forEach((listener) => listener(change));
      }, delay),
    );
  };

  const unsubscribeStat = socket.onStat((stat) => {
    if (stat.season !== season || stat.seasonType !== 'regular') return;
    let week = overlay.get(stat.week);
    if (!week) overlay.set(stat.week, (week = new Map()));
    const existing = week.get(stat.playerId);
    if (existing && existing.stat.lastModified > stat.lastModified) return;
    const receivedAt = now();
    week.set(stat.playerId, { stat, receivedAt, playStartedAt: latestPlayStart(stat.gameId, receivedAt) });
    notify('stats');
  });
  const unsubscribePlay = socket.onPlay((play) => {
    let game = playStarts.get(play.gameId);
    if (!game) playStarts.set(play.gameId, (game = new Map()));
    game.set(play.playId, play.startedAt);
    const cutoff = now() - STAT_AFTER_PLAY_MAX_MS;
    for (const [playId, startedAt] of game) if (startedAt < cutoff) game.delete(playId);
  });
  const unsubscribeActivity = socket.onActivity(() => notify('plays'));
  const unsubscribeStatus = socket.onStatus(() => {
    const live = socket.status() === 'live';
    // Nach einer Lücke könnten Pushes und Spielzüge fehlen: bis neue kommen, gilt wieder REST.
    if (live && !wasLive) {
      overlay.clear();
      playStarts.clear();
    }
    wasLive = live;
  });

  /** Start des letzten Spielzugs dieses Spiels, der zur Zeit `at` schon lief und frisch genug ist. */
  function latestPlayStart(gameId: string | null, at: number): number | null {
    let latest: number | null = null;
    for (const startedAt of (gameId === null ? undefined : playStarts.get(gameId))?.values() ?? []) {
      if (startedAt <= at && at - startedAt <= STAT_AFTER_PLAY_MAX_MS && (latest === null || startedAt > latest)) latest = startedAt;
    }
    return latest;
  }

  const freshEntries = (week: number): Map<string, OverlayEntry> => {
    const fresh = new Map<string, OverlayEntry>();
    const entries = overlay.get(week);
    if (!entries) return fresh;
    const cutoff = now() - OVERLAY_TTL_MS;
    for (const [playerId, entry] of entries) {
      if (entry.receivedAt >= cutoff) fresh.set(playerId, entry);
      else entries.delete(playerId);
    }
    return fresh;
  };
  const freshOverlay = (week: number): Map<string, SleeperLiveStat> =>
    new Map([...freshEntries(week)].map(([playerId, entry]) => [playerId, entry.stat]));

  /** Push-getriggerte Abfragen nutzen die letzte REST-Antwort, statt Sleeper sekündlich anzufragen. */
  const cachedRest = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const cached = restCache.get(key) as CachedRequest<T> | undefined;
    if (cached && now() - cached.at < restCacheMs) return cached.promise;
    const promise = load();
    restCache.set(key, { at: now(), promise });
    promise.catch(() => {
      if (restCache.get(key)?.promise === promise) restCache.delete(key);
    });
    return promise;
  };

  const livePoints = (live: Map<string, SleeperLiveStat>): Map<string, number> =>
    new Map([...live].map(([playerId, stat]) => [playerId, roundPoints(computeFantasyPoints(stat.stats, scoring))]));

  return {
    kind: 'live',
    now: () => base.now(),
    timeScale: () => base.timeScale(),
    pollIntervals: base.pollIntervals,
    async getMatchups(leagueId, week) {
      const matchups = await cachedRest(`matchups:${leagueId}:${week}`, () => base.getMatchups(leagueId, week));
      const live = freshOverlay(week);
      if (live.size === 0) return matchups;
      const points = livePoints(live);
      return matchups.map((matchup) => withPlayerPoints(matchup, points));
    },
    async getWeekStats(statsSeason, week) {
      const stats = await cachedRest(`stats:${statsSeason}:${week}`, () => base.getWeekStats(statsSeason, week));
      if (statsSeason !== season) return stats;
      const live = freshOverlay(week);
      if (live.size === 0) return stats;
      const merged: WeekStats = { ...stats };
      for (const [playerId, stat] of live) merged[playerId] = stat.stats;
      return merged;
    },
    getProjections: (projectionSeason, week) => base.getProjections(projectionSeason, week),
    getScoreboard: (params) => base.getScoreboard(params),
    getSummary: (eventId) => base.getSummary(eventId),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    statOrigins(week): ReadonlyMap<string, StatOrigin> {
      return new Map([...freshEntries(week)].map(([playerId, entry]) => [playerId, { receivedAt: entry.receivedAt, playStartedAt: entry.playStartedAt }]));
    },
    connection: () => socket.status(),
    realtime: () => socket.status() === 'live',
    onConnection: (listener) => socket.onStatus(listener),
    close() {
      unsubscribeStat();
      unsubscribePlay();
      unsubscribeActivity();
      unsubscribeStatus();
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      listeners.clear();
      socket.close();
    },
  };
}
