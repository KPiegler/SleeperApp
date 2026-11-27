import type { CSSProperties } from 'react';
import { motion, useReducedMotionConfig } from 'motion/react';
import type { LiveEvent } from '../../events/types';
import { AnimatedNumber } from '../AnimatedNumber';
import { formatPoints, normalizeProbability } from '../format';
import { ShowIcon } from '../icons';
import { TeamAvatar } from '../media';
import type { InsertContent } from './insertContent';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const SEMICIRCLE = 'M 10 60 A 50 50 0 0 1 110 60';

/** Siegchance-Tacho: die Nadel schlägt vom alten zum neuen Wert aus. */
function SwingGauge({ from, to }: { from: number; to: number }) {
  const fromProbability = normalizeProbability(from);
  const toProbability = normalizeProbability(to);
  const angle = (probability: number) => probability * 180 - 90;
  return (
    <div className="ls-cb-gauge">
      <svg viewBox="0 0 120 66" aria-hidden="true">
        <path className="ls-cb-gauge-track" d={SEMICIRCLE} pathLength={1} />
        <motion.path
          className="ls-cb-gauge-fill"
          d={SEMICIRCLE}
          initial={{ pathLength: fromProbability }}
          animate={{ pathLength: toProbability }}
          transition={{ delay: 0.45, duration: 1.1, ease: EASE_OUT }}
        />
      </svg>
      <motion.span
        className="ls-cb-needle"
        initial={{ transform: `rotate(${angle(fromProbability)}deg)` }}
        animate={{ transform: `rotate(${angle(toProbability)}deg)` }}
        transition={{ delay: 0.45, type: 'spring', duration: 1.2, bounce: 0.35 }}
      />
      <span className="ls-cb-gauge-values">
        <span className="ls-cb-gauge-from">{Math.round(fromProbability * 100)} %</span>
        <span className="ls-cb-gauge-arrow">→</span>
        <AnimatedNumber className="ls-cb-gauge-to" value={toProbability * 100} from={fromProbability * 100} decimals={0} duration={1.1} delay={0.45} />
        <span className="ls-cb-gauge-to-unit">%</span>
      </span>
    </div>
  );
}

function MilestoneRing({ threshold, points }: { threshold: number; points: number }) {
  return (
    <div className="ls-cb-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="ls-cb-ring-track" cx="50" cy="50" r="42" />
        <motion.circle
          className="ls-cb-ring-fill"
          cx="50"
          cy="50"
          r="42"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.35, duration: 1, ease: EASE_OUT }}
        />
      </svg>
      <span className="ls-cb-ring-value">
        <AnimatedNumber value={threshold} from={0} decimals={0} duration={1} delay={0.35} />
      </span>
      <span className="ls-cb-ring-points">{formatPoints(points)} Pkt.</span>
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
    <div className="ls-cb-bars">
      {bars.map((bar, index) => (
        <div key={bar.label} className={`ls-cb-bar ${bar.className}`}>
          <span className="ls-cb-bar-label">{bar.label}</span>
          <span className="ls-cb-bar-track">
            <motion.span
              className="ls-cb-bar-fill"
              initial={{ transform: 'scaleX(0)' }}
              animate={{ transform: `scaleX(${bar.value / maxPoints})` }}
              transition={{ delay: 0.4 + index * 0.15, duration: 0.8, ease: EASE_OUT }}
            />
          </span>
          <span className="ls-cb-bar-value">{formatPoints(bar.value)}</span>
        </div>
      ))}
    </div>
  );
}

function BugVisual({ event, content }: { event: LiveEvent; content: InsertContent }) {
  switch (event.type) {
    case 'winProbSwing':
      return <SwingGauge from={event.from} to={event.to} />;
    case 'teamMilestone':
      return <MilestoneRing threshold={event.threshold} points={event.points} />;
    case 'benchShame':
      return <BenchBars benchPoints={event.benchPoints} starterPoints={event.starterPoints} />;
    default:
      return content.counter ? (
        <AnimatedNumber className="ls-cb-number" value={content.counter.value} from={0} decimals={content.counter.decimals} />
      ) : null;
  }
}

/** Kleines Eck-Insert für Nebenschauplätze, mit einer Mini-Animation je Ereignis. */
export function CornerBug({ event, content, durationSec }: { event: LiveEvent; content: InsertContent; durationSec: number }) {
  const reduce = useReducedMotionConfig() ?? false;
  return (
    <motion.div
      className={`ls-cb is-${content.type}`}
      style={{ '--cb-primary': content.primary, '--cb-secondary': content.secondary } as CSSProperties}
      initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(40px)', clipPath: 'inset(0 0 0 100%)' }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0px)', clipPath: 'inset(0 0 0 0%)' }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(30px)', transition: { duration: 0.3 } }}
      transition={{ duration: 0.5, ease: EASE_OUT }}
    >
      <div className="ls-cb-head">
        <span className="ls-cb-icon">
          <ShowIcon name={content.icon} />
        </span>
        <span className="ls-cb-kicker">{content.kicker}</span>
      </div>
      <div className="ls-cb-main">
        <BugVisual event={event} content={content} />
        <div className="ls-cb-text">
          {content.fantasy && (
            <span className="ls-cb-team">
              <TeamAvatar className="ls-cb-avatar" name={content.fantasy.teamName} imageUrl={content.fantasy.imageUrl} accent={content.fantasy.accent} />
              {content.fantasy.teamName}
            </span>
          )}
          <span className="ls-cb-detail">{content.detail}</span>
        </div>
      </div>
      <span className="ls-insert-progress" style={{ animationDuration: `${durationSec}s` }} />
    </motion.div>
  );
}
