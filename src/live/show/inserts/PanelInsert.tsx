import type { CSSProperties } from 'react';
import { motion, usePresenceData, useReducedMotionConfig } from 'motion/react';
import type { LiveEvent } from '../../events/types';
import { AnimatedNumber } from '../AnimatedNumber';
import { formatPoints, normalizeProbability } from '../format';
import { ShowIcon } from '../icons';
import { IDENTITY_EASE } from '../identity';
import { Headshot, NflLogo, TeamAvatar } from '../media';
import type { InsertContent } from './insertContent';
import { insertExit, type InsertExit } from './insertMotion';

const EASE_IN: [number, number, number, number] = [0.7, 0, 0.84, 0];
const SEMICIRCLE = 'M 10 60 A 50 50 0 0 1 110 60';

/** Siegchance-Tacho: die Nadel schlägt vom alten zum neuen Wert aus. */
function SwingGauge({ from, to }: { from: number; to: number }) {
  const fromProbability = normalizeProbability(from);
  const toProbability = normalizeProbability(to);
  const angle = (probability: number) => probability * 180 - 90;
  return (
    <div className="ls-pi-gauge">
      <svg viewBox="0 0 120 66" aria-hidden="true">
        <path className="ls-pi-track" d={SEMICIRCLE} pathLength={1} />
        <motion.path
          className="ls-pi-fill"
          d={SEMICIRCLE}
          initial={{ pathLength: fromProbability }}
          animate={{ pathLength: toProbability }}
          transition={{ delay: 0.45, duration: 1.1, ease: IDENTITY_EASE }}
        />
      </svg>
      <motion.span
        className="ls-pi-needle"
        initial={{ transform: `rotate(${angle(fromProbability)}deg)` }}
        animate={{ transform: `rotate(${angle(toProbability)}deg)` }}
        transition={{ delay: 0.45, type: 'spring', duration: 1.2, bounce: 0.35 }}
      />
      <span className="ls-pi-gauge-values">
        <span className="ls-pi-gauge-from">{Math.round(fromProbability * 100)} %</span>
        <span className="ls-pi-gauge-arrow">→</span>
        <AnimatedNumber className="ls-pi-gauge-to" value={toProbability * 100} from={fromProbability * 100} decimals={0} duration={1.1} delay={0.45} />
        <span className="ls-pi-gauge-to">%</span>
      </span>
    </div>
  );
}

function MilestoneRing({ threshold, points }: { threshold: number; points: number }) {
  return (
    <div className="ls-pi-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="ls-pi-track" cx="50" cy="50" r="42" />
        <motion.circle
          className="ls-pi-fill"
          cx="50"
          cy="50"
          r="42"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.35, duration: 1, ease: IDENTITY_EASE }}
        />
      </svg>
      <AnimatedNumber className="ls-pi-ring-value" value={threshold} from={0} decimals={0} duration={1} delay={0.35} />
      <span className="ls-pi-ring-points">{formatPoints(points)} Pkt.</span>
    </div>
  );
}

function BenchBars({ benchPoints, starterPoints }: { benchPoints: number; starterPoints: number }) {
  const maxPoints = Math.max(benchPoints, starterPoints, 1);
  const bars = [
    { label: 'Bank', value: benchPoints, className: 'is-bench' },
    { label: 'Startelf', value: starterPoints, className: 'is-starter' },
  ];
  return (
    <div className="ls-pi-bars">
      {bars.map((bar, index) => (
        <div key={bar.label} className={`ls-pi-bar ${bar.className}`}>
          <span className="ls-pi-bar-label">{bar.label}</span>
          <span className="ls-pi-bar-track">
            <motion.span
              className="ls-pi-bar-fill"
              initial={{ transform: 'scaleX(0)' }}
              animate={{ transform: `scaleX(${bar.value / maxPoints})` }}
              transition={{ delay: 0.4 + index * 0.15, duration: 0.8, ease: IDENTITY_EASE }}
            />
          </span>
          <span className="ls-pi-bar-value">{formatPoints(bar.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Counter({ counter }: { counter: NonNullable<InsertContent['counter']> }) {
  return (
    <div className="ls-pi-counter">
      <AnimatedNumber
        className="ls-pi-counter-value"
        value={counter.value}
        from={0}
        prefix={counter.prefix}
        decimals={counter.decimals}
        duration={1}
        delay={0.6}
      />
      <span className="ls-pi-counter-suffix">{counter.suffix}</span>
    </div>
  );
}

function Visual({ event, content }: { event: LiveEvent; content: InsertContent }) {
  switch (event.type) {
    case 'winProbSwing':
      return <SwingGauge from={event.from} to={event.to} />;
    case 'teamMilestone':
      return <MilestoneRing threshold={event.threshold} points={event.points} />;
    case 'benchShame':
      return <BenchBars benchPoints={event.benchPoints} starterPoints={event.starterPoints} />;
    default:
      return content.counter ? <Counter counter={content.counter} /> : null;
  }
}

function Media({ content }: { content: InsertContent }) {
  const isLeadChange = content.type === 'leadChange';
  if (content.person && !isLeadChange) {
    return (
      <span className="ls-pi-media">
        <Headshot
          className="ls-pi-photo"
          url={content.person.headshotUrl}
          fallbackUrl={content.person.headshotFallbackUrl}
          logo={content.person.position === 'DEF'}
          nflTeam={content.person.nflTeam} name={content.person.name} />
        {content.nflTeam && <NflLogo className="ls-pi-logo" abbr={content.nflTeam} />}
      </span>
    );
  }
  if (!content.fantasy) return null;
  return (
    <span className={`ls-pi-media ${isLeadChange && content.opponent ? 'is-pair' : ''}`}>
      <TeamAvatar className="ls-pi-avatar" name={content.fantasy.teamName} imageUrl={content.fantasy.imageUrl} accent={content.fantasy.accent} />
      {isLeadChange && content.opponent && (
        <TeamAvatar className="ls-pi-avatar is-behind" name={content.opponent.teamName} imageUrl={content.opponent.imageUrl} accent={content.opponent.accent} />
      )}
    </span>
  );
}

/**
 * Großes Panel-Insert (mindestens ein Drittel der Bildhöhe) für alles unterhalb eines Vollbild-Moments:
 * Führungswechsel, Meilensteine, Big Play, Der Ex, Vorentscheidung, Siegchance, Bank, Team-100, Playoffs.
 * Choreografie der früheren Bauchbinde: Farbstreifen fährt aus, Fläche wird aufgedeckt, Text schiebt
 * sich hoch, Zahl zählt hoch; die Linie unten läuft über die Anzeigedauer leer.
 */
export function PanelInsert({ event, content, durationSec }: { event: LiveEvent; content: InsertContent; durationSec: number }) {
  const reduce = useReducedMotionConfig() ?? false;
  const exitKind = insertExit(usePresenceData() as InsertExit | undefined);
  const style = {
    '--pi-primary': content.primary,
    '--pi-secondary': content.secondary,
    } as CSSProperties;
  const personHeadline = content.person != null && content.type !== 'leadChange';
  const reveal = (delay: number, offset = '40%') => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, transform: `translateY(${offset})` },
    animate: reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0%)' },
    transition: { delay, duration: 0.45, ease: IDENTITY_EASE },
  });

  return (
    <motion.div className={`ls-pi-layer is-${content.type}`} style={style} initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 1 }}>
      <motion.div
        className="ls-pi-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.35 } }}
        transition={{ duration: 0.3 }}
      />
      <motion.section
        className="ls-pi"
        initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateY(8%)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0%)' }}
        exit={
          exitKind === 'cover'
            ? { opacity: 0, transition: { duration: 0, delay: 0.38 } }
            : reduce
              ? { opacity: 0, transition: { duration: 0.3 } }
              : exitKind === 'swap'
                ? { opacity: 0, transform: 'translateY(-12%)', transition: { duration: 0.26, ease: EASE_IN } }
                : { clipPath: ['inset(0 0% 0 0)', 'inset(0 100% 0 0)'], transition: { duration: 0.4, ease: EASE_IN } }
        }
        transition={{ duration: 0.4, ease: IDENTITY_EASE }}
      >
        <motion.div
          className="ls-pi-stripe"
          initial={reduce ? { opacity: 0 } : { transform: 'scaleX(0)' }}
          animate={reduce ? { opacity: 1 } : { transform: 'scaleX(1)' }}
          transition={{ duration: 0.45, ease: IDENTITY_EASE }}
        />
        <motion.div
          className="ls-pi-body"
          initial={reduce ? { opacity: 0 } : { clipPath: 'inset(0 100% 0 0)' }}
          animate={reduce ? { opacity: 1 } : { clipPath: 'inset(0 0% 0 0)' }}
          transition={{ delay: 0.12, duration: 0.6, ease: IDENTITY_EASE }}
        >
          <Media content={content} />
          <span className="ls-pi-text">
            <motion.span className="ls-pi-kicker" {...reveal(0.3, '100%')}>
              {content.kicker}
            </motion.span>
            <motion.span className="ls-pi-headrow" {...reveal(0.38, '60%')}>
              <span className="ls-pi-badge">
                <ShowIcon name={content.icon} />
              </span>
              <span className="ls-pi-headline">{personHeadline && content.person ? content.person.name : content.headline}</span>
            </motion.span>
            <motion.span className="ls-pi-detail" {...reveal(0.5)}>
              {content.detail}
            </motion.span>
            {content.fantasy && (
              <motion.span className="ls-pi-team" {...reveal(0.6)}>
                <TeamAvatar className="ls-pi-team-avatar" name={content.fantasy.teamName} imageUrl={content.fantasy.imageUrl} accent={content.fantasy.accent} />
                {content.fantasy.teamName}
                <span className="ls-pi-owner">{content.fantasy.ownerName}</span>
              </motion.span>
            )}
          </span>
          <motion.span
            className="ls-pi-visual"
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(12%)' }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0%)' }}
            transition={{ delay: 0.45, duration: 0.5, ease: IDENTITY_EASE }}
          >
            <Visual event={event} content={content} />
          </motion.span>
        </motion.div>
        {/* CSS statt Motion: die Restzeit-Linie ist funktional und soll auch bei "Weniger Bewegung" laufen. */}
        <span className="ls-insert-progress" style={{ animationDuration: `${durationSec}s` }} />
      </motion.section>
    </motion.div>
  );
}
