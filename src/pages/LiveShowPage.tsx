import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLeagueData } from '../context/LeagueDataContext';
import { unlockTouchdownSound } from '../lib/touchdownSound';
import { leagueAvatarUrl } from '../lib/avatar';
import { playInsertSound } from '../live/audio/showSounds';
import { realFeed } from '../live/feed/realFeed';
import { useShowFeed } from '../live/feed/useShowFeed';
import { SettingsPanel } from '../live/settings/SettingsPanel';
import { useOwnerMedia } from '../live/settings/mediaStore';
import { useLeagueHistory } from '../live/show/opponents/useLeagueHistory';
import { getParam, isEnabled, useFeatureSettings } from '../live/settings/store';
import type { FeatureId } from '../live/settings/registry';
import { LiveShow } from '../live/show/LiveShow';
import { isBreakBeforeMondayNight } from '../live/show/opponents/playoffNeeds';
import { playoffOutlook } from '../live/show/opponents/playoffOutlook';
import { ShortcutHelp } from '../live/show/ShortcutHelp';
import { actionForKey, introActionForKey, SHORTCUTS } from '../live/director/shortcuts';
import { useDirector } from '../live/director/useDirector';
import type { ShowPhase } from '../live/show/types';
import { SimControls } from '../live/sim/SimControls';
import { TvSyncControls, TvSyncStatus } from '../live/tvsync/TvSyncControls';
import { TvSyncPanel } from '../live/tvsync/TvSyncPanel';
import { useLiveShow } from '../live/useLiveShow';
import { useWakeLock } from '../live/useWakeLock';
import '../live/liveShowPage.css';

const showFeatures = {
  isEnabled: (id: string) => isEnabled(id as FeatureId),
  getParam: <T,>(id: string, key: string) => getParam(id as FeatureId, key) as unknown as T,
};

/**
 * Beamer-Show der Watchparty: Startscreen (nötig für Ton + Vollbild per Klick), danach Intro,
 * Live-Show mit Inserts und am Ende das Spieltags-Zeugnis. Läuft live oder in der Simulation.
 */
export function LiveShowPage() {
  const navigate = useNavigate();
  const { league, teams } = useLeagueData();
  useFeatureSettings();
  const { feed, feedWeek, sim, tv, loading: feedLoading, error: feedError, restartSim } = useShowFeed();
  const controller = useLiveShow(feed ?? realFeed, feed ? feedWeek : null);
  const ownerMedia = useOwnerMedia();
  const leagueHistory = useLeagueHistory();
  const [started, setStarted] = useState(false);
  const [phase, setPhase] = useState<ShowPhase>('intro');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [needsOpen, setNeedsOpen] = useState(false);
  const [tvPanelOpen, setTvPanelOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const recapShownRef = useRef(false);
  const { model, activeInsert } = controller;
  const { director, command } = useDirector(model, controller.history, controller.players);

  useWakeLock(started && isEnabled('wakeLock'));
  const introShowing = started && phase === 'intro' && isEnabled('introSequence');

  useEffect(() => {
    if (!started || !activeInsert || muted) return;
    const headline = activeInsert.headline;
    playInsertSound(headline, ownerMedia.get(headline.rosterIds[0])?.soundUrl ?? null);
    // Nur bei neuer Schlagzeile (neuer Moment oder Upgrade, z.B. TD übernimmt), nicht bei jedem Chip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInsert?.headline.id, started]);

  useEffect(() => {
    if (!model?.dayFinished || recapShownRef.current || !isEnabled('recapShow') || phase !== 'live' || activeInsert) return;
    recapShownRef.current = true;
    setPhase('recap');
  }, [model?.dayFinished, phase, activeInsert]);

  // Pause vor Monday Night: einmal je Woche automatisch „Was jetzt noch passieren muss“ (W zeigt es jederzeit).
  // Gemerkt in der Sitzung, damit ein Reload es nicht erneut aufmacht.
  const beforeMnf = model ? isBreakBeforeMondayNight(model.games, model.status.now) : false;
  useEffect(() => {
    if (!model || !beforeMnf || phase !== 'live' || activeInsert) return;
    const shownKey = `playoffNeedsShown:${model.season}-${model.week}`;
    if (sessionStorage.getItem(shownKey)) return;
    const outlook = playoffOutlook(model);
    if (!outlook || ![...outlook.scenarios.values()].some((team) => team.playoffs.stake === 'winAndIn' || team.playoffs.stake === 'needsHelp')) return;
    sessionStorage.setItem(shownKey, '1');
    setNeedsOpen(true);
  }, [model, beforeMnf, phase, activeInsert]);

  const start = () => {
    unlockTouchdownSound();
    document.documentElement.requestFullscreen?.().catch(() => {
      // Vollbild verweigert/nicht verfügbar - die Show füllt trotzdem das Fenster.
    });
    setPhase(isEnabled('introSequence') ? 'intro' : 'live');
    setStarted(true);
    sim?.clock.setPaused(false);
  };

  // Tastenkürzel: Regie-Modus, Matchup-Wahl, Vollbild, Ton, Simulation, Hilfe.
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Gedrückt gehaltene Taste nicht wiederholen (sonst flackert Pin bzw. Matchup-Wechsel).
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const overlayOpen = settingsOpen || tvPanelOpen || helpOpen;
      // Während des Intros blättern Pfeile, Leertaste, Enter und Esc das Intro (ShowIntro hört selbst darauf).
      if (introShowing && !overlayOpen && introActionForKey(event.key)) return;
      const action = actionForKey(event.key);
      if (!action) return;
      if ((settingsOpen || tvPanelOpen) && action.type !== 'close') return;
      if (helpOpen && action.type !== 'close' && action.type !== 'help') return;
      event.preventDefault();
      switch (action.type) {
        case 'director':
          command(action.command);
          break;
        case 'fullscreen':
          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
          else document.documentElement.requestFullscreen?.().catch(() => {});
          break;
        case 'mute':
          setMuted((value) => !value);
          break;
        case 'settings':
          setSettingsOpen(true);
          break;
        case 'pause':
          if (sim) sim.clock.setPaused(!sim.clock.getState().paused);
          else tv?.clock.togglePause();
          break;
        case 'help':
          setHelpOpen((value) => !value);
          break;
        case 'playoffNeeds':
          // Im Intro nicht vormerken: die Szene käme sonst unerwartet, sobald die Show live geht.
          if (!introShowing) setNeedsOpen((value) => !value);
          break;
        case 'close':
          setNeedsOpen(false);
          setHelpOpen(false);
          setSettingsOpen(false);
          setTvPanelOpen(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, settingsOpen, helpOpen, tvPanelOpen, command, sim, tv, introShowing]);

  const exit = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    navigate('/live-ticker');
  };

  const preview = useCallback(
    (scenarioId: string) => {
      setSettingsOpen(false);
      const requestedPhase = controller.preview(scenarioId);
      if (requestedPhase) setPhase(requestedPhase);
    },
    [controller],
  );

  const resetAfterSeek = useCallback(() => controller.reset(), [controller]);
  const restart = useCallback(() => {
    controller.reset();
    restartSim();
  }, [controller, restartSim]);

  const error = feedError ?? controller.error;
  const settingsDrawer = settingsOpen && (
    <div className="live-show-drawer" role="dialog" aria-modal="true" aria-label="Watchparty-Einstellungen">
      <div className="live-show-drawer-backdrop" onClick={() => setSettingsOpen(false)} />
      <div className="live-show-drawer-panel">
        <button type="button" className="live-show-drawer-close" onClick={() => setSettingsOpen(false)} aria-label="Einstellungen schließen">
          ✕
        </button>
        <SettingsPanel teams={teams} onPreview={model ? preview : undefined} />
      </div>
    </div>
  );

  const tvPanel = tvPanelOpen && tv && <TvSyncPanel tv={tv} onClose={() => setTvPanelOpen(false)} />;

  if (!started || !model || !director) {
    return (
      <div className="live-show-gate">
        <div className="live-show-gate-glow" aria-hidden="true" />
        <div className="live-show-gate-content">
          {leagueAvatarUrl(league) && <img className="live-show-gate-logo" src={leagueAvatarUrl(league) ?? ''} alt="" />}
          <p className="live-show-gate-kicker">{sim ? 'Simulation' : 'Live'} · Watchparty</p>
          <h1 className="live-show-gate-title">{league?.name ?? 'Live-Show'}</h1>
          <p className="live-show-gate-week">{feedWeek ? `Week ${feedWeek.week}` : ' '}</p>
          {error && <p className="live-show-gate-error">⚠️ {error}</p>}
          {!error && !feedWeek && !feedLoading && !sim && (
            <p className="live-show-gate-hint">Gerade läuft keine Saisonwoche. Zum Testen in den Einstellungen den Simulationsmodus einschalten.</p>
          )}
          <button type="button" className="live-show-gate-start" onClick={start} disabled={!model}>
            {model ? '▶ Show starten' : feedLoading || controller.loading ? 'Lade Spieltag…' : 'Warte auf Daten…'}
          </button>
          <div className="live-show-gate-links">
            {tv && (
              <button type="button" className="btn btn-ghost" onClick={() => setTvPanelOpen(true)}>
                📺 TV-Sync
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setSettingsOpen(true)}>
              ⚙ Einstellungen
            </button>
            <Link className="btn btn-ghost" to="/live-ticker">
              Zurück zum Live-Ticker
            </Link>
          </div>
          <p className="live-show-gate-note">Tipp: Chrome im Vollbild, Ton an. Klick auf „Show starten“ aktiviert Sound und hält den Bildschirm wach.</p>
        </div>
        {tv && <TvSyncStatus tv={tv} />}
        {settingsDrawer}
        {tvPanel}
      </div>
    );
  }

  return (
    <>
      <LiveShow
        model={model}
        activeInsert={activeInsert}
        onInsertDone={controller.finishInsert}
        ownerMedia={ownerMedia}
        leagueHistory={leagueHistory}
        introKeyboard={!(settingsOpen || tvPanelOpen || helpOpen)}
        players={controller.players}
        features={showFeatures}
        phase={phase}
        onIntroDone={() => setPhase('live')}
        onRecapDone={() => setPhase('live')}
        onExit={exit}
        playoffNeedsOpen={needsOpen}
        onPlayoffNeedsClose={() => setNeedsOpen(false)}
        director={director}
        onDirectorCommand={command}
        simControls={
          <div className="live-show-toolbar">
            {sim && <SimControls sim={sim} history={controller.history} onRestart={restart} onSeek={resetAfterSeek} />}
            {tv && <TvSyncControls tv={tv} onOpenSync={() => setTvPanelOpen(true)} />}
            {muted && <span className="live-show-muted">Ton aus · M</span>}
            <button type="button" className="live-show-gear" onClick={() => setHelpOpen(true)} aria-label="Tastenkürzel anzeigen">
              ?
            </button>
            <button type="button" className="live-show-gear" onClick={() => setSettingsOpen(true)} aria-label="Einstellungen öffnen">
              ⚙
            </button>
          </div>
        }
      />
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} shortcuts={SHORTCUTS} />
      {tv && <TvSyncStatus tv={tv} />}
      {settingsDrawer}
      {tvPanel}
    </>
  );
}
