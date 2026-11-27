import { useEffect } from 'react';
import { animate, motion, useMotionValue, useReducedMotionConfig, useTransform } from 'motion/react';
import { IDENTITY_TRANSITION } from './identity';

const formatters = new Map<number, Intl.NumberFormat>();

function formatterFor(decimals: number): Intl.NumberFormat {
  let formatter = formatters.get(decimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(decimals, formatter);
  }
  return formatter;
}

/**
 * Zahl, die zum neuen Wert hochrollt wie eine TV-Anzeigetafel. Läuft über einen MotionValue,
 * React rendert dabei nicht bei jedem Frame neu.
 */
export function AnimatedNumber({
  value,
  decimals = 2,
  from,
  duration = 0.9,
  delay = 0,
  prefix = '',
  className,
  layoutId,
}: {
  value: number;
  decimals?: number;
  /** Startwert beim ersten Rendern, z.B. 0 für das Hochzählen im Insert. */
  from?: number;
  duration?: number;
  delay?: number;
  prefix?: string;
  className?: string;
  /** Shared-Layout-ID (siehe identity.tsx). */
  layoutId?: string;
}) {
  const reduceMotion = useReducedMotionConfig();
  const motionValue = useMotionValue(from ?? value);
  const text = useTransform(motionValue, (current) => `${prefix}${formatterFor(decimals).format(current)}`);

  useEffect(() => {
    if (reduceMotion) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, { duration, delay, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [value, duration, delay, reduceMotion, motionValue]);

  return (
    <motion.span className={className} layoutId={layoutId} transition={IDENTITY_TRANSITION}>
      {text}
    </motion.span>
  );
}
