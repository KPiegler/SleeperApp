import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { DirectorCommand, DirectorState, ShowMode } from '../director/types';
import type { AlertMoment } from '../events/moments';
import { MomentQueue } from '../events/queue';
import type { LiveEvent } from '../events/types';
import { FEATURES } from '../settings/registry';
import { LiveShow } from './LiveShow';
import { SHORTCUTS } from '../director/shortcuts';
import { buildMockPlayers, createMockShowModel, createPlaceholderOwnerMedia, MOCK_OWNER_MEDIA, MOCK_REASONS, swapSeeds } from './mockModel';
import { fantasyAccent } from './format';
import { createMockLeagueHistory } from './opponents/mockHistory';
import { STORY_DEMO_PLAYERS, STORY_DEMOS, storyDemoEvents } from './storyDemos';
import type { ShowModel } from './model';
import { ShortcutHelp } from './ShortcutHelp';
import { createPreviewTv } from '../tvsync/previewTv';
import { TvSyncControls, TvSyncStatus } from '../tvsync/TvSyncControls';
import { TvSyncPanel } from '../tvsync/TvSyncPanel';
import type { ShowFeatures, ShowPhase } from './types';

interface FrameSize {
  id: string;
  label: string;
  width: number;
  height: number;
}

const FRAME_SIZES: FrameSize[] = [
  { id: 'viewport', label: 'Fenster', width: 0, height: 0 },
  { id: '1280x720', label: '720p Beamer', width: 1280, height: 720 },
  { id: '1920x1080', label: '1080p', width: 1920, height: 1080 },
  { id: '2560x1440', label: '1440p', width: 2560, height: 1440 },
  { id: '1440x900', label: '16" Laptop', width: 1440, height: 900 },
  { id: '1024x768', label: 'Kompakt', width: 1024, height: 768 },
];

const INSERT_BUTTONS: Array<{ id: string; label: string; group: 'Vollbild' | 'Panel' }> = [
  { id: 'td-kelce-q3', label: 'Touchdown', group: 'Vollbild' },
  { id: 'record-5', label: 'Saisonrekord', group: 'Vollbild' },
  { id: 'final-m3', label: 'Endstand', group: 'Vollbild' },
  { id: 'clinch-5', label: 'Playoffs gesichert', group: 'Vollbild' },
  { id: 'lead-m1-3', label: 'Führungswechsel', group: 'Panel' },
  { id: 'milestone-burrow-30', label: '30 Punkte', group: 'Panel' },
  { id: 'bigplay-ajbrown-41', label: 'Big Play', group: 'Panel' },
  { id: 'int-jackson', label: 'Interception', group: 'Panel' },
  { id: 'ex-odunze', label: 'Der Ex', group: 'Panel' },
  { id: 'decided-m4', label: 'Vorentscheidung', group: 'Panel' },
  { id: 'playoff-in-4', label: 'Playoff rein', group: 'Panel' },
  { id: 'swing-m1', label: 'Siegchance-Swing', group: 'Panel' },
  { id: 'team100-7', label: 'Team 100', group: 'Panel' },
  { id: 'bench-9', label: 'Bank-Check', group: 'Panel' },
];

/** Vorschau: Inserts nur auf Knopfdruck, die große Tabelle ohne Abstand, damit jeder Klick etwas zeigt. */
const PREVIEW_PARAMS: Record<string, Record<string, unknown>> = { playoffRace: { tableCooldownSec: 0 } };

/** Smarte Alerts wie live (Fenster mit Echtzeit-Daten), damit die Kombi-Übergänge sichtbar werden. */
const PREVIEW_QUEUE = { minGapMs: 1_200, maxWaitMs: 90_000, maxWaiting: 3, maxChips: 2, windowMs: 10_000, smart: true };

/** Kombi-Demos (Sketch v17): Ereignis-ID bzw. Tabellen-Wechsel mit Verzögerung in ms. */
const COMBOS: Record<string, { label: string; steps: Array<{ at: number; fire: string }> }> = {
  chip: { label: 'TD + Chips', steps: [{ at: 0, fire: 'td-kelce-q3' }, { at: 2600, fire: 'lead-m1-3' }, { at: 4200, fire: 'milestone-kelce' }] },
  upgrade: { label: 'Upgrade', steps: [{ at: 0, fire: 'lead-m1-3' }, { at: 3800, fire: 'td-kelce-q3' }] },
  swap: { label: 'Tausch', steps: [{ at: 0, fire: 'lead-m1-3' }, { at: 300, fire: 'decided-m4' }] },
  wipe: { label: 'Stinger', steps: [{ at: 0, fire: 'td-kelce-q3' }, { at: 300, fire: 'milestone-burrow-30' }] },
  playoff: { label: 'Playoff-Tabelle', steps: [{ at: 0, fire: 'table:5-7' }, { at: 5200, fire: 'table:4-5' }] },
};

function orderOf(standings: ShowModel['standings']): number[] {
  return [...standings].sort((first, second) => first.seed - second.seed).map((row) => row.rosterId);
}

function useMockFeatures(overrides: Record<string, boolean>, touchdownHoldSec: number | null, transitionStyle: string | null): ShowFeatures {
  return useMemo(
    () => ({
      isEnabled: (id: string) => overrides[id] ?? FEATURES.find((feature) => feature.id === id)?.defaultEnabled ?? false,
      getParam: <T,>(id: string, key: string): T => {
        if (touchdownHoldSec != null && id === 'touchdown' && key === 'durationSec') return touchdownHoldSec as T;
        if (transitionStyle != null && id === 'spotlightTransitions' && key === 'style') return transitionStyle as T;
        if (PREVIEW_PARAMS[id]?.[key] !== undefined) return PREVIEW_PARAMS[id][key] as T;
        const feature = FEATURES.find((candidate) => candidate.id === id);
        const params: ReadonlyArray<{ key: string; default: unknown }> = feature?.params ?? [];
        return params.find((param) => param.key === key)?.default as T;
      },
    }),
    [overrides, touchdownHoldSec, transitionStyle],
  );
}

/** Live-Tick: ab und zu punktet ein laufender Spieler, damit Score-Animationen sichtbar werden. */
function tickModel(model: ShowModel, tickIndex: number): ShowModel {
  const matchups = model.matchups.map((matchup) => {
    if (matchup.finished) return matchup;
    const sides = matchup.sides.map((side) => {
      if (!side) return side;
      const starters = side.starters.map((player, playerIndex) => {
        const scores = player.status === 'live' && (playerIndex + tickIndex + side.rosterId) % 7 === 0;
        return scores ? { ...player, points: Math.round((player.points + 1.3) * 100) / 100 } : player;
      });
      const points = Math.round(starters.reduce((sum, player) => sum + player.points, 0) * 100) / 100;
      return { ...side, starters, points };
    }) as typeof matchup.sides;
    return { ...matchup, sides };
  });
  return { ...model, matchups };
}

function freshEvent(event: LiveEvent): LiveEvent {
  return { ...event, id: `${event.id}-${Date.now()}` };
}

const MOCK_INACTIVE_REASONS = ['Halbzeit', 'Gegner hat den Ball'];

function readSearch(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

const PIN_MS = 5 * 60_000;

/** Die nächsten drei Matchups nach `matchupId`, reihum. */
function upNextAfter(matchupId: number, matchupIds: number[]): number[] {
  const index = matchupIds.indexOf(matchupId);
  return [1, 2, 3].map((offset) => matchupIds[(index + offset) % matchupIds.length]).filter((id) => id !== matchupId);
}

/**
 * Mock-Regie für die Vorschau: dieselben Kommandos wie die echte Regie, aber ohne Automatik.
 * Fokus pinnt wie im Live-Betrieb für 5 Minuten.
 */
/** Vorschau-Regie erklärt sich wie die echte: im Auto-Modus eine kleine Grund-Zeile. */
function withViewReason(state: Omit<DirectorState, 'viewReason'>): DirectorState {
  const viewReason =
    state.mode !== 'auto' ? null : state.view === 'spotlight' ? (state.matchupId === null ? null : state.reasonByMatchup[state.matchupId] || null) : 'Mehrere gleich spannend';
  return { ...state, viewReason };
}

/** Vorschau: Matchup als "niemand kann punkten" umschalten - zeigt Einklappen/Wachsen in der Konferenz (sketch-v16). */
function toggleMockInactive(state: DirectorState, matchupId: number): DirectorState {
  const isInactive = state.inactive.includes(matchupId);
  const reasonByMatchup = { ...state.reasonByMatchup };
  if (isInactive) {
    if (MOCK_REASONS[matchupId]) reasonByMatchup[matchupId] = MOCK_REASONS[matchupId];
    else delete reasonByMatchup[matchupId];
  } else {
    reasonByMatchup[matchupId] = 'Gegner hat den Ball';
  }
  const inactive = isInactive ? state.inactive.filter((id) => id !== matchupId) : [...state.inactive, matchupId];
  return withViewReason({ ...state, inactive, reasonByMatchup });
}

function applyMockCommand(state: DirectorState, command: DirectorCommand, matchupIds: number[]): DirectorState {
  return withViewReason(mockCommand(state, command, matchupIds));
}

function mockCommand(state: DirectorState, command: DirectorCommand, matchupIds: number[]): Omit<DirectorState, 'viewReason'> {
  const step = (offset: number) => {
    const index = matchupIds.indexOf(state.matchupId ?? matchupIds[0]);
    return matchupIds[(index + offset + matchupIds.length) % matchupIds.length];
  };
  switch (command.type) {
    case 'setMode':
      return { ...state, mode: command.mode, view: command.mode === 'conference' || command.mode === 'ticker' ? command.mode : 'spotlight' };
    case 'focus':
      return { ...state, mode: state.mode === 'auto' ? 'auto' : 'spotlight', view: 'spotlight', matchupId: command.matchupId, upNext: upNextAfter(command.matchupId, matchupIds), pinnedUntil: Date.now() + PIN_MS };
    case 'focusIndex': {
      const matchupId = matchupIds[command.index] ?? state.matchupId;
      return matchupId == null ? state : { ...state, mode: state.mode === 'auto' ? 'auto' : 'spotlight', view: 'spotlight', matchupId, upNext: upNextAfter(matchupId, matchupIds), pinnedUntil: Date.now() + PIN_MS };
    }
    case 'next':
    case 'previous': {
      const matchupId = step(command.type === 'next' ? 1 : -1);
      return { ...state, mode: state.mode === 'auto' ? 'auto' : 'spotlight', view: 'spotlight', matchupId, upNext: upNextAfter(matchupId, matchupIds), pinnedUntil: null };
    }
    case 'togglePin':
      if (state.mode === 'conference' || state.mode === 'ticker') return state;
      return { ...state, pinnedUntil: state.pinnedUntil == null ? Date.now() + PIN_MS : null };
  }
}

/**
 * Vorschau der Show mit Mock-Spieltag: Regie (Auto/Spotlight/Konferenz, Fokus, Weiter), jedes Insert,
 * der Tabellen-Moment und die Tastenübersicht, in Rahmen von 720p bis 1440p.
 * URL-Parameter für Screenshots: `size`, `phase`, `view=conference|ticker`, `transition=stinger|wipe|sweep|fade`, `focus`, `insert`, `hold` (Sekunden
 * für Inserts), `swap` (Tabellen-Moment nach dem Laden), `combo=chip|upgrade|swap|wipe|playoff` (Kombi-Demo), `help`, `bare`, `reduced`, `stale`, `inactive` (Matchup-IDs, z.B. `4,5`),
 * `tv=bar|panel|paused` (TV-Sync-Leiste, Mess-Dialog, pausierter Zustand), `media=placeholder` (Platzhalter-Teambilder für den Opponent-View).
 */
export function ShowPreview() {
  const search = useMemo(readSearch, []);
  const bare = search.has('bare');
  const [sizeId, setSizeId] = useState(search.get('size') ?? '1280x720');
  const [phase, setPhase] = useState<ShowPhase>((search.get('phase') as ShowPhase | null) ?? 'live');
  const [overrides, setOverrides] = useState<Record<string, boolean>>(() => ({ reducedMotion: search.has('reduced') }));
  const [stale, setStale] = useState(search.has('stale'));
  const [liveTick, setLiveTick] = useState(false);
  const [tickIndex, setTickIndex] = useState(0);
  /** Platz-Tausche der Tabelle, nacheinander angewendet (z.B. [[5, 7], [4, 5]]). */
  const [seatSwaps, setSeatSwaps] = useState<Array<[number, number]>>([]);
  const [helpOpen, setHelpOpen] = useState(search.has('help'));
  const [needsOpen, setNeedsOpen] = useState(search.has('needs'));
  const ownerMedia = useMemo(() => (search.get('media') === 'placeholder' ? createPlaceholderOwnerMedia(fantasyAccent) : MOCK_OWNER_MEDIA), [search]);
  const leagueHistory = useMemo(createMockLeagueHistory, []);
  const tvMode = search.get('tv');
  const previewTv = useMemo(() => {
    if (!tvMode) return null;
    const tv = createPreviewTv();
    if (tvMode === 'paused') tv.clock.pause();
    return tv;
  }, [tvMode]);
  const [tvPanelOpen, setTvPanelOpen] = useState(tvMode === 'panel');
  const events = useMemo(() => createMockShowModel().recentEvents, []);
  const initialInsert = search.get('insert');
  const queueRef = useRef(new MomentQueue(PREVIEW_QUEUE));
  const [activeInsert, setActiveInsert] = useState<AlertMoment | null>(null);
  const holdParam = search.get('hold');
  const features = useMockFeatures(overrides, holdParam ? Number(holdParam) : null, search.get('transition'));
  // Plus Demo-Bankspieler für den Bank-Check (der Mock-Pool kennt nur Starter).
  const players = useMemo(() => ({ ...buildMockPlayers(), ...STORY_DEMO_PLAYERS }), []);
  const baseModel = useMemo(() => createMockShowModel(), []);
  const model = useMemo(() => {
    const ticked = tickIndex > 0 ? tickModel(baseModel, tickIndex) : baseModel;
    const standings = seatSwaps.reduce((rows, [first, second]) => swapSeeds(rows, first, second, ticked.playoffTeams), ticked.standings);
    return { ...ticked, standings, status: { ...ticked.status, stale } };
  }, [baseModel, tickIndex, stale, seatSwaps]);
  const matchupIds = useMemo(() => model.matchups.map((matchup) => matchup.matchupId), [model.matchups]);

  const [director, setDirector] = useState<DirectorState>(() => {
    const focus = Number(search.get('focus') ?? 1);
    const requested = search.get('view');
    const fixedView = requested === 'conference' || requested === 'ticker' ? requested : null;
    // `inactive=4,5`: diese Matchups gelten als "niemand kann punkten" (Konferenz klappt sie ein).
    const inactive = (search.get('inactive') ?? '').split(',').map(Number).filter((id) => matchupIds.includes(id));
    return withViewReason({
      mode: fixedView ?? 'auto',
      view: fixedView ?? 'spotlight',
      matchupId: focus,
      reasonByMatchup: { ...MOCK_REASONS, ...Object.fromEntries(inactive.map((id, index) => [id, MOCK_INACTIVE_REASONS[index % MOCK_INACTIVE_REASONS.length]])) },
      upNext: upNextAfter(focus, matchupIds),
      pinnedUntil: null,
      inactive,
    });
  });
  const onDirectorCommand = useCallback(
    (command: DirectorCommand) => setDirector((previous) => applyMockCommand(previous, command, matchupIds)),
    [matchupIds],
  );

  useEffect(() => {
    if (!liveTick) return;
    const timer = window.setInterval(() => setTickIndex((index) => index + 1), 2500);
    return () => window.clearInterval(timer);
  }, [liveTick]);

  // Warteschlange wie im Live-Betrieb: Anreicherungen sofort zeigen, nächster Moment schließt direkt an.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const queue = queueRef.current;
      const active = queue.getActive();
      if (!active) {
        const next = queue.next(Date.now());
        if (next) setActiveInsert(next);
      } else {
        setActiveInsert((shown) => (shown?.id === active.id && shown.revision === active.revision ? shown : active));
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  const standingsRef = useRef(model.standings);
  standingsRef.current = model.standings;
  /** Tabellen-Wechsel wie aus der Event-Erkennung: alte und neue Reihenfolge, Standings ziehen nach. */
  const tableEvent = (first: number, second: number): LiveEvent => {
    const before = standingsRef.current;
    const after = swapSeeds(before, first, second, model.playoffTeams);
    const nextOrder = orderOf(after);
    const climber = nextOrder[Math.min(first, second) - 1];
    setSeatSwaps((swaps) => [...swaps, [first, second]]);
    return {
      id: `table:${first}-${second}-${Date.now()}`,
      type: 'playoffRace',
      change: 'reorder',
      priority: 30,
      style: 'lowerThird',
      occurredAt: Date.now(),
      matchupId: null,
      rosterIds: [climber],
      seed: Math.min(first, second),
      previousOrder: orderOf(before),
      nextOrder,
      headline: 'PLAYOFF-RENNEN',
      detail: '',
    };
  };
  const eventFor = (eventId: string): LiveEvent | null => {
    const table = /^table:(\d+)-(\d+)$/.exec(eventId);
    if (table) return tableEvent(Number(table[1]), Number(table[2]));
    if (eventId === 'milestone-kelce') {
      const burrow = events.find((candidate) => candidate.id === 'milestone-burrow-30');
      return burrow ? ({ ...burrow, id: `milestone-kelce-${Date.now()}`, matchupId: 1, rosterIds: [1, 2], playerId: '15847', nflTeam: 'KC', threshold: 20, points: 21.4 } as LiveEvent) : null;
    }
    const event = events.find((candidate) => candidate.id === eventId || candidate.type === eventId);
    return event ? freshEvent(event) : null;
  };
  const fire = (eventId: string) => {
    // Spielzug-Demos (zweiter Beat, sketch-v18): ein oder mehrere Ereignisse desselben Moments.
    if (eventId.startsWith('story:')) {
      const now = Date.now();
      queueRef.current.enqueue(storyDemoEvents(eventId, model, players, now), now);
      return;
    }
    const event = eventFor(eventId);
    if (event) queueRef.current.enqueue([event], Date.now());
  };
  const playCombo = (comboId: string) => COMBOS[comboId]?.steps.forEach((step) => window.setTimeout(() => fire(step.fire), step.at));

  // ?insert=<id> bzw. ?combo=<id> (Screenshots/Videos), ?swap = Tabellen-Moment kurz nach dem Laden.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (initialInsert) fire(initialInsert);
    const combo = search.get('combo');
    if (combo) window.setTimeout(() => playCombo(combo), 600);
    if (search.has('swap')) window.setTimeout(() => fire('table:5-7'), 600);
    // Nur einmal nach dem Laden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onInsertDone = useCallback(() => {
    const queue = queueRef.current;
    queue.finishActive(Date.now());
    setActiveInsert(queue.next(Date.now(), { handoff: true }));
  }, []);
  const onIntroDone = useCallback(() => setPhase('live'), []);
  const onRecapDone = useCallback(() => setPhase('live'), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  const frame = FRAME_SIZES.find((size) => size.id === sizeId) ?? FRAME_SIZES[0];
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = stageRef.current;
    if (!element || frame.width === 0) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setScale(Math.min(1, width / frame.width, height / frame.height));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame]);

  const show = (
    <>
      <LiveShow
        model={model}
        director={director}
        onDirectorCommand={onDirectorCommand}
        activeInsert={activeInsert}
        onInsertDone={onInsertDone}
        ownerMedia={ownerMedia}
        leagueHistory={leagueHistory}
        players={players}
        features={features}
        phase={phase}
        onIntroDone={onIntroDone}
        onRecapDone={onRecapDone}
        simControls={
          <span className="lsp-sim-controls">
            <button type="button" onClick={() => setLiveTick((value) => !value)}>
              {liveTick ? '⏸ Pause' : '▶ Live-Tick'}
            </button>
            <span>Sim · So 21:42</span>
            {previewTv && <TvSyncControls tv={previewTv} onOpenSync={() => setTvPanelOpen(true)} />}
          </span>
        }
        onExit={() => window.history.back()}
        playoffNeedsOpen={needsOpen}
        onPlayoffNeedsClose={() => setNeedsOpen(false)}
      />
      <ShortcutHelp open={helpOpen} onClose={closeHelp} shortcuts={SHORTCUTS} />
      {previewTv && <TvSyncStatus tv={previewTv} />}
      {previewTv && tvPanelOpen && <TvSyncPanel tv={previewTv} onClose={() => setTvPanelOpen(false)} />}
    </>
  );

  // Ohne Toolbar: Playwright stellt die Fenstergröße selbst ein.
  if (bare) return show;

  const groups = ['Vollbild', 'Panel'] as const;
  const toggle = (id: string) => setOverrides((previous) => ({ ...previous, [id]: !features.isEnabled(id) }));
  const modes: Array<[ShowMode, string]> = [
    ['auto', 'Auto'],
    ['spotlight', 'Spotlight'],
    ['conference', 'Konferenz'],
    ['ticker', 'Ticker'],
  ];

  return (
    <div className="lsp">
      <style>{PREVIEW_CSS}</style>
      <header className="lsp-toolbar">
        <strong>Live-Show Vorschau</strong>
        <span className="lsp-group">
          <button type="button" onClick={() => setPhase('intro')}>Intro</button>
          <button type="button" onClick={() => setPhase('live')}>Live</button>
          <button type="button" onClick={() => setPhase('recap')}>Recap</button>
          <button type="button" aria-pressed={needsOpen} onClick={() => setNeedsOpen((open) => !open)}>Was noch passieren muss</button>
        </span>
        <span className="lsp-group">
          <em>Regie</em>
          {modes.map(([mode, label]) => (
            <button type="button" key={mode} aria-pressed={director.mode === mode} onClick={() => onDirectorCommand({ type: 'setMode', mode })}>
              {label}
            </button>
          ))}
          {matchupIds.map((matchupId, index) => (
            <button type="button" key={matchupId} onClick={() => onDirectorCommand({ type: 'focusIndex', index })}>
              {index + 1}
            </button>
          ))}
          <button type="button" onClick={() => onDirectorCommand({ type: 'next' })}>Weiter</button>
          <button type="button" onClick={() => onDirectorCommand({ type: 'togglePin' })}>Pin</button>
        </span>
        <span className="lsp-group">
          <em>Inaktiv</em>
          {matchupIds.map((matchupId, index) => (
            <button
              type="button"
              key={matchupId}
              data-inactive-toggle={matchupId}
              aria-pressed={director.inactive.includes(matchupId)}
              onClick={() => setDirector((previous) => toggleMockInactive(previous, matchupId))}
            >
              {index + 1}
            </button>
          ))}
        </span>
        {groups.map((group) => (
          <span className="lsp-group" key={group}>
            <em>{group}</em>
            {INSERT_BUTTONS.filter((button) => button.group === group).map((button) => (
              <button type="button" key={button.id} onClick={() => fire(button.id)}>
                {button.label}
              </button>
            ))}
          </span>
        ))}
        <span className="lsp-group">
          <em>Spielzug</em>
          {STORY_DEMOS.map((demo) => (
            <button type="button" key={demo.id} onClick={() => fire(demo.id)}>
              {demo.label}
            </button>
          ))}
        </span>
        <span className="lsp-group">
          <button type="button" onClick={() => fire('table:5-7')}>Tabelle: Platz 5 ↔ 7</button>
        </span>
        <span className="lsp-group">
          <em>Kombi</em>
          {Object.entries(COMBOS).map(([comboId, combo]) => (
            <button type="button" key={comboId} onClick={() => playCombo(comboId)}>
              {combo.label}
            </button>
          ))}
          <button type="button" onClick={() => setHelpOpen(true)}>Tasten</button>
        </span>
        <span className="lsp-group">
          <em>Größe</em>
          <select value={sizeId} onChange={(event) => setSizeId(event.target.value)}>
            {FRAME_SIZES.map((size) => (
              <option key={size.id} value={size.id}>
                {size.label} {size.width > 0 ? `${size.width}×${size.height}` : ''}
              </option>
            ))}
          </select>
        </span>
        <span className="lsp-group">
          <label><input type="checkbox" checked={liveTick} onChange={() => setLiveTick(!liveTick)} /> Live-Tick</label>
          <label><input type="checkbox" checked={stale} onChange={() => setStale(!stale)} /> Daten veraltet</label>
          <label><input type="checkbox" checked={features.isEnabled('spotlightTransitions')} onChange={() => toggle('spotlightTransitions')} /> Übergänge</label>
          <label><input type="checkbox" checked={features.isEnabled('reducedMotion')} onChange={() => toggle('reducedMotion')} /> Weniger Bewegung</label>
          <label><input type="checkbox" checked={features.isEnabled('eventTimeline')} onChange={() => toggle('eventTimeline')} /> Verlauf</label>
          <label><input type="checkbox" checked={features.isEnabled('playoffRace')} onChange={() => toggle('playoffRace')} /> Playoff-Rennen</label>
        </span>
      </header>
      <div className="lsp-stage" ref={stageRef}>
        {frame.width === 0 ? (
          <div className="lsp-frame lsp-frame-fill">{show}</div>
        ) : (
          <div
            className="lsp-frame"
            style={{ width: frame.width, height: frame.height, transform: `scale(${scale})` } as CSSProperties}
          >
            {show}
          </div>
        )}
      </div>
    </div>
  );
}

/** Nur für die Vorschau-Seite; die Show selbst bringt ihr CSS über show.css mit. */
const PREVIEW_CSS = `
.lsp { position: fixed; inset: 0; display: flex; flex-direction: column; background: #05080f; color: var(--text); }
.lsp-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; padding: 0.6rem 1rem; background: var(--surface); border-bottom: 1px solid var(--border); font-size: 0.8rem; }
.lsp-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.3rem; }
.lsp-group em { font-style: normal; color: var(--muted); margin-right: 0.2rem; }
.lsp-toolbar button, .lsp-toolbar select { font: inherit; color: var(--text); background: var(--surface-2); border: 1px solid var(--border); border-radius: 0.4rem; padding: 0.25rem 0.55rem; cursor: pointer; }
.lsp-toolbar button[aria-pressed='true'] { border-color: var(--accent); }
.lsp-toolbar button:active { transform: scale(0.97); }
.lsp-toolbar label { display: inline-flex; gap: 0.25rem; align-items: center; color: var(--muted); }
.lsp-stage { position: relative; flex: 1 1 auto; min-height: 0; display: grid; place-items: center; overflow: hidden; padding: 0.75rem; }
.lsp-frame { position: relative; flex: none; overflow: hidden; transform-origin: center; box-shadow: 0 0 0 1px var(--border), 0 1rem 3rem rgba(0, 0, 0, 0.5); }
.lsp-frame-fill { width: 100%; height: 100%; transform: translateZ(0); }
.lsp-sim-controls { display: inline-flex; align-items: center; gap: 0.6em; color: var(--muted); }
.lsp-sim-controls button { font: inherit; color: var(--text); background: var(--surface-2); border: 1px solid var(--border); border-radius: 0.4em; padding: 0.2em 0.6em; cursor: pointer; }
`;
