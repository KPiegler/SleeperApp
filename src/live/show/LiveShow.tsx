import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import type { LiveEvent } from '../events/types';
import { BottomTicker } from './BottomTicker';
import { EventTimeline } from './EventTimeline';
import { formatClock, matchupAccents } from './format';
import { useIdle, useSizeClass } from './hooks';
import { InsertLayer } from './inserts/InsertLayer';
import type { InsertContext, ShowPlayersMap } from './inserts/insertContent';
import { TeamAvatar } from './media';
import type { OwnerMedia, ShowModel } from './model';
import { PlayoffRace } from './PlayoffRace';
import { RecapShow } from './RecapShow';
import { advanceRotation, jumpToMatchup, slotDwellSeconds, slotKey, type RotationParams, type RotationState } from './rotation';
import { ScoreRail } from './ScoreRail';
import { ShowIntro } from './ShowIntro';
import { MatchupSpotlight, SpotlightStage } from './Spotlight';
import type { ShowFeatures, ShowPhase } from './types';
import './show.css';

const IDLE_MS = 3000;
/** Auf kleineren Screens rotiert die Playoff-Tabelle nach so vielen Matchups ins Spotlight. */
const STANDINGS_EVERY_MATCHUPS = 3;

export interface LiveShowProps {
  model: ShowModel;
  activeInsert: LiveEvent | null;
  onInsertDone: () => void;
  ownerMedia: Map<number, OwnerMedia>;
  players: ShowPlayersMap;
  features: ShowFeatures;
  phase: ShowPhase;
  onIntroDone(): void;
  onRecapDone?(): void;
  simControls?: ReactNode;
  onExit(): void;
}

function useSpotlightRotation({
  model,
  enabled,
  params,
  standingsEvery,
  activeInsert,
}: {
  model: ShowModel;
  enabled: boolean;
  params: RotationParams;
  standingsEvery: number | null;
  activeInsert: LiveEvent | null;
}) {
  const options = useMemo(() => ({ standingsEvery }), [standingsEvery]);
  const [state, setState] = useState<RotationState>(() =>
    advanceRotation({ slot: null, matchupsSinceStandings: 0 }, model.matchups, options),
  );
  // Der Timer soll bei jedem Poll weiterlaufen, nicht neu starten: Matchups über Ref lesen.
  const matchupsRef = useRef(model.matchups);
  matchupsRef.current = model.matchups;

  const { slot } = state;
  const slotMissing =
    slot == null
      ? model.matchups.length > 0
      : (slot.kind === 'matchup' && !model.matchups.some((matchup) => matchup.matchupId === slot.matchupId)) ||
        (slot.kind === 'standings' && standingsEvery == null);

  useEffect(() => {
    if (slotMissing) setState((previous) => advanceRotation({ ...previous, slot: null }, matchupsRef.current, options));
  }, [slotMissing, options]);

  useEffect(() => {
    if (!enabled || slot == null) return;
    const dwellMs = slotDwellSeconds(slot, matchupsRef.current, params) * 1000;
    const timer = window.setTimeout(() => setState((previous) => advanceRotation(previous, matchupsRef.current, options)), dwellMs);
    return () => window.clearTimeout(timer);
  }, [slot, enabled, params, options]);

  const insertMatchupId = activeInsert?.matchupId ?? null;
  const insertId = activeInsert?.id ?? null;
  useEffect(() => {
    if (insertId != null && insertMatchupId != null) setState((previous) => jumpToMatchup(previous, insertMatchupId));
  }, [insertId, insertMatchupId]);

  return {
    slot,
    select: (matchupId: number) => setState((previous) => jumpToMatchup(previous, matchupId)),
  };
}

function StatusBadges({ model, showStale }: { model: ShowModel; showStale: boolean }) {
  const { status } = model;
  return (
    <span className="ls-badges">
      {status.source === 'sim' && <span className="ls-badge ls-badge-sim">Simulation</span>}
      {showStale && status.stale && (
        <span className="ls-badge ls-badge-stale" role="status">
          <span aria-hidden="true">⚠</span>
          {status.lastUpdated != null ? `Stand ${formatClock(status.lastUpdated)}` : 'Keine Daten'} · keine Verbindung
        </span>
      )}
    </span>
  );
}

/**
 * Kiosk-Show für Beamer und großen Screen: Score-Rail mit allen Matchups, rotierendes Spotlight,
 * Playoff-Rennen, Verlauf und Laufband; darüber Inserts, Intro und Recap.
 */
export function LiveShow({
  model,
  activeInsert,
  onInsertDone,
  ownerMedia,
  players,
  features,
  phase,
  onIntroDone,
  onRecapDone,
  simControls,
  onExit,
}: LiveShowProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sizeClass = useSizeClass(rootRef);
  const idle = useIdle(IDLE_MS);

  const reducedMotion = features.isEnabled('reducedMotion');
  const introEnabled = features.isEnabled('introSequence');
  const recapEnabled = features.isEnabled('recapShow');
  const playoffRaceEnabled = features.isEnabled('playoffRace');
  const timelineEnabled = features.isEnabled('eventTimeline');
  const gameStripEnabled = features.isEnabled('nflGameStrip');
  const rotationEnabled = features.isEnabled('spotlightRotation');
  const minSec = features.getParam<number>('spotlightRotation', 'minSec');
  const maxSec = features.getParam<number>('spotlightRotation', 'maxSec');
  const rotationParams = useMemo(() => ({ minSec, maxSec }), [minSec, maxSec]);
  const timelineItems = features.getParam<number>('eventTimeline', 'maxItems');

  const sidePanel = sizeClass === 'xl' && (playoffRaceEnabled || timelineEnabled);
  const standingsInRotation = playoffRaceEnabled && sizeClass !== 'xl' && model.standings.length > 0;

  const { slot, select } = useSpotlightRotation({
    model,
    enabled: rotationEnabled && phase === 'live',
    params: rotationParams,
    standingsEvery: standingsInRotation ? STANDINGS_EVERY_MATCHUPS : null,
    activeInsert,
  });

  // Intro/Recap ausgeschaltet: Phase sofort weiterreichen statt hängen zu bleiben.
  useEffect(() => {
    if (phase === 'intro' && !introEnabled) onIntroDone();
  }, [phase, introEnabled, onIntroDone]);
  useEffect(() => {
    if (phase === 'recap' && !recapEnabled) onRecapDone?.();
  }, [phase, recapEnabled, onRecapDone]);

  const insertContext: InsertContext = useMemo(
    () => ({ model, players, ownerMedia, ownerWalkup: features.isEnabled('ownerWalkup') }),
    [model, players, ownerMedia, features],
  );

  const spotlightMatchup = slot?.kind === 'matchup' ? model.matchups.find((matchup) => matchup.matchupId === slot.matchupId) : undefined;
  const wipeColors: [string, string] = spotlightMatchup
    ? matchupAccents(spotlightMatchup.sides[0].rosterId, spotlightMatchup.sides[1]?.rosterId ?? null)
    : ['#6366f1', '#f97316'];
  // Auf kleineren Screens wandert der Verlauf ins Laufband.
  const tickerEvents = timelineEnabled && sizeClass !== 'xl' ? model.recentEvents.slice(0, timelineItems) : [];

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <div
        ref={rootRef}
        className={`ls-root ls-size-${sizeClass} ${idle ? 'is-idle' : ''} ${reducedMotion ? 'is-reduced' : ''}`}
      >
        <div className="ls-stage">
          <div className="ls-backdrop" aria-hidden="true" />
          <div className="ls-top">
            <div className="ls-brand">
              <TeamAvatar className="ls-brand-crest" name={model.leagueName} imageUrl={model.leagueAvatarUrl} accent="#6366f1" />
              <span className="ls-brand-text">
                <span className="ls-brand-league">{model.leagueName}</span>
                <span className="ls-brand-week">
                  Week {model.week}
                  <span className="ls-brand-live">
                    <span className="ls-live-dot" />
                    {model.dayFinished ? 'Final' : 'Live'}
                  </span>
                </span>
                <StatusBadges model={model} showStale={features.isEnabled('staleBadge')} />
              </span>
            </div>
            <ScoreRail matchups={model.matchups} activeMatchupId={spotlightMatchup?.matchupId ?? null} onSelect={select} />
          </div>

          <main className={`ls-main ${sidePanel ? 'has-side' : ''}`}>
            {slot && (
              <SpotlightStage
                slotKey={slotKey(slot)}
                colors={wipeColors}
                transitions={features.isEnabled('spotlightTransitions')}
              >
                {slot.kind === 'standings' ? (
                  <PlayoffRace standings={model.standings} playoffTeams={model.playoffTeams} variant="spotlight" />
                ) : spotlightMatchup ? (
                  <MatchupSpotlight
                    matchup={spotlightMatchup}
                    players={players}
                    showLeverage={features.isEnabled('leverageSpotlight')}
                    showRedZone={features.isEnabled('redZoneBadge')}
                  />
                ) : null}
              </SpotlightStage>
            )}
            {sidePanel && (
              <aside className="ls-side">
                {playoffRaceEnabled && <PlayoffRace standings={model.standings} playoffTeams={model.playoffTeams} variant="panel" />}
                {timelineEnabled && <EventTimeline events={model.recentEvents} maxItems={timelineItems} />}
              </aside>
            )}
          </main>

          {(gameStripEnabled || tickerEvents.length > 0) && (
            <BottomTicker games={model.games} events={tickerEvents} showGames={gameStripEnabled} />
          )}

          {phase === 'live' && (
            <InsertLayer
              event={activeInsert}
              onInsertDone={onInsertDone}
              context={insertContext}
              touchdownSec={features.getParam<number>('touchdown', 'durationSec')}
            />
          )}

          <AnimatePresence>
            {phase === 'intro' && introEnabled && <ShowIntro key="intro" model={model} onDone={onIntroDone} />}
          </AnimatePresence>
          <AnimatePresence>
            {phase === 'recap' && recapEnabled && (
              <RecapShow
                key="recap"
                model={model}
                players={players}
                slideSec={features.getParam<number>('recapShow', 'slideSec')}
                onDone={onRecapDone}
              />
            )}
          </AnimatePresence>

          {simControls && <div className="ls-sim-bar">{simControls}</div>}
          <button type="button" className="ls-exit" onClick={onExit} aria-label="Show beenden">
            ✕
          </button>
        </div>
      </div>
    </MotionConfig>
  );
}
