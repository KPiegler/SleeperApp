import { getTeamColors, type TeamColors } from '../../lib/nflTeamColors';
import { getParam } from '../settings/store';

const pointsFormatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const projectionFormatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clockFormatter = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export function formatPoints(value: number): string {
  return pointsFormatter.format(value);
}

export function formatProjection(value: number): string {
  return projectionFormatter.format(value);
}

export function formatClock(timestamp: number): string {
  return clockFormatter.format(new Date(timestamp));
}

/** Siegchancen kommen als 0..1; ältere Events liefern teils Prozentwerte. */
export function normalizeProbability(value: number): number {
  return value > 1 ? value / 100 : value;
}

export function formatPercent(probability: number): string {
  return `${Math.round(normalizeProbability(probability) * 100)} %`;
}

/**
 * Akzentfarben je Fantasy-Team. Sleeper liefert keine Teamfarben, also feste Paletten, deren Töne auch
 * auf einem ausgewaschenen Beamer unterscheidbar bleiben und auf dem Navy der Show lesbar sind.
 * "classic" ist die bisherige App-Palette (Indigo/Orange = App-Identität); Auswahl in den Einstellungen.
 */
export const TEAM_PALETTES = {
  classic: {
    colors: ['#6366f1', '#f97316', '#22d3ee', '#f43f5e', '#a3e635', '#facc15', '#c084fc', '#2dd4bf', '#f472b6', '#60a5fa', '#fb923c', '#34d399'],
  },
  stadium: {
    colors: ['#e4572e', '#3fa7d6', '#f6ae2d', '#59cd90', '#ee6c9b', '#ffd23f', '#b388eb', '#4ecdc4', '#ff8c42', '#4d9de0', '#9bc53d', '#f25f5c'],
  },
  retro: {
    colors: ['#e07a5f', '#f2cc8f', '#81b29a', '#7fa7d9', '#d1495b', '#edae49', '#5fb3b3', '#c38fd8', '#e8a598', '#a7c957', '#f4a259', '#9aa5ce'],
  },
} as const;

export type TeamPaletteId = keyof typeof TEAM_PALETTES;

function activePalette(): readonly string[] {
  const id = getParam<string>('teamPalette', 'palette');
  return (TEAM_PALETTES[id as TeamPaletteId] ?? TEAM_PALETTES.classic).colors;
}

export function fantasyAccent(rosterId: number): string {
  const colors = activePalette();
  const index = ((rosterId - 1) % colors.length + colors.length) % colors.length;
  return colors[index];
}

/** Zwei Seiten eines Matchups dürfen nie dieselbe Farbe bekommen. */
export function matchupAccents(firstRosterId: number, secondRosterId: number | null): [string, string] {
  const first = fantasyAccent(firstRosterId);
  if (secondRosterId == null) return [first, '#475569'];
  let second = fantasyAccent(secondRosterId);
  if (second === first) second = fantasyAccent(secondRosterId + 1);
  return [first, second];
}

function relativeLuminance(hex: string): number {
  const normalized = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => parseInt(normalized.slice(offset, offset + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function isDarkColor(hex: string): boolean {
  return relativeLuminance(hex) < 0.08;
}

/** Textfarbe für Flächen in Team- oder Akzentfarbe. */
export function readableTextOn(hex: string): string {
  return relativeLuminance(hex) > 0.36 ? '#0b1220' : '#f4f6fb';
}

/**
 * NFL-Farben für den Beamer: fast schwarze Primärfarben (LV, CHI, JAX, HOU …) verschwinden auf
 * dunklem Grund, dann übernimmt die Sekundärfarbe die Akzentrolle.
 */
export function projectorTeamColors(abbr: string | null | undefined): TeamColors {
  const colors = getTeamColors(abbr);
  if (isDarkColor(colors.primary) && !isDarkColor(colors.secondary)) {
    return { primary: colors.secondary, secondary: colors.primary };
  }
  if (isDarkColor(colors.primary)) {
    return { primary: '#6366f1', secondary: colors.primary };
  }
  return colors;
}
