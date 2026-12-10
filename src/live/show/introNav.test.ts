import { describe, expect, it } from 'vitest';
import { nextIntroStep, previousIntroStep, type IntroStep, type OpponentPhase } from './introNav';

const duel = (index: number, phase: OpponentPhase): IntroStep => ({ kind: 'duel', index, phase });
const FULL: OpponentPhase[] = ['face', 'tape', 'facts'];

describe('Intro-Navigation (Präsentation)', () => {
  const two = [FULL, FULL];

  it('weiter: Opener → Matchup-Liste → je Duell Face-off, Direktvergleich, Fun Facts → Ende', () => {
    expect(nextIntroStep({ kind: 'opening' }, two)).toEqual({ kind: 'list' });
    expect(nextIntroStep({ kind: 'list' }, two)).toEqual(duel(0, 'face'));
    expect(nextIntroStep(duel(0, 'face'), two)).toEqual(duel(0, 'tape'));
    expect(nextIntroStep(duel(0, 'tape'), two)).toEqual(duel(0, 'facts'));
    expect(nextIntroStep(duel(0, 'facts'), two)).toEqual(duel(1, 'face'));
    expect(nextIntroStep(duel(1, 'facts'), two)).toEqual({ kind: 'done' });
  });

  it('ohne Duelle endet das Intro nach der Liste', () => {
    expect(nextIntroStep({ kind: 'list' }, [])).toEqual({ kind: 'done' });
  });

  it('leere Schritte (keine Fun Facts) werden übersprungen, vorwärts wie rückwärts', () => {
    const withoutFacts = [['face', 'tape'] as OpponentPhase[], FULL];
    expect(nextIntroStep(duel(0, 'tape'), withoutFacts)).toEqual(duel(1, 'face'));
    expect(previousIntroStep(duel(1, 'face'), withoutFacts)).toEqual(duel(0, 'tape'));
  });

  it('zurück: einen Schritt zurück, vom Face-off zu den Fun Facts des vorigen Duells, nie vor die Liste', () => {
    expect(previousIntroStep(duel(1, 'face'), two)).toEqual(duel(0, 'facts'));
    expect(previousIntroStep(duel(0, 'tape'), two)).toEqual(duel(0, 'face'));
    expect(previousIntroStep(duel(0, 'face'), two)).toEqual({ kind: 'list' });
    expect(previousIntroStep({ kind: 'list' }, two)).toEqual({ kind: 'list' });
    expect(previousIntroStep({ kind: 'opening' }, two)).toEqual({ kind: 'opening' });
  });

  it('letzter Spieltag: Liste → Playoff-Szene (n Schritte) → Duelle, zurück genauso', () => {
    expect(nextIntroStep({ kind: 'list' }, two, 3)).toEqual({ kind: 'stakes', index: 0 });
    expect(nextIntroStep({ kind: 'stakes', index: 1 }, two, 3)).toEqual({ kind: 'stakes', index: 2 });
    expect(nextIntroStep({ kind: 'stakes', index: 2 }, two, 3)).toEqual(duel(0, 'face'));
    expect(nextIntroStep({ kind: 'stakes', index: 0 }, [], 1)).toEqual({ kind: 'done' });
    expect(previousIntroStep(duel(0, 'face'), two, 3)).toEqual({ kind: 'stakes', index: 2 });
    expect(previousIntroStep({ kind: 'stakes', index: 0 }, two, 3)).toEqual({ kind: 'list' });
  });
});
