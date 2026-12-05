import { describe, expect, it } from 'vitest';
import { composeMoment, momentKey } from './moments';
import { ev } from './fixtures';
import type { LiveEvent } from './types';

const ids = (events: LiveEvent[]) => events.map((event) => event.id);

describe('momentKey', () => {
  it('groups by matchup, playoff changes league-wide, bench check and matchup-less events alone', () => {
    expect(momentKey(ev.lead())).toBe('matchup:1');
    expect(momentKey(ev.race('r1', 3))).toBe('playoff');
    expect(momentKey(ev.race('r2', 4))).toBe('playoff');
    expect(momentKey(ev.bench())).toBe('solo:bench');
    expect(momentKey({ ...ev.lead('x'), matchupId: null } as LiveEvent)).toBe('solo:x');
  });
});

describe('composeMoment', () => {
  it('headline = most important event, the rest become chips in priority order', () => {
    const moment = composeMoment([ev.lead(), ev.touchdown('td', 'kelce'), ev.playerMilestone('m30', 'kelce')], 2);
    expect(moment.headline.id).toBe('td');
    expect(ids(moment.chips)).toEqual(['lead', 'm30']);
  });

  it('caps chips (the rest stays in the timeline only)', () => {
    const moment = composeMoment([ev.touchdown('td', 'kelce'), ev.lead(), ev.ex(), ev.teamMilestone()], 2);
    expect(ids(moment.chips)).toEqual(['lead', 'ex']);
  });

  it('drops the swing when a lead change, decision or final says more', () => {
    expect(ids(composeMoment([ev.swing(), ev.lead()], 2).chips)).toEqual([]);
    expect(composeMoment([ev.swing(), ev.decided()], 2).headline.id).toBe('decided');
    expect(ids(composeMoment([ev.swing(), ev.decided()], 2).chips)).toEqual([]);
  });

  it('final swallows lead change and decision', () => {
    const moment = composeMoment([ev.lead(), ev.decided(), ev.final()], 2);
    expect(moment.headline.id).toBe('final');
    expect(moment.chips).toEqual([]);
  });

  it('player season high swallows that player’s milestone, team high the team milestone', () => {
    const player = composeMoment([ev.playerMilestone('m30', 'kelce'), ev.record('rec', 'playerHigh', { playerId: 'kelce' })], 2);
    expect(player.headline.id).toBe('rec');
    expect(player.chips).toEqual([]);
    const other = composeMoment([ev.playerMilestone('m30', 'allen'), ev.record('rec', 'playerHigh', { playerId: 'kelce' })], 2);
    expect(ids(other.chips)).toEqual(['m30']);
    const team = composeMoment([ev.teamMilestone('t', 1), ev.record('trec', 'teamHigh', { rosterIds: [1] })], 2);
    expect(team.chips).toEqual([]);
  });

  it('ex-player rides as a chip on the touchdown', () => {
    const moment = composeMoment([ev.ex(), ev.touchdown('td', 'kelce')], 2);
    expect(moment.headline.id).toBe('td');
    expect(ids(moment.chips)).toEqual(['ex']);
  });

  it('merges socket and play-by-play touchdowns of the same player into one, keeping the first id and the play text', () => {
    const fromSocket = ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat', playText: '', points: 6 });
    const fromEspn = ev.touchdown('td:401:55', 'kelce', { source: 'play', playText: 'Mahomes pass to Kelce for 4 yards, TOUCHDOWN', points: 8.2, involvedPlayerIds: ['kelce', 'mahomes'] });
    const moment = composeMoment([fromSocket, fromEspn], 2);
    expect(moment.headline.id).toBe('td-stat:kelce:rec_td:1');
    expect(moment.headline.type === 'touchdown' && moment.headline.playText).toContain('TOUCHDOWN');
    expect(moment.chips).toEqual([]);
  });

  it('QB and receiver socket touchdowns collapse into the play once ESPN links them', () => {
    const qb = ev.touchdown('td-stat:mahomes:pass_td:2', 'mahomes', { source: 'stat' });
    const wr = ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat' });
    expect(composeMoment([qb, wr], 2).chips).toHaveLength(1);
    const espn = ev.touchdown('td:401:55', 'kelce', { source: 'play', involvedPlayerIds: ['kelce', 'mahomes'] });
    expect(composeMoment([qb, wr, espn], 2).chips).toEqual([]);
  });
});

describe('composeMoment: passer + receiver from the socket are one touchdown (friend’s feedback: no QB-then-WR double insert)', () => {
  const passer = ev.touchdown('td-stat:mahomes:pass_td:1', 'mahomes', { source: 'stat', stat: 'pass_td', nflTeam: 'KC', occurredAt: 1_000, rosterIds: [2], matchupId: 2, points: 5.7, pointsByPlayer: { mahomes: 5.7 }, play: { kind: 'pass', passerId: 'mahomes', yards: 4, fromYardsToEndzone: 4 } });
  const receiver = ev.touchdown('td-stat:kelce:rec_td:1', 'kelce', { source: 'stat', stat: 'rec_td', nflTeam: 'KC', occurredAt: 2_000, rosterIds: [1], points: 8.2, pointsByPlayer: { kelce: 8.2 }, play: { kind: 'pass', receiverId: 'kelce', yards: 4, fromYardsToEndzone: 4 } });

  it('one headline: receiver is the hero (his team and matchup), both are involved, both point values', () => {
    const moment = composeMoment([passer, receiver], 2);
    expect(moment.chips).toEqual([]);
    expect(moment.headline).toMatchObject({
      id: 'td-stat:mahomes:pass_td:1',
      playerId: 'kelce',
      rosterIds: [1],
      matchupId: 1,
      points: 8.2,
      involvedPlayerIds: ['kelce', 'mahomes'],
      pointsByPlayer: { mahomes: 5.7, kelce: 8.2 },
      play: { kind: 'pass', passerId: 'mahomes', receiverId: 'kelce' },
    });
  });

  it('two receivers of the same team (two different plays) stay two touchdowns', () => {
    const other = ev.touchdown('td-stat:rice:rec_td:1', 'rice', { source: 'stat', stat: 'rec_td', nflTeam: 'KC', occurredAt: 3_000 });
    expect(composeMoment([receiver, other], 2).chips).toHaveLength(1);
  });
});
