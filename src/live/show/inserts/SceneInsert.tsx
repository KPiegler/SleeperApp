import { useEffect, useState, type ReactNode } from 'react';
import { motion, usePresenceData, useReducedMotionConfig } from 'motion/react';
import { AnimatedNumber } from '../AnimatedNumber';
import { formatPercent, formatPoints } from '../format';
import { Headshot, TeamAvatar } from '../media';
import type { InsertFantasyTeam, InsertPerson } from './insertContent';
import { insertExit, type InsertEntrance, type InsertExit } from './insertMotion';
import type { SceneCause, SceneContent } from './sceneContent';

/**
 * Vollbild-Szenen für Swing, Führungswechsel, Vorentscheidung, Playoff-Rennen und Big Play
 * (sketch-v15, nach unslop/impeccable-Review): Teamfarben-Band nur am rechten Rand, Inhalt auf ruhigem
 * Navy, je Alert eine eigene Form, Farbe = Team, das profitiert. Nur transform/opacity werden animiert;
 * bei reduzierter Bewegung steht sofort der Endzustand.
 */

const OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EXIT_IN: [number, number, number, number] = [0.64, 0, 0.78, 0];
const SNAP: [number, number, number, number] = [0.34, 1.56, 0.64, 1];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
/** Eine Show-Einheit (--u = Bühnenhöhe / 1080) in px; die Bühne füllt das Fenster. */
function unit(): number {
  return typeof window === 'undefined' ? 1 : window.innerHeight / 1080;
}

/** Ab hier passiert die Kernaussage (Kippen, Überholen, Klettern). */
const BEAT = 1.6;

function Reveal({ delay, children, className, y = 24 }: { delay: number; children: ReactNode; className?: string; y?: number }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, transform: `translateY(${y}px)` }} animate={{ opacity: 1, transform: 'translateY(0px)' }} transition={{ delay, duration: 0.45, ease: OUT }}>
      {children}
    </motion.div>
  );
}

function Avatar({ team, className }: { team: InsertFantasyTeam; className: string }) {
  return <TeamAvatar className={className} name={team.teamName} imageUrl={team.imageUrl} accent={team.accent} />;
}

function Photo({ person, className }: { person: InsertPerson; className: string }) {
  return <Headshot className={className} url={person.headshotUrl} fallbackUrl={person.headshotFallbackUrl} logo={person.position === 'DEF'} nflTeam={person.nflTeam} name={person.name} />;
}

/** Großes Wort, Buchstabe für Buchstabe: fällt von oben ein, beim Szenenwechsel unten raus (Sketch v17). */
function Word({ text, delay }: { text: string; delay: number }) {
  const exit = insertExit(usePresenceData() as InsertExit | undefined);
  return (
    <div className="ls-sc-word" aria-label={text}>
      {[...text].map((letter, index) => (
        <motion.span
          key={`${index}-${letter}`}
          aria-hidden
          className="ls-sc-letter"
          initial={{ opacity: 0, transform: 'translateY(-70px) rotate(-6deg)' }}
          animate={{ opacity: 1, transform: 'translateY(0px) rotate(0deg)' }}
          exit={exit === 'swap' ? { opacity: 0, transform: 'translateY(60px) rotate(6deg)', transition: { duration: 0.26, delay: index * 0.014, ease: EXIT_IN } } : undefined}
          transition={{ delay: delay + index * 0.022, duration: 0.44, ease: SNAP }}
        >
          {letter === ' ' ? '\u00a0' : letter}
        </motion.span>
      ))}
    </div>
  );
}

/**
 * Rahmen aller Szenen. entrance swap: Bänder schieben sich über die alte Szene, Hintergrund erst danach
 * (die alte fällt sichtbar weg). Exit je nach Übergang: out = ausblenden, swap = Wort fällt raus, Inhalt
 * gleitet weg, cover = verschwindet unter Platte/Stinger.
 */
function Frame({ colors, kicker, word, children, entrance }: { colors: [string, string]; kicker: ReactNode; word: string; children: ReactNode; entrance: InsertEntrance }) {
  const exit = insertExit(usePresenceData() as InsertExit | undefined);
  const swapIn = entrance === 'swap';
  const base = swapIn ? 0.38 : 0.15;
  const rootExit =
    exit === 'cover'
      ? { opacity: 0, transition: { duration: 0, delay: 0.38 } }
      : exit === 'swap'
        ? { opacity: [1, 1, 0], transition: { duration: 0.6, times: [0, 0.95, 1] } }
        : { opacity: 0, transition: { duration: 0.25, ease: EXIT_IN } };
  return (
    <motion.div className="ls-sc" initial={{ opacity: swapIn ? 1 : 0 }} animate={{ opacity: 1 }} exit={rootExit} transition={{ duration: 0.25 }}>
      <motion.span className="ls-sc-bg" initial={{ opacity: swapIn ? 0 : 1 }} animate={{ opacity: 1 }} transition={{ delay: swapIn ? 0.32 : 0, duration: 0.12 }} />
      {[colors[0], colors[1], null].map((color, index) => (
        <motion.span
          key={index}
          className={`ls-sc-band is-${index}`}
          style={color ? { background: color } : undefined}
          initial={{ transform: `skewX(-14deg) translateX(${swapIn ? 130 : 110}%)` }}
          animate={{ transform: 'skewX(-14deg) translateX(0%)' }}
          transition={{ delay: (swapIn ? 0 : 0.06) + index * (swapIn ? 0.05 : 0.06), duration: swapIn ? 0.52 : 0.6, ease: OUT }}
        />
      ))}
      <div className="ls-sc-stage">
        <motion.div
          className="ls-sc-kicker"
          initial={{ opacity: 0, transform: swapIn ? 'translateX(40px)' : 'translateX(0px)' }}
          animate={{ opacity: 1, transform: 'translateX(0px)' }}
          exit={exit === 'swap' ? { opacity: 0, transition: { duration: 0.2, ease: EXIT_IN } } : undefined}
          transition={{ delay: swapIn ? 0.38 : 0.3, duration: 0.36, ease: OUT }}
        >
          {kicker}
        </motion.div>
        <Word text={word} delay={base} />
        <motion.div
          className="ls-sc-content"
          initial={swapIn ? { opacity: 0, transform: 'translateX(100px)' } : false}
          animate={{ opacity: 1, transform: 'translateX(0px)' }}
          exit={exit === 'swap' ? { opacity: 0, transform: 'translateX(-80px)', transition: { duration: 0.3, ease: EXIT_IN } } : undefined}
          transition={{ delay: swapIn ? 0.54 : 0, duration: 0.48, ease: OUT }}
        >
          {children}
        </motion.div>
      </div>
    </motion.div>
  );
}

function Kicker({ team, text }: { team: InsertFantasyTeam | null; text: string }) {
  return (
    <>
      {team && <Avatar team={team} className="ls-sc-kicker-avatar" />}
      {text}
    </>
  );
}

function Cause({ cause, delay }: { cause: SceneCause; delay: number }) {
  return (
    <Reveal delay={delay} className="ls-sc-why">
      {cause.person && <Photo person={cause.person} className="ls-sc-why-photo" />}
      <span className="ls-sc-why-tag">{cause.label}</span>
      {cause.person && <span>{cause.person.name}</span>}
      {cause.points != null && <span className="ls-sc-why-pts">{cause.points >= 0 ? '+' : ''}{formatPoints(cause.points)}</span>}
    </Reveal>
  );
}

function Swing({ scene, entrance }: { entrance: InsertEntrance; scene: Extract<SceneContent, { kind: 'swing' }> }) {
  const { gainer, other } = scene;
  return (
    <Frame entrance={entrance} colors={[gainer.accent, other.accent]} kicker={<Kicker team={gainer} text={`${gainer.ownerName} · ${gainer.teamName}`} />} word={`${gainer.ownerName} dreht es`}>
      <div className="ls-sc-sw-ends">
        <Reveal delay={0.4} className="ls-sc-sw-end is-loser">
          <Avatar team={other} className="ls-sc-sw-avatar" />
          <div>
            <div className="ls-sc-sw-name">{other.ownerName}</div>
            <AnimatedNumber className="ls-sc-sw-pct" value={(1 - scene.to) * 100} from={(1 - scene.from) * 100} decimals={0} delay={BEAT} duration={1.2} />
            <span className="ls-sc-sw-unit"> %</span>
          </div>
        </Reveal>
        <Reveal delay={0.48} className="ls-sc-sw-end is-right">
          <Avatar team={gainer} className="ls-sc-sw-avatar" />
          <div>
            <div className="ls-sc-sw-name">{gainer.ownerName}</div>
            <AnimatedNumber className="ls-sc-sw-pct" value={scene.to * 100} from={scene.from * 100} decimals={0} delay={BEAT} duration={1.2} />
            <span className="ls-sc-sw-unit"> %</span>
          </div>
        </Reveal>
      </div>
      <Reveal delay={0.56} y={0} className="ls-sc-sw-bar-wrap">
        <div className="ls-sc-sw-bar" style={{ background: gainer.accent }}>
          <motion.span
            className="ls-sc-sw-fill"
            style={{ background: other.accent }}
            initial={{ transform: `scaleX(${1 - scene.from})` }}
            animate={{ transform: `scaleX(${1 - scene.to})` }}
            transition={{ delay: BEAT, duration: 1.2, ease: OUT }}
          />
        </div>
        <span className="ls-sc-sw-mark" style={{ left: `${(1 - scene.from) * 100}%` }} />
      </Reveal>
      {scene.cause && <Cause cause={scene.cause} delay={1.4} />}
    </Frame>
  );
}

function Lead({ scene, entrance }: { entrance: InsertEntrance; scene: Extract<SceneContent, { kind: 'lead' }> }) {
  const reduce = useReducedMotionConfig();
  const { leader, trailer } = scene;
  const max = Math.max(...scene.to, ...scene.from) * 1.08 || 1;
  const swapAt = BEAT + 0.7;
  const lane = (team: InsertFantasyTeam, from: number, to: number, startsOnTop: boolean, isLeader: boolean) => (
    <motion.div
      key={team.rosterId}
      className="ls-sc-lane"
      style={{ top: startsOnTop ? 0 : 'calc(var(--u) * 180)' }}
      initial={{ transform: 'translateY(0px)' }}
      animate={{ transform: `translateY(${startsOnTop === isLeader ? 0 : (isLeader ? -180 : 180) * unit()}px)` }}
      transition={{ delay: reduce ? 0 : swapAt, duration: 0.5, ease: OUT }}
    >
      <Avatar team={team} className="ls-sc-lane-avatar" />
      <div className="ls-sc-lane-track">
        <motion.span
          className="ls-sc-lane-bar"
          initial={{ transform: `scaleX(${from / max})`, background: isLeader && startsOnTop ? team.accent : 'var(--sc-trail)' }}
          animate={{ transform: `scaleX(${to / max})`, background: isLeader ? team.accent : 'var(--sc-trail)' }}
          transition={{ delay: BEAT, duration: 0.9, ease: OUT }}
        />
        <span className={`ls-sc-lane-val ${isLeader ? '' : 'is-trailing'}`}>
          <AnimatedNumber className="ls-sc-lane-score" value={to} from={from} delay={BEAT} duration={0.9} />
          <span className="ls-sc-lane-name">{team.ownerName}</span>
        </span>
      </div>
    </motion.div>
  );
  // Vorher lag der jetzige Verfolger vorn (oben); der neue Führende startet unten und zieht vorbei.
  const leaderWasAhead = scene.from[0] > scene.from[1];
  return (
    <Frame
      entrance={entrance}
      colors={[leader.accent, trailer.accent]}
      kicker={<Kicker team={leader} text={`${leader.ownerName} · ${scene.flipCount}. Wechsel heute`} />}
      word="Führungswechsel"
    >
      <Reveal delay={0.4} className="ls-sc-lanes">
        {lane(trailer, scene.from[1], scene.to[1], !leaderWasAhead, false)}
        {lane(leader, scene.from[0], scene.to[0], leaderWasAhead, true)}
      </Reveal>
      {scene.cause && <Cause cause={scene.cause} delay={0.9} />}
    </Frame>
  );
}

function Decided({ scene, entrance }: { entrance: InsertEntrance; scene: Extract<SceneContent, { kind: 'decided' }> }) {
  const { leader, trailer } = scene;
  const max = Math.max(leader.points, scene.best) * 1.14 || 1;
  const part = (value: number) => value / max;
  return (
    <Frame entrance={entrance} colors={[leader.accent, trailer.accent]} kicker={<Kicker team={leader} text={`${leader.ownerName} · ${leader.teamName}`} />} word="Vorentscheidung">
      <Reveal delay={0.4} className="ls-sc-score">
        <span className="ls-sc-score-lead">{formatPoints(leader.points)}</span>
        <span className="ls-sc-score-sep">:</span>
        <span className="ls-sc-score-trail">{formatPoints(trailer.points)}</span>
      </Reveal>
      <Reveal delay={0.55} className="ls-sc-goal">
        <div className="ls-sc-goal-track">
          <motion.span
            className="ls-sc-goal-best"
            style={{ background: trailer.accent }}
            initial={{ transform: `scaleX(${part(trailer.points)})` }}
            animate={{ transform: `scaleX(${part(scene.best)})` }}
            transition={{ delay: BEAT, duration: 1.1, ease: OUT }}
          />
          <span className="ls-sc-goal-now" style={{ background: trailer.accent, transform: `scaleX(${part(trailer.points)})` }} />
        </div>
        <span className="ls-sc-goal-line" style={{ left: `${part(leader.points) * 100}%` }}>
          <span>
            {leader.ownerName} {formatPoints(leader.points)}
          </span>
        </span>
        <Reveal delay={BEAT + 1.1} y={0} className="ls-sc-goal-gap">
          {trailer.ownerName} bestenfalls ~{Math.round(scene.best)} · <b>fehlen {Math.ceil(leader.points - scene.best)}</b>
        </Reveal>
      </Reveal>
      {scene.winProbability != null && (
        <Reveal delay={0.7} className="ls-sc-verdict">
          {formatPercent(scene.winProbability)} <span>Siegchance {leader.ownerName}</span>
        </Reveal>
      )}
    </Frame>
  );
}

/** Owner 2026-11-28 (FEEDBACK-1 L2): langsam genug, um jeden Platzwechsel zu verfolgen. */
const PO_ROW = 100;
const PO_LIFT = 0.45;
const PO_TRAVEL = 2.0;
const PO_SHIFT = 1.4;
const PO_STAGGER = 0.16;
const PO_FALLER_DELAY = 0.3;

function Playoff({ scene, entrance }: { scene: Extract<SceneContent, { kind: 'playoff' }>; entrance: InsertEntrance }) {
  const reduce = useReducedMotionConfig();
  // Erst die alte Reihenfolge zeigen, ab BEAT die neue; spätere Wechsel im selben Moment sortieren live um.
  const [settled, setSettled] = useState(reduce ?? false);
  useEffect(() => {
    if (settled) return;
    const timer = window.setTimeout(() => setSettled(true), BEAT * 1000);
    return () => window.clearTimeout(timer);
  }, [settled]);
  const seatOf = (row: (typeof scene.rows)[number]) => (settled ? row.seedAfter : row.seedBefore);
  const seats = scene.rows.flatMap((row) => [row.seedBefore, row.seedAfter]);
  const firstSeed = Math.min(...seats);
  const visibleRows = Math.min(8, Math.max(...seats) - firstSeed + 1);
  const moverIds = new Map(scene.movers.map((mover) => [mover.team.rosterId, mover.direction]));
  const orderKey = scene.rows.map((row) => `${row.rosterId}:${seatOf(row)}`).join(',');
  const cutTop = (scene.cutAfterSeed - firstSeed + 1) * PO_ROW - 4;
  return (
    <Frame entrance={entrance} colors={[scene.team.accent, '#f4f6fb']} kicker={<Kicker team={scene.team} text={scene.kicker} />} word={scene.word}>
      <div className="ls-sc-po">
        <Reveal delay={0.4} className="ls-sc-po-movers">
          {scene.movers.map((mover) => (
            <div key={mover.team.rosterId} className={`ls-sc-po-mover is-${mover.direction}`}>
              <Avatar team={mover.team} className="ls-sc-po-avatar" />
              <div className="ls-sc-po-move">
                <span className="ls-sc-po-arrow">{mover.direction === 'up' ? '↗' : '↘'}</span>
                <AnimatedNumber className="ls-sc-po-seed-no" value={settled ? mover.seedTo : mover.seedFrom} from={mover.seedFrom} decimals={0} duration={PO_TRAVEL} delay={PO_LIFT} />
                <small>{mover.label}</small>
              </div>
            </div>
          ))}
          <div className="ls-sc-po-note">Linie = Top {scene.cutAfterSeed}</div>
        </Reveal>
        <div className="ls-sc-po-rows" style={{ height: `calc(var(--u) * ${visibleRows * PO_ROW})` }}>
          {scene.rows.map((row, index) => {
            const direction = moverIds.get(row.rosterId);
            const moved = row.seedBefore !== row.seedAfter;
            const delta = row.seedBefore - row.seedAfter;
            const travel = direction
              ? { duration: PO_LIFT + PO_TRAVEL, delay: direction === 'down' ? PO_FALLER_DELAY : 0, ease: IN_OUT }
              : { duration: PO_SHIFT, delay: PO_LIFT + 0.2 + Math.abs(delta) * PO_STAGGER, ease: IN_OUT };
            return (
              <motion.div
                key={row.rosterId}
                layout={!reduce}
                className={`ls-sc-po-row ${direction === 'up' ? 'is-climber' : direction === 'down' ? 'is-faller' : ''}`}
                style={{ top: `calc(var(--u) * ${(seatOf(row) - firstSeed) * PO_ROW})` }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ opacity: { delay: 0.45 + index * 0.05, duration: 0.35 }, layout: travel }}
              >
                {/* Mover hebt sich vor der Wanderung an (Lift), Faller duckt sich. */}
                <motion.span
                  key={orderKey}
                  className="ls-sc-po-lift"
                  initial={{ transform: 'scale(1)' }}
                  animate={direction && settled && moved ? { transform: ['scale(1)', `scale(${direction === 'up' ? 1.04 : 0.97})`, `scale(${direction === 'up' ? 1.04 : 0.97})`, 'scale(1)'] } : { transform: 'scale(1)' }}
                  transition={{ duration: PO_LIFT + PO_TRAVEL, times: [0, PO_LIFT / (PO_LIFT + PO_TRAVEL), 0.92, 1], delay: direction === 'down' ? PO_FALLER_DELAY : 0 }}
                >
                  {/* Platznummer rollt erst mitten in der Wanderung um, nicht schon beim Anheben. */}
                  <AnimatedNumber className="ls-sc-po-no" value={seatOf(row)} from={row.seedBefore} decimals={0} delay={PO_LIFT + PO_TRAVEL * 0.55} duration={0.3} />
                  <TeamAvatar className="ls-sc-po-row-avatar" name={row.teamName} imageUrl={row.avatarUrl} accent={row.accent} />
                  <span className="ls-ellipsis">{row.teamName}</span>
                  <span className="ls-sc-po-rec">{row.record}</span>
                  <motion.span
                    className={`ls-sc-po-delta ${delta > 0 ? 'is-up' : 'is-down'}`}
                    initial={{ opacity: 0, transform: 'scale(1.8)' }}
                    animate={settled && delta !== 0 ? { opacity: 1, transform: 'scale(1)' } : { opacity: 0, transform: 'scale(1.8)' }}
                    transition={{ delay: PO_LIFT + PO_TRAVEL - 0.1, duration: 0.42, ease: SNAP }}
                  >
                    {delta !== 0 && `${delta > 0 ? '▲' : '▼'}${Math.abs(delta)}`}
                  </motion.span>
                </motion.span>
              </motion.div>
            );
          })}
          <motion.span
            key={orderKey}
            className="ls-sc-po-cut"
            style={{ top: `calc(var(--u) * ${cutTop})` }}
            initial={{ transform: settled ? 'scaleX(1) scaleY(1)' : 'scaleX(0) scaleY(1)' }}
            animate={settled ? { transform: ['scaleX(1) scaleY(1)', 'scaleX(1) scaleY(3)', 'scaleX(1) scaleY(1)'] } : { transform: 'scaleX(1) scaleY(1)' }}
            transition={settled ? { delay: PO_LIFT + PO_TRAVEL * 0.45, duration: 0.52 } : { delay: 0.7, duration: 0.5, ease: OUT }}
          />
        </div>
      </div>
    </Frame>
  );
}

const BIG_PLAY_WORD = { LONG_PLAY: 'Big Play', INT: 'Interception', FUMBLE_LOST: 'Fumble' } as const;
const END_ZONE = 8.33;
const yardX = (yard: number) => END_ZONE + yard * ((100 - 2 * END_ZONE) / 100);

function BigPlay({ scene, entrance }: { entrance: InsertEntrance; scene: Extract<SceneContent, { kind: 'bigPlay' }> }) {
  const { person, team, run } = scene;
  return (
    <Frame entrance={entrance} colors={scene.teamColors} kicker={<Kicker team={null} text={[scene.nflTeam, BIG_PLAY_WORD[scene.playKind]].filter(Boolean).join(' · ')} />} word={BIG_PLAY_WORD[scene.playKind]}>
      <Reveal delay={0.35} className="ls-sc-bp">
        {person && <Photo person={person} className="ls-sc-bp-photo" />}
        <div>
          {run ? (
            <div className="ls-sc-bp-yds">
              <AnimatedNumber className="ls-sc-bp-yds-no" value={run.yards} from={0} decimals={0} delay={BEAT} duration={1.2} />
              <span>Yards{person ? ` · ${person.name}` : ''}</span>
            </div>
          ) : (
            person && <div className="ls-sc-bp-name">{person.name}</div>
          )}
          {team && (
            <div className="ls-sc-bp-for">
              <Avatar team={team} className="ls-sc-bp-avatar" />
              <span>{team.ownerName}</span>
              {scene.points != null && <span className={scene.points >= 0 ? 'ls-sc-up' : 'ls-sc-down'}>{scene.points >= 0 ? '+' : ''}{formatPoints(scene.points)}</span>}
            </div>
          )}
        </div>
      </Reveal>
      {run && (
        <Reveal delay={0.5} className="ls-sc-field">
          <span className="ls-sc-ez is-own" style={{ background: scene.teamColors[0] }}>{scene.nflTeam}</span>
          <span className="ls-sc-ez is-opp" />
          {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((yard) => (
            <span key={yard} className="ls-sc-yl" style={{ left: `${yardX(yard)}%` }}>
              <span>{yard <= 50 ? yard : 100 - yard}</span>
            </span>
          ))}
          <motion.span
            className="ls-sc-run"
            style={{ left: `${yardX(run.fromYard)}%`, width: `${yardX(run.toYard) - yardX(run.fromYard)}%` }}
            initial={{ transform: 'scaleX(0)' }}
            animate={{ transform: 'scaleX(1)' }}
            transition={{ delay: BEAT, duration: 1.2, ease: OUT }}
          />
          {person && (
            <motion.span
              className="ls-sc-ball"
              style={{ left: `${yardX(run.fromYard)}%` }}
              initial={{ transform: 'translateX(0cqw)' }}
              animate={{ transform: `translateX(${(yardX(run.toYard) - yardX(run.fromYard))}cqw)` }}
              transition={{ delay: BEAT, duration: 1.2, ease: OUT }}
            >
              <Photo person={person} className="ls-sc-ball-photo" />
            </motion.span>
          )}
        </Reveal>
      )}
    </Frame>
  );
}

export function SceneInsert({ scene, entrance = 'fresh' }: { scene: SceneContent; entrance?: InsertEntrance }) {
  switch (scene.kind) {
    case 'swing':
      return <Swing scene={scene} entrance={entrance} />;
    case 'lead':
      return <Lead scene={scene} entrance={entrance} />;
    case 'decided':
      return <Decided scene={scene} entrance={entrance} />;
    case 'playoff':
      return <Playoff scene={scene} entrance={entrance} />;
    case 'bigPlay':
      return <BigPlay scene={scene} entrance={entrance} />;
  }
}
