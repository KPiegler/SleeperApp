/** Konferenz-Spalte: Widgets bleiben in ihrer Spalte (stabile Positionen), nur die Höhe ändert sich. */
export type ConferenceSlot = { kind: 'matchup'; matchupId: number; size: 'full' | 'grown' | 'collapsed' } | { kind: 'extra' };

const COLUMNS = 3;

/**
 * Verteilt die Widgets zeilenweise auf 3 Spalten (wie das freigegebene 3 × 2-Raster, sketch-v11).
 * Inaktive Matchups (niemand kann punkten) klappen auf ihren Kopf ein, wenn ein anderes Widget der
 * Spalte aktiv ist; aktive Matchups daneben wachsen (sketch-v16, Owner 2026-11-28).
 */
export function conferenceColumns(matchupIds: number[], inactive: number[], hasExtra: boolean): ConferenceSlot[][] {
  const inactiveIds = new Set(inactive);
  const items: Array<{ kind: 'matchup'; matchupId: number } | { kind: 'extra' }> = [
    ...matchupIds.map((matchupId) => ({ kind: 'matchup' as const, matchupId })),
    ...(hasExtra ? [{ kind: 'extra' as const }] : []),
  ];
  return Array.from({ length: COLUMNS }, (_, column) => {
    const slots = items.filter((_, index) => index % COLUMNS === column);
    const isInactive = (slot: (typeof items)[number]) => slot.kind === 'matchup' && inactiveIds.has(slot.matchupId);
    const anyActive = slots.some((slot) => !isInactive(slot));
    const anyCollapsed = anyActive && slots.some(isInactive);
    return slots.map((slot): ConferenceSlot => {
      if (slot.kind === 'extra') return slot;
      const size = isInactive(slot) && anyActive ? 'collapsed' : anyCollapsed ? 'grown' : 'full';
      return { ...slot, size };
    });
  }).filter((column) => column.length > 0);
}
