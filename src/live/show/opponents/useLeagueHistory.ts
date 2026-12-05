import { useEffect, useMemo, useState } from 'react';
import { useLeagueData } from '../../../context/LeagueDataContext';
import { completedRegularWeeks } from '../../../lib/scoring';
import { loadLeagueHistory, type LeagueHistory } from './leagueHistory';

/**
 * Liga-Historie für den Opponent-View im Intro: aktuelle Saison bis zur letzten abgeschlossenen Woche plus
 * alle älteren Saisons der Kette. Lädt im Hintergrund; bis dahin (oder bei Fehler) `null`, das Intro zeigt
 * dann nur Saison und Siegchance.
 */
export function useLeagueHistory(): LeagueHistory | null {
  const { league, nflState, seasons } = useLeagueData();
  const [history, setHistory] = useState<LeagueHistory | null>(null);
  const weeks = useMemo(() => completedRegularWeeks(nflState, league), [nflState, league]);
  const olderLeagueIds = useMemo(
    () => (league ? seasons.filter((entry) => entry.leagueId !== league.league_id && entry.season < league.season).map((entry) => entry.leagueId) : []),
    [seasons, league],
  );
  const weeksKey = weeks.join(',');
  const olderKey = olderLeagueIds.join(',');

  useEffect(() => {
    if (!league) return;
    let cancelled = false;
    loadLeagueHistory(league.league_id, olderLeagueIds, weeks)
      .then((loaded) => {
        if (!cancelled) setHistory(loaded);
      })
      .catch(() => {
        if (!cancelled) setHistory(null);
      });
    return () => {
      cancelled = true;
    };
    // Schlüssel statt Array-Identität: neue Arrays mit gleichem Inhalt laden nicht erneut.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league?.league_id, olderKey, weeksKey]);

  return history;
}
