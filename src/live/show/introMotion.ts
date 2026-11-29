import { stagger, type Variants } from 'motion/react';

/** Easings des TV-Openers (Intro + Opponent-View). */
export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_SLAM: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];
/** Schwerer Aufprall mit Nachfedern (Kellerduell, David wächst). */
export const EASE_BOUNCE: [number, number, number, number] = [0.3, 1.6, 0.5, 1];

/** Buchstaben fahren aus einer Maske hoch (Liganame, Stimmungswort). */
export function letterContainer(startDelay: number): Variants {
  return { hidden: {}, show: { transition: { delayChildren: stagger(0.035, { startDelay }) } } };
}

export const letterVariants: Variants = {
  hidden: { opacity: 0, y: '110%' },
  show: { opacity: 1, y: '0%', transition: { duration: 0.6, ease: EASE_OUT } },
};

export const reducedLetterVariants: Variants = { hidden: { opacity: 0 }, show: { opacity: 1 } };
