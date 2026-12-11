/** Phase eines Duells im Intro: Face-off → Direktvergleich → Fun Facts. */
export type OpponentPhase = 'face' | 'tape' | 'facts';

/**
 * Wo das Intro steht. Der Opener läuft auf Zeit; ab der Matchup-Liste blättert die Regie wie in einer
 * Präsentation (Owner 2026-11-29: mit Live-Daten war zu viel zu lesen, um es zu takten). Am letzten
 * Hauptrunden-Spieltag folgen nach der Liste die Schritte „Was auf dem Spiel steht“ (Owner 2026-12-10).
 */
export type IntroStep =
  | { kind: 'opening' }
  | { kind: 'list' }
  | { kind: 'stakes'; index: number }
  | { kind: 'duel'; index: number; phase: OpponentPhase }
  | { kind: 'done' };

/** Je Duell die Phasen, die etwas zeigen (ohne Fun Facts kein leerer Schritt). */
export type DuelPhases = OpponentPhase[][];

function firstDuel(duels: DuelPhases): IntroStep {
  return duels.length > 0 ? { kind: 'duel', index: 0, phase: duels[0][0] } : { kind: 'done' };
}

/** `stakeSteps` = Anzahl Schritte der Playoff-Szene (0 = keine). */
export function nextIntroStep(step: IntroStep, duels: DuelPhases, stakeSteps = 0): IntroStep {
  switch (step.kind) {
    case 'opening':
      return { kind: 'list' };
    case 'list':
      return stakeSteps > 0 ? { kind: 'stakes', index: 0 } : firstDuel(duels);
    case 'stakes':
      return step.index + 1 < stakeSteps ? { kind: 'stakes', index: step.index + 1 } : firstDuel(duels);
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
export function previousIntroStep(step: IntroStep, duels: DuelPhases, stakeSteps = 0): IntroStep {
  if (step.kind === 'stakes') return step.index > 0 ? { kind: 'stakes', index: step.index - 1 } : { kind: 'list' };
  if (step.kind !== 'duel') return step;
  const phases = duels[step.index] ?? [];
  const phaseIndex = phases.indexOf(step.phase);
  if (phaseIndex > 0) return { ...step, phase: phases[phaseIndex - 1] };
  if (step.index === 0) return stakeSteps > 0 ? { kind: 'stakes', index: stakeSteps - 1 } : { kind: 'list' };
  const previous = duels[step.index - 1];
  return { kind: 'duel', index: step.index - 1, phase: previous[previous.length - 1] };
}
