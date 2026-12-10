import type { DirectorCommand } from './types';

export type ShowAction =
  | { type: 'director'; command: DirectorCommand }
  | { type: 'fullscreen' }
  | { type: 'mute' }
  | { type: 'settings' }
  | { type: 'pause' }
  | { type: 'help' }
  | { type: 'playoffNeeds' }
  | { type: 'close' };

/** Tastenkürzel der Show - eine Quelle für Verhalten und Hilfe-Overlay. */
export const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['A'], label: 'Auto: Konferenz-Regie wählt das Spotlight' },
  { keys: ['S'], label: 'Spotlight fest (kein automatischer Wechsel)' },
  { keys: ['K'], label: 'Konferenz: alle Matchups' },
  { keys: ['T'], label: 'Ticker: alle Spieler aller Matchups' },
  { keys: ['←', '→'], label: 'Vorheriges / nächstes Matchup' },
  { keys: ['1', '–', '5'], label: 'Matchup direkt wählen' },
  { keys: ['P'], label: 'Matchup 5 Minuten anpinnen / lösen' },
  { keys: ['F'], label: 'Vollbild an / aus' },
  { keys: ['M'], label: 'Ton aus / an' },
  { keys: ['E'], label: 'Einstellungen' },
  { keys: ['Leertaste'], label: 'Pause / weiter (Simulation bzw. TV-Sync, wenn der TV pausiert)' },
  { keys: ['W'], label: 'Letzter Spieltag: „Was jetzt noch passieren muss“ zeigen / schließen' },
  { keys: ['?'], label: 'Diese Hilfe' },
  { keys: ['Esc'], label: 'Hilfe / Einstellungen schließen' },
  { keys: ['→', 'Klick'], label: 'Intro-Duelle: weiter (auch Leertaste, Enter, Presenter)' },
  { keys: ['←'], label: 'Intro-Duelle: zurück' },
  { keys: ['Esc'], label: 'Intro überspringen' },
];

export type IntroAction = 'next' | 'previous' | 'skip';

/** Tasten im Intro (blättern wie in einer Präsentation); Presenter-Clicker senden PageDown/PageUp. */
export function introActionForKey(key: string): IntroAction | null {
  switch (key) {
    case 'ArrowRight':
    case 'PageDown':
    case ' ':
    case 'Enter':
      return 'next';
    case 'ArrowLeft':
    case 'PageUp':
      return 'previous';
    case 'Escape':
      return 'skip';
    default:
      return null;
  }
}

export function actionForKey(key: string): ShowAction | null {
  if (/^[1-9]$/.test(key)) return { type: 'director', command: { type: 'focusIndex', index: Number(key) - 1 } };
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case 'a':
      return { type: 'director', command: { type: 'setMode', mode: 'auto' } };
    case 's':
      return { type: 'director', command: { type: 'setMode', mode: 'spotlight' } };
    case 'k':
      return { type: 'director', command: { type: 'setMode', mode: 'conference' } };
    case 't':
      return { type: 'director', command: { type: 'setMode', mode: 'ticker' } };
    case 'ArrowRight':
      return { type: 'director', command: { type: 'next' } };
    case 'ArrowLeft':
      return { type: 'director', command: { type: 'previous' } };
    case 'p':
      return { type: 'director', command: { type: 'togglePin' } };
    case 'f':
      return { type: 'fullscreen' };
    case 'm':
      return { type: 'mute' };
    case 'e':
      return { type: 'settings' };
    case ' ':
      return { type: 'pause' };
    case 'w':
      return { type: 'playoffNeeds' };
    case '?':
    case 'h':
      return { type: 'help' };
    case 'Escape':
      return { type: 'close' };
    default:
      return null;
  }
}
