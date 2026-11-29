import { Socket } from 'phoenix';

/**
 * Sleepers eigener Echtzeit-Kanal (Phoenix Channels), den auch sleeper.com nutzt. Nicht offiziell
 * dokumentiert, öffentlich ohne Login: kann sich jederzeit ändern - REST-Polling bleibt deshalb Fallback.
 */
export const SLEEPER_SOCKET_URL = 'wss://gateway.sleeper.app/public_socket';
/** `score:nfl` liefert Spieler-Stats, `score:nfl:genius` ist der NFL-Kanal der Sleeper-Web-App (Plays mit Genius-IDs). */
export const SLEEPER_SCORE_TOPICS = ['score:nfl', 'score:nfl:genius'] as const;
/** Beide Kanäle schicken jeden Stat-Push identisch (live gesehen 27.11.) - wie sleeper.com nur einen auswerten. */
const STATS_TOPIC = 'score:nfl';
/**
 * Spielzüge mit Startzeit kommen aus dem Genius-Kanal: `time` ist dort ESPNs `wallclock` (DEN@PIT 27.11.:
 * 113 von 128 Plays auf ±1 s gleich, nie früher). `score:nfl` schickt eigene Puls-Einträge mit anderen IDs.
 */
const PLAYS_TOPIC = 'score:nfl:genius';
const PLAY_EVENTS: readonly string[] = ['new_play', 'updated_play'];

export type SleeperSocketStatus = 'connecting' | 'live' | 'offline';

/** Kompletter Stat-Datensatz eines Spielers für ein Spiel (kein Delta), wie ihn `stat_updated` schickt. */
export interface SleeperLiveStat {
  playerId: string;
  season: string;
  seasonType: string;
  week: number;
  gameId: string | null;
  stats: Record<string, number>;
  /** Server-Zeitstempel der Änderung in ms; fehlt er, zählt der Empfangszeitpunkt. */
  lastModified: number;
}

/** Ein Spielzug aus `new_play`/`updated_play`: nur, was die TV-Sync braucht. */
export interface SleeperLivePlay {
  playId: string;
  gameId: string;
  /** Start des Spielzugs (Snap) in ms; kann sich mit einem Update noch ändern. */
  startedAt: number;
}

export interface SleeperLiveSocket {
  status(): SleeperSocketStatus;
  onStatus(listener: () => void): () => void;
  onStat(listener: (stat: SleeperLiveStat) => void): () => void;
  /** Spielzug gemeldet oder aktualisiert (Genius-Kanal). */
  onPlay(listener: (play: SleeperLivePlay) => void): () => void;
  /** Spielstand/Spielzug geändert (score_updated, new_play, updated_play, deleted_play). */
  onActivity(listener: () => void): () => void;
  close(): void;
}

/** Minimale Socket-Schnittstelle, die wir von phoenix nutzen - austauschbar für Tests. */
export type SocketFactory = (url: string, params: Record<string, string>) => Socket;

const ACTIVITY_EVENTS = ['score_updated', 'lineup_updated', 'new_play', 'updated_play', 'deleted_play'] as const;

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function toTimestamp(value: unknown): number | null {
  const numeric = toNumber(value);
  if (numeric !== null) return numeric;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/** Prüft und normalisiert eine `stat_updated`-Nachricht; Projektionen und unvollständige Daten → null. */
export function parseLiveStat(payload: unknown, receivedAt: number): SleeperLiveStat | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as Record<string, unknown>;
  if (raw.category === 'proj') return null;
  const week = toNumber(raw.week);
  const playerId = raw.player_id;
  if (typeof playerId !== 'string' && typeof playerId !== 'number') return null;
  if (week === null || raw.season === undefined || raw.season === null) return null;
  if (!raw.stats || typeof raw.stats !== 'object') return null;
  const stats: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw.stats as Record<string, unknown>)) {
    const numeric = toNumber(value);
    if (numeric !== null) stats[key] = numeric;
  }
  return {
    playerId: String(playerId),
    season: String(raw.season),
    seasonType: typeof raw.season_type === 'string' ? raw.season_type : 'regular',
    week,
    gameId: raw.game_id === undefined || raw.game_id === null ? null : String(raw.game_id),
    stats,
    lastModified: toTimestamp(raw.last_modified) ?? toTimestamp(raw.updated_at) ?? receivedAt,
  };
}

/** Prüft und normalisiert eine `new_play`/`updated_play`-Nachricht; ohne ID, Spiel oder Startzeit → null. */
export function parseLivePlay(payload: unknown): SleeperLivePlay | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as Record<string, unknown>;
  const startedAt = toNumber(raw.time);
  if (typeof raw.play_id !== 'string' || startedAt === null) return null;
  if (typeof raw.game_id !== 'string' && typeof raw.game_id !== 'number') return null;
  return { playId: raw.play_id, gameId: String(raw.game_id), startedAt };
}

const defaultSocketFactory: SocketFactory = (url, params) => new Socket(url, { params });

/** Verbindet sich mit Sleepers Score-Kanälen; Reconnect und Rejoin übernimmt der Phoenix-Client. */
export function connectSleeperLiveSocket(options: { socketFactory?: SocketFactory; now?: () => number } = {}): SleeperLiveSocket {
  const now = options.now ?? Date.now;
  const socket = (options.socketFactory ?? defaultSocketFactory)(SLEEPER_SOCKET_URL, { device_type: 'web' });
  const statusListeners = new Set<() => void>();
  const statListeners = new Set<(stat: SleeperLiveStat) => void>();
  const activityListeners = new Set<() => void>();
  const playListeners = new Set<(play: SleeperLivePlay) => void>();
  let status: SleeperSocketStatus = 'connecting';
  let closed = false;

  const setStatus = (next: SleeperSocketStatus) => {
    if (status === next) return;
    status = next;
    statusListeners.forEach((listener) => listener());
  };

  const joinedTopics = new Set<string>();
  const channels = SLEEPER_SCORE_TOPICS.map((topic) => {
    const channel = socket.channel(topic, {});
    if (topic === STATS_TOPIC) {
      channel.on('stat_updated', (payload) => {
        const stat = parseLiveStat(payload, now());
        if (stat) statListeners.forEach((listener) => listener(stat));
      });
    }
    for (const event of ACTIVITY_EVENTS) {
      const carriesPlay = topic === PLAYS_TOPIC && PLAY_EVENTS.includes(event);
      channel.on(event, (payload) => {
        const play = carriesPlay ? parseLivePlay(payload) : null;
        if (play) playListeners.forEach((listener) => listener(play));
        activityListeners.forEach((listener) => listener());
      });
    }
    channel.onError(() => {
      joinedTopics.delete(topic);
      if (!closed) setStatus(joinedTopics.size > 0 ? 'live' : 'connecting');
    });
    channel
      .join()
      .receive('ok', () => {
        joinedTopics.add(topic);
        setStatus('live');
      })
      .receive('error', () => {
        joinedTopics.delete(topic);
        if (joinedTopics.size === 0) setStatus('offline');
      });
    return channel;
  });

  socket.onClose(() => {
    joinedTopics.clear();
    if (!closed) setStatus('offline');
  });
  socket.connect();

  const listen = <T>(set: Set<T>, listener: T) => {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };

  return {
    status: () => status,
    onStatus: (listener) => listen(statusListeners, listener),
    onStat: (listener) => listen(statListeners, listener),
    onActivity: (listener) => listen(activityListeners, listener),
    onPlay: (listener) => listen(playListeners, listener),
    close() {
      closed = true;
      channels.forEach((channel) => channel.leave());
      socket.disconnect();
      setStatus('offline');
      statusListeners.clear();
      statListeners.clear();
      activityListeners.clear();
      playListeners.clear();
    },
  };
}
