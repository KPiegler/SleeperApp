import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'motion/react';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import type { DirectorCommand, DirectorState } from '../director/types';
import type { LiveEvent } from '../events/types';
import { ConferenceView } from './ConferenceView';
import { EventTimeline } from './EventTimeline';
import { formatClock } from './format';
import { useIdle, useLatchedPerKey, useSizeClass } from './hooks';
import { IdentityProvider, IDENTITY_TRANSITION, type IdentityState } from './identity';
import { InsertLayer, useInsertVisibility } from './inserts/InsertLayer';
import type { InsertContext, ShowPlayersMap } from './inserts/insertContent';
import type { OwnerMedia, ShowMatchup, ShowModel } from './model';
import { NflStrip } from './NflStrip';
import { PlayoffPanel, PlayoffTable, usePlayoffMoment } from './PlayoffPanel';
import { PLAYOFF_TABLE_COOLDOWN_MS } from './playoffChange';
import { RecapShow } from './RecapShow';
import { ResultBoxes } from './ResultBox';
import { ShowIntro } from './ShowIntro';
import { MatchupSpotlight } from './Spotlight';
import { TickerView } from './TickerView';
import { TopBar } from './TopBar';
import { ShowTransition } from './ShowTransition';
import { useShowTransition, type TransitionStyle } from './useShowTransition';
import type { ShowFeatures, ShowPhase } from './types';
import './show.css';

const IDLE_MS = 3000;

export interface LiveShowProps {
  model: ShowModel;
  /** Was die Regie zeigt; die Show rendert nur, sie entscheidet nichts. */
  director: DirectorState;
  onDirectorCommand(command: DirectorCommand): void;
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

function StaleBadge({ status }: { status: ShowModel['status'] }) {
  return (
    <div className="ls-stale" role="status">
      <span aria-hidden="true">⚠</span>
      {status.lastUpdated != null ? `Stand ${formatClock(status.lastUpdated)}` : 'Keine Daten'} · keine Verbindung
    </div>
  );
}

/** Spieler, dessen Live-Zeile gerade im Spotlight zu sehen ist - nur dann fliegt sein Foto in den TD-Hero. */
function visibleLivePlayer(matchup: ShowMatchup | undefined, playerId: string | undefined): string | null {
  if (!matchup || !playerId) return null;
  const visible = matchup.sides.some((side) => side?.starters.some((player) => player.playerId === playerId && player.status === 'live'));
  return visible ? playerId : null;
}

/**
 * Kiosk-Show für Beamer und großen Screen (sketch-v8/v11): einzeilige Kopfzeile, darunter je nach Regie
 * Spotlight (Ergebnis-Boxen + Spotlight, rechts Playoff-Rennen und Verlauf), Konferenz (3 × 2 Widgets
 * inkl. Playoff-Rennen) oder Ticker (alle Spieler); unten die NFL-Leiste; darüber Inserts,
 * Playoff-Tabellen-Moment, Intro und Recap.
 */
export function LiveShow({
  model,
  director: requestedDirector,
  onDirectorCommand,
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
  const showRedZone = features.isEnabled('redZoneBadge');
  const sharedLayout = features.isEnabled('spotlightTransitions') && !reducedMotion;
  const timelineItems = features.getParam<number>('eventTimeline', 'maxItems');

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
  const insert = useInsertVisibility(phase === 'live' ? activeInsert : null, onInsertDone, features.getParam<number>('touchdown', 'durationSec'));
  const tableCooldownSec = features.getParam<number | undefined>('playoffRace', 'tableCooldownSec');
  const playoffMoment = usePlayoffMoment(
    model.standings,
    model.playoffTeams,
    playoffRaceEnabled && phase === 'live',
    tableCooldownSec != null ? tableCooldownSec * 1000 : PLAYOFF_TABLE_COOLDOWN_MS,
  );

  // Übergang zuerst: die Show zeigt den Regie-Stand, der gerade "auf Sendung" ist (Wechsel erst, wenn bedeckt).
  const transitionsOn = features.isEnabled('spotlightTransitions') && !reducedMotion;
  const transitionStyle: TransitionStyle = transitionsOn ? features.getParam<TransitionStyle>('spotlightTransitions', 'style') ?? 'stinger' : 'fade';
  const { shown: onAir, transition } = useShowTransition(requestedDirector, transitionStyle);
  const director = onAir;
  const focused = model.matchups.find((matchup) => matchup.matchupId === director.matchupId) ?? model.matchups[0];
  const view = focused ? director.view : 'conference';
  const spotlightOn = view === 'spotlight' && focused != null;
  // Rechte Spalte nur im Spotlight; in der Konferenz ist das Playoff-Rennen das sechste Widget.
  const sidePanel = spotlightOn && (playoffRaceEnabled || timelineEnabled);
  const playoffPanel = playoffRaceEnabled && (
    <PlayoffPanel standings={model.standings} playoffTeams={model.playoffTeams} lent={playoffMoment != null} sharedLayout={sharedLayout} />
  );
  const shownInSpotlight = spotlightOn && insert.visible?.matchupId === focused.matchupId ? focused : undefined;

  // Pro Insert festhalten: kippt die Regie mitten im Insert, darf das Hero-Foto seine layoutId nicht wechseln.
  const heroPlayerId = useLatchedPerKey(
    insert.visible?.id ?? null,
    insert.visible?.type === 'touchdown' ? visibleLivePlayer(shownInSpotlight, insert.visible.playerId) : null,
  );
  const finalMatchupId = useLatchedPerKey(
    insert.visible?.id ?? null,
    insert.visible?.type === 'matchupFinal' && shownInSpotlight ? shownInSpotlight.matchupId : null,
  );

  const identity: IdentityState = {
    enabled: sharedLayout,
    view,
    focusedMatchupId: focused?.matchupId ?? null,
    heroPlayerId,
    finalMatchupId,
  };

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <IdentityProvider value={identity}>
        <div ref={rootRef} className={`ls-root ls-size-${sizeClass} ${idle ? 'is-idle' : ''} ${reducedMotion ? 'is-reduced' : ''}`}>
          <LayoutGroup>
            <div className={`ls-stage is-${view} ${sidePanel ? 'has-side' : ''}`}>
              <TopBar model={model} director={director} />
              {spotlightOn && <ResultBoxes model={model} director={director} onDirectorCommand={onDirectorCommand} />}

              <main className="ls-main">
                {/* popLayout: die alte Ansicht blendet frei schwebend aus, die neue steht sofort im Layout,
                    damit die Shared Elements ihr Ziel kennen. */}
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={spotlightOn ? `spotlight-${focused.matchupId}` : view}
                    className="ls-view"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ ...IDENTITY_TRANSITION, duration: 0.35 }}
                  >
                    {spotlightOn ? (
                      <MatchupSpotlight
                        matchup={focused}
                        players={players}
                        showLeverage={features.isEnabled('leverageSpotlight')}
                        showRedZone={showRedZone}
                      />
                    ) : view === 'ticker' ? (
                      <TickerView matchups={model.matchups} showRedZone={showRedZone} onDirectorCommand={onDirectorCommand} />
                    ) : (
                      <ConferenceView
                        matchups={model.matchups}
                        director={director}
                        players={players}
                        showRedZone={showRedZone}
                        onDirectorCommand={onDirectorCommand}
                        extra={playoffPanel}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </main>

              {sidePanel && (
                <motion.aside className="ls-side" layout="position" transition={IDENTITY_TRANSITION}>
                  {playoffPanel}
                  {timelineEnabled && <EventTimeline events={model.recentEvents} maxItems={timelineItems} />}
                </motion.aside>
              )}

              {gameStripEnabled && <NflStrip games={model.games} />}

              <PlayoffTable moment={playoffMoment} standings={model.standings} playoffTeams={model.playoffTeams} sharedLayout={sharedLayout} />

              <ShowTransition run={transition} matchups={model.matchups} />

              {phase === 'live' && (
                <InsertLayer
                  visible={insert.visible}
                  durationSec={insert.durationSec}
                  onExitComplete={insert.handleExitComplete}
                  context={insertContext}
                  heroPlayerId={identity.heroPlayerId}
                  finalMatchupId={identity.finalMatchupId}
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

              {features.isEnabled('staleBadge') && model.status.stale && <StaleBadge status={model.status} />}
              {simControls && <div className="ls-sim-bar">{simControls}</div>}
              <button type="button" className="ls-exit" onClick={onExit} aria-label="Show beenden">
                ✕
              </button>
            </div>
          </LayoutGroup>
        </div>
      </IdentityProvider>
    </MotionConfig>
  );
}
