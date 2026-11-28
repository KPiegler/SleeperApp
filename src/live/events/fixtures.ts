import type { LiveEvent } from './types';

/** Minimal-Ereignisse für Engine-Tests (nur Testcode). */
const base = { style: 'lowerThird' as const, occurredAt: 0, matchupId: 1, rosterIds: [1], headline: '', detail: '' };

export const ev = {
  touchdown: (id: string, playerId: string, extra: Partial<LiveEvent> = {}): LiveEvent =>
    ({ ...base, id, type: 'touchdown', priority: 100, style: 'takeover', playerId, involvedPlayerIds: [playerId], playText: '', points: 6, source: 'play', ...extra }) as LiveEvent,
  lead: (id = 'lead'): LiveEvent => ({ ...base, id, type: 'leadChange', priority: 80, scores: [104.2, 98.1], previousScores: [96.4, 98.1], flipCount: 3 }) as LiveEvent,
  swing: (id = 'swing'): LiveEvent => ({ ...base, id, type: 'winProbSwing', priority: 60, style: 'cornerBug', from: 0.3, to: 0.6 }) as LiveEvent,
  decided: (id = 'decided'): LiveEvent => ({ ...base, id, type: 'matchupDecided', priority: 75, deficit: 30, remainingUpside: 10 }) as LiveEvent,
  final: (id = 'final'): LiveEvent => ({ ...base, id, type: 'matchupFinal', priority: 90, style: 'takeover', scores: [120, 100], margin: 20, mvpPlayerId: null }) as LiveEvent,
  playerMilestone: (id: string, playerId: string): LiveEvent => ({ ...base, id, type: 'playerMilestone', priority: 55, playerId, threshold: 30, points: 31 }) as LiveEvent,
  teamMilestone: (id = 'team100', rosterId = 1): LiveEvent => ({ ...base, id, type: 'teamMilestone', priority: 50, rosterIds: [rosterId], threshold: 100, points: 101 }) as LiveEvent,
  record: (id: string, record: 'teamHigh' | 'playerHigh', extra: Partial<LiveEvent> = {}): LiveEvent =>
    ({ ...base, id, type: 'seasonRecord', priority: 85, style: 'takeover', record, value: 50, previous: 45, ...extra }) as LiveEvent,
  ex: (id = 'ex'): LiveEvent => ({ ...base, id, type: 'exPlayer', priority: 70, rosterIds: [1, 2], formerRosterId: 2, how: 'dropped', week: 3, points: 6 }) as LiveEvent,
  bench: (id = 'bench'): LiveEvent => ({ ...base, id, type: 'benchShame', priority: 40, style: 'cornerBug', benchPoints: 20, starterId: 's', starterPoints: 2 }) as LiveEvent,
  race: (id: string, rosterId: number, change: 'in' | 'out' | 'reorder' = 'in'): LiveEvent =>
    ({ ...base, id, type: 'playoffRace', priority: 85, matchupId: 9, rosterIds: [rosterId], change, seed: 5 }) as LiveEvent,
};

