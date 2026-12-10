import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'motion/react';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import type { DirectorCommand, DirectorState } from '../director/types';
import type { AlertMoment } from '../events/moments';
import { ConferenceView } from './ConferenceView';
import { EventTimeline } from './EventTimeline';
import { formatClock } from './format';
import { useIdle, useLatchedPerKey, useSizeClass } from './hooks';
import { IdentityProvider, IDENTITY_TRANSITION, type IdentityState } from './identity';
import { InsertLayer, useInsertVisibility } from './inserts/InsertLayer';
import { describeStory } from './inserts/storyContent';
import type { InsertContext, ShowPlayersMap } from './inserts/insertContent';
import type { OwnerMedia, ShowMatchup, ShowModel } from './model';
import { NflStrip } from './NflStrip';
import { PlayoffPanel } from './PlayoffPanel';
import { PlayoffOutlookProvider } from './RootingLine';
import { NeedsScene } from './opponents/NeedsScene';
import { buildPlayoffNeeds } from './opponents/playoffNeeds';
import { computeLiveStandings } from '../events/standings';
import { playoffOutlook } from './opponents/playoffOutlook';
import { PointsDeltaProvider, usePointsDeltaTracker } from './pointsDelta';
import { RecapShow } from './RecapShow';
import { ResultBoxes } from './ResultBox';
import { ShowIntro } from './ShowIntro';
import type { LeagueHistory } from './opponents/leagueHistory';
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
  /** Laufender Moment (Schlagzeile + Zusatzinfos); siehe events/moments.ts. */
  activeInsert: AlertMoment | null;
  onInsertDone: () => void;
  ownerMedia: Map<number, OwnerMedia>;
  /** Saisons der Liga für Direktvergleich und Fun Facts im Intro; null bis geladen. */
  leagueHistory?: LeagueHistory | null;
  /** Intro reagiert auf Tasten (aus, solange Einstellungen, Hilfe oder TV-Sync offen sind). */
  introKeyboard?: boolean;
  players: ShowPlayersMap;
  features: ShowFeatures;
  phase: ShowPhase;
  onIntroDone(): void;
  onRecapDone?(): void;
  simControls?: ReactNode;
  onExit(): void;
  /** Letzter Spieltag: Szene „Was jetzt noch passieren muss“ (Taste W bzw. automatisch vor Monday Night). */
  playoffNeedsOpen?: boolean;
  onPlayoffNeedsClose?(): void;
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
  leagueHistory = null,
  introKeyboard = true,
  players,
  features,
  phase,
  onIntroDone,
  onRecapDone,
  simControls,
  onExit,
  playoffNeedsOpen = false,
  onPlayoffNeedsClose,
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
  const insertMoment = phase === 'live' ? activeInsert : null;
  // Zweiter Beat (Spielzug-Story) verlängert die Standzeit; gleiche Auswahl wie im Insert.
  const insertHasStory = useMemo(() => (insertMoment ? describeStory(insertMoment, insertContext) != null : false), [insertMoment, insertContext]);
  const insert = useInsertVisibility(insertMoment, onInsertDone, features.getParam<number>('touchdown', 'durationSec'), insertHasStory);
  const insertHeadline = insert.visible?.headline ?? null;

  // Übergang zuerst: die Show zeigt den Regie-Stand, der gerade "auf Sendung" ist (Wechsel erst, wenn bedeckt).
  const transitionsOn = features.isEnabled('spotlightTransitions') && !reducedMotion;
  const transitionStyle: TransitionStyle = transitionsOn ? features.getParam<TransitionStyle>('spotlightTransitions', 'style') ?? 'stinger' : 'fade';
  // Steht eine Einblendung, wechselt die Regie darunter ohne eigenen Übergang (ein Übergang, nicht zwei).
  const { shown: onAir, transition } = useShowTransition(requestedDirector, transitionStyle, insert.visible != null);
  const director = onAir;
  const focused = model.matchups.find((matchup) => matchup.matchupId === director.matchupId) ?? model.matchups[0];
  const view = focused ? director.view : 'conference';
  const spotlightOn = view === 'spotlight' && focused != null;
  // Rechte Spalte nur im Spotlight; in der Konferenz ist das Playoff-Rennen das sechste Widget.
  const sidePanel = spotlightOn && (playoffRaceEnabled || timelineEnabled);
  const outlook = useMemo(() => playoffOutlook(model), [model]);
  const scenarios = outlook?.scenarios ?? null;
  const playoffPanel = playoffRaceEnabled && (
    <PlayoffPanel standings={model.standings} playoffTeams={model.playoffTeams} sharedLayout={sharedLayout} scenarios={scenarios} />
  );
  const shownInSpotlight = spotlightOn && insertHeadline?.matchupId === focused.matchupId ? focused : undefined;

  // Pro Headline festhalten: kippt die Regie mitten im Insert, darf das Hero-Foto seine layoutId nicht wechseln.
  // Key = Headline-Event, nicht Moment: wird ein Moment zum TD hochgestuft, entscheidet die neue Headline neu.
  const heroPlayerId = useLatchedPerKey(
    insertHeadline?.id ?? null,
    insertHeadline?.type === 'touchdown' ? visibleLivePlayer(shownInSpotlight, insertHeadline.playerId) : null,
  );
  const finalMatchupId = useLatchedPerKey(
    insertHeadline?.id ?? null,
    insertHeadline?.type === 'matchupFinal' && shownInSpotlight ? shownInSpotlight.matchupId : null,
  );

  const pointsDeltas = usePointsDeltaTracker(model.matchups);
  const playoffContext = useMemo(() => ({ scenarios, standings: model.standings }), [scenarios, model.standings]);
  const playoffNeeds = useMemo(() => {
    if (!outlook || !playoffNeedsOpen) return null;
    // Reihenfolge der Ausgangslage: Tabelle vor dem Spieltag (ohne Live-Ergebnisse).
    return buildPlayoffNeeds(outlook, computeLiveStandings(model.baseStandings, null).map((row) => row.rosterId));
  }, [outlook, playoffNeedsOpen, model.baseStandings]);
  const teamOf = useCallback((rosterId: number) => model.standings.find((row) => row.rosterId === rosterId), [model.standings]);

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
        <PointsDeltaProvider value={pointsDeltas}>
          <PlayoffOutlookProvider value={playoffContext}>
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
                    <motion.aside className={`ls-side ${outlook ? 'has-compact-timeline' : ''}`} layout="position" transition={IDENTITY_TRANSITION}>
                      {playoffPanel}
                      {timelineEnabled && <EventTimeline events={model.recentEvents} maxItems={timelineItems} compact={outlook != null} />}
                    </motion.aside>
                  )}

                  {gameStripEnabled && <NflStrip games={model.games} />}

                  <ShowTransition run={transition} matchups={model.matchups} />

                  <AnimatePresence>
                    {phase === 'live' && playoffNeedsOpen && playoffNeeds && (
                      <NeedsScene
                        key="needs"
                        needs={playoffNeeds}
                        week={model.week}
                        team={teamOf}
                        matchups={model.matchups}
                        onClose={() => onPlayoffNeedsClose?.()}
                      />
                    )}
                  </AnimatePresence>

                  {phase === 'live' && (
                    <InsertLayer
                      visible={insert.visible}
                      startedAt={insert.startedAt}
                      durationSec={insert.durationSec}
                      context={insertContext}
                      heroPlayerId={identity.heroPlayerId}
                      finalMatchupId={identity.finalMatchupId}
                    />
                  )}

                  <AnimatePresence>
                    {phase === 'intro' && introEnabled && (
                      <ShowIntro
                        key="intro"
                        model={model}
                        onDone={onIntroDone}
                        opponents={features.isEnabled('introOpponents')}
                        leagueHistory={leagueHistory}
                        ownerMedia={ownerMedia}
                        keyboard={introKeyboard}
                      />
                    )}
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
          </PlayoffOutlookProvider>
        </PointsDeltaProvider>
      </IdentityProvider>
    </MotionConfig>
  );
}
