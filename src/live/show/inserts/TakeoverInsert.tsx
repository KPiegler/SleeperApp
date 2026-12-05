import { useRef, type CSSProperties } from 'react';
import { motion, stagger, usePresenceData, useReducedMotionConfig, type Variants } from 'motion/react';
import { AnimatedNumber } from '../AnimatedNumber';
import { readableTextOn } from '../format';
import { ShowIcon } from '../icons';
import { IDENTITY_EASE, layoutIds } from '../identity';
import { Headshot, NflLogo, TeamAvatar } from '../media';
import type { InsertContent, InsertFantasyTeam } from './insertContent';
import { insertExit, type InsertExit } from './insertMotion';
import { PlayStory } from './PlayStory';
import type { PlayStory as Story } from './storyContent';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_SLAM: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_IN: [number, number, number, number] = [0.7, 0, 0.84, 0];

/** Zeitplan der Build-up-Phase in Sekunden. */
const BEAT = {
  sweep: 0,
  panels: 0.08,
  word: 0.32,
  logo: 0.5,
  hero: 0.75,
  info: 1.05,
  fantasy: 1.3,
  counter: 1.4,
  secondSweep: 1.55,
} as const;

const letterContainer: Variants = {
  hidden: {},
  show: { transition: { delayChildren: stagger(0.04, { startDelay: BEAT.word }) } },
};

const letterVariants: Variants = {
  hidden: { opacity: 0, scale: 2.2, y: '-8%' },
  show: { opacity: 1, scale: 1, y: '0%', transition: { duration: 0.42, ease: EASE_SLAM } },
};

const reducedLetterVariants: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.3 } },
};

/** Schriftgröße so, dass auch "INTERCEPTION" in eine Zeile passt. */
function bigWordSize(word: string): string {
  const length = Math.max(word.length, 4);
  return `min(19cqh, ${Math.round((92 / (length * 0.66)) * 10) / 10}cqw)`;
}

function FantasyChip({ team, delay }: { team: InsertFantasyTeam; delay: number }) {
  return (
    <motion.div
      className="ls-to-fantasy"
      style={{ '--team-accent': team.accent } as CSSProperties}
      initial={{ opacity: 0, transform: 'translateX(-24px)' }}
      animate={{ opacity: 1, transform: 'translateX(0px)' }}
      transition={{ delay, duration: 0.5, ease: EASE_OUT }}
    >
      <TeamAvatar className="ls-to-fantasy-avatar" name={team.teamName} imageUrl={team.imageUrl} accent={team.accent} />
      <span className="ls-to-fantasy-text">
        <span className="ls-to-fantasy-team">{team.teamName}</span>
        <span className="ls-to-fantasy-owner">{team.ownerName}</span>
      </span>
    </motion.div>
  );
}

/** Shared-Element-Flug in den Hero: startet, wenn die Panels drin sind. */
const HERO_FLIGHT = { layout: { duration: 0.6, ease: IDENTITY_EASE, delay: 0.3 } };

function FinalScoreboard({ content, reduce, sharedMatchupId }: { content: InsertContent; reduce: boolean; sharedMatchupId: number | null }) {
  const { fantasy, opponent } = content;
  if (!fantasy || !opponent) return null;
  const sides = [fantasy, opponent];
  const winnerId = fantasy.points >= opponent.points ? fantasy.rosterId : opponent.rosterId;
  return (
    <div className="ls-to-final">
      {sides.map((team, index) => (
        <motion.div
          key={team.rosterId}
          className={`ls-to-final-side ${team.rosterId === winnerId ? 'is-winner' : ''}`}
          style={{ '--team-accent': team.accent } as CSSProperties}
          // Fliegen die Scores aus dem Spotlight ein, darf die Seite nicht zusätzlich verrutschen.
          initial={reduce || sharedMatchupId != null ? { opacity: 0 } : { opacity: 0, transform: `translateX(${index === 0 ? -60 : 60}px)` }}
          animate={reduce || sharedMatchupId != null ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0px)' }}
          transition={{ delay: BEAT.hero + index * 0.12, duration: 0.6, ease: EASE_OUT }}
        >
          {team.rosterId === winnerId && (
            <span className="ls-to-final-crown">
              <ShowIcon name="crown" />
            </span>
          )}
          <TeamAvatar className="ls-to-final-avatar" name={team.teamName} imageUrl={team.imageUrl} accent={team.accent} />
          <span className="ls-to-final-name">{team.teamName}</span>
          <span className="ls-to-final-owner">{team.ownerName}</span>
          {sharedMatchupId != null ? (
            <motion.span className="ls-to-final-score" layoutId={layoutIds.score(sharedMatchupId, team.rosterId)} transition={HERO_FLIGHT}>
              <AnimatedNumber value={team.points} />
            </motion.span>
          ) : (
            <AnimatedNumber className="ls-to-final-score" value={team.points} from={0} duration={1.4} delay={BEAT.counter} />
          )}
        </motion.div>
      ))}
    </div>
  );
}

/**
 * Vollbild-Moment wie bei NFL Network: Lichtstreif, Teamfarben-Panels slammen rein, riesige
 * Kinetik-Schrift, Spieler-Cut-in, Punkte zählen hoch. Der Exit ist ein Wisch über die ganze Fläche.
 * Steht der Spieler gerade im Spotlight, fliegen Foto und Nummer aus seiner Zeile in den Hero
 * (`sharedHero`); beim FINAL fliegen die Scores aus dem Spotlight-Kopf ein.
 */
export function TakeoverInsert({
  content,
  sharedHero,
  sharedScoresMatchupId,
  story = null,
}: {
  content: InsertContent;
  sharedHero: boolean;
  sharedScoresMatchupId: number | null;
  /** Zweiter Beat: der Spielzug (sketch-v18); null = nur der klassische Aufbau. */
  story?: Story | null;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionConfig() ?? false;
  // Übergang zum nächsten Moment: unter Abdeckung sofort weg, beim Tausch gleicher Art nach oben raus, sonst Wisch.
  const exitKind = insertExit(usePresenceData() as InsertExit | undefined);
  const isFinal = content.type === 'matchupFinal';
  const heroIsPerson = content.person != null && !isFinal;
  const style = {
    '--to-primary': content.primary,
    '--to-secondary': content.secondary,
    '--to-on-primary': readableTextOn(content.primary),
    '--to-word-size': bigWordSize(content.bigWord),
  } as CSSProperties;

  return (
    <motion.div
      ref={stageRef}
      className={`ls-to is-${content.type} ${story ? 'has-story' : ''}`}
      style={style}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={
        exitKind === 'cover'
          ? { opacity: 0, transition: { duration: 0, delay: 0.38 } }
          : reduce
            ? { opacity: 0, transition: { duration: 0.35 } }
            : exitKind === 'swap'
              ? { opacity: 0, transform: 'translateY(-6%)', transition: { duration: 0.26, ease: EASE_IN } }
              : { clipPath: ['inset(0 0 0 0%)', 'inset(0 0 0 100%)'], transition: { duration: 0.5, ease: EASE_IN } }
      }
    >
      <motion.div className="ls-to-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} />

      {!reduce && (
        <>
          <motion.div
            className="ls-to-panel ls-to-panel-a"
            initial={{ transform: 'translateX(-110%) skewX(-14deg)' }}
            animate={{ transform: 'translateX(0%) skewX(-14deg)' }}
            transition={{ delay: BEAT.panels, duration: 0.5, ease: EASE_SLAM }}
          />
          <motion.div
            className="ls-to-panel ls-to-panel-b"
            initial={{ transform: 'translateX(110%) skewX(-14deg)' }}
            animate={{ transform: 'translateX(0%) skewX(-14deg)' }}
            transition={{ delay: BEAT.panels + 0.08, duration: 0.5, ease: EASE_SLAM }}
          />
          <motion.div
            className="ls-to-sweep"
            initial={{ transform: 'translateX(-120%) skewX(-20deg)' }}
            animate={{ transform: 'translateX(560%) skewX(-20deg)' }}
            transition={{ delay: BEAT.sweep, duration: 0.7, ease: EASE_OUT }}
          />
          <motion.div
            className="ls-to-sweep ls-to-sweep-late"
            initial={{ transform: 'translateX(-120%) skewX(-20deg)' }}
            animate={{ transform: 'translateX(560%) skewX(-20deg)' }}
            transition={{ delay: BEAT.secondSweep, duration: 0.9, ease: EASE_OUT }}
          />
        </>
      )}
      {reduce && <div className="ls-to-panel ls-to-panel-a is-static" />}

      {content.nflLogoUrl && (
        <motion.div
          className="ls-to-logo"
          initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(0.7) rotate(-12deg)' }}
          animate={reduce ? { opacity: 0.2 } : { opacity: 0.22, transform: 'scale(1) rotate(0deg)' }}
          transition={{ delay: BEAT.logo, duration: 0.9, ease: EASE_OUT }}
        >
          <NflLogo abbr={content.nflTeam} />
        </motion.div>
      )}

      <motion.div
        className="ls-to-kicker"
        initial={reduce ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0% 0 0)' }}
        transition={{ delay: BEAT.panels + 0.2, duration: 0.45, ease: EASE_OUT }}
      >
        <ShowIcon className="ls-to-kicker-icon" name={content.icon} />
        {content.kicker}
      </motion.div>

      {/* Beat 2 (has-story): das große Wort rückt per CSS hoch und wird kleiner (show.css, ls-word-shrink). */}
      <div className="ls-to-word-wrap">
        {!reduce && (
          <motion.span
            className="ls-to-word-ghost"
            aria-hidden="true"
            initial={{ opacity: 0, transform: 'scale(0.9)' }}
            animate={{ opacity: [0, 0.55, 0], transform: ['scale(0.95)', 'scale(1.05)', 'scale(1.35)'] }}
            transition={{ delay: BEAT.word + 0.35, duration: 1.1, ease: EASE_OUT }}
          >
            {content.bigWord}
          </motion.span>
        )}
        <motion.h1
          className="ls-to-word"
          aria-label={content.bigWord}
          variants={letterContainer}
          initial="hidden"
          animate="show"
        >
          {Array.from(content.bigWord).map((letter, index) => (
            <motion.span key={`${letter}-${index}`} className="ls-to-letter" variants={reduce ? reducedLetterVariants : letterVariants}>
              {letter === ' ' ? ' ' : letter}
            </motion.span>
          ))}
        </motion.h1>
      </div>

      {heroIsPerson && content.person && (
        <motion.div
          className="ls-to-hero"
          initial={reduce ? { opacity: 0 } : sharedHero ? { opacity: 1 } : { opacity: 0, clipPath: 'inset(100% 0 0 0)', transform: 'translateX(6%)' }}
          animate={reduce ? { opacity: 1 } : sharedHero ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0% 0 0 0)', transform: 'translateX(0%)' }}
          transition={{ delay: BEAT.hero, duration: 0.7, ease: EASE_OUT }}
        >
          <motion.span
            className="ls-to-hero-disc"
            initial={sharedHero ? { opacity: 0 } : false}
            animate={{ opacity: 0.85 }}
            transition={{ delay: BEAT.hero, duration: 0.5 }}
          />
          <Headshot
            className="ls-to-hero-img"
            url={content.person.headshotUrl}
            fallbackUrl={content.person.headshotFallbackUrl}
            logo={content.person.position === 'DEF'}
            nflTeam={content.person.nflTeam}
            name={content.person.name}
            layoutId={sharedHero ? layoutIds.playerPhoto(content.person.playerId) : undefined}
            layoutTransition={HERO_FLIGHT}
          />
          {content.person.number != null && (
            <motion.span
              className="ls-to-number"
              layoutId={sharedHero ? layoutIds.playerNumber(content.person.playerId) : undefined}
              initial={sharedHero || reduce ? false : { opacity: 0, transform: 'translateY(30%)' }}
              animate={{ opacity: 1, transform: 'translateY(0%)' }}
              transition={sharedHero ? HERO_FLIGHT : { delay: BEAT.info, duration: 0.5, ease: EASE_OUT }}
            >
              {content.person.number}
            </motion.span>
          )}
        </motion.div>
      )}

      {!heroIsPerson && !isFinal && content.fantasy && (
        <motion.div
          className="ls-to-hero ls-to-hero-team"
          initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(0.8)' }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'scale(1)' }}
          transition={{ delay: BEAT.hero, duration: 0.6, ease: EASE_OUT }}
        >
          <span className="ls-to-hero-disc" />
          <TeamAvatar
            className="ls-to-hero-avatar"
            name={content.fantasy.teamName}
            imageUrl={content.fantasy.imageUrl}
            accent={content.fantasy.accent}
          />
        </motion.div>
      )}

      {isFinal && <FinalScoreboard content={content} reduce={reduce} sharedMatchupId={sharedScoresMatchupId} />}

      <motion.div
        className="ls-to-info"
        initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateY(40%)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0%)' }}
        transition={{ delay: BEAT.info, duration: 0.55, ease: EASE_OUT }}
      >
        <div className="ls-to-info-main">
          {heroIsPerson && content.person ? (
            <>
              <span className="ls-to-name">{content.person.name}</span>
              <span className="ls-to-meta">
                {content.person.nflTeam && <NflLogo className="ls-to-meta-logo" abbr={content.person.nflTeam} />}
                {[content.person.position, content.person.nflTeam].filter(Boolean).join(' · ')}
                <span className="ls-to-detail">{content.detail}</span>
              </span>
            </>
          ) : (
            <>
              <span className="ls-to-name">
                {isFinal ? (content.person ? `MVP ${content.person.name}` : content.fantasy?.teamName) : content.fantasy?.teamName ?? content.headline}
              </span>
              <span className="ls-to-meta">
                <span className="ls-to-detail">{content.detail}</span>
              </span>
            </>
          )}
        </div>
        {content.counter && (
          <motion.div
            className={`ls-to-counter ${content.counter.value < 0 ? 'is-negative' : ''}`}
            initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(0.85)' }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'scale(1)' }}
            transition={{ delay: BEAT.counter - 0.1, duration: 0.45, ease: EASE_SLAM }}
          >
            <AnimatedNumber
              className="ls-to-counter-value"
              value={content.counter.value}
              from={0}
              decimals={content.counter.decimals}
              prefix={content.counter.prefix}
              duration={1.2}
              delay={BEAT.counter}
            />
            <span className="ls-to-counter-suffix">{content.counter.suffix}</span>
          </motion.div>
        )}
      </motion.div>

      {content.fantasy && heroIsPerson && <FantasyChip team={content.fantasy} delay={BEAT.fantasy} />}

      {story && <PlayStory story={story} content={content} stageRef={stageRef} />}
    </motion.div>
  );
}
