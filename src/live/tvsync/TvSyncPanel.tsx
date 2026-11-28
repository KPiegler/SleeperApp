import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { espnTeamToSleeperTeam } from '../../lib/nflTeamAliases';
import { getParam } from '../settings/store';
import { combineSamples, formatGameClock, matchSnap, parseGameClock, periodLabel, snapPlays, upcomingSnap } from './calibration';
import type { SnapPlay } from './calibration';
import type { DelayedFeed } from './delayedFeed';
import { MAX_DELAY_MS } from './tvClock';
import { formatDelay, formatSample, useTvSync } from './useTvSync';
import './tvSync.css';

const PERIODS = [1, 2, 3, 4, 5];
/** Verpasster Karten-Snap: so lange nach dem Snap (TV-Zeit) wird die nächste Karte gezeigt. */
const CARD_STALE_MS = 20_000;

interface PendingTap {
  tapAt: number;
  period: number;
  clockText: string;
  candidates: SnapPlay[];
}

/**
 * Messung der TV-Verzögerung: Spiel wählen, das gerade im TV läuft, und im Moment des Snaps tippen.
 * Nach der ersten Messung zeigt eine Karte den nächsten Snap (Lage + Uhr, beides schon im TV zu
 * sehen) - dann reicht ein Tipp. Ohne Karte nennt man nach dem Tipp Viertel und Uhr aus der TV-Einblendung.
 * Jede Messung wird sofort übernommen (Median aller Messungen dieser Sitzung + Sicherheitsabstand).
 */
export function TvSyncPanel({ tv, onClose }: { tv: DelayedFeed; onClose(): void }) {
  const { clock } = useTvSync(tv);
  const marginMs = getParam<number>('tvSync', 'marginSec') * 1000;
  const revealMs = getParam<number>('tvSync', 'revealAfterSnapSec') * 1000;

  const liveGames = (tv.latestScoreboard()?.events ?? []).filter((event) => event.status.type.state === 'in');
  const [gameId, setGameId] = useState<string | null>(null);
  const selectedGameId = gameId ?? liveGames[0]?.id ?? null;
  const [samples, setSamples] = useState<number[]>([]);
  const [pending, setPending] = useState<PendingTap | null>(null);
  const [forceClockEntry, setForceClockEntry] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lockedCard, setLockedCard] = useState<SnapPlay | null>(null);

  useEffect(() => {
    if (selectedGameId) tv.trackGame(selectedGameId).catch(() => setMessage('Spieldaten gerade nicht erreichbar.'));
  }, [tv, selectedGameId]);

  const summary = selectedGameId ? tv.latestSummary(selectedGameId) : null;
  const canUseCard = clock.calibratedDelayMs !== null && !forceClockEntry && !pending;
  const freshCard = canUseCard && summary ? upcomingSnap(summary, clock.time, revealMs) : null;

  // Karte festhalten, bis getippt wurde: kippt sonst genau im Moment des Snaps auf den nächsten Spielzug.
  useEffect(() => {
    const stale = !lockedCard || clock.time > lockedCard.snapAt + CARD_STALE_MS;
    if (!canUseCard) setLockedCard(null);
    else if (stale && freshCard?.playId !== lockedCard?.playId) setLockedCard(freshCard);
  }, [canUseCard, freshCard, lockedCard, clock.time]);

  const combined = useMemo(() => combineSamples(samples), [samples]);

  const addSample = (sampleMs: number) => {
    if (sampleMs < 0 || sampleMs > MAX_DELAY_MS) {
      setMessage('Das passt nicht: der Snap liegt nach dem Tipp. Nochmal beim nächsten Snap tippen.');
      return;
    }
    const next = [...samples, sampleMs];
    const result = combineSamples(next);
    if (!result) return;
    tv.clock.applyCalibration(result.delayMs + marginMs);
    setSamples(next);
    setPending(null);
    setMessage(`Gemessen ${formatSample(sampleMs)} · übernommen ${formatSample(result.delayMs + marginMs)} inkl. ${formatSample(marginMs)} Sicherheit`);
  };

  const tapSnap = () => {
    const tapAt = Date.now();
    if (!selectedGameId || !summary) {
      setMessage('Erst das Spiel wählen, das gerade im TV läuft.');
      return;
    }
    if (lockedCard) {
      addSample(tapAt - lockedCard.snapAt);
      setLockedCard(null);
      return;
    }
    // Vorschlag: der Snap, der bei der aktuellen Verzögerung gerade im TV gewesen sein müsste.
    const guessAt = tapAt - clock.targetDelayMs;
    const guess = snapPlays(summary).filter((snap) => snap.snapAt <= guessAt).pop();
    setPending({ tapAt, period: guess?.period ?? 1, clockText: guess?.clock ?? '', candidates: [] });
    setMessage(null);
  };

  const submitReading = (event: FormEvent) => {
    event.preventDefault();
    if (!pending || !summary) return;
    const clockSeconds = parseGameClock(pending.clockText);
    if (clockSeconds === null) {
      setMessage('Uhr bitte als m:ss eingeben, z.B. 6:15.');
      return;
    }
    const matches = matchSnap(summary, { period: pending.period, clockSeconds, tapAt: pending.tapAt });
    if (matches.length === 0) {
      setMessage(`Kein Snap bei ${periodLabel(pending.period)} ${formatGameClock(clockSeconds)} gefunden. Viertel und Uhr prüfen.`);
      return;
    }
    if (matches.length === 1) addSample(pending.tapAt - matches[0].snapAt);
    else setPending({ ...pending, candidates: matches });
  };

  const gameLabel = (eventId: string) => {
    const event = liveGames.find((game) => game.id === eventId);
    const competitors = event?.competitions[0]?.competitors ?? [];
    const away = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
    const home = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
    return [away, home].map((c) => (c ? espnTeamToSleeperTeam(c.team.abbreviation) : '?')).join(' @ ');
  };

  return (
    <div className="tvs-dialog" role="dialog" aria-modal="true" aria-label="TV-Sync messen">
      <div className="tvs-backdrop" onClick={onClose} />
      <div className="tvs-panel">
        <header className="tvs-head">
          <div>
            <h2 className="tvs-title">TV-Sync</h2>
            <p className="tvs-sub">
              Show läuft <strong className="tvs-num">{formatDelay(clock.behindMs)}</strong> hinter live
              {clock.calibratedDelayMs !== null ? ` · gemessen ${formatDelay(clock.calibratedDelayMs)}` : ' · noch nicht gemessen'}
            </p>
          </div>
          <button type="button" className="tvs-close" onClick={onClose} aria-label="TV-Sync schließen">
            ✕
          </button>
        </header>

        <section className="tvs-section" aria-label="Spiel im TV">
          <h3 className="tvs-label">Welches Spiel läuft gerade im TV?</h3>
          {liveGames.length === 0 ? (
            <p className="tvs-hint">Gerade läuft kein Spiel. Messen geht ab Kickoff.</p>
          ) : (
            <div className="tvs-games">
              {liveGames.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  className="tvs-chip"
                  aria-pressed={event.id === selectedGameId}
                  onClick={() => {
                    setGameId(event.id);
                    setPending(null);
                    setLockedCard(null);
                  }}
                >
                  {gameLabel(event.id)}
                </button>
              ))}
            </div>
          )}
        </section>

        {selectedGameId && (
          <section className="tvs-section" aria-label="Snap tippen">
            {lockedCard ? (
              <p className="tvs-card">
                <span className="tvs-card-kicker">Gleich im TV</span>
                <span className="tvs-card-main">
                  {periodLabel(lockedCard.period)} {lockedCard.clock}
                  {lockedCard.situation ? ` · ${lockedCard.situation}` : ` · ${lockedCard.typeText}`}
                </span>
                <span className="tvs-hint">Tippe genau beim Snap.</span>
              </p>
            ) : (
              !pending && <p className="tvs-hint">Tippe genau in dem Moment, in dem im TV der Ball gesnappt wird. Danach Viertel und Uhr aus der Einblendung eingeben.</p>
            )}

            {!pending && (
              <button type="button" className="tvs-snap" onClick={tapSnap} disabled={!summary}>
                {summary ? 'Snap!' : 'Lade Spiel…'}
              </button>
            )}

            {pending && pending.candidates.length === 0 && (
              <form className="tvs-reading" onSubmit={submitReading}>
                <p className="tvs-hint">Was zeigte die TV-Uhr beim Snap?</p>
                <div className="tvs-reading-row">
                  <label className="tvs-field">
                    <span>Viertel</span>
                    <select value={pending.period} onChange={(e) => setPending({ ...pending, period: Number(e.target.value) })}>
                      {PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {periodLabel(period)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="tvs-field">
                    <span>Uhr</span>
                    <input
                      inputMode="numeric"
                      placeholder="6:15"
                      value={pending.clockText}
                      autoFocus
                      onChange={(e) => setPending({ ...pending, clockText: e.target.value })}
                    />
                  </label>
                  <button type="submit" className="tvs-btn tvs-btn-primary">
                    Übernehmen
                  </button>
                  <button type="button" className="tvs-btn" onClick={() => setPending(null)}>
                    Abbrechen
                  </button>
                </div>
              </form>
            )}

            {pending && pending.candidates.length > 0 && (
              <div className="tvs-reading">
                <p className="tvs-hint">Die Uhr stand - welcher Spielzug war es?</p>
                <div className="tvs-games">
                  {pending.candidates.map((candidate) => (
                    <button key={candidate.playId} type="button" className="tvs-chip" onClick={() => addSample(pending.tapAt - candidate.snapAt)}>
                      {candidate.situation ?? candidate.typeText}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {message && (
              <p className="tvs-message" role="status">
                {message}
              </p>
            )}

            {combined && (
              <p className="tvs-hint">
                Messungen: {combined.used.map(formatSample).join(' · ')}
                {combined.discarded.length > 0 && ` · verworfen ${combined.discarded.map(formatSample).join(', ')}`}
                {samples.length < 3 && ' · 2–3 Messungen machen es genauer'}
              </p>
            )}

            <div className="tvs-links">
              {clock.calibratedDelayMs !== null && (
                <button type="button" className="tvs-link" onClick={() => setForceClockEntry((value) => !value)}>
                  {forceClockEntry ? 'Karte mit nächstem Snap zeigen' : 'Lieber Uhr eingeben'}
                </button>
              )}
            </div>
          </section>
        )}

        <section className="tvs-section" aria-label="Von Hand">
          <h3 className="tvs-label">Von Hand</h3>
          <div className="tvs-manual">
            <input
              type="range"
              min={0}
              max={MAX_DELAY_MS / 1000}
              step={1}
              value={Math.round(clock.targetDelayMs / 1000)}
              onChange={(e) => tv.clock.setDelay(Number(e.target.value) * 1000)}
              aria-label="Verzögerung in Sekunden"
            />
            <span className="tvs-num">{formatDelay(clock.targetDelayMs)}</span>
            <button type="button" className="tvs-btn" onClick={() => tv.clock.togglePause()}>
              {clock.paused ? '▶ Weiter' : '❚❚ Pause'}
            </button>
          </div>
          <p className="tvs-hint">Pausiert ihr den TV, hier (oder mit der Leertaste) ebenfalls pausieren - die Show bleibt dann synchron.</p>
        </section>
      </div>
    </div>
  );
}
