import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { matchupAccents, readableTextOn } from '../format';
import { EASE_BOUNCE, EASE_IN_OUT, EASE_OUT, EASE_SLAM, letterContainer, letterVariants, reducedLetterVariants } from '../introMotion';
import type { OpponentPhase } from '../introNav';
import { TeamAvatar } from '../media';
import type { OwnerMedia, ShowMatchup, ShowSide } from '../model';
import type { GameResult } from '../../../lib/streaks';
import type { OpponentCard, TapeRow } from './opponentCard';

/** Türen decken bei 0,38 s; das Face-off baut sich ab 0,45 s auf. Weiter geht es nur auf Kommando (introNav). */
const COVER = 0.38;
const FACE = 0.45;

type SideIndex = 0 | 1;

/** Diagonale wie die Stinger-Türen: 54 % oben → 46 % unten; bei David gegen Goliath startet sie beim Favoriten verschoben. */
const SPLIT = { top: 54, bottom: 46 };
const GIANT_SHIFT = 14;

function halfClip(side: SideIndex, top: number, bottom: number): string {
  return side === 0 ? `polygon(0% 0%, ${top}% 0%, ${bottom}% 100%, 0% 100%)` : `polygon(${top}% 0%, 100% 0%, 100% 100%, ${bottom}% 100%)`;
}

function splitShift(card: OpponentCard): number {
  if (card.effect !== 'giant' || card.favourite == null) return 0;
  return card.favourite === 0 ? GIANT_SHIFT : -GIANT_SHIFT;
}

const FORM_LETTER: Record<GameResult, string> = { W: 'S', L: 'N', T: 'U' };

/** Wert einer Direktvergleich-Zeile; die Form-Zeile als Kästchen S/N/U (grün/rot/grau), ältestes links. */
function TapeValue({ row, side }: { row: TapeRow; side: 0 | 1 }) {
  const lead = row.lead === (side === 0 ? 1 : 0) ? '' : 'is-lead';
  const form = row.form?.[side];
  if (form) {
    return (
      <span className={`ls-ov-value ls-ov-form ${side === 1 ? 'is-b' : ''}`} aria-label={`Form ${row.values[side]}`}>
        {form.map((result, index) => (
          <i key={index} className={`is-${result}`}>
            {FORM_LETTER[result]}
          </i>
        ))}
      </span>
    );
  }
  return <span className={`ls-ov-value ${side === 1 ? 'is-b' : ''} ${lead} ${row.text ? 'is-text' : ''}`}>{row.values[side]}</span>;
}

function Half({ side, team, accent, imageUrl, card, reduce }: { side: SideIndex; team: ShowSide; accent: string; imageUrl: string | null; card: OpponentCard; reduce: boolean }) {
  const shift = splitShift(card);
  const from = halfClip(side, SPLIT.top + shift, SPLIT.bottom + shift);
  const to = halfClip(side, SPLIT.top, SPLIT.bottom);
  const door = side === 0 ? '-100%' : '100%';
  const doorFrames = card.effect === 'clash' ? [door, side === 0 ? '4%' : '-4%', '0%'] : [door, '0%'];
  const thud = card.effect === 'thud';
  const style = { '--accent': accent } as CSSProperties;
  return (
    <motion.div
      className={`ls-ov-half ${side === 0 ? 'is-a' : 'is-b'} ${thud ? 'is-muted' : ''}`}
      style={style}
      initial={reduce ? { opacity: 0, clipPath: to } : { x: door, clipPath: from }}
      animate={reduce ? { opacity: 1, clipPath: to } : { x: doorFrames, clipPath: [from, from, to] }}
      transition={{
        opacity: { duration: 0.4 },
        x: { duration: COVER, ease: card.effect === 'clash' ? EASE_OUT : EASE_IN_OUT, times: card.effect === 'clash' ? [0, 0.8, 1] : undefined },
        clipPath: { duration: shift ? FACE + 2.6 : 0.01, times: shift ? [0, 0.84, 1] : undefined, ease: EASE_BOUNCE },
      }}
    >
      <div className="ls-ov-fill" />
      <span className="ls-ov-ghost" aria-hidden="true">
        {team.teamName.split(/\s+/).map((word) => word[0]).join('').slice(0, 2).toUpperCase()}
      </span>
      <motion.div
        className={`ls-ov-media ${imageUrl ? 'has-photo' : ''}`}
        initial={reduce ? false : thud ? { y: '-110%' } : { scale: 1.18 }}
        animate={thud ? { y: '0%' } : { scale: 1 }}
        transition={thud ? { delay: FACE, duration: 0.6, ease: EASE_BOUNCE } : { duration: 3, ease: EASE_OUT }}
      >
        {imageUrl ? (
          <img className="ls-ov-photo" src={imageUrl} alt="" draggable={false} />
        ) : (
          <TeamAvatar className="ls-ov-crest" name={team.teamName} imageUrl={team.avatarUrl ?? team.ownerPhotoUrl} accent={accent} />
        )}
      </motion.div>
      <div className="ls-ov-shade" />
    </motion.div>
  );
}

function Seam({ card, reduce }: { card: OpponentCard; reduce: boolean }) {
  const shift = splitShift(card);
  const giantTransition = { duration: shift ? FACE + 2.6 : 0.01, times: shift ? [0, 0.84, 1] : undefined, ease: EASE_BOUNCE };
  // Aufdecken per Clip statt pathLength: Strichmuster vertragen sich nicht mit non-scaling-stroke.
  return (
    <>
      <motion.svg
        className="ls-ov-seam"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        initial={reduce || shift ? false : { clipPath: 'inset(0% 0% 100% 0%)' }}
        animate={{ clipPath: 'inset(0% 0% 0% 0%)' }}
        transition={{ delay: COVER, duration: 0.32, ease: EASE_OUT }}
      >
        <motion.line
          x1={SPLIT.top}
          y1={0}
          x2={SPLIT.bottom}
          y2={100}
          initial={reduce ? false : { x1: SPLIT.top + shift, x2: SPLIT.bottom + shift }}
          animate={{ x1: [SPLIT.top + shift, SPLIT.top + shift, SPLIT.top], x2: [SPLIT.bottom + shift, SPLIT.bottom + shift, SPLIT.bottom] }}
          transition={{ x1: giantTransition, x2: giantTransition }}
        />
      </motion.svg>
      {card.effect === 'crack' && !reduce && (
        <motion.svg
          className="ls-ov-seam"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          initial={{ clipPath: 'inset(0% 0% 100% 0%)', opacity: 1 }}
          animate={{ clipPath: 'inset(0% 0% 0% 0%)', opacity: [1, 1, 0] }}
          transition={{ clipPath: { delay: FACE + 0.85, duration: 0.2, ease: 'linear' }, opacity: { delay: FACE + 0.85, duration: 2.1, times: [0, 0.8, 1] } }}
        >
          <polyline className="ls-ov-crack" points="54,0 50.5,14 55.5,27 47.5,44 53.5,59 46.5,74 51,87 46,100" />
        </motion.svg>
      )}
    </>
  );
}

function MoodEffects({ card, seeds }: { card: OpponentCard; seeds: [number | null, number | null] }) {
  if (card.effect === 'beams') {
    return (
      <>
        {[0, 1].map((index) => (
          <motion.span
            key={index}
            className={`ls-ov-beam ${index ? 'is-b' : 'is-a'}`}
            initial={{ opacity: 0, x: index ? '60%' : '-60%' }}
            animate={{ opacity: [0, 1, 1, 0], x: index ? ['60%', '-40%'] : ['-60%', '40%'] }}
            transition={{ delay: FACE, duration: 2.8, opacity: { delay: FACE, duration: 2.8, times: [0, 0.15, 0.8, 1] } }}
          />
        ))}
        {seeds.map((seed, index) =>
          seed == null ? null : (
            <motion.span
              key={`seed-${index}`}
              className={`ls-ov-seed ${index ? 'is-b' : 'is-a'}`}
              initial={{ opacity: 0, scale: 2.4 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ delay: FACE + 1 + index * 0.2, duration: 0.45, ease: EASE_SLAM }}
            >
              #{seed}
            </motion.span>
          ),
        )}
      </>
    );
  }
  if (card.effect === 'crack') {
    return (
      <>
        {Array.from({ length: 10 }, (_, index) => {
          const angle = (index / 10) * Math.PI * 2;
          const distance = 14 + (index % 3) * 5;
          return (
            <motion.span
              key={index}
              className="ls-ov-shard"
              initial={{ opacity: 0, x: '-50%', y: '-50%' }}
              animate={{ opacity: [0, 1, 0], x: ['-50%', `calc(-50% + ${Math.cos(angle) * distance}em)`], y: ['-50%', `calc(-50% + ${Math.sin(angle) * distance}em)`], rotate: index * 70 }}
              transition={{ delay: FACE + 0.95, duration: 0.85, ease: EASE_OUT, opacity: { delay: FACE + 0.95, duration: 0.85, times: [0, 0.1, 1] } }}
            />
          );
        })}
      </>
    );
  }
  if (card.effect === 'clash') {
    return (
      <>
        {Array.from({ length: 14 }, (_, index) => (
          <motion.span
            key={index}
            className="ls-ov-spark"
            style={{ rotate: index * (360 / 14) }}
            initial={{ opacity: 0, scaleY: 0.1, y: 0 }}
            animate={{ opacity: [0, 1, 0], scaleY: [0.1, 1, 0.2], y: [0, 0, -100] }}
            transition={{ delay: COVER, duration: 0.6, ease: EASE_OUT }}
          />
        ))}
      </>
    );
  }
  if (card.effect === 'thud') {
    return (
      <>
        {[25, 75].flatMap((left) =>
          [-1, 1].map((direction) => (
            <motion.span
              key={`${left}-${direction}`}
              className="ls-ov-dust"
              style={{ left: `calc(${left}% - 4em)` }}
              initial={{ opacity: 0, scale: 0.3, x: 0 }}
              animate={{ opacity: [0, 1, 0], scale: [0.3, 0.6, 1.8], x: [0, 0, `${direction * 7}em`] }}
              transition={{ delay: FACE + 0.55, duration: 1, ease: EASE_OUT }}
            />
          )),
        )}
      </>
    );
  }
  return null;
}

function Plate({ side, team, accent, seed }: { side: SideIndex; team: ShowSide; accent: string; seed: number | null }) {
  const tone = { '--accent': accent, '--on-accent': readableTextOn(accent) } as CSSProperties;
  const owner = <span className="ls-ov-owner">{team.ownerName}</span>;
  return (
    <motion.div
      className={`ls-ov-plate ${side === 0 ? 'is-a' : 'is-b'}`}
      style={tone}
      initial={{ opacity: 0, x: side === 0 ? '-30%' : '30%' }}
      animate={{ opacity: 1, x: '0%' }}
      exit={{ opacity: 0, x: side === 0 ? '-30%' : '30%', transition: { duration: 0.4, ease: EASE_IN_OUT } }}
      transition={{ delay: FACE + 0.35, duration: 0.5, ease: EASE_SLAM }}
    >
      <span className="ls-ov-team">{team.teamName}</span>
      <span className="ls-ov-meta">
        {side === 1 && owner}
        {seed != null && <span className="ls-ov-pill is-tone">Platz {seed}</span>}
        <span className="ls-ov-pill">{team.record.replace('-', '–')}</span>
        {side === 0 && owner}
      </span>
    </motion.div>
  );
}

/**
 * Opponent-View eines Matchups im Intro (sketch-v20): die Stinger-Türen in Teamfarben bleiben auf der Diagonale
 * stehen und werden zu den Bildhälften. Face-off (Stimmung + VS) → Direktvergleich → Fun Facts; die Phase
 * bestimmt das Intro (Präsentation). Effekte laufen einmal und nur in ihrer Phase.
 */
export function OpponentView({
  matchup,
  card,
  index,
  count,
  week,
  ownerMedia,
  phase,
  reduce,
}: {
  matchup: ShowMatchup;
  card: OpponentCard;
  index: number;
  count: number;
  week: number;
  ownerMedia: Map<number, OwnerMedia>;
  phase: OpponentPhase;
  reduce: boolean;
}) {
  const [first, second] = matchup.sides;
  if (!second) return null;
  const sides: [ShowSide, ShowSide] = [first, second];
  const accents = matchupAccents(first.rosterId, second.rosterId);
  const imageOf = (team: ShowSide) => ownerMedia.get(team.rosterId)?.imageUrl ?? null;
  const shake = card.effect === 'clash' && !reduce;

  return (
    <motion.div
      className="ls-ov"
      style={{ zIndex: index + 1 }}
      exit={{ opacity: 0, transition: { delay: reduce ? 0 : COVER + 0.05, duration: reduce ? 0.3 : 0.01 } }}
    >
      <motion.div
        className="ls-ov-frame"
        animate={shake ? { x: [0, -12, 9, -5, 0], y: [0, 7, -6, 3, 0] } : undefined}
        transition={{ delay: COVER, duration: 0.3 }}
      >
        {sides.map((team, side) => (
          <Half key={team.rosterId} side={side as SideIndex} team={team} accent={accents[side]} imageUrl={imageOf(team)} card={card} reduce={reduce} />
        ))}
        <motion.div className="ls-ov-dim" initial={{ opacity: 0 }} animate={{ opacity: phase === 'tape' ? 0.5 : phase === 'facts' ? 0.15 : 0 }} transition={{ duration: 0.4, ease: EASE_IN_OUT }} />
        <Seam card={card} reduce={reduce} />
        {!reduce && phase === 'face' && <MoodEffects card={card} seeds={card.seeds} />}

        <motion.span className="ls-ov-bug" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6, duration: 0.4 }}>
          Week {week} · Matchup {index + 1} von {count}
        </motion.span>

        <AnimatePresence>
          {phase === 'face' && (
            <motion.div key="mood" className="ls-ov-mood" exit={{ opacity: 0, y: '-30%', transition: { duration: 0.35, ease: EASE_IN_OUT } }}>
              <motion.h2 className="ls-ov-mood-word" aria-label={card.mood.title} variants={letterContainer(FACE + 0.9)} initial="hidden" animate="show">
                {Array.from(card.mood.title.toUpperCase()).map((letter, letterIndex) => (
                  <span key={`${letter}-${letterIndex}`} className="ls-intro-letter-mask">
                    <motion.span className="ls-intro-letter" variants={reduce ? reducedLetterVariants : letterVariants}>
                      {letter === ' ' ? '\u00a0' : letter}
                    </motion.span>
                  </span>
                ))}
              </motion.h2>
              <motion.span
                className="ls-intro-date ls-ov-reason"
                initial={reduce ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0% 0 0)' }}
                transition={{ delay: FACE + 1.5, duration: 0.6, ease: EASE_OUT }}
              >
                {card.mood.reason}
              </motion.span>
            </motion.div>
          )}
          {phase === 'face' && (
            <motion.span
              key="vs"
              className="ls-intro-vs-badge ls-ov-vs"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.8, rotate: -10 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.3, ease: EASE_IN_OUT } }}
              transition={{ delay: FACE + 0.45, duration: 0.35, ease: EASE_SLAM }}
            >
              VS
            </motion.span>
          )}
          {phase === 'face' && card.lantern && (
            <motion.span key="lantern" className="ls-ov-lantern-slot" exit={{ opacity: 0, transition: { duration: 0.25 } }}>
              <motion.span
                className="ls-ov-lantern"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: '-200%', rotate: -8 }}
                animate={{ opacity: 1, y: '0%', rotate: -3 }}
                transition={{ delay: FACE + 1.6, duration: 0.5, ease: EASE_BOUNCE }}
              >
                Verlierer erbt die Rote Laterne
              </motion.span>
            </motion.span>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {phase !== 'facts' && sides.map((team, side) => <Plate key={`plate-${team.rosterId}`} side={side as SideIndex} team={team} accent={accents[side]} seed={card.seeds[side]} />)}
        </AnimatePresence>

        <AnimatePresence>
          {phase === 'tape' && (
            <motion.div key="tape" className="ls-ov-tape" exit={{ opacity: 0, transition: { duration: 0.3, ease: EASE_IN_OUT } }}>
              <motion.span
                className="ls-intro-date ls-ov-tape-title"
                initial={{ clipPath: 'inset(0 100% 0 0)' }}
                animate={{ clipPath: 'inset(0 0% 0 0)' }}
                transition={{ delay: 0.2, duration: 0.5, ease: EASE_OUT }}
              >
                Direktvergleich
              </motion.span>
              {card.rows.map((row, rowIndex) => (
                <motion.div
                  key={row.label}
                  className="ls-ov-row"
                  initial={{ opacity: 0, x: rowIndex % 2 ? '12%' : '-12%' }}
                  animate={{ opacity: 1, x: '0%' }}
                  transition={{ delay: 0.5 + rowIndex * 0.16, duration: 0.45, ease: EASE_SLAM }}
                >
                  <span className="ls-ov-mark is-a" style={{ background: row.lead === 0 ? accents[0] : 'transparent' }} />
                  <TapeValue row={row} side={0} />
                  <span className="ls-ov-label">
                    {row.label}
                    {row.sub && <small>{row.sub}</small>}
                  </span>
                  <TapeValue row={row} side={1} />
                  <span className="ls-ov-mark is-b" style={{ background: row.lead === 1 ? accents[1] : 'transparent' }} />
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {phase === 'facts' &&
            card.facts.map((fact, factIndex) => {
              const side: SideIndex = fact.rosterId === first.rosterId ? 0 : 1;
              const tone = { '--accent': accents[side], '--on-accent': readableTextOn(accents[side]) } as CSSProperties;
              return (
                <motion.div
                  key={`${fact.source}-${fact.rosterId}`}
                  className={`ls-ov-fact ${side === 0 ? 'is-a' : 'is-b'}`}
                  style={tone}
                  initial={{ opacity: 0, y: '30%' }}
                  animate={{ opacity: 1, y: '0%' }}
                  transition={{ delay: 0.35 + factIndex * 0.7, duration: 0.5, ease: EASE_SLAM }}
                >
                  <span className="ls-ov-pill is-tone">Wusstet ihr?</span>
                  <span className="ls-ov-fact-body">
                    <span className="ls-ov-fact-value">{fact.value}</span>
                    <span className="ls-ov-fact-text">{fact.text}</span>
                    <span className="ls-ov-fact-source">{fact.source}</span>
                  </span>
                </motion.div>
              );
            })}
        </AnimatePresence>

        <span className="ls-ov-progress" aria-hidden="true">
          {Array.from({ length: count }, (_, dot) => (
            <i key={dot} className={dot <= index ? 'is-on' : ''} />
          ))}
        </span>
        {!reduce && <motion.span className="ls-intro-flash ls-ov-flash" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.6, 0] }} transition={{ delay: COVER - 0.01, duration: 0.33, times: [0, 0.05, 1] }} />}
      </motion.div>
    </motion.div>
  );
}
