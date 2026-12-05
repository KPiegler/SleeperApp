import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, stagger, useReducedMotionConfig, type Variants } from 'motion/react';
import { espnHeadshotUrl } from '../../lib/espnMedia';
import { AnimatedNumber } from './AnimatedNumber';
import { fantasyAccent, formatPoints } from './format';
import { ShowIcon } from './icons';
import type { InsertIcon, ShowPlayersMap } from './inserts/insertContent';
import { Headshot, TeamAvatar } from './media';
import type { ShowModel } from './model';
import { PlayoffRace } from './PlayoffRace';
import { buildRecapSlides, type RecapSlide } from './recap';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_IN: [number, number, number, number] = [0.7, 0, 0.84, 0];

const SLIDE_META: Record<RecapSlide['kind'], { kicker: string; title: string; icon: InsertIcon; tone: string }> = {
  winners: { kicker: 'Spieltags-Zeugnis', title: 'Sieger des Tages', icon: 'trophy', tone: '#facc15' },
  bestPlayer: { kicker: 'MVP des Spieltags', title: 'Bester Spieler', icon: 'flame', tone: '#f97316' },
  closestWin: { kicker: 'Nervenkrimi', title: 'Knappster Sieg', icon: 'bolt', tone: '#22d3ee' },
  biggestSwing: { kicker: 'Achterbahn', title: 'Größter Siegchance-Swing', icon: 'gauge', tone: '#2dd4bf' },
  playoffPicture: { kicker: 'Tabelle', title: 'Playoff-Bild', icon: 'ladder', tone: '#818cf8' },
  records: { kicker: 'Geschichtsbücher', title: 'Rekorde', icon: 'crown', tone: '#fbbf24' },
  exPlayer: { kicker: 'Storyline', title: 'Ex-Spieler-Momente', icon: 'ghost', tone: '#d946ef' },
  outro: { kicker: '', title: '', icon: 'football', tone: '#6366f1' },
};

const listVariants: Variants = {
  hidden: {},
  show: { transition: { delayChildren: stagger(0.12, { startDelay: 0.55 }) } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE_OUT } },
};

function WinnersSlide({ slide }: { slide: Extract<RecapSlide, { kind: 'winners' }> }) {
  return (
    <motion.ol className="ls-recap-list" variants={listVariants} initial="hidden" animate="show">
      {slide.results.map((result) => (
        <motion.li
          key={result.matchupId}
          className="ls-recap-winner"
          variants={itemVariants}
          style={{ '--team-accent': fantasyAccent(result.winner.rosterId) } as CSSProperties}
        >
          <TeamAvatar className="ls-recap-winner-avatar" name={result.winner.teamName} imageUrl={result.winner.avatarUrl ?? result.winner.ownerPhotoUrl} accent={fantasyAccent(result.winner.rosterId)} />
          <span className="ls-recap-winner-text">
            <span className="ls-recap-winner-name">{result.tie ? 'Unentschieden' : result.winner.teamName}</span>
            <span className="ls-recap-winner-meta">
              {result.tie
                ? `${result.winner.teamName} und ${result.loser.teamName}`
                : `gegen ${result.loser.teamName} · ${formatPoints(result.loser.points)}`}
            </span>
          </span>
          <span className="ls-recap-winner-score">{formatPoints(result.winner.points)}</span>
          {!result.tie && <span className="ls-recap-margin">+{formatPoints(result.margin)}</span>}
        </motion.li>
      ))}
    </motion.ol>
  );
}

function BestPlayerSlide({ slide, players }: { slide: Extract<RecapSlide, { kind: 'bestPlayer' }>; players: ShowPlayersMap }) {
  const { player, side } = slide;
  const fallbackUrl = player.headshotFallbackUrl ?? espnHeadshotUrl(players[player.playerId]?.espn_id);
  return (
    <div className="ls-recap-hero">
      <motion.div
        className="ls-recap-hero-photo"
        initial={{ opacity: 0, clipPath: 'inset(100% 0 0 0)' }}
        animate={{ opacity: 1, clipPath: 'inset(0% 0 0 0)' }}
        transition={{ delay: 0.5, duration: 0.8, ease: EASE_OUT }}
      >
        <Headshot url={player.headshotUrl ?? fallbackUrl} fallbackUrl={fallbackUrl} logo={player.position === 'DEF'} nflTeam={player.nflTeam} name={player.name} />
      </motion.div>
      <motion.div className="ls-recap-hero-text" variants={listVariants} initial="hidden" animate="show">
        <motion.span variants={itemVariants} className="ls-recap-hero-name">
          {player.name}
        </motion.span>
        <motion.span variants={itemVariants} className="ls-recap-hero-meta">
          {[player.position, player.nflTeam].filter(Boolean).join(' · ')}
          {player.statLine ? ` · ${player.statLine}` : ''}
        </motion.span>
        <motion.span variants={itemVariants} className="ls-recap-hero-points">
          <AnimatedNumber value={player.points} from={0} duration={1.6} delay={0.9} />
          <small>Pkt.</small>
        </motion.span>
        <motion.span variants={itemVariants} className="ls-recap-chip" style={{ '--team-accent': fantasyAccent(side.rosterId) } as CSSProperties}>
          <TeamAvatar className="ls-recap-chip-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={fantasyAccent(side.rosterId)} />
          {side.teamName}
        </motion.span>
      </motion.div>
    </div>
  );
}

function ClosestWinSlide({ slide }: { slide: Extract<RecapSlide, { kind: 'closestWin' }> }) {
  const { winner, loser, margin } = slide.result;
  return (
    <div className="ls-recap-duel">
      {[winner, loser].map((side, index) => (
        <motion.div
          key={side.rosterId}
          className={`ls-recap-duel-side ${index === 0 ? 'is-winner' : ''}`}
          style={{ '--team-accent': fantasyAccent(side.rosterId) } as CSSProperties}
          initial={{ opacity: 0, x: index === 0 ? -50 : 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.5 + index * 0.12, duration: 0.6, ease: EASE_OUT }}
        >
          <TeamAvatar className="ls-recap-duel-avatar" name={side.teamName} imageUrl={side.avatarUrl ?? side.ownerPhotoUrl} accent={fantasyAccent(side.rosterId)} />
          <span className="ls-recap-duel-name">{side.teamName}</span>
          <span className="ls-recap-duel-score">{formatPoints(side.points)}</span>
        </motion.div>
      ))}
      <motion.div
        className="ls-recap-duel-margin"
        initial={{ opacity: 0, scale: 1.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 1.1, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <AnimatedNumber value={margin} from={0} prefix="+" duration={1.2} delay={1.2} />
        <small>Punkte Unterschied</small>
      </motion.div>
    </div>
  );
}

function SwingSlide({ slide }: { slide: Extract<RecapSlide, { kind: 'biggestSwing' }> }) {
  const accent = fantasyAccent(slide.side.rosterId);
  return (
    <div className="ls-recap-swing" style={{ '--team-accent': accent } as CSSProperties}>
      <motion.div
        className="ls-recap-swing-team"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.6, ease: EASE_OUT }}
      >
        <TeamAvatar className="ls-recap-duel-avatar" name={slide.side.teamName} imageUrl={slide.side.avatarUrl ?? slide.side.ownerPhotoUrl} accent={accent} />
        <span className="ls-recap-duel-name">{slide.side.teamName}</span>
      </motion.div>
      <div className="ls-recap-swing-bar">
        <motion.span
          className="ls-recap-swing-fill"
          initial={{ transform: `scaleX(${slide.from})` }}
          animate={{ transform: `scaleX(${slide.to})` }}
          transition={{ delay: 1, duration: 1.4, ease: EASE_OUT }}
        />
      </div>
      <div className="ls-recap-swing-values">
        <span>{Math.round(slide.from * 100)} %</span>
        <span className="ls-recap-swing-arrow">→</span>
        <span className="ls-recap-swing-to">
          <AnimatedNumber value={slide.to * 100} from={slide.from * 100} decimals={0} duration={1.4} delay={1} /> %
        </span>
      </div>
      <span className="ls-recap-swing-caption">Siegchance im Lauf des Tages</span>
    </div>
  );
}

function EventListSlide({ events }: { events: Array<{ id: string; headline: string; detail: string; value: string | null }> }) {
  return (
    <motion.ol className="ls-recap-list" variants={listVariants} initial="hidden" animate="show">
      {events.map((event) => (
        <motion.li key={event.id} className="ls-recap-event" variants={itemVariants}>
          <span className="ls-recap-event-text">
            <span className="ls-recap-winner-name">{event.headline}</span>
            <span className="ls-recap-winner-meta">{event.detail}</span>
          </span>
          {event.value && <span className="ls-recap-winner-score">{event.value}</span>}
        </motion.li>
      ))}
    </motion.ol>
  );
}

function OutroSlide({ slide, model, reduce }: { slide: Extract<RecapSlide, { kind: 'outro' }>; model: ShowModel; reduce: boolean }) {
  const words = [...slide.leagueName.toUpperCase().split(' '), '·', 'WEEK', String(slide.week)];
  return (
    <div className="ls-recap-outro">
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        transition={{ duration: 0.8, ease: EASE_OUT }}
      >
        <TeamAvatar className="ls-intro-crest" name={model.leagueName} imageUrl={model.leagueAvatarUrl} accent="#6366f1" />
      </motion.div>
      <motion.h1 className="ls-recap-outro-title" variants={listVariants} initial="hidden" animate="show">
        {words.map((word, index) => (
          <motion.span key={`${word}-${index}`} variants={itemVariants} className={word === '·' ? 'is-dot' : ''}>
            {word}
          </motion.span>
        ))}
      </motion.h1>
      <motion.span
        className="ls-recap-outro-sub"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.6, duration: 0.6 }}
      >
        Danke fürs Mitfiebern
      </motion.span>
    </div>
  );
}

function SlideBody({ slide, model, players, reduce }: { slide: RecapSlide; model: ShowModel; players: ShowPlayersMap; reduce: boolean }): ReactNode {
  switch (slide.kind) {
    case 'winners':
      return <WinnersSlide slide={slide} />;
    case 'bestPlayer':
      return <BestPlayerSlide slide={slide} players={players} />;
    case 'closestWin':
      return <ClosestWinSlide slide={slide} />;
    case 'biggestSwing':
      return <SwingSlide slide={slide} />;
    case 'playoffPicture':
      return <PlayoffRace standings={slide.standings} playoffTeams={slide.playoffTeams} />;
    case 'records':
      return (
        <EventListSlide
          events={slide.events.map((event) => ({ id: event.id, headline: event.headline, detail: event.detail, value: formatPoints(event.value) }))}
        />
      );
    case 'exPlayer':
      return (
        <EventListSlide
          events={slide.events.map((event) => ({
            id: event.id,
            headline: event.headline,
            detail: event.detail,
            value: event.points != null ? `+${formatPoints(event.points)}` : null,
          }))}
        />
      );
    case 'outro':
      return <OutroSlide slide={slide} model={model} reduce={reduce} />;
  }
}

/**
 * Spieltags-Zeugnis nach dem letzten Spiel: Slides mit Build-up, Klick springt weiter.
 * Die Slides werden einmal beim Start berechnet, damit spätere Daten-Updates die Show nicht umwerfen.
 */
export function RecapShow({
  model,
  players,
  slideSec,
  onDone,
}: {
  model: ShowModel;
  players: ShowPlayersMap;
  slideSec: number;
  onDone?: () => void;
}) {
  const reduce = useReducedMotionConfig() ?? false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const slides = useMemo(() => buildRecapSlides(model), []);
  const [index, setIndex] = useState(0);
  const finishedRef = useRef(false);
  const slide = slides[index];
  const meta = SLIDE_META[slide.kind];

  const advance = () => {
    if (index < slides.length - 1) {
      setIndex(index + 1);
    } else if (!finishedRef.current) {
      finishedRef.current = true;
      onDone?.();
    }
  };
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  useEffect(() => {
    const timer = window.setTimeout(() => advanceRef.current(), slideSec * 1000);
    return () => window.clearTimeout(timer);
  }, [index, slideSec]);

  return (
    <motion.div
      className={`ls-recap ${slide.kind === 'outro' ? 'is-outro' : ''}`}
      onClick={advance}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.5 } }}
      style={{ '--recap-tone': meta.tone } as CSSProperties}
    >
      <div className="ls-intro-backdrop" aria-hidden="true">
        <span className="ls-intro-beam ls-intro-beam-a" />
        <span className="ls-intro-beam ls-intro-beam-b" />
      </div>
      <div className="ls-recap-bug">
        <span className="ls-recap-bug-league">{model.leagueName}</span>
        <span className="ls-recap-bug-week">Week {model.week} · Spieltags-Zeugnis</span>
      </div>

      <AnimatePresence mode="wait">
        <motion.section
          key={`${slide.kind}-${index}`}
          className={`ls-recap-slide is-${slide.kind}`}
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={
            reduce
              ? { opacity: 0, transition: { duration: 0.3 } }
              : { opacity: 0, clipPath: ['inset(0 0 0 0%)', 'inset(0 0 0 100%)'], transition: { duration: 0.4, ease: EASE_IN } }
          }
        >
          {slide.kind !== 'outro' && (
            <header className="ls-recap-head">
              <motion.span
                className="ls-recap-kicker"
                initial={reduce ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0% 0 0)' }}
                transition={{ duration: 0.45, ease: EASE_OUT }}
              >
                <ShowIcon className="ls-recap-kicker-icon" name={meta.icon} />
                {meta.kicker}
              </motion.span>
              <span className="ls-recap-title-mask">
                <motion.h2
                  className="ls-recap-title"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: '105%' }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, y: '0%' }}
                  transition={{ delay: 0.15, duration: 0.6, ease: EASE_OUT }}
                >
                  {meta.title}
                  {slide.kind === 'playoffPicture' ? ` nach Week ${model.week}` : ''}
                </motion.h2>
              </span>
            </header>
          )}
          <div className="ls-recap-body">
            <SlideBody slide={slide} model={model} players={players} reduce={reduce} />
          </div>
        </motion.section>
      </AnimatePresence>

      <ol className="ls-recap-pips" aria-hidden="true">
        {slides.map((candidate, pipIndex) => (
          <li key={`${candidate.kind}-${pipIndex}`} className={pipIndex < index ? 'is-done' : pipIndex === index ? 'is-active' : ''}>
            {pipIndex === index && <span className="ls-recap-pip-fill" style={{ animationDuration: `${slideSec}s` }} />}
          </li>
        ))}
      </ol>
    </motion.div>
  );
}
