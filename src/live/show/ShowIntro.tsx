import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react';
import { matchupAccents } from './format';
import { EASE_IN_OUT, EASE_OUT, EASE_SLAM, letterContainer, letterVariants, reducedLetterVariants } from './introMotion';
import { TeamAvatar } from './media';
import type { OwnerMedia, ShowMatchup, ShowModel } from './model';
import { buildOpponentCards } from './opponents/opponentCard';
import type { LeagueHistory } from './opponents/leagueHistory';
import { OPPONENT_SECONDS, OpponentView } from './opponents/OpponentView';

type IntroStage = 'league' | 'week' | 'matchups' | 'opponents';

/** Start der Stufen in Sekunden; nach den Matchups folgen optional die Duelle, danach wischt das Intro raus. */
const STAGE_START = { league: 0, week: 1.9, matchups: 3.4 };
const MATCHUP_STAGGER_SEC = 0.32;
const MATCHUP_HOLD_SEC = 1.5;

/** Ende der Matchup-Stufe = Start der Duelle. */
function matchupsEndSeconds(matchupCount: number): number {
  return STAGE_START.matchups + matchupCount * MATCHUP_STAGGER_SEC + MATCHUP_HOLD_SEC;
}

export function introTotalSeconds(matchupCount: number, opponentCount: number): number {
  return matchupsEndSeconds(matchupCount) + opponentCount * OPPONENT_SECONDS;
}

const dateFormatter = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

function LeagueCrest({ model }: { model: ShowModel }) {
  return (
    <TeamAvatar className="ls-intro-crest" name={model.leagueName} imageUrl={model.leagueAvatarUrl} accent="#6366f1" />
  );
}

function LeagueStage({ model, reduce }: { model: ShowModel; reduce: boolean }) {
  return (
    <motion.div
      className="ls-intro-stage ls-intro-league"
      exit={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(1.08)' }}
      transition={{ duration: 0.35 }}
    >
      <motion.div
        className="ls-intro-crest-wrap"
        initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(0.82)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'scale(1)' }}
        transition={{ duration: 0.8, ease: EASE_OUT }}
      >
        <span className="ls-intro-crest-ring" />
        <LeagueCrest model={model} />
      </motion.div>
      <motion.h1 className="ls-intro-league-name" aria-label={model.leagueName} variants={letterContainer(0.45)} initial="hidden" animate="show">
        {Array.from(model.leagueName.toUpperCase()).map((letter, index) => (
          <span key={`${letter}-${index}`} className="ls-intro-letter-mask">
            <motion.span className="ls-intro-letter" variants={reduce ? reducedLetterVariants : letterVariants}>
              {letter === ' ' ? ' ' : letter}
            </motion.span>
          </span>
        ))}
      </motion.h1>
      <motion.span
        className="ls-intro-season"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.1, duration: 0.5 }}
      >
        Saison {model.season} · Watchparty
      </motion.span>
    </motion.div>
  );
}

function WeekStage({ model, reduce }: { model: ShowModel; reduce: boolean }) {
  return (
    <motion.div
      className="ls-intro-stage ls-intro-week"
      exit={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateY(-8%)' }}
      transition={{ duration: 0.3, ease: EASE_IN_OUT }}
    >
      {!reduce && (
        <motion.div
          className="ls-intro-flash"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.75, 0] }}
          transition={{ delay: 0.32, duration: 0.5, times: [0, 0.15, 1] }}
        />
      )}
      <div className="ls-intro-week-line">
        <motion.span
          className="ls-intro-week-word"
          initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(-30%) skewX(-12deg)' }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0%) skewX(-8deg)' }}
          transition={{ duration: 0.45, ease: EASE_SLAM }}
        >
          Week
        </motion.span>
        <motion.span
          className="ls-intro-week-number"
          initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(2.6) skewX(-8deg)' }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'scale(1) skewX(-8deg)' }}
          transition={{ delay: 0.25, duration: 0.45, ease: EASE_SLAM }}
        >
          {model.week}
        </motion.span>
      </div>
      <motion.span
        className="ls-intro-date"
        initial={reduce ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0% 0 0)' }}
        transition={{ delay: 0.6, duration: 0.6, ease: EASE_OUT }}
      >
        {dateFormatter.format(new Date(model.status.now))} · {model.matchups.length} Matchups
      </motion.span>
    </motion.div>
  );
}

function VersusCard({ matchup, index, reduce }: { matchup: ShowMatchup; index: number; reduce: boolean }) {
  const [first, second] = matchup.sides;
  const [firstAccent, secondAccent] = matchupAccents(first.rosterId, second?.rosterId ?? null);
  const delay = index * MATCHUP_STAGGER_SEC;
  return (
    <div className="ls-intro-vs" style={{ '--accent-a': firstAccent, '--accent-b': secondAccent } as CSSProperties}>
      <motion.div
        className="ls-intro-vs-side is-left"
        initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(-55%)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0%)' }}
        transition={{ delay, duration: 0.5, ease: EASE_SLAM }}
      >
        <TeamAvatar className="ls-intro-vs-avatar" name={first.teamName} imageUrl={first.avatarUrl ?? first.ownerPhotoUrl} accent={firstAccent} />
        <span className="ls-intro-vs-text">
          <span className="ls-intro-vs-name">{first.teamName}</span>
          <span className="ls-intro-vs-meta">
            {first.ownerName} · {first.record}
          </span>
        </span>
      </motion.div>
      <motion.span
        className="ls-intro-vs-badge"
        initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'scale(1.8) rotate(-10deg)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'scale(1) rotate(0deg)' }}
        transition={{ delay: delay + 0.28, duration: 0.35, ease: EASE_SLAM }}
      >
        VS
      </motion.span>
      <motion.div
        className="ls-intro-vs-side is-right"
        initial={reduce ? { opacity: 0 } : { opacity: 0, transform: 'translateX(55%)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, transform: 'translateX(0%)' }}
        transition={{ delay, duration: 0.5, ease: EASE_SLAM }}
      >
        {second ? (
          <>
            <span className="ls-intro-vs-text">
              <span className="ls-intro-vs-name">{second.teamName}</span>
              <span className="ls-intro-vs-meta">
                {second.ownerName} · {second.record}
              </span>
            </span>
            <TeamAvatar className="ls-intro-vs-avatar" name={second.teamName} imageUrl={second.avatarUrl ?? second.ownerPhotoUrl} accent={secondAccent} />
          </>
        ) : (
          <span className="ls-intro-vs-name">Spielfrei</span>
        )}
      </motion.div>
    </div>
  );
}

function MatchupsStage({ model, reduce }: { model: ShowModel; reduce: boolean }) {
  return (
    <motion.div className="ls-intro-stage ls-intro-matchups">
      <motion.span
        className="ls-intro-matchups-title"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
      >
        Week {model.week} · Die Matchups
      </motion.span>
      <div className="ls-intro-vs-list">
        {model.matchups.map((matchup, index) => (
          <VersusCard key={matchup.matchupId} matchup={matchup} index={index} reduce={reduce} />
        ))}
      </div>
    </motion.div>
  );
}

/**
 * TV-Opener: Liga-Wappen und Name, "WEEK n" als Kinetik-Schrift, dann slammen alle Matchups als
 * Versus-Karten rein. Mit `opponents` folgt je Matchup die Opponent-View (Stinger-Türen bleiben auf der
 * Diagonale stehen). Ein Klick überspringt. Der Exit (diagonaler Wisch) deckt das Live-Layout auf.
 */
export function ShowIntro({
  model,
  onDone,
  opponents = false,
  leagueHistory = null,
  ownerMedia = new Map(),
}: {
  model: ShowModel;
  onDone: () => void;
  /** Duelle nach den Matchups zeigen (Einstellung „Intro: Duelle“). */
  opponents?: boolean;
  leagueHistory?: LeagueHistory | null;
  ownerMedia?: Map<number, OwnerMedia>;
}) {
  const reduce = useReducedMotionConfig() ?? false;
  const [stage, setStage] = useState<IntroStage>('league');
  const [opponentIndex, setOpponentIndex] = useState(0);
  const [matchupsCovered, setMatchupsCovered] = useState(false);
  // Historie kann noch während des Intros eintreffen: Karten neu bauen, Zeitplan (Anzahl) bleibt.
  const cards = useMemo(() => (opponents ? buildOpponentCards(model, leagueHistory) : []), [opponents, model, leagueHistory]);
  // Während der Exit-Animation ist das Intro noch gemountet: Klick und Timer dürfen nur einmal melden.
  const finishedRef = useRef(false);
  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onDone();
  };

  useEffect(() => {
    const opponentsStart = matchupsEndSeconds(model.matchups.length);
    const timers = [
      window.setTimeout(() => setStage('week'), STAGE_START.week * 1000),
      window.setTimeout(() => setStage('matchups'), STAGE_START.matchups * 1000),
      ...cards.map((_, index) =>
        window.setTimeout(() => {
          setStage('opponents');
          setOpponentIndex(index);
        }, (opponentsStart + index * OPPONENT_SECONDS) * 1000),
      ),
      // Sobald die ersten Türen decken, wird die Matchup-Liste darunter nicht mehr gebraucht.
      ...(cards.length > 0 ? [window.setTimeout(() => setMatchupsCovered(true), (opponentsStart + 0.6) * 1000)] : []),
      window.setTimeout(finish, introTotalSeconds(model.matchups.length, cards.length) * 1000),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
    // Zeitplan nur einmal beim Start; neue Daten während des Intros ändern ihn nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const card = cards[opponentIndex];
  const opponentMatchup = card ? model.matchups.find((matchup) => matchup.matchupId === card.matchupId) : undefined;

  return (
    <motion.div
      className="ls-intro"
      onClick={finish}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={
        reduce
          ? { opacity: 0, transition: { duration: 0.4 } }
          : {
              // Clip nur während des Exits: ein dauerhaftes clip-path auf der Vollbildfläche kostet jeden Frame einen Repaint.
              clipPath: ['polygon(-20% 0, 120% 0, 135% 100%, -5% 100%)', 'polygon(120% 0, 120% 0, 135% 100%, 135% 100%)'],
              transition: { duration: 0.75, ease: EASE_IN_OUT },
            }
      }
      transition={{ duration: 0.3 }}
    >
      <div className="ls-intro-backdrop" aria-hidden="true">
        <span className="ls-intro-beam ls-intro-beam-a" />
        <span className="ls-intro-beam ls-intro-beam-b" />
        <span className="ls-intro-ghost-number">{model.week}</span>
      </div>
      <AnimatePresence mode="wait">
        {stage === 'league' && <LeagueStage key="league" model={model} reduce={reduce} />}
        {stage === 'week' && <WeekStage key="week" model={model} reduce={reduce} />}
        {/* Bleibt unter den ersten Stinger-Türen stehen, bis sie decken. */}
        {(stage === 'matchups' || (stage === 'opponents' && !matchupsCovered)) && <MatchupsStage key="matchups" model={model} reduce={reduce} />}
      </AnimatePresence>
      <div className="ls-ov-layer">
        <AnimatePresence>
          {stage === 'opponents' && card && opponentMatchup && (
            <OpponentView
              key={card.matchupId}
              matchup={opponentMatchup}
              card={card}
              index={opponentIndex}
              count={cards.length}
              week={model.week}
              ownerMedia={ownerMedia}
              reduce={reduce}
            />
          )}
        </AnimatePresence>
      </div>
      <span className="ls-intro-skip">Klicken zum Überspringen</span>
    </motion.div>
  );
}
