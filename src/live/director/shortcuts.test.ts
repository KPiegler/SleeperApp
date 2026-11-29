import { describe, expect, it } from 'vitest';
import { actionForKey, introActionForKey, SHORTCUTS } from './shortcuts';

describe('show shortcuts', () => {
  it('maps keys to show actions', () => {
    expect(actionForKey('a')).toEqual({ type: 'director', command: { type: 'setMode', mode: 'auto' } });
    expect(actionForKey('S')).toEqual({ type: 'director', command: { type: 'setMode', mode: 'spotlight' } });
    expect(actionForKey('k')).toEqual({ type: 'director', command: { type: 'setMode', mode: 'conference' } });
    expect(actionForKey('t')).toEqual({ type: 'director', command: { type: 'setMode', mode: 'ticker' } });
    expect(actionForKey('ArrowRight')).toEqual({ type: 'director', command: { type: 'next' } });
    expect(actionForKey('3')).toEqual({ type: 'director', command: { type: 'focusIndex', index: 2 } });
    expect(actionForKey('p')).toEqual({ type: 'director', command: { type: 'togglePin' } });
    expect(actionForKey('f')).toEqual({ type: 'fullscreen' });
    expect(actionForKey('m')).toEqual({ type: 'mute' });
    expect(actionForKey(' ')).toEqual({ type: 'pause' });
    expect(actionForKey('?')).toEqual({ type: 'help' });
    expect(actionForKey('Escape')).toEqual({ type: 'close' });
    expect(actionForKey('x')).toBeNull();
  });

  it('Intro wie eine Präsentation: Pfeile, Leertaste, Enter und Presenter-Tasten blättern, Esc überspringt', () => {
    for (const key of ['ArrowRight', 'PageDown', ' ', 'Enter']) expect(introActionForKey(key)).toBe('next');
    for (const key of ['ArrowLeft', 'PageUp']) expect(introActionForKey(key)).toBe('previous');
    expect(introActionForKey('Escape')).toBe('skip');
    expect(introActionForKey('a')).toBeNull();
  });

  it('documents every shortcut for the help overlay', () => {
    expect(SHORTCUTS.length).toBeGreaterThanOrEqual(10);
    expect(SHORTCUTS.every((s) => s.keys.length > 0 && s.label.length > 0)).toBe(true);
  });
});
