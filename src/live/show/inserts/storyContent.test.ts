import { describe, expect, it } from 'vitest';
import type { AlertMoment } from '../../events/moments';
import type { LiveEvent, TouchdownPlay } from '../../events/types';
import { buildMockPlayers, createMockShowModel } from '../mockModel';
import type { OwnerMedia, ShowModel } from '../model';
import type { InsertContext } from './insertContent';
import { chipsBesideStory, describeStory, isStoryTakeover } from './storyContent';

const model: ShowModel = createMockShowModel();
const context: InsertContext = { model, players: buildMockPlayers(), ownerMedia: new Map<number, OwnerMedia>(), ownerWalkup: false };
const [home, away] = model.matchups[0].sides;
const otherSide = model.matchups[1].sides[0];
const starterOf = (side: typeof home | null, position?: string) => side!.starters.find((player) => !position || player.position === position)!;

function moment(headline: LiveEvent, chips: LiveEvent[] = []): AlertMoment {
  return { id: headline.id, key: 'matchup:1', headline, chips, members: [headline, ...chips], openedAt: 0, revision: 0, upgradedFrom: null };
}

function touchdown(playerId: string, play: TouchdownPlay | undefined, extra: Partial<LiveEvent> = {}): LiveEvent {
  return {
    id: `td-${playerId}`, type: 'touchdown', priority: 100, style: 'takeover', occurredAt: 0, matchupId: 1, rosterIds: [home.rosterId],
    playerId, nflTeam: 'KC', headline: 'TOUCHDOWN', detail: '', playText: '', points: 8.2, source: 'play', involvedPlayerIds: [playerId], play, ...extra,
  } as LiveEvent;
}

describe('describeStory: touchdowns', () => {
  const receiver = starterOf(home, 'TE') ?? starterOf(home);

  it('pass: the passer comes along with his own fantasy team, points and relation to the receiver', () => {
    const passerSame = starterOf(home, 'QB');
    const same = describeStory(moment(touchdown(receiver.playerId, { kind: 'pass', yards: 4, fromYardsToEndzone: 4, passerId: passerSame.playerId, receiverId: receiver.playerId }, { pointsByPlayer: { [passerSame.playerId]: 5.7 } })), context);
    expect(same).toMatchObject({ kind: 'pass', relation: 'sameTeam', yards: 4, heroPoints: 8.2, passer: { points: 5.7, fantasy: { rosterId: home.rosterId } } });

    const passerOpponent = starterOf(away, 'QB');
    expect(describeStory(moment(touchdown(receiver.playerId, { kind: 'pass', yards: 4, fromYardsToEndzone: 4, passerId: passerOpponent.playerId })), context)).toMatchObject({ relation: 'opponent' });

    const passerElsewhere = starterOf(otherSide, 'QB');
    expect(describeStory(moment(touchdown(receiver.playerId, { kind: 'pass', yards: 4, fromYardsToEndzone: 4, passerId: passerElsewhere.playerId })), context)).toMatchObject({ relation: 'otherTeam' });
  });

  it('pass by a quarterback nobody started: shown without fantasy team', () => {
    const withFreeQb: InsertContext = { ...context, players: { ...context.players, 'qb-free': { first_name: 'Carson', last_name: 'Wentz', team: 'KC', espn_id: null, position: 'QB' } } };
    const story = describeStory(moment(touchdown(receiver.playerId, { kind: 'pass', yards: 9, fromYardsToEndzone: 9, passerId: 'qb-free' })), withFreeQb);
    expect(story).toMatchObject({ kind: 'pass', relation: 'unowned', passer: { fantasy: null } });
  });

  it('run: goal line up to 2 yards, house call from 40, a quarterback running it in himself', () => {
    const rb = starterOf(home, 'RB');
    const qb = starterOf(home, 'QB');
    expect(describeStory(moment(touchdown(rb.playerId, { kind: 'rush', yards: 1, fromYardsToEndzone: 1, rusherId: rb.playerId })), context)).toEqual({ kind: 'run', variant: 'goalLine', yards: 1, fromYardsToEndzone: 1 });
    expect(describeStory(moment(touchdown(rb.playerId, { kind: 'rush', yards: 78, fromYardsToEndzone: 78, rusherId: rb.playerId })), context)).toMatchObject({ variant: 'long' });
    expect(describeStory(moment(touchdown(rb.playerId, { kind: 'rush', yards: 12, fromYardsToEndzone: 12, rusherId: rb.playerId })), context)).toMatchObject({ variant: 'run' });
    expect(describeStory(moment(touchdown(qb.playerId, { kind: 'rush', yards: 12, fromYardsToEndzone: 12, rusherId: qb.playerId })), context)).toMatchObject({ variant: 'qbRun' });
  });

  it('return touchdowns by type, only with known yards', () => {
    const def = starterOf(home, 'DEF') ?? starterOf(home);
    expect(describeStory(moment(touchdown(def.playerId, { kind: 'interceptionReturn', yards: 57, fromYardsToEndzone: 57 })), context)).toEqual({ kind: 'return', variant: 'interception', yards: 57 });
    expect(describeStory(moment(touchdown(def.playerId, { kind: 'kickReturn', yards: 98, fromYardsToEndzone: 98 })), context)).toMatchObject({ variant: 'kick' });
    expect(describeStory(moment(touchdown(def.playerId, { kind: 'defense', yards: null, fromYardsToEndzone: null })), context)).toBeNull();
  });

  it('second touchdown of the same fantasy team in the moment: double strike with that player’s own points', () => {
    const second = starterOf(home, 'RB');
    const story = describeStory(moment(touchdown(receiver.playerId, undefined), [touchdown(second.playerId, undefined, { id: 'td-2', points: 6.9 })]), context);
    expect(story).toMatchObject({ kind: 'double', second: { person: { playerId: second.playerId }, points: 6.9 } });
  });

  it('no play known: no second beat (classic touchdown only)', () => {
    expect(describeStory(moment(touchdown(receiver.playerId, undefined)), context)).toBeNull();
  });
});

describe('describeStory: interception, fumble, bench check', () => {
  const qb = starterOf(home, 'QB');
  const bigPlay = (kind: 'INT' | 'FUMBLE_LOST', playText = ''): LiveEvent =>
    ({ id: `bp-${kind}`, type: 'bigPlay', kind, priority: 35, style: 'lowerThird', occurredAt: 0, matchupId: 1, rosterIds: [home.rosterId], playerId: qb.playerId, nflTeam: 'KC', headline: '', detail: '', playText, points: -2 }) as LiveEvent;

  it('interception: defense = the NFL opponent, target = the intended receiver if the text names him', () => {
    const kelce = Object.entries(context.players).find(([, player]) => player.last_name === 'Kelce')!;
    const story = describeStory(moment(bigPlay('INT', 'P.Mahomes pass short middle intended for T.Kelce INTERCEPTED by T.Bernard')), context);
    expect(story).toMatchObject({ kind: 'interception', defense: { abbr: 'BUF' }, target: { playerId: kelce[0] } });
    expect(describeStory(moment(bigPlay('INT', 'P.Mahomes pass INTERCEPTED')), context)).toMatchObject({ target: null });
    const withSuffix = { ...context, players: { ...context.players, [kelce[0]]: { ...kelce[1], last_name: 'Kelce Jr.' } } };
    expect(describeStory(moment(bigPlay('INT', 'P.Mahomes pass short middle intended for T.Kelce INTERCEPTED by T.Bernard')), withSuffix)).toMatchObject({ target: { playerId: kelce[0] } });
  });

  it('fumble: defense only', () => {
    expect(describeStory(moment(bigPlay('FUMBLE_LOST')), context)).toMatchObject({ kind: 'fumble', defense: { abbr: 'BUF' } });
  });

  it('bench check: who played, who sat, the difference', () => {
    const starter = starterOf(home, 'WR');
    const benchId = Object.keys(context.players).find((id) => context.players[id].position === 'WR' && !home.starters.some((s) => s.playerId === id))!;
    const event = { id: 'bench', type: 'benchShame', priority: 40, style: 'cornerBug', occurredAt: 0, matchupId: 1, rosterIds: [home.rosterId], playerId: benchId, headline: '', detail: '', benchPoints: 24.6, starterId: starter.playerId, starterPoints: 3.2 } as LiveEvent;
    expect(describeStory(moment(event), context)).toMatchObject({ kind: 'bench', difference: 21.4, bench: { points: 24.6, fantasy: { rosterId: home.rosterId } }, starter: { points: 3.2 } });
  });

  it('these three run as takeovers with story; a long play stays a scene', () => {
    expect(isStoryTakeover(bigPlay('INT'))).toBe(true);
    expect(isStoryTakeover(bigPlay('FUMBLE_LOST'))).toBe(true);
    expect(isStoryTakeover({ ...bigPlay('INT'), kind: 'LONG_PLAY' } as LiveEvent)).toBe(false);
  });
});

describe('chipsBesideStory', () => {
  it('drops the chip of the second touchdown the double strike already shows; keeps everything else', () => {
    const lead = { id: 'lead', type: 'leadChange' } as LiveEvent;
    const second = touchdown(starterOf(home, 'RB').playerId, undefined, { id: 'td-2', points: 6.9 });
    const story = describeStory(moment(touchdown(starterOf(home, 'TE').playerId, undefined), [second]), context);
    expect(chipsBesideStory(story, [second, lead]).map((chip) => chip.id)).toEqual(['lead']);
    expect(chipsBesideStory(null, [second, lead])).toHaveLength(2);
  });
});
