import { useCallback, useEffect, useMemo, useState } from 'react';
import { espn } from '../../api/espn';
import { sleeper } from '../../api/sleeper';
import { connectSleeperLiveSocket } from '../../api/sleeperSocket';
import { getPlayersFor } from '../../api/playersCache';
import { useLeagueData } from '../../context/LeagueDataContext';
import { buildRecording } from '../sim/recording';
import type { GameDayRecording } from '../sim/recording';
import { SimClock } from '../sim/simClock';
import { createSimFeed } from '../sim/simFeed';
import type { SimFeed } from '../sim/simFeed';
import { getParam, isEnabled, useFeatureSettings } from '../settings/store';
import { indexedDbBufferPersistence } from '../tvsync/bufferStore';
import { createDelayedFeed } from '../tvsync/delayedFeed';
import type { DelayedFeed } from '../tvsync/delayedFeed';
import { TvClock } from '../tvsync/tvClock';
import { loadTvClockState, saveTvClockState } from '../tvsync/tvClockStore';
import { realFeed } from './realFeed';
import { createSocketFeed } from './socketFeed';
import type { SocketFeed } from './socketFeed';
import type { FeedWeek, LiveFeed } from './types';

/** Startpunkt der Simulation: kurz vor dem ersten Sonntagsspiel (Donnerstagsspiel ist dann schon vorbei). */
const START_LEAD_MS = 15 * 60 * 1000;

export interface KickoffSlot {
  time: number;
  label: string;
}

/** Anstoßzeiten der aufgezeichneten Woche, z.B. "Do 02:15", "So 19:00", zum Hinspringen. */
export function kickoffSlots(recording: GameDayRecording): KickoffSlot[] {
  const times = [...new Set(recording.games.map((g) => g.kickoff))].sort((a, b) => a - b);
  return times.map((time) => {
    const date = new Date(time);
    const weekday = date.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
    return { time, label: `${weekday} ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` };
  });
}

export function defaultSimStart(recording: GameDayRecording): number {
  const slots = kickoffSlots(recording);
  const sunday = slots.find((slot) => new Date(slot.time).getDay() === 0);
  return (sunday?.time ?? slots[0]?.time ?? recording.start) - START_LEAD_MS;
}

const recordingCache = new Map<string, Promise<GameDayRecording>>();

export interface ShowFeedState {
  feed: LiveFeed | null;
  feedWeek: FeedWeek | null;
  sim: SimFeed | null;
  /** Live mit TV-Sync: um die TV-Verzögerung zurückgehaltene Datenquelle samt TV-Uhr. */
  tv: DelayedFeed | null;
  loading: boolean;
  error: string | null;
  /** Simulation neu laden und an den Anfang springen. */
  restartSim(): void;
}

/**
 * Datenquelle der Show: live (Sleeper/ESPN) oder - wenn der Simulationsmodus aktiv ist bzw. die
 * URL `?sim=<woche>` enthält - eine Aufzeichnung einer vergangenen Woche mit virtueller Uhr.
 */
export function useShowFeed(): ShowFeedState {
  const { league, nflState } = useLeagueData();
  useFeatureSettings();
  const urlSimWeek = useMemo(() => {
    const value = new URLSearchParams(window.location.search).get('sim');
    return value ? Number(value) : null;
  }, []);
  const simEnabled = urlSimWeek !== null || isEnabled('simulation');
  const sourceWeek = urlSimWeek && Number.isFinite(urlSimWeek) ? urlSimWeek : getParam<number>('simulation', 'sourceWeek');
  const lineups = getParam<string>('simulation', 'lineups');
  const speed = getParam<number>('simulation', 'speed');
  const [restartKey, setRestartKey] = useState(0);
  const [recording, setRecording] = useState<GameDayRecording | null>(null);
  const [error, setError] = useState<string | null>(null);

  const liveWeek: FeedWeek | null = useMemo(() => {
    if (!league || !nflState || nflState.season !== league.season) return null;
    if (nflState.season_type !== 'regular' && nflState.season_type !== 'post') return null;
    return { season: league.season, week: nflState.week, seasonType: nflState.season_type };
  }, [league, nflState]);

  useEffect(() => {
    if (!simEnabled || !league) {
      setRecording(null);
      return;
    }
    const displayWeek = lineups === 'currentWeek' && liveWeek ? liveWeek.week : sourceWeek;
    const cacheKey = `${league.league_id}:${sourceWeek}:${displayWeek}`;
    let promise = recordingCache.get(cacheKey);
    if (!promise) {
      promise = Promise.all([sleeper.getMatchups(league.league_id, sourceWeek), sleeper.getMatchups(league.league_id, displayWeek)])
        .then(([sourceMatchups, displayMatchups]) => {
          const ids = new Set<string>();
          for (const m of [...sourceMatchups, ...displayMatchups]) for (const id of m.players ?? []) ids.add(id);
          return getPlayersFor([...ids]);
        })
        .then((players) =>
          buildRecording({
            leagueId: league.league_id,
            season: league.season,
            sourceWeek,
            displayWeek,
            players,
            scoring: league.scoring_settings,
            sources: {
              getScoreboard: (week) => espn.getScoreboard({ week, year: league.season, seasontype: 2 }),
              getSummary: (id) => espn.getSummary(id),
              getMatchups: (week) => sleeper.getMatchups(league.league_id, week),
              getWeekStats: (week) => sleeper.getWeekStats(league.season, week),
              getProjections: (week) => sleeper.getProjections(league.season, week),
            },
          }),
        );
      promise.catch(() => recordingCache.delete(cacheKey));
      recordingCache.set(cacheKey, promise);
    }
    let cancelled = false;
    setError(null);
    promise
      .then((built) => {
        if (!cancelled) setRecording(built);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Simulation konnte nicht geladen werden.');
      });
    return () => {
      cancelled = true;
    };
  }, [simEnabled, league, sourceWeek, lineups, liveWeek]);

  const sim = useMemo(() => {
    if (!recording) return null;
    // Startet pausiert - die Uhr läuft erst mit „Show starten“, sonst verpasst man den Anfang.
    const clock = new SimClock(defaultSimStart(recording), { start: recording.start, end: recording.end }, { speed, paused: true });
    return createSimFeed(recording, clock, realFeed);
    // restartKey erzeugt bewusst eine frische Uhr am Startpunkt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, restartKey]);

  useEffect(() => {
    sim?.clock.setSpeed(speed);
  }, [sim, speed]);

  // Live: Sleeper-Socket als Push-Quelle über dem REST-Polling (abschaltbar, Polling bleibt Fallback).
  const socketEnabled = !simEnabled && isEnabled('liveSocket');
  const leagueSeason = league?.season;
  const scoring = league?.scoring_settings;
  const [socketFeed, setSocketFeed] = useState<SocketFeed | null>(null);
  useEffect(() => {
    if (!socketEnabled || !leagueSeason || !scoring) return;
    const created = createSocketFeed({ base: realFeed, socket: connectSleeperLiveSocket(), season: leagueSeason, scoring });
    setSocketFeed(created);
    return () => {
      created.close();
      setSocketFeed(null);
    };
  }, [socketEnabled, leagueSeason, scoring]);

  // TV-Sync: die ganze Live-Quelle läuft um die TV-Verzögerung versetzt (eine Uhr pro Seitenaufruf).
  const tvSyncEnabled = !simEnabled && isEnabled('tvSync');
  const [tvClock] = useState(
    () =>
      new TvClock(loadTvClockState(getParam<number>('tvSync', 'startDelaySec') * 1000, Date.now()), Date.now, (state) =>
        saveTvClockState(state, Date.now()),
      ),
  );
  const liveBase = socketEnabled ? socketFeed : realFeed;
  const leagueId = league?.league_id;
  const [tvFeed, setTvFeed] = useState<DelayedFeed | null>(null);
  useEffect(() => {
    if (!tvSyncEnabled || !liveBase || !liveWeek || !leagueId) return;
    const created = createDelayedFeed({
      base: liveBase,
      clock: tvClock,
      liveWeek: { season: liveWeek.season, week: liveWeek.week },
      scope: `${leagueId}:${liveWeek.season}:${liveWeek.week}`,
      revealAfterSnapMs: () => getParam<number>('tvSync', 'revealAfterSnapSec') * 1000,
      releasePointsWithPlay: () => getParam<boolean>('tvSync', 'pointsWithPlay'),
      persistence: indexedDbBufferPersistence,
    });
    setTvFeed(created);
    return () => {
      created.close();
      setTvFeed(null);
    };
  }, [tvSyncEnabled, liveBase, liveWeek, leagueId, tvClock]);

  const restartSim = useCallback(() => setRestartKey((k) => k + 1), []);
  // Stabile Referenz - Effekte (Polling, Saisondaten, Spieltag-Gedächtnis) hängen davon ab.
  const simWeek: FeedWeek | null = useMemo(
    () => (recording ? { season: recording.season, week: recording.displayWeek, seasonType: 'regular' } : null),
    [recording],
  );

  if (simEnabled) {
    return {
      feed: sim,
      feedWeek: simWeek,
      sim,
      tv: null,
      loading: !sim && !error,
      error,
      restartSim,
    };
  }
  if (tvSyncEnabled) {
    // Bis die verzögerte Quelle steht, keine unverzögerte Quelle herausgeben - sonst spoilert der erste Abruf.
    return { feed: tvFeed, feedWeek: liveWeek, sim: null, tv: tvFeed, loading: !tvFeed && liveWeek !== null, error: null, restartSim };
  }
  return { feed: (socketEnabled && socketFeed) || realFeed, feedWeek: liveWeek, sim: null, tv: null, loading: false, error: null, restartSim };
}
