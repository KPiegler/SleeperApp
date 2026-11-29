// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockShowModel } from './mockModel';
import { createMockLeagueHistory } from './opponents/mockHistory';
import { ShowIntro } from './ShowIntro';

/**
 * Owner 2026-11-29 mit Live-Daten: die Duelle liefen zu schnell, um alles zu lesen. Ab der Matchup-Liste
 * blättert die Regie wie in einer Präsentation (Pfeile, Klick); nichts läuft mehr auf Zeit weiter.
 */
describe('ShowIntro mit Duellen', () => {
  beforeEach(() => {
    // Motions Frame-Loop läuft auf requestAnimationFrame/performance: mitfaken, sonst enden Exit-Animationen nie.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    MotionGlobalConfig.skipAnimations = true;
  });
  afterEach(() => {
    // Ohne Vitest-Globals räumt Testing Library nicht selbst auf; alte Intros hörten sonst weiter auf Tasten.
    cleanup();
    vi.useRealTimers();
    MotionGlobalConfig.skipAnimations = false;
  });

  // In 100-ms-Schritten mit async act: Motion schließt Exit-Animationen über Promises ab (AnimatePresence mode="wait").
  const wait = async (seconds: number) => {
    for (let tick = 0; tick < seconds * 10; tick += 1) await act(async () => void vi.advanceTimersByTime(100));
  };
  const press = async (key: string) => {
    await act(async () => void fireEvent.keyDown(window, { key }));
  };
  const moodTitle = () => document.querySelector('.ls-ov-mood-word')?.getAttribute('aria-label') ?? null;

  it('bleibt auf jedem Schritt stehen, bis weitergeblättert wird', async () => {
    const onDone = vi.fn();
    render(<ShowIntro model={createMockShowModel()} onDone={onDone} opponents />);
    await wait(60);
    expect(screen.getByText(/Die Matchups/)).toBeTruthy();
    expect(document.querySelector('.ls-ov')).toBeNull();
    await press('ArrowRight');
    await wait(1);
    expect(moodTitle()).not.toBeNull();
    await wait(60);
    expect(document.querySelector('.ls-ov-tape')).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('Pfeile und Klick blättern durch Face-off, Direktvergleich und Fun Facts; zurück geht auch', async () => {
    render(<ShowIntro model={createMockShowModel()} onDone={() => {}} opponents leagueHistory={createMockLeagueHistory()} />);
    await wait(7);
    await press('ArrowRight');
    await wait(1);
    await press('ArrowRight');
    await wait(1);
    expect(document.querySelector('.ls-ov-tape')).not.toBeNull();
    await act(async () => void fireEvent.click(document.querySelector('.ls-intro')!));
    await wait(1);
    expect(document.querySelector('.ls-ov-fact')).not.toBeNull();
    await press('ArrowLeft');
    await wait(1);
    expect(document.querySelector('.ls-ov-tape')).not.toBeNull();
  });

  it('ein Duell ohne Fun Facts springt vom Direktvergleich direkt zum nächsten Duell', async () => {
    // Ohne Historie hat Matchup 1 (Julian vs Lisa) keinen Fakt; Matchup 2 folgt sofort.
    render(<ShowIntro model={createMockShowModel()} onDone={() => {}} opponents />);
    await wait(7);
    await press('ArrowRight');
    await wait(1);
    await press('ArrowRight');
    await wait(1);
    await press('ArrowRight');
    await wait(1);
    expect(document.querySelector('.ls-ov-fact')).toBeNull();
    // Das vorige Duell blendet unter den Türen aus; oben liegt das neue.
    const bugs = document.querySelectorAll('.ls-ov-bug');
    expect(bugs[bugs.length - 1]?.textContent).toContain('Matchup 2');
  });

  it('nach dem letzten Duell endet das Intro, Esc überspringt sofort', async () => {
    const onDone = vi.fn();
    render(<ShowIntro model={createMockShowModel()} onDone={onDone} opponents />);
    await wait(7);
    // Schritte je nach vorhandenen Fun Facts: so lange weiter, bis das letzte Duell steht.
    const topBug = () => Array.from(document.querySelectorAll('.ls-ov-bug')).pop()?.textContent ?? '';
    for (let step = 0; step < 20 && !topBug().includes('Matchup 5'); step += 1) {
      await press('ArrowRight');
      await wait(1);
    }
    // Matchup 5 ohne Historie: Face-off, Direktvergleich, Fakt (Punkte-Spitzenreiter fehlt) → nach dem Letzten endet es.
    for (let step = 0; step < 3 && !onDone.mock.calls.length; step += 1) {
      expect(onDone).not.toHaveBeenCalled();
      await press('ArrowRight');
      await wait(1);
    }
    expect(onDone).toHaveBeenCalledTimes(1);

    const onSkip = vi.fn();
    render(<ShowIntro model={createMockShowModel()} onDone={onSkip} opponents />);
    await press('Escape');
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('Hinweis zum Weiterblättern erscheint erst nach ein paar Sekunden je Schritt', async () => {
    render(<ShowIntro model={createMockShowModel()} onDone={() => {}} opponents />);
    await wait(7);
    await press('ArrowRight');
    await wait(1);
    expect(screen.queryByText(/weiter/)).toBeNull();
    await wait(4);
    expect(screen.getByText(/weiter/)).toBeTruthy();
    await press('ArrowRight');
    await wait(1);
    expect(screen.queryByText(/weiter/)).toBeNull();
  });

  it('Tasten aus, solange ein Overlay offen ist (Esc schließt dann nur das Overlay)', async () => {
    const onDone = vi.fn();
    render(<ShowIntro model={createMockShowModel()} onDone={onDone} opponents keyboard={false} />);
    await wait(7);
    await press('Escape');
    await press('ArrowRight');
    await wait(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(document.querySelector('.ls-ov')).toBeNull();
  });

  it('ohne Duelle bleibt das kurze Intro auf Zeit wie bisher', async () => {
    const onDone = vi.fn();
    render(<ShowIntro model={createMockShowModel()} onDone={onDone} />);
    await wait(7);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
