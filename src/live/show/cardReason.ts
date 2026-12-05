import { formatPoints } from './format';
import type { ShowMatchup } from './model';

/** Ab dieser Nähe (1 = 50/50) heißt ein Matchup ohne Regie-Grund "Knapp". */
const CLOSE_THRESHOLD = 0.75;

/** Orange Zeile der Konferenz-Karte: Grund der Regie, sonst aus der Siegchance abgeleitet. */
export function cardReason(matchup: ShowMatchup, reason: string | undefined): string {
  if (matchup.finished) return 'Final';
  if (reason) return reason;
  const [first, second] = matchup.sides;
  if (second && matchup.closeness >= CLOSE_THRESHOLD) return `Knapp · ${formatPoints(Math.abs(first.points - second.points))} Pkt.`;
  return 'Klar verteilt';
}
