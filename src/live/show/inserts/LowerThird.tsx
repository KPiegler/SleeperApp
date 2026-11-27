import type { CSSProperties } from 'react';
import { motion, useReducedMotionConfig } from 'motion/react';
import { AnimatedNumber } from '../AnimatedNumber';
import { readableTextOn } from '../format';
import { ShowIcon } from '../icons';
import { Headshot, NflLogo, TeamAvatar } from '../media';
import type { InsertContent } from './insertContent';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_IN: [number, number, number, number] = [0.7, 0, 0.84, 0];

/**
 * TV-Bauchbinde: Akzentstreifen fährt aus, Fläche wird aufgedeckt, Text schiebt sich hoch.
 * Die Linie unten läuft über die Anzeigedauer leer, damit man sieht, wie lange sie noch steht.
 */
export function LowerThird({ content, durationSec }: { content: InsertContent; durationSec: number }) {
  const reduce = useReducedMotionConfig() ?? false;
  const style = {
    '--lt-primary': content.primary,
    '--lt-secondary': content.secondary,
    '--lt-on-primary': readableTextOn(content.primary),
  } as CSSProperties;
  const isLeadChange = content.type === 'leadChange';

  return (
    <motion.div
      className={`ls-lt is-${content.type}`}
      style={style}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={
        reduce
          ? { opacity: 0, transition: { duration: 0.3 } }
          : { clipPath: ['inset(0 0% 0 0)', 'inset(0 100% 0 0)'], opacity: 0.6, transition: { duration: 0.35, ease: EASE_IN } }
      }
    >
      <motion.div
        className="ls-lt-stripe"
        initial={reduce ? { opacity: 0 } : { transform: 'scaleX(0)' }}
        animate={reduce ? { opacity: 1 } : { transform: 'scaleX(1)' }}
        transition={{ duration: 0.4, ease: EASE_OUT }}
      />
      <motion.div
        className="ls-lt-body"
        initial={reduce ? { opacity: 0 } : { clipPath: 'inset(0 100% 0 0)' }}
        animate={reduce ? { opacity: 1 } : { clipPath: 'inset(0 0% 0 0)' }}
        transition={{ delay: 0.12, duration: 0.55, ease: EASE_OUT }}
      >
        <span className="ls-lt-icon">
          <ShowIcon name={content.icon} />
        </span>

        <span className="ls-lt-chips">
          {content.person ? (
            <Headshot className="ls-lt-headshot" url={content.person.headshotUrl} nflTeam={content.person.nflTeam} name={content.person.name} />
          ) : content.fantasy ? (
            <TeamAvatar className="ls-lt-avatar" name={content.fantasy.teamName} imageUrl={content.fantasy.imageUrl} accent={content.fantasy.accent} />
          ) : null}
          {isLeadChange && content.opponent && (
            <TeamAvatar className="ls-lt-avatar ls-lt-avatar-behind" name={content.opponent.teamName} imageUrl={content.opponent.imageUrl} accent={content.opponent.accent} />
          )}
          {content.person && content.nflTeam && <NflLogo className="ls-lt-logo" abbr={content.nflTeam} />}
        </span>

        <span className="ls-lt-text">
          <motion.span
            className="ls-lt-kicker"
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateY(100%)' }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0%)' }}
            transition={{ delay: 0.3, duration: 0.4, ease: EASE_OUT }}
          >
            {content.kicker}
            {content.fantasy && <span className="ls-lt-team" style={{ '--team-accent': content.fantasy.accent } as CSSProperties}>{content.fantasy.teamName}</span>}
          </motion.span>
          <motion.span
            className="ls-lt-headline"
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateY(60%)' }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0%)' }}
            transition={{ delay: 0.38, duration: 0.45, ease: EASE_OUT }}
          >
            {content.person && content.type !== 'leadChange' ? content.person.name : content.headline}
          </motion.span>
          <motion.span
            className="ls-lt-detail"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.55, duration: 0.4 }}
          >
            {content.person && content.type !== 'leadChange' ? `${content.headline} · ${content.detail}` : content.detail}
          </motion.span>
        </span>

        {content.counter && (
          <motion.span
            className="ls-lt-counter"
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(20%)' }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0%)' }}
            transition={{ delay: 0.5, duration: 0.45, ease: EASE_OUT }}
          >
            <AnimatedNumber
              className="ls-lt-counter-value"
              value={content.counter.value}
              from={0}
              prefix={content.counter.prefix}
              decimals={content.counter.decimals}
              duration={1}
              delay={0.6}
            />
            <span className="ls-lt-counter-suffix">{content.counter.suffix}</span>
          </motion.span>
        )}
      </motion.div>
      {/* CSS statt Motion: die Restzeit-Linie ist funktional und soll auch bei "Weniger Bewegung" laufen. */}
      <span className="ls-insert-progress" style={{ animationDuration: `${durationSec}s` }} />
    </motion.div>
  );
}
