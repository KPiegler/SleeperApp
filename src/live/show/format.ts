import { getTeamColors, type TeamColors } from '../../lib/nflTeamColors';

const pointsFormatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const projectionFormatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clockFormatter = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export function formatPoints(value: number): string {
  return pointsFormatter.format(value);
}

export function formatProjection(value: number): string {
  return projectionFormatter.format(value);
}

export function formatSignedPoints(value: number): string {
  return `${value > 0 ? '+' : ''}${pointsFormatter.format(value)}`;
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
 * Akzentfarben je Fantasy-Team. Sleeper liefert keine Teamfarben, also feste, gesättigte Töne,
 * die auch auf einem ausgewaschenen Beamer unterscheidbar bleiben (Indigo/Orange = App-Identität).
 */
const FANTASY_ACCENTS = [
  '#6366f1',
  '#f97316',
  '#22d3ee',
  '#f43f5e',
  '#a3e635',
  '#facc15',
  '#c084fc',
  '#2dd4bf',
  '#f472b6',
  '#60a5fa',
  '#fb923c',
  '#34d399',
];

export function fantasyAccent(rosterId: number): string {
  const index = ((rosterId - 1) % FANTASY_ACCENTS.length + FANTASY_ACCENTS.length) % FANTASY_ACCENTS.length;
  return FANTASY_ACCENTS[index];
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

export function isDarkColor(hex: string): boolean {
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

const POSITION_COLORS: Record<string, string> = {
  QB: '#f43f5e',
  RB: '#2dd4bf',
  WR: '#60a5fa',
  TE: '#fb923c',
  K: '#c084fc',
  DEF: '#94a3b8',
  FLEX: '#facc15',
};

export function positionColor(position: string | null): string {
  if (!position) return '#94a3b8';
  return POSITION_COLORS[position] ?? '#94a3b8';
}
