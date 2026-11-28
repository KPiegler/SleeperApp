import { describe, expect, it } from 'vitest';
import type { LiveEvent } from '../../events/types';
import { getTeamColors } from '../../../lib/nflTeamColors';
import { projectorTeamColors } from '../format';
import { buildMockPlayers, createMockShowModel } from '../mockModel';
import type { OwnerMedia } from '../model';
import { insertDurationSec } from './InsertLayer';
import { describeInsert, type InsertContext } from './insertContent';

function context(overrides: Partial<InsertContext> = {}): InsertContext {
  return {
    model: createMockShowModel(),
    players: buildMockPlayers(),
    ownerMedia: new Map<number, OwnerMedia>(),
    ownerWalkup: true,
    ...overrides,
  };
}

function eventOfType(type: LiveEvent['type']): LiveEvent {
  const event = createMockShowModel().recentEvents.find((candidate) => candidate.type === type);
  if (!event) throw new Error(`Kein Mock-Event vom Typ ${type}`);
  return event;
}

describe('describeInsert', () => {
  it('färbt einen Touchdown in den Farben des NFL-Teams und zeigt Spieler, Logo und Punkte', () => {
    const content = describeInsert(eventOfType('touchdown'), context());
    expect(content.primary).toBe(getTeamColors('KC').primary);
    expect(content.bigWord).toBe('TOUCHDOWN');
    expect(content.person?.name).toBe('Travis Kelce');
    expect(content.person?.headshotUrl).toContain('/15847.png');
    expect(content.nflLogoUrl).toContain('/kc.png');
    expect(content.counter).toMatchObject({ value: 8.2, prefix: '+' });
    expect(content.fantasy?.teamName).toBe('Knights of Kassel');
  });

  it('nimmt beim Owner-Moment das hochgeladene Bild vor dem Sleeper-Foto', () => {
    const model = createMockShowModel();
    model.matchups[0].sides[0].ownerPhotoUrl = 'https://sleeper/owner.png';
    model.matchups[0].sides[0].avatarUrl = 'https://sleeper/team.png';
    const withUpload = describeInsert(
      eventOfType('touchdown'),
      context({ model, ownerMedia: new Map([[1, { imageUrl: 'blob:upload', soundUrl: null }]]) }),
    );
    expect(withUpload.fantasy?.imageUrl).toBe('blob:upload');

    const withoutUpload = describeInsert(eventOfType('touchdown'), context({ model }));
    expect(withoutUpload.fantasy?.imageUrl).toBe('https://sleeper/owner.png');

    const walkupOff = describeInsert(eventOfType('touchdown'), context({ model, ownerWalkup: false }));
    expect(walkupOff.fantasy?.imageUrl).toBe('https://sleeper/team.png');
  });

  it('reicht das ESPN-Ersatzfoto des Starters weiter, damit Hero und Zeile dasselbe Bild zeigen (Review #2)', () => {
    const model = createMockShowModel();
    const event = eventOfType('touchdown');
    const starter = model.matchups.flatMap((matchup) => matchup.sides.flatMap((side) => side?.starters ?? [])).find((player) => player.playerId === event.playerId)!;
    starter.headshotUrl = 'https://sleepercdn.com/content/nfl/players/thumb/1466.jpg';
    starter.headshotFallbackUrl = 'https://a.espncdn.com/i/headshots/nfl/players/full/15847.png';
    const content = describeInsert(event, context({ model }));
    expect(content.person).toMatchObject({ headshotUrl: starter.headshotUrl, headshotFallbackUrl: starter.headshotFallbackUrl });
  });

  it('gibt jedem Ereignistyp ein eigenes Icon', () => {
    const icons = new Set(
      (['leadChange', 'playerMilestone', 'exPlayer', 'matchupDecided', 'winProbSwing', 'teamMilestone', 'benchShame'] as const).map(
        (type) => describeInsert(eventOfType(type), context()).icon,
      ),
    );
    expect(icons.size).toBe(7);
  });

  it('nennt beim Ex-Spieler, wann und wie er abgegeben wurde', () => {
    const content = describeInsert(eventOfType('exPlayer'), context());
    expect(content.kicker).toBe('GEDROPPT IN WOCHE 4');
    expect(content.bigWord).toBe('DER EX');
  });

  it('nutzt beim Führungswechsel die Fantasy-Farben beider Teams statt NFL-Farben', () => {
    const content = describeInsert(eventOfType('leadChange'), context());
    expect(content.fantasy?.rosterId).toBe(1);
    expect(content.opponent?.rosterId).toBe(2);
    expect(content.primary).toBe(content.fantasy?.accent);
    expect(content.secondary).toBe(content.opponent?.accent);
  });

  it('zeigt beim Endstand den MVP und den Vorsprung', () => {
    const content = describeInsert(eventOfType('matchupFinal'), context());
    expect(content.person?.name).toBe('Joe Burrow');
    expect(content.counter?.value).toBe(31.6);
    expect(content.nflLogoUrl).toBeNull();
  });
});

describe('projectorTeamColors', () => {
  it('tauscht fast schwarze Primärfarben gegen die Sekundärfarbe, damit sie auf dem Beamer sichtbar bleiben', () => {
    expect(projectorTeamColors('LV').primary).toBe(getTeamColors('LV').secondary);
    expect(projectorTeamColors('KC').primary).toBe(getTeamColors('KC').primary);
  });
});

describe('insertDurationSec', () => {
  it('nimmt für Touchdowns die eingestellte Dauer, für Vollbild-Szenen 7,5 s, sonst die Standarddauer je Stil', () => {
    expect(insertDurationSec(eventOfType('touchdown'), 9)).toBe(9);
    expect(insertDurationSec(eventOfType('leadChange'), 9)).toBe(7.5);
    expect(insertDurationSec(eventOfType('playerMilestone'), 9)).toBe(6);
    expect(insertDurationSec(eventOfType('benchShame'), 9)).toBe(5.5);
    expect(insertDurationSec(eventOfType('seasonRecord'), 9)).toBe(7);
  });

  it('mit Spielzug-Story (zweiter Beat, sketch-v18): Touchdown +3 s, INT/Fumble/Bank-Check als Takeover 8 s', () => {
    expect(insertDurationSec(eventOfType('touchdown'), 6, true)).toBe(9);
    expect(insertDurationSec(eventOfType('benchShame'), 6, true)).toBe(8);
    const interception = createMockShowModel().recentEvents.find((event) => event.id === 'int-jackson')!;
    expect(insertDurationSec(interception, 6, true)).toBe(8);
  });
});
