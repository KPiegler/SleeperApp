import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotionConfig, useTransform } from 'motion/react';
import type { AlertMoment } from '../../events/moments';
import type { LiveEvent } from '../../events/types';
import { ShowTransition } from '../ShowTransition';
import { TRANSITION_TIMING, type TransitionRun } from '../useShowTransition';
import { ChipRail } from './ChipRail';
import { describeChip } from './chipContent';
import { describeInsert, type InsertContext } from './insertContent';
import {
  classifyTransition,
  COVER_HOLD_MS,
  COVER_MS,
  entranceFor,
  exitFor,
  momentDurationMs,
  type InsertEntrance,
  type InsertExit,
  type InsertFamily,
} from './insertMotion';
import { PanelInsert } from './PanelInsert';
import { SceneInsert } from './SceneInsert';
import { describeScene, isSceneEvent, type SceneContent } from './sceneContent';
import { chipsBesideStory, describeStory, isStoryTakeover, type PlayStory } from './storyContent';
import { TakeoverInsert } from './TakeoverInsert';

const DEFAULT_INSERT_SECONDS = { takeover: 7, lowerThird: 6, cornerBug: 5.5 } as const;
/** Vollbild-Szenen brauchen Aufbau (1,6 s), Kernmoment (~1,2 s) und Stehzeit zum Lesen. */
const SCENE_SECONDS = 7.5;
/** Playoff-Tabelle: Aufbau + langsame Platzwechsel (FEEDBACK-1 L2) + Lesezeit. */
const PLAYOFF_SCENE_SECONDS = 9;
const SLAM: [number, number, number, number] = [0.7, 0, 0.84, 0];
const OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/** Zweiter Beat (Spielzug-Story, sketch-v18) braucht so viel mehr Standzeit. */
export const STORY_EXTRA_SECONDS = 3;
/** INT, verlorener Fumble, Bank-Check als Takeover mit Story. */
const STORY_TAKEOVER_SECONDS = 8;

export function insertDurationSec(event: LiveEvent, touchdownSec: number, hasStory = false): number {
  if (event.type === 'touchdown') return touchdownSec + (hasStory ? STORY_EXTRA_SECONDS : 0);
  if (hasStory && isStoryTakeover(event)) return STORY_TAKEOVER_SECONDS;
  if (event.type === 'playoffRace') return PLAYOFF_SCENE_SECONDS;
  if (isSceneEvent(event)) return SCENE_SECONDS;
  return DEFAULT_INSERT_SECONDS[event.style];
}

/**
 * Wie lange der laufende Moment steht: Schlagzeile + 2 s je Chip (höchstens 12 s), neu ab einem Upgrade.
 * Danach `onInsertDone` sofort: der Controller schließt den nächsten Moment direkt an oder blendet aus.
 */
export function useInsertVisibility(moment: AlertMoment | null, onInsertDone: () => void, touchdownSec: number, hasStory = false) {
  const onDoneRef = useRef(onInsertDone);
  onDoneRef.current = onInsertDone;
  const startRef = useRef<{ key: string; at: number } | null>(null);
  const headlineKey = moment ? `${moment.id}|${moment.headline.id}` : null;
  if (headlineKey && startRef.current?.key !== headlineKey) startRef.current = { key: headlineKey, at: Date.now() };
  const totalMs = moment ? momentDurationMs(insertDurationSec(moment.headline, touchdownSec, hasStory) * 1000, moment.chips.length) : 0;
  const startedAt = startRef.current?.at ?? 0;

  useEffect(() => {
    if (!headlineKey) return;
    const timer = window.setTimeout(() => onDoneRef.current(), Math.max(0, startedAt + totalMs - Date.now()));
    return () => window.clearTimeout(timer);
  }, [headlineKey, startedAt, totalMs]);

  return { visible: moment, durationSec: totalMs / 1000, startedAt };
}

interface Shown {
  moment: AlertMoment;
  family: InsertFamily;
  scene: SceneContent | null;
  entrance: InsertEntrance;
  /** Nach einem Upgrade: dieser Chip landet als abgestufter Titel. */
  landingId: string | null;
}

type Cover =
  | { id: number; kind: 'upgrade'; color: string; seam: string; flyer: { text: string; from: InsertFamily; to: InsertFamily } }
  | { id: number; kind: 'transition'; run: TransitionRun };

function describe(moment: AlertMoment, context: InsertContext): { family: InsertFamily; scene: SceneContent | null } {
  const headline = moment.headline;
  // INT, verlorener Fumble, Bank-Check: Takeover mit Spielzug-Story (sketch-v18), solange die Story-Daten reichen.
  if (isStoryTakeover(headline) && describeStory(moment, context)) return { family: 'takeover', scene: null };
  if (isSceneEvent(headline)) {
    try {
      return { family: 'scene', scene: describeScene(headline, context, moment.members) };
    } catch {
      // Unvollständige Daten (z.B. Matchup nicht im Modell): klassisches Panel statt nichts.
    }
  }
  return { family: headline.style === 'takeover' ? 'takeover' : 'panel', scene: null };
}

/**
 * Ein Moment auf dem Screen und jeder Übergang dazwischen (Sketch v17): Chip dockt an, Upgrade-Platte mit
 * fliegendem Titel, Tausch im stehenden Rahmen, Stinger/Band bei anderer Art. Szene (Swing, Führung,
 * Vorentscheidung, Playoff, Big Play) bzw. Takeover = Vollbild; alles andere = großes Panel.
 */
export function InsertLayer({
  visible,
  startedAt,
  durationSec,
  context,
  heroPlayerId,
  finalMatchupId,
}: {
  visible: AlertMoment | null;
  startedAt: number;
  durationSec: number;
  context: InsertContext;
  /** Foto/Nummer kommen per Shared Layout aus der Live-Zeile (nur wenn sie zu sehen ist). */
  heroPlayerId: string | null;
  /** Scores kommen per Shared Layout aus dem Spotlight. */
  finalMatchupId: number | null;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [exitKind, setExitKind] = useState<InsertExit>('out');
  const [cover, setCover] = useState<Cover | null>(null);
  const shownRef = useRef<Shown | null>(null);
  shownRef.current = shown;
  const coverCounter = useRef(0);
  const contextRef = useRef(context);
  contextRef.current = context;

  const visibleKey = visible ? `${visible.id}|${visible.revision}` : null;
  useEffect(() => {
    const current = shownRef.current;
    if (!visible) {
      setExitKind('out');
      setShown(null);
      return;
    }
    const described = describe(visible, contextRef.current);
    const transition = classifyTransition(current, { moment: visible, family: described.family });
    const exit = exitFor(transition);
    const next: Shown = { moment: visible, ...described, entrance: entranceFor(transition), landingId: transition === 'upgrade' ? visible.upgradedFrom?.id ?? null : current?.landingId ?? null };
    if (transition === 'enter' || transition === 'enrich') {
      setShown(transition === 'enrich' && current ? { ...next, entrance: current.entrance } : next);
      return;
    }
    setExitKind(exit);
    if (transition === 'swap') {
      setShown(next);
      return;
    }
    coverCounter.current += 1;
    const id = coverCounter.current;
    let coverMs = COVER_MS;
    let totalMs = COVER_MS + COVER_HOLD_MS + 520;
    if (transition === 'upgrade' && current && visible.upgradedFrom) {
      const content = describeInsert(visible.headline, contextRef.current);
      setCover({
        id,
        kind: 'upgrade',
        color: content.primary,
        seam: content.secondary,
        flyer: { text: describeChip(visible.upgradedFrom, contextRef.current).label, from: current.family, to: described.family },
      });
    } else {
      const style = transition === 'stinger' ? 'stinger' : 'wipe';
      coverMs = TRANSITION_TIMING[style].coverMs;
      totalMs = TRANSITION_TIMING[style].totalMs;
      // Insert-Übergabe behält die kurze Standard-Dauer; die längere Namens-Stehzeit gilt nur für Matchup-Wechsel der Show.
      setCover({ id, kind: 'transition', run: { id, style, totalMs, target: style === 'stinger' ? { view: 'spotlight', matchupId: visible.headline.matchupId } : { view: 'conference', matchupId: null } } });
    }
    const swapTimer = window.setTimeout(() => setShown(next), coverMs);
    const clearTimer = window.setTimeout(() => setCover((active) => (active?.id === id ? null : active)), totalMs);
    return () => {
      window.clearTimeout(swapTimer);
      window.clearTimeout(clearTimer);
    };
    // Nur bei neuem Moment/neuer Revision; der Kontext ändert sich mit jedem Datenupdate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  // Inhalt mit frischen Daten (Punkte, Fotos) neu beschreiben, ohne Übergang auszulösen.
  const content = useMemo(() => (shown ? describeInsert(shown.moment.headline, context) : null), [shown, context]);
  const scene = useMemo(() => (shown?.family === 'scene' ? describe(shown.moment, context).scene ?? shown.scene : null), [shown, context]);
  const story = useMemo<PlayStory | null>(() => (shown?.family === 'takeover' ? describeStory(shown.moment, context) : null), [shown, context]);
  const chips = useMemo(() => (shown ? chipsBesideStory(story, shown.moment.chips).map((chip) => describeChip(chip, context)) : []), [shown, story, context]);
  const headline = shown?.moment.headline;

  return (
    <div className="ls-insert-layer">
      <AnimatePresence custom={exitKind}>
        {shown && headline && scene && <SceneInsert key={headline.id} scene={scene} entrance={shown.entrance} />}
        {shown && headline && !scene && content && shown.family === 'takeover' && (
          <TakeoverInsert
            key={headline.id}
            content={content}
            sharedHero={heroPlayerId != null && heroPlayerId === content.person?.playerId}
            sharedScoresMatchupId={finalMatchupId}
            story={story}
          />
        )}
        {shown && headline && !scene && content && shown.family === 'panel' && (
          <PanelInsert key={headline.id} event={headline} content={content} durationSec={durationSec} />
        )}
      </AnimatePresence>

      <AnimatePresence custom={exitKind}>
        {shown && chips.length > 0 && <ChipRailSlot key={shown.moment.id} chips={chips} family={shown.family} landingId={shown.landingId} />}
      </AnimatePresence>

      {shown && <InsertTimer key={shown.moment.id} startedAt={startedAt} totalMs={durationSec * 1000} />}

      {cover?.kind === 'upgrade' && <UpgradeCover key={cover.id} color={cover.color} seam={cover.seam} />}
      {cover?.kind === 'upgrade' && <DemoteFlyer key={`fly-${cover.id}`} {...cover.flyer} />}
      {cover?.kind === 'transition' && <ShowTransition run={cover.run} matchups={context.model.matchups} />}
    </div>
  );
}

function ChipRailSlot(props: Parameters<typeof ChipRail>[0]) {
  return (
    <motion.div className="ls-chips-slot" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
      <ChipRail {...props} />
    </motion.div>
  );
}

/** Restzeit-Balken: Chips geben sichtbar Zeit dazu (kurzer Ruck nach rechts), dann läuft er weiter. */
function InsertTimer({ startedAt, totalMs }: { startedAt: number; totalMs: number }) {
  const progress = useMotionValue(1);
  const transform = useTransform(progress, (value) => `scaleX(${value})`);
  useEffect(() => {
    const remainingMs = Math.max(0, startedAt + totalMs - Date.now());
    const target = totalMs > 0 ? remainingMs / totalMs : 0;
    let run = animate(progress, target, { duration: 0.38, ease: [0.34, 1.56, 0.64, 1] });
    run.then(() => {
      run = animate(progress, 0, { duration: Math.max(0, remainingMs - 380) / 1000, ease: 'linear' });
    });
    return () => run.stop();
  }, [startedAt, totalMs, progress]);
  return <motion.span className="ls-insert-timer" style={{ transform }} />;
}

/** Upgrade: rote (Team-)Platte wischt von links über alles, steht kurz, reißt nach rechts auf. */
function UpgradeCover({ color, seam }: { color: string; seam: string }) {
  const reduce = useReducedMotionConfig();
  const cover = COVER_MS / 1000;
  const hold = COVER_HOLD_MS / 1000;
  const open = 0.52;
  const total = cover + hold + open;
  return (
    <motion.span
      className="ls-upgrade-cover"
      style={{ '--cover-color': color, '--cover-seam': seam } as CSSProperties}
      initial={{ transform: 'skewX(-14deg) translateX(-110%)', opacity: reduce ? 0 : 1 }}
      animate={
        reduce
          ? { opacity: [0, 1, 1, 0] }
          : { transform: ['skewX(-14deg) translateX(-110%)', 'skewX(-14deg) translateX(0%)', 'skewX(-14deg) translateX(0%)', 'skewX(-14deg) translateX(105%)'] }
      }
      transition={{ duration: total, times: [0, cover / total, (cover + hold) / total, 1], ease: [SLAM, 'linear', OUT] }}
    />
  );
}

/** Wo der große Titel je Art steht und wo der erste Chip andockt (in Show-Einheiten bzw. Bildschirmanteilen; vgl. show.css). */
function titleAnchor(family: InsertFamily, width: number, height: number, unit: number) {
  switch (family) {
    case 'scene':
      return { x: 112 * unit, y: 132 * unit, size: 132 * unit };
    case 'takeover':
      return { x: 0.03 * width, y: 0.19 * height, size: 200 * unit };
    case 'panel':
      return { x: 470 * unit, y: height - 340 * unit, size: 96 * unit };
  }
}

function chipAnchor(family: InsertFamily, width: number, height: number, unit: number) {
  const labelOffset = 92 * unit;
  switch (family) {
    case 'takeover':
      return { x: 0.04 * width + labelOffset, y: 0.52 * height + 20 * unit };
    case 'scene':
      return { x: 112 * unit + labelOffset, y: height - 96 * unit - 64 * unit };
    case 'panel':
      return { x: 140 * unit + labelOffset, y: height - 88 * unit - 380 * unit - 84 * unit };
  }
}

const CHIP_LABEL_SIZE = 38;

/** Demote-Morph: der alte Titel schrumpft im Flug auf die Chip-Position des neuen Inserts. */
function DemoteFlyer({ text, from, to }: { text: string; from: InsertFamily; to: InsertFamily }) {
  const reduce = useReducedMotionConfig();
  const width = typeof window === 'undefined' ? 1920 : window.innerWidth;
  const height = typeof window === 'undefined' ? 1080 : window.innerHeight;
  const unit = height / 1080;
  const start = titleAnchor(from, width, height, unit);
  const end = chipAnchor(to, width, height, unit);
  const scale = (CHIP_LABEL_SIZE * unit) / start.size;
  if (reduce) return null;
  return (
    <motion.span
      className="ls-demote-flyer"
      style={{ fontSize: start.size, left: 0, top: 0 }}
      initial={{ transform: `translate(${start.x}px, ${start.y}px) scale(1)`, opacity: 1 }}
      animate={{ transform: `translate(${end.x}px, ${end.y}px) scale(${scale})`, opacity: [1, 1, 0] }}
      transition={{ transform: { delay: 0.12, duration: 0.9, ease: IN_OUT }, opacity: { duration: 1.16, times: [0, 0.88, 1] } }}
    >
      {text}
    </motion.span>
  );
}
