import type { BaseStanding } from '../../events/standings';

// Sleeper-Stand vor Woche 14 (2026), Liga 1381214374626099200: 10 Teams, 6 in die Playoffs, 2 Freilose.
export const week14: BaseStanding[] = [
  { rosterId: 1, wins: 11, losses: 2, ties: 0, pointsFor: 1639.46 }, // Falken
  { rosterId: 2, wins: 8, losses: 5, ties: 0, pointsFor: 1578.44 }, // Otters
  { rosterId: 3, wins: 5, losses: 7, ties: 1, pointsFor: 1612.04 }, // Greifer
  { rosterId: 4, wins: 5, losses: 8, ties: 0, pointsFor: 1320.88 }, // Raumkommando
  { rosterId: 5, wins: 5, losses: 8, ties: 0, pointsFor: 1267.88 }, // Halunken
  { rosterId: 6, wins: 7, losses: 6, ties: 0, pointsFor: 1530.32 }, // Eselspinguine
  { rosterId: 7, wins: 7, losses: 6, ties: 0, pointsFor: 1592.66 }, // Hedgehogs
  { rosterId: 8, wins: 4, losses: 9, ties: 0, pointsFor: 1531.78 }, // 31er
  { rosterId: 9, wins: 6, losses: 6, ties: 1, pointsFor: 1579.88 }, // maria hilf
  { rosterId: 10, wins: 6, losses: 7, ties: 0, pointsFor: 1559.64 }, // Ottakring
];
export const week14Pairings: Array<[number, number]> = [[1, 8], [2, 4], [3, 9], [5, 10], [6, 7]];
