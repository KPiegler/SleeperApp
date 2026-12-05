/** Phase eines Duells im Intro: Face-off → Direktvergleich → Fun Facts. */
export type OpponentPhase = 'face' | 'tape' | 'facts';

/**
 * Wo das Intro steht. Der Opener läuft auf Zeit; ab der Matchup-Liste blättert die Regie wie in einer
 * Präsentation (Owner 2026-11-29: mit Live-Daten war zu viel zu lesen, um es zu takten).
 */
export type IntroStep = { kind: 'opening' } | { kind: 'list' } | { kind: 'duel'; index: number; phase: OpponentPhase } | { kind: 'done' };

/** Je Duell die Phasen, die etwas zeigen (ohne Fun Facts kein leerer Schritt). */
export type DuelPhases = OpponentPhase[][];

export function nextIntroStep(step: IntroStep, duels: DuelPhases): IntroStep {
  switch (step.kind) {
    case 'opening':
      return { kind: 'list' };
    case 'list':
      return duels.length > 0 ? { kind: 'duel', index: 0, phase: duels[0][0] } : { kind: 'done' };
    case 'duel': {
      const phases = duels[step.index] ?? [];
      const phaseIndex = phases.indexOf(step.phase);
      if (phaseIndex >= 0 && phaseIndex < phases.length - 1) return { ...step, phase: phases[phaseIndex + 1] };
      return step.index + 1 < duels.length ? { kind: 'duel', index: step.index + 1, phase: duels[step.index + 1][0] } : { kind: 'done' };
    }
    case 'done':
      return step;
  }
}

/** Einen Schritt zurück; vor die Matchup-Liste geht es nicht (der Opener ist ein Film, keine Folie). */
export function previousIntroStep(step: IntroStep, duels: DuelPhases): IntroStep {
  if (step.kind !== 'duel') return step;
  const phases = duels[step.index] ?? [];
  const phaseIndex = phases.indexOf(step.phase);
  if (phaseIndex > 0) return { ...step, phase: phases[phaseIndex - 1] };
  if (step.index === 0) return { kind: 'list' };
  const previous = duels[step.index - 1];
  return { kind: 'duel', index: step.index - 1, phase: previous[previous.length - 1] };
}
