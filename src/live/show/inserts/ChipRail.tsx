import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ShowIcon } from '../icons';
import type { ChipContent } from './chipContent';
import type { InsertFamily } from './insertMotion';

const SLAM: [number, number, number, number] = [0.7, 0, 0.84, 0];
const OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const IN: [number, number, number, number] = [0.64, 0, 0.78, 0];

/** Erste Chips eines frischen Inserts erst nach dessen Aufbau. */
const FIRST_CHIP_DELAY = 1.1;
const CHIP_STAGGER = 0.28;
/** Abgestufter Titel landet, wenn der Flieger ankommt (Upgrade: Abdeckung + Flug). */
const LANDING_DELAY = 0.5;

/**
 * Zusatzinfos auf der laufenden Einblendung (Sketch v17): ein Lichtblitz schießt aus dem Teamband zur
 * Andockstelle, der Chip klappt aus ihm auf, ein Lichtstreif läuft einmal drüber. Der abgestufte Titel
 * nach einem Upgrade (landingId) kommt ohne Blitz, er fliegt herein (DemoteFlyer).
 */
export function ChipRail({ chips, family, landingId }: { chips: ChipContent[]; family: InsertFamily; landingId: string | null }) {
  // Chips, die schon beim ersten Rendern da sind, warten den Aufbau des Inserts ab; spätere docken sofort an.
  const initialIds = useRef<Set<string> | null>(null);
  if (initialIds.current === null) initialIds.current = new Set(chips.map((chip) => chip.id));

  return (
    <motion.div className={`ls-chips is-${family}`} layout="position" transition={{ duration: 0.5, ease: OUT }}>
      <AnimatePresence initial>
        {chips.map((chip, index) => {
          const isLanding = chip.id === landingId;
          const delay = isLanding ? LANDING_DELAY : initialIds.current!.has(chip.id) ? FIRST_CHIP_DELAY + index * CHIP_STAGGER : 0;
          return <Chip key={chip.id} chip={chip} delay={delay} withBolt={!isLanding} />;
        })}
      </AnimatePresence>
    </motion.div>
  );
}

/** Split-Flap: nach dem Aufklappen dreht der Stand Ziffer für Ziffer vom alten auf den neuen Wert (sketch-v18). */
const FLIP_AFTER = 0.7;
const STAMP_AFTER = 0.75;
const FLAP_STAGGER = 0.055;

function FlapValue({ flip, delay }: { flip: { from: string; to: string }; delay: number }) {
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setFlipped(true), delay * 1000);
    return () => window.clearTimeout(timer);
  }, [delay]);
  const text = flipped ? flip.to : flip.from;
  return (
    <span className="ls-chip-value ls-chip-flap" aria-label={flip.to}>
      {Array.from(text).map((character, index) => (
        <motion.span
          // Neuer Key bei geänderter Ziffer: das Zeichen klappt neu ein.
          key={`${index}-${character}`}
          className="ls-chip-flap-cell"
          initial={flipped && flip.from[index] !== character ? { transform: 'rotateX(-90deg)' } : false}
          animate={{ transform: 'rotateX(0deg)' }}
          transition={{ delay: index * FLAP_STAGGER, duration: 0.22, ease: OUT }}
        >
          {character === ' ' ? '\u00a0' : character}
        </motion.span>
      ))}
    </span>
  );
}

function Chip({ chip, delay, withBolt }: { chip: ChipContent; delay: number; withBolt: boolean }) {
  const boltTime = withBolt ? 0.24 : 0;
  const open = delay + boltTime;
  return (
    <motion.div
      className="ls-chip"
      style={{ '--chip-color': chip.color } as CSSProperties}
      layout="position"
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      transition={{ layout: { duration: 0.4, ease: OUT } }}
    >
      {withBolt && (
        <motion.span
          className="ls-chip-bolt"
          initial={{ transform: 'scaleX(0)', opacity: 1 }}
          animate={{ transform: ['scaleX(0)', 'scaleX(1)', 'scaleX(0)'], opacity: [1, 1, 0], transformOrigin: ['100% 50%', '100% 50%', '0% 50%'] }}
          transition={{ delay, duration: 0.5, times: [0, 0.48, 1], ease: [SLAM, OUT] }}
        />
      )}
      <motion.span
        className="ls-chip-bg"
        initial={{ transform: 'skewX(-14deg) scaleX(0)' }}
        animate={{ transform: ['skewX(-14deg) scaleX(0)', 'skewX(-14deg) scaleX(1.06)', 'skewX(-14deg) scaleX(1)'] }}
        transition={{ delay: open, duration: 0.42, times: [0, 0.7, 1] }}
      />
      {[
        <ShowIcon key="icon" name={chip.icon} className="ls-chip-icon" />,
        <span key="label" className="ls-chip-label">{chip.label}</span>,
        chip.flip ? <FlapValue key="value" flip={chip.flip} delay={open + FLIP_AFTER} /> : chip.value ? <span key="value" className="ls-chip-value">{chip.value}</span> : null,
      ]
        .filter(Boolean)
        .map((part, index) => (
          <motion.span
            key={index}
            className="ls-chip-part"
            initial={{ opacity: 0, transform: 'translateX(-28px)' }}
            animate={{ opacity: 1, transform: 'translateX(0px)' }}
            transition={{ delay: open + 0.14 + index * 0.055, duration: 0.38, ease: OUT }}
          >
            {part}
          </motion.span>
        ))}
      {chip.flip && (
        <motion.span
          className="ls-chip-stamp"
          initial={{ opacity: 0, transform: 'rotate(-8deg) scale(2.6)' }}
          animate={{ opacity: 1, transform: 'rotate(-8deg) scale(1)' }}
          transition={{ delay: open + FLIP_AFTER + STAMP_AFTER, duration: 0.32, ease: SLAM }}
        >
          Führung
        </motion.span>
      )}
      <motion.span
        className="ls-chip-flash"
        initial={{ opacity: 0, transform: 'skewX(-14deg) translateX(-200%)' }}
        animate={{ opacity: [0.9, 0], transform: ['skewX(-14deg) translateX(-200%)', 'skewX(-14deg) translateX(2600%)'] }}
        transition={{ delay: open + 0.36, duration: 0.52, ease: IN }}
      />
    </motion.div>
  );
}
