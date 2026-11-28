import type { BigPlayKind, LiveEvent } from '../../events/types';
import { lastName } from '../../director/tension';
import { fantasyAccent, formatPercent, formatPoints } from '../format';
import type { InsertContext, InsertIcon } from './insertContent';

/** Eine Zusatzinfo auf der laufenden Einblendung (Sketch v17, Owner-OK 2026-11-28). */
export interface ChipContent {
  id: string;
  /** Farbkante links: Team, das profitiert. */
  color: string;
  icon: InsertIcon;
  label: string;
  value: string;
  /** Führungswechsel: Wert klappt vom alten auf den neuen Stand um (gleich lang, links aufgefüllt). */
  flip?: { from: string; to: string };
}

const BIG_PLAY: Record<BigPlayKind, { label: string; icon: InsertIcon }> = {
  INT: { label: 'Interception', icon: 'interception' },
  FUMBLE_LOST: { label: 'Fumble', icon: 'fumble' },
  LONG_PLAY: { label: 'Big Play', icon: 'bolt' },
};

const signed = (points: number | null) => (points == null ? '' : `${points >= 0 ? '+' : ''}${formatPoints(points)}`);

/** Rein und testbar; Bewegung macht ChipRail. */
export function describeChip(event: LiveEvent, context: InsertContext): ChipContent {
  const rosterId = event.rosterIds[0];
  const color = rosterId != null ? fantasyAccent(rosterId) : '#f4f6fb';
  const player = (id: string | undefined) => {
    if (!id) return '';
    const info = context.players[id];
    return lastName(info ? `${info.first_name} ${info.last_name}` : id);
  };
  const base = { id: event.id, color };
  switch (event.type) {
    case 'touchdown':
      return { ...base, icon: 'football', label: `Touchdown ${player(event.playerId)}`.trim(), value: signed(event.points) };
    case 'bigPlay':
      return { ...base, ...BIG_PLAY[event.kind], label: `${BIG_PLAY[event.kind].label} ${player(event.playerId)}`.trim(), value: signed(event.points) };
    case 'leadChange': {
      const value = `${formatPoints(event.scores[0])} : ${formatPoints(event.scores[1])}`;
      if (!event.previousScores) return { ...base, icon: 'swap', label: 'Führungswechsel', value };
      const before = `${formatPoints(event.previousScores[0])} : ${formatPoints(event.previousScores[1])}`;
      const width = Math.max(before.length, value.length);
      return { ...base, icon: 'swap', label: 'Führungswechsel', value, flip: { from: before.padStart(width), to: value.padStart(width) } };
    }
    case 'matchupFinal':
      return { ...base, icon: 'trophy', label: 'Final', value: `${formatPoints(event.scores[0])} : ${formatPoints(event.scores[1])}` };
    case 'matchupDecided':
      return { ...base, icon: 'lock', label: 'Vorentscheidung', value: `+${formatPoints(event.deficit)}` };
    case 'winProbSwing':
      return { ...base, icon: 'gauge', label: 'Siegchance', value: `${formatPercent(event.from)} → ${formatPercent(event.to)}` };
    case 'playerMilestone':
      return { ...base, icon: 'flame', label: `${event.threshold} Pkt. ${player(event.playerId)}`.trim(), value: formatPoints(event.points) };
    case 'teamMilestone':
      return { ...base, icon: 'hundred', label: `${event.threshold}+ Punkte`, value: formatPoints(event.points) };
    case 'seasonRecord':
      return { ...base, icon: 'crown', label: 'Saisonrekord', value: formatPoints(event.value) };
    case 'exPlayer':
      return { ...base, icon: 'ghost', label: 'Der Ex trifft', value: signed(event.points) };
    case 'benchShame':
      return { ...base, icon: 'chair', label: 'Bank-Check', value: formatPoints(event.benchPoints) };
    case 'playoffRace': {
      const row = context.model.standings.find((standing) => standing.rosterId === rosterId);
      const seed = event.seed ?? row?.seed ?? null;
      const from = row && seed != null ? seed + row.seedDelta : null;
      const value = seed == null ? '' : from != null && from !== seed ? `${from} → ${seed}` : String(seed);
      return { ...base, icon: 'ladder', label: event.change === 'out' || event.change === 'eliminated' ? 'Playoff-Rennen' : 'Playoff-Platz', value };
    }
  }
}
