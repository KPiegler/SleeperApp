import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { LiveEvent } from '../events/types';
import { FEATURES } from '../settings/registry';
import { LiveShow } from './LiveShow';
import { buildMockPlayers, createMockShowModel, MOCK_OWNER_MEDIA } from './mockModel';
import type { ShowModel } from './model';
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

const INSERT_BUTTONS: Array<{ id: string; label: string; group: 'Takeover' | 'Bauchbinde' | 'Eck-Insert' }> = [
  { id: 'td-kelce-q3', label: 'Touchdown', group: 'Takeover' },
  { id: 'record-5', label: 'Saisonrekord', group: 'Takeover' },
  { id: 'final-m3', label: 'Endstand', group: 'Takeover' },
  { id: 'clinch-5', label: 'Playoffs gesichert', group: 'Takeover' },
  { id: 'lead-m1-3', label: 'Führungswechsel', group: 'Bauchbinde' },
  { id: 'milestone-burrow-30', label: '30 Punkte', group: 'Bauchbinde' },
  { id: 'bigplay-ajbrown-41', label: 'Big Play', group: 'Bauchbinde' },
  { id: 'int-jackson', label: 'Interception', group: 'Bauchbinde' },
  { id: 'ex-odunze', label: 'Der Ex', group: 'Bauchbinde' },
  { id: 'decided-m4', label: 'Vorentscheidung', group: 'Bauchbinde' },
  { id: 'playoff-in-4', label: 'Playoff rein', group: 'Bauchbinde' },
  { id: 'swing-m1', label: 'Siegchance-Swing', group: 'Eck-Insert' },
  { id: 'team100-7', label: 'Team 100', group: 'Eck-Insert' },
  { id: 'bench-9', label: 'Bank-Check', group: 'Eck-Insert' },
];

function useMockFeatures(overrides: Record<string, boolean>, dwellSec: number | null): ShowFeatures {
  return useMemo(
    () => ({
      isEnabled: (id: string) => overrides[id] ?? FEATURES.find((feature) => feature.id === id)?.defaultEnabled ?? false,
      getParam: <T,>(id: string, key: string): T => {
        // Schnelle Rotation zum Zuschauen: ?dwell=3 setzt Min- und Maxdauer.
        if (dwellSec != null && id === 'spotlightRotation') return dwellSec as T;
        const feature = FEATURES.find((candidate) => candidate.id === id);
        const params: ReadonlyArray<{ key: string; default: unknown }> = feature?.params ?? [];
        return params.find((param) => param.key === key)?.default as T;
      },
    }),
    [overrides, dwellSec],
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

function readSearch(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

/**
 * Vorschau der Show mit Mock-Spieltag: Inserts auslösen, Intro/Recap starten, Größen-Rahmen
 * für 720p bis 1440p. URL-Parameter für Screenshots: `size`, `phase`, `insert`, `bare`, `rotation=off`, `dwell`, `reduced`, `stale`.
 */
export function ShowPreview() {
  const search = useMemo(readSearch, []);
  const bare = search.has('bare');
  const [sizeId, setSizeId] = useState(search.get('size') ?? '1280x720');
  const [phase, setPhase] = useState<ShowPhase>((search.get('phase') as ShowPhase | null) ?? 'live');
  const [overrides, setOverrides] = useState<Record<string, boolean>>(() => ({
    spotlightRotation: search.get('rotation') !== 'off',
    reducedMotion: search.has('reduced'),
  }));
  const [stale, setStale] = useState(search.has('stale'));
  const [liveTick, setLiveTick] = useState(false);
  const [tickIndex, setTickIndex] = useState(0);
  const events = useMemo(() => createMockShowModel().recentEvents, []);
  const initialInsert = search.get('insert');
  const [activeInsert, setActiveInsert] = useState<LiveEvent | null>(() => {
    const event = initialInsert ? events.find((candidate) => candidate.id === initialInsert || candidate.type === initialInsert) : null;
    return event ? freshEvent(event) : null;
  });
  const dwellParam = search.get('dwell');
  const features = useMockFeatures(overrides, dwellParam ? Number(dwellParam) : null);
  const players = useMemo(buildMockPlayers, []);
  const baseModel = useMemo(() => createMockShowModel(), []);
  const model = useMemo(() => {
    const ticked = tickIndex > 0 ? tickModel(baseModel, tickIndex) : baseModel;
    return { ...ticked, status: { ...ticked.status, stale } };
  }, [baseModel, tickIndex, stale]);

  useEffect(() => {
    if (!liveTick) return;
    const timer = window.setInterval(() => setTickIndex((index) => index + 1), 2500);
    return () => window.clearInterval(timer);
  }, [liveTick]);

  const fire = (eventId: string) => {
    const event = events.find((candidate) => candidate.id === eventId);
    if (event) setActiveInsert(freshEvent(event));
  };
  const onInsertDone = useCallback(() => setActiveInsert(null), []);
  const onIntroDone = useCallback(() => setPhase('live'), []);
  const onRecapDone = useCallback(() => setPhase('live'), []);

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
    <LiveShow
      model={model}
      activeInsert={activeInsert}
      onInsertDone={onInsertDone}
      ownerMedia={MOCK_OWNER_MEDIA}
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
        </span>
      }
      onExit={() => window.history.back()}
    />
  );

  // Ohne Toolbar: Playwright stellt die Fenstergröße selbst ein.
  if (bare) return show;

  const groups = ['Takeover', 'Bauchbinde', 'Eck-Insert'] as const;
  const toggle = (id: string) => setOverrides((previous) => ({ ...previous, [id]: !features.isEnabled(id) }));

  return (
    <div className="lsp">
      <style>{PREVIEW_CSS}</style>
      <header className="lsp-toolbar">
        <strong>Live-Show Vorschau</strong>
        <span className="lsp-group">
          <button type="button" onClick={() => setPhase('intro')}>Intro</button>
          <button type="button" onClick={() => setPhase('live')}>Live</button>
          <button type="button" onClick={() => setPhase('recap')}>Recap</button>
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
          <label><input type="checkbox" checked={features.isEnabled('spotlightRotation')} onChange={() => toggle('spotlightRotation')} /> Rotation</label>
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
.lsp-toolbar button:active { transform: scale(0.97); }
.lsp-toolbar label { display: inline-flex; gap: 0.25rem; align-items: center; color: var(--muted); }
.lsp-stage { position: relative; flex: 1 1 auto; min-height: 0; display: grid; place-items: center; overflow: hidden; padding: 0.75rem; }
.lsp-frame { position: relative; flex: none; overflow: hidden; transform-origin: center; box-shadow: 0 0 0 1px var(--border), 0 1rem 3rem rgba(0, 0, 0, 0.5); }
.lsp-frame-fill { width: 100%; height: 100%; transform: translateZ(0); }
.lsp-sim-controls { display: inline-flex; align-items: center; gap: 0.6em; color: var(--muted); }
.lsp-sim-controls button { font: inherit; color: var(--text); background: var(--surface-2); border: 1px solid var(--border); border-radius: 0.4em; padding: 0.2em 0.6em; cursor: pointer; }
`;
