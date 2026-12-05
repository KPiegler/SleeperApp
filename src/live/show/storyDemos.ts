import type { LiveEvent, TouchdownPlay } from '../events/types';
import type { ShowPlayersMap } from './inserts/insertContent';
import type { ShowModel, ShowPlayer, ShowSide } from './model';

/**
 * Vorschau-Demos für den zweiten Beat (sketch-v18): je Spielzug-Art ein Ereignis aus dem Mock-Modell. Spieler
 * kommen aus den echten Aufstellungen des Modells (keine festen IDs), damit Fantasy-Team und Relation stimmen.
 */
/** Bankspieler für den Bank-Check-Demo (der Mock-Pool kennt nur Starter); die Vorschau mischt ihn ins Spieler-Verzeichnis. */
export const STORY_DEMO_PLAYERS: ShowPlayersMap = {
  'demo-bench': { first_name: 'Jaxon', last_name: 'Smith-Njigba', team: 'SEA', espn_id: '4430878', position: 'WR' },
};

export const STORY_DEMOS: Array<{ id: string; label: string }> = [
  { id: 'story:pass-same', label: 'Pass · Stack' },
  { id: 'story:pass-opponent', label: 'Pass · Gegner-QB' },
  { id: 'story:pass-other', label: 'Pass · 2 Teams' },
  { id: 'story:run', label: 'Lauf' },
  { id: 'story:long', label: 'Long TD' },
  { id: 'story:goal', label: 'Goal Line' },
  { id: 'story:qb-run', label: 'QB läuft selbst' },
  { id: 'story:pick-six', label: 'Pick Six' },
  { id: 'story:fumble-return', label: 'Fumble-Return' },
  { id: 'story:kick-return', label: 'Kick-Return' },
  { id: 'story:lead', label: 'TD + Führung' },
  { id: 'story:double', label: 'Doppelschlag' },
  { id: 'story:interception', label: 'Interception' },
  { id: 'story:fumble-lost', label: 'Fumble verloren' },
  { id: 'story:bench', label: 'Bank-Check' },
];

const starter = (side: ShowSide | null | undefined, positions: string[]): ShowPlayer | undefined =>
  side?.starters.find((player) => player.position != null && positions.includes(player.position));

export function storyDemoEvents(id: string, model: ShowModel, players: ShowPlayersMap, now: number): LiveEvent[] {
  const [home, away] = model.matchups[0]?.sides ?? [];
  const elsewhere = model.matchups[1]?.sides[0];
  if (!home) return [];
  const matchupId = model.matchups[0].matchupId;
  const receiver = starter(home, ['TE']) ?? starter(home, ['WR']);
  const runner = starter(home, ['RB']);
  const quarterback = starter(home, ['QB']);
  const defense = starter(home, ['DEF']);
  const stamp = `${id}:${now}`;

  const touchdown = (player: ShowPlayer | undefined, play: TouchdownPlay | undefined, extra: Partial<LiveEvent> = {}): LiveEvent | null =>
    player
      ? ({
          id: `${stamp}:${player.playerId}`,
          type: 'touchdown',
          priority: 100,
          style: 'takeover',
          occurredAt: now,
          matchupId,
          rosterIds: [home.rosterId],
          playerId: player.playerId,
          nflTeam: player.nflTeam ?? undefined,
          headline: 'TOUCHDOWN',
          detail: player.name,
          playText: '',
          points: 8.2,
          source: 'play',
          involvedPlayerIds: [player.playerId],
          play,
          ...extra,
        } as LiveEvent)
      : null;

  const pass = (passer: ShowPlayer | undefined) =>
    passer && receiver
      ? touchdown(receiver, { kind: 'pass', yards: 4, fromYardsToEndzone: 4, passerId: passer.playerId, receiverId: receiver.playerId }, {
          involvedPlayerIds: [receiver.playerId, passer.playerId],
          pointsByPlayer: { [receiver.playerId]: 8.2, [passer.playerId]: 5.7 },
        })
      : null;

  const bigPlay = (player: ShowPlayer | undefined, kind: 'INT' | 'FUMBLE_LOST', playText: string): LiveEvent | null =>
    player
      ? ({ id: `${stamp}:${player.playerId}`, type: 'bigPlay', kind, priority: 35, style: 'lowerThird', occurredAt: now, matchupId, rosterIds: [home.rosterId], playerId: player.playerId, nflTeam: player.nflTeam ?? undefined, headline: kind === 'INT' ? 'INTERCEPTION' : 'FUMBLE', detail: player.name, playText, points: -2 } as LiveEvent)
      : null;

  const events: Array<LiveEvent | null> = (() => {
    switch (id) {
      case 'story:pass-same':
        return [pass(quarterback)];
      case 'story:pass-opponent':
        return [pass(starter(away, ['QB']))];
      case 'story:pass-other':
        return [pass(starter(elsewhere, ['QB']))];
      case 'story:run':
        return [touchdown(runner, { kind: 'rush', yards: 12, fromYardsToEndzone: 12, rusherId: runner?.playerId })];
      case 'story:long':
        return [touchdown(runner, { kind: 'rush', yards: 78, fromYardsToEndzone: 78, rusherId: runner?.playerId }, { points: 13.8 })];
      case 'story:goal':
        return [touchdown(runner, { kind: 'rush', yards: 1, fromYardsToEndzone: 1, rusherId: runner?.playerId }, { points: 6.1 })];
      case 'story:qb-run':
        return [touchdown(quarterback, { kind: 'rush', yards: 12, fromYardsToEndzone: 12, rusherId: quarterback?.playerId }, { points: 7.2 })];
      case 'story:pick-six':
        return [touchdown(defense, { kind: 'interceptionReturn', yards: 57, fromYardsToEndzone: 57, defenseTeam: defense?.playerId })];
      case 'story:fumble-return':
        return [touchdown(defense, { kind: 'fumbleReturn', yards: 65, fromYardsToEndzone: 65, defenseTeam: defense?.playerId })];
      case 'story:kick-return':
        return [touchdown(defense, { kind: 'kickReturn', yards: 98, fromYardsToEndzone: 98, defenseTeam: defense?.playerId })];
      case 'story:lead': {
        const lead = { id: `${stamp}:lead`, type: 'leadChange', priority: 80, style: 'lowerThird', occurredAt: now, matchupId, rosterIds: [home.rosterId, away?.rosterId ?? 0], headline: 'FÜHRUNGSWECHSEL', detail: '', scores: [72.13, 69.53], previousScores: [63.93, 69.53], flipCount: 1 } as LiveEvent;
        return [pass(quarterback), lead];
      }
      case 'story:double':
        return [touchdown(receiver, undefined), touchdown(runner, undefined, { points: 6.9 })];
      case 'story:interception': {
        // Angepeilter Fänger: ein Passempfänger desselben NFL-Teams aus dem Spielerpool.
        const target = Object.values(players).find((player) => player.team === quarterback?.nflTeam && (player.position === 'TE' || player.position === 'WR'));
        const text = target ? `pass short middle intended for ${target.first_name.charAt(0)}.${target.last_name} INTERCEPTED` : 'pass INTERCEPTED';
        return [bigPlay(quarterback, 'INT', text)];
      }
      case 'story:fumble-lost':
        return [bigPlay(runner, 'FUMBLE_LOST', 'FUMBLES, RECOVERED')];
      case 'story:bench': {
        const weak = starter(home, ['WR']);
        const benchId = players['demo-bench'] ? 'demo-bench' : undefined;
        if (!weak || !benchId) return [];
        return [{ id: `${stamp}:bench`, type: 'benchShame', priority: 40, style: 'cornerBug', occurredAt: now, matchupId, rosterIds: [home.rosterId], playerId: benchId, headline: 'BANK-CHECK', detail: '', benchPoints: 24.6, starterId: weak.playerId, starterPoints: 3.2 } as LiveEvent];
      }
      default:
        return [];
    }
  })();
  return events.filter((event): event is LiveEvent => event != null);
}
