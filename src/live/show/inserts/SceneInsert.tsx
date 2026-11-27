import type { ReactNode } from 'react';
import { motion, useReducedMotionConfig } from 'motion/react';
import { AnimatedNumber } from '../AnimatedNumber';
import { formatPercent, formatPoints } from '../format';
import { Headshot, TeamAvatar } from '../media';
import type { InsertFantasyTeam, InsertPerson } from './insertContent';
import type { SceneCause, SceneContent } from './sceneContent';

/**
 * Vollbild-Szenen für Swing, Führungswechsel, Vorentscheidung, Playoff-Rennen und Big Play
 * (sketch-v15, nach unslop/impeccable-Review): Teamfarben-Band nur am rechten Rand, Inhalt auf ruhigem
 * Navy, je Alert eine eigene Form, Farbe = Team, das profitiert. Nur transform/opacity werden animiert;
 * bei reduzierter Bewegung steht sofort der Endzustand.
 */

const OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EXIT_IN: [number, number, number, number] = [0.64, 0, 0.78, 0];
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

function Frame({ colors, kicker, word, children }: { colors: [string, string]; kicker: ReactNode; word: string; children: ReactNode }) {
  return (
    <motion.div
      className="ls-sc"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25, ease: EXIT_IN } }}
      transition={{ duration: 0.25 }}
    >
      {[colors[0], colors[1], null].map((color, index) => (
        <motion.span
          key={index}
          className={`ls-sc-band is-${index}`}
          style={color ? { background: color } : undefined}
          initial={{ transform: 'skewX(-14deg) translateX(110%)' }}
          animate={{ transform: 'skewX(-14deg) translateX(0%)' }}
          transition={{ delay: 0.06 + index * 0.06, duration: 0.6, ease: OUT }}
        />
      ))}
      <div className="ls-sc-stage">
        <Reveal delay={0.3} y={0} className="ls-sc-kicker">
          {kicker}
        </Reveal>
        <Reveal delay={0.15} y={16} className="ls-sc-word">
          {word}
        </Reveal>
        <div className="ls-sc-content">{children}</div>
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

function Swing({ scene }: { scene: Extract<SceneContent, { kind: 'swing' }> }) {
  const { gainer, other } = scene;
  return (
    <Frame colors={[gainer.accent, other.accent]} kicker={<Kicker team={gainer} text={`${gainer.ownerName} · ${gainer.teamName}`} />} word={`${gainer.ownerName} dreht es`}>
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

function Lead({ scene }: { scene: Extract<SceneContent, { kind: 'lead' }> }) {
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

function Decided({ scene }: { scene: Extract<SceneContent, { kind: 'decided' }> }) {
  const { leader, trailer } = scene;
  const max = Math.max(leader.points, scene.best) * 1.14 || 1;
  const part = (value: number) => value / max;
  return (
    <Frame colors={[leader.accent, trailer.accent]} kicker={<Kicker team={leader} text={`${leader.ownerName} · ${leader.teamName}`} />} word="Vorentscheidung">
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

const PLAYOFF_WORD = { in: 'Rein in die Playoffs', out: 'Raus aus den Playoffs', clinched: 'Playoffs sicher', eliminated: 'Playoffs vorbei' } as const;

function Playoff({ scene }: { scene: Extract<SceneContent, { kind: 'playoff' }> }) {
  const reduce = useReducedMotionConfig();
  const firstSeed = Math.min(...scene.rows.map((row) => row.seedAfter));
  const rowHeight = 100;
  const cutIndex = scene.cutAfterSeed - firstSeed + 1;
  return (
    <Frame colors={[scene.team.accent, '#f4f6fb']} kicker={<Kicker team={scene.team} text={`${scene.team.ownerName} · ${scene.team.teamName}`} />} word={PLAYOFF_WORD[scene.change]}>
      <div className="ls-sc-po">
        <Reveal delay={0.4} className="ls-sc-po-hero">
          <Avatar team={scene.team} className="ls-sc-po-avatar" />
          <div className="ls-sc-po-seed">
            Platz <AnimatedNumber className="ls-sc-po-seed-no" value={scene.seedTo} from={scene.seedFrom} decimals={0} delay={BEAT} duration={0.9} />
          </div>
          <div className="ls-sc-po-note">Linie = Top {scene.cutAfterSeed}</div>
        </Reveal>
        <div className="ls-sc-po-rows" style={{ height: `calc(var(--u) * ${scene.rows.length * rowHeight})` }}>
          {scene.rows.map((row, index) => {
            const moved = row.seedBefore !== row.seedAfter;
            return (
              <motion.div
                key={row.rosterId}
                className={`ls-sc-po-row ${row.rosterId === scene.team.rosterId ? 'is-hero' : ''}`}
                style={{ top: `calc(var(--u) * ${(row.seedAfter - firstSeed) * rowHeight})` }}
                initial={{ opacity: 0, transform: `translateY(${(row.seedBefore - row.seedAfter) * rowHeight * unit()}px)` }}
                animate={{ opacity: 1, transform: 'translateY(0px)' }}
                transition={{
                  opacity: { delay: 0.45 + index * 0.05, duration: 0.35 },
                  transform: { delay: reduce || !moved ? 0 : BEAT + (row.rosterId === scene.team.rosterId ? 0 : 0.15), duration: moved ? 0.9 : 0, ease: OUT },
                }}
              >
                <span className="ls-sc-po-no">
                  <AnimatedNumber value={row.seedAfter} from={row.seedBefore} decimals={0} delay={BEAT + 0.3} duration={0.4} />
                </span>
                <TeamAvatar className="ls-sc-po-row-avatar" name={row.teamName} imageUrl={row.avatarUrl} accent={row.accent} />
                <span className="ls-ellipsis">{row.teamName}</span>
                <span className="ls-sc-po-rec">{row.record}</span>
              </motion.div>
            );
          })}
          <motion.span
            className="ls-sc-po-cut"
            style={{ top: `calc(var(--u) * ${cutIndex * rowHeight - 4})` }}
            initial={{ transform: 'scaleX(0)' }}
            animate={{ transform: 'scaleX(1)' }}
            transition={{ delay: 0.7, duration: 0.5, ease: OUT }}
          />
        </div>
      </div>
    </Frame>
  );
}

const BIG_PLAY_WORD = { LONG_PLAY: 'Big Play', INT: 'Interception', FUMBLE_LOST: 'Fumble' } as const;
const END_ZONE = 8.33;
const yardX = (yard: number) => END_ZONE + yard * ((100 - 2 * END_ZONE) / 100);

function BigPlay({ scene }: { scene: Extract<SceneContent, { kind: 'bigPlay' }> }) {
  const { person, team, run } = scene;
  return (
    <Frame colors={scene.teamColors} kicker={<Kicker team={null} text={[scene.nflTeam, BIG_PLAY_WORD[scene.playKind]].filter(Boolean).join(' · ')} />} word={BIG_PLAY_WORD[scene.playKind]}>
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

export function SceneInsert({ scene }: { scene: SceneContent }) {
  switch (scene.kind) {
    case 'swing':
      return <Swing scene={scene} />;
    case 'lead':
      return <Lead scene={scene} />;
    case 'decided':
      return <Decided scene={scene} />;
    case 'playoff':
      return <Playoff scene={scene} />;
    case 'bigPlay':
      return <BigPlay scene={scene} />;
  }
}
