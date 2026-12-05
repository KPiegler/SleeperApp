import { describe, expect, it } from 'vitest';
import type { LiveEvent } from '../../events/types';
import { fantasyAccent } from '../format';
import { buildMockPlayers, createMockShowModel } from '../mockModel';
import type { OwnerMedia } from '../model';
import { describeChip } from './chipContent';
import type { InsertContext } from './insertContent';

const context: InsertContext = { model: createMockShowModel(), players: buildMockPlayers(), ownerMedia: new Map<number, OwnerMedia>(), ownerWalkup: false };
const base = { priority: 0, style: 'lowerThird' as const, occurredAt: 0, matchupId: 1, rosterIds: [1, 2], headline: '', detail: '' };

describe('describeChip (Zusatzinfo auf laufender Einblendung)', () => {
  it('Führungswechsel: Stand in Farbe des neuen Führenden', () => {
    const chip = describeChip({ ...base, id: 'lead', type: 'leadChange', scores: [104.2, 98.1], previousScores: [96.4, 98.1], flipCount: 3 } as LiveEvent, context);
    expect(chip).toMatchObject({ id: 'lead', label: 'Führungswechsel', value: '104,20 : 98,10', icon: 'swap', color: fantasyAccent(1) });
  });

  it('Führungswechsel klappt vom alten auf den neuen Stand um (Split-Flap, sketch-v18), gleich lange Ziffernfolgen', () => {
    const chip = describeChip({ ...base, id: 'lead', type: 'leadChange', scores: [104.2, 98.1], previousScores: [96.4, 98.1], flipCount: 1 } as LiveEvent, context);
    expect(chip.flip).toEqual({ from: ' 96,40 : 98,10', to: '104,20 : 98,10' });
    const old = describeChip({ ...base, id: 'lead-old', type: 'leadChange', scores: [104.2, 98.1], flipCount: 1 } as LiveEvent, context);
    expect(old.flip).toBeUndefined();
  });

  it('Playoff: alter und neuer Platz', () => {
    const chip = describeChip({ ...base, id: 'race', type: 'playoffRace', change: 'in', seed: 4, rosterIds: [1] } as LiveEvent, context);
    expect(chip).toMatchObject({ label: 'Playoff-Platz', icon: 'ladder' });
    expect(chip.value).toContain('4');
  });

  it('Ex-Spieler und Meilenstein mit Namen, Touchdown mit Punkten', () => {
    expect(describeChip({ ...base, id: 'ex', type: 'exPlayer', formerRosterId: 2, how: 'dropped', week: 3, points: 6 } as LiveEvent, context).label).toBe('Der Ex trifft');
    const milestone = describeChip({ ...base, id: 'm', type: 'playerMilestone', playerId: '15847', threshold: 30, points: 31.4 } as LiveEvent, context);
    expect(milestone).toMatchObject({ label: '30 Pkt. Kelce', value: '31,40' });
    const touchdown = describeChip({ ...base, id: 'td', type: 'touchdown', playerId: '15847', playText: '', points: 8.2 } as LiveEvent, context);
    expect(touchdown).toMatchObject({ label: 'Touchdown Kelce', value: '+8,20' });
  });
});
