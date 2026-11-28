import type { SleeperLiveSocket, SleeperLiveStat, SleeperSocketStatus } from '../../api/sleeperSocket';
import type { SleeperMatchup, WeekStats } from '../../api/types';
import { computeFantasyPoints } from '../../lib/scoring';
import type { FeedChange, LiveFeed } from './types';

/** Längste CDN-Cache-Zeit der Sleeper-REST-Stats (s-maxage=600): danach ist REST mindestens so aktuell wie ein alter Push. */
const OVERLAY_TTL_MS = 10 * 60 * 1000;
/** Pushes kommen im Spiel sekündlich - wie sleeper.com gebündelt weiterreichen. */
const STATS_FLUSH_MS = 1_000;
/** ESPN-Play-by-play höchstens so oft zusätzlich zum Intervall abfragen. */
const PLAYS_FLUSH_MS = 5_000;

export interface SocketFeed extends LiveFeed {
  kind: 'live';
  connection(): SleeperSocketStatus;
  onConnection(listener: () => void): () => void;
  close(): void;
}

interface OverlayEntry {
  stat: SleeperLiveStat;
  receivedAt: number;
}

interface CachedRequest<T> {
  at: number;
  promise: Promise<T>;
}

const roundPoints = (points: number) => Math.round(points * 100) / 100;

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
    week.set(stat.playerId, { stat, receivedAt: now() });
    notify('stats');
  });
  const unsubscribeActivity = socket.onActivity(() => notify('plays'));
  const unsubscribeStatus = socket.onStatus(() => {
    const live = socket.status() === 'live';
    // Nach einer Lücke könnten Pushes fehlen: bis neue kommen, gilt wieder REST.
    if (live && !wasLive) overlay.clear();
    wasLive = live;
  });

  const freshOverlay = (week: number): Map<string, SleeperLiveStat> => {
    const fresh = new Map<string, SleeperLiveStat>();
    const entries = overlay.get(week);
    if (!entries) return fresh;
    const cutoff = now() - OVERLAY_TTL_MS;
    for (const [playerId, entry] of entries) {
      if (entry.receivedAt >= cutoff) fresh.set(playerId, entry.stat);
      else entries.delete(playerId);
    }
    return fresh;
  };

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

  const withLivePoints = (matchup: SleeperMatchup, live: Map<string, SleeperLiveStat>): SleeperMatchup => {
    const players = matchup.players ?? [];
    if (!players.some((id) => live.has(id))) return matchup;
    const playersPoints = { ...(matchup.players_points ?? {}) };
    for (const id of players) {
      const stat = live.get(id);
      if (stat) playersPoints[id] = roundPoints(computeFantasyPoints(stat.stats, scoring));
    }
    const starters = matchup.starters ?? [];
    const points = roundPoints(starters.reduce((sum, id) => sum + (playersPoints[id] ?? 0), 0));
    return { ...matchup, players_points: playersPoints, points };
  };

  return {
    kind: 'live',
    now: () => base.now(),
    timeScale: () => base.timeScale(),
    pollIntervals: base.pollIntervals,
    async getMatchups(leagueId, week) {
      const matchups = await cachedRest(`matchups:${leagueId}:${week}`, () => base.getMatchups(leagueId, week));
      const live = freshOverlay(week);
      return live.size === 0 ? matchups : matchups.map((matchup) => withLivePoints(matchup, live));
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
    connection: () => socket.status(),
    realtime: () => socket.status() === 'live',
    onConnection: (listener) => socket.onStatus(listener),
    close() {
      unsubscribeStat();
      unsubscribeActivity();
      unsubscribeStatus();
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      listeners.clear();
      socket.close();
    },
  };
}
