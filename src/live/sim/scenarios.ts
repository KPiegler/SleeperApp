import type { DetectorContext } from '../events/detectors';
import { formatPoints } from '../events/detectors';
import type { LiveSnapshot, SnapshotMatchup, SnapshotSide } from '../events/snapshot';
import type { LiveEvent } from '../events/types';

export type PreviewAction =
  | { kind: 'events'; events: LiveEvent[] }
  | { kind: 'phase'; phase: 'intro' | 'recap' }
  | { kind: 'stale'; seconds: number };

function pickMatchup(snapshot: LiveSnapshot): (SnapshotMatchup & { sides: [SnapshotSide, SnapshotSide] }) | null {
  const withOpponent = snapshot.matchups.filter((m): m is SnapshotMatchup & { sides: [SnapshotSide, SnapshotSide] } => m.sides[1] !== null);
  return withOpponent.sort((a, b) => Math.abs(a.sides[0].points - a.sides[1].points) - Math.abs(b.sides[0].points - b.sides[1].points))[0] ?? null;
}

function topStarter(side: SnapshotSide): string | null {
  return [...side.starters].sort((a, b) => (side.playerPoints[b] ?? 0) - (side.playerPoints[a] ?? 0))[0] ?? null;
}

/**
 * Vorschau eines Features mit echten Teams und Spielern des aktuellen Spieltags - damit man in
 * den Einstellungen sofort sieht, wie ein Alert auf dem Screen aussieht (live wie in der Simulation).
 */
export function buildPreview(scenarioId: string, snapshot: LiveSnapshot | null, ctx: DetectorContext, now: number): PreviewAction | null {
  if (scenarioId === 'intro' || scenarioId === 'recap') return { kind: 'phase', phase: scenarioId };
  if (scenarioId === 'espnOffline') return { kind: 'stale', seconds: 12 };
  if (!snapshot) return null;
  const matchup = pickMatchup(snapshot);
  if (!matchup) return null;

  const [home, away] = matchup.sides;
  const hero = topStarter(home) ?? home.starters[0];
  const id = `preview:${scenarioId}:${now}`;
  const base = { id, occurredAt: snapshot.at, matchupId: matchup.matchupId };
  const heroInfo = hero ? { playerId: hero, nflTeam: ctx.playerTeam(hero) ?? undefined } : {};
  const heroName = hero ? ctx.playerName(hero) : 'Spieler';
  const homeName = ctx.teamName(home.rosterId);
  const awayName = ctx.teamName(away.rosterId);
  const benchId = home.bench[0];

  const events: Record<string, LiveEvent> = {
    touchdown: {
      ...base,
      ...heroInfo,
      type: 'touchdown',
      priority: 100,
      style: 'takeover',
      rosterIds: [home.rosterId],
      headline: 'TOUCHDOWN',
      detail: `${heroName} +8,20 Pkt. für ${homeName}`,
      playText: `${heroName} 34 Yd Run (Vorschau)`,
      points: 8.2,
    },
    bigPlay: {
      ...base,
      ...heroInfo,
      type: 'bigPlay',
      priority: 35,
      style: 'lowerThird',
      rosterIds: [home.rosterId],
      headline: '📈 BIG PLAY',
      detail: `${heroName} +3,80 Pkt. · ${homeName}`,
      kind: 'LONG_PLAY',
      playText: `${heroName} 38-Yard-Catch (Vorschau)`,
      points: 3.8,
    },
    leadChange: {
      ...base,
      type: 'leadChange',
      priority: 80,
      style: 'lowerThird',
      rosterIds: [away.rosterId, home.rosterId],
      headline: 'FÜHRUNGSWECHSEL',
      detail: `${awayName} übernimmt: ${formatPoints(away.points + 4.4)} – ${formatPoints(home.points)}`,
      scores: [away.points + 4.4, home.points],
      flipCount: 1,
    },
    matchupFinal: {
      ...base,
      type: 'matchupFinal',
      priority: 90,
      style: 'takeover',
      rosterIds: [home.rosterId, away.rosterId],
      headline: 'FINAL',
      detail: `${homeName} ${formatPoints(home.points + 20)} – ${formatPoints(away.points)} ${awayName}${hero ? ` · MVP: ${heroName}` : ''}`,
      scores: [home.points + 20, away.points],
      margin: 20,
      mvpPlayerId: hero ?? null,
    },
    matchupDecided: {
      ...base,
      type: 'matchupDecided',
      priority: 75,
      style: 'lowerThird',
      rosterIds: [home.rosterId, away.rosterId],
      headline: 'VORENTSCHEIDUNG',
      detail: `${homeName} führt mit 38,50 – realistisch möglich noch 21,00`,
      deficit: 38.5,
      remainingUpside: 21,
    },
    winProbSwing: {
      ...base,
      type: 'winProbSwing',
      priority: 60,
      style: 'cornerBug',
      rosterIds: [home.rosterId, away.rosterId],
      headline: 'SIEGCHANCE',
      detail: `${homeName}: 41 % → 78 %`,
      from: 0.41,
      to: 0.78,
    },
    playerMilestone: {
      ...base,
      ...heroInfo,
      type: 'playerMilestone',
      priority: 57,
      style: 'lowerThird',
      rosterIds: [home.rosterId],
      headline: '🔥🔥 30 PUNKTE',
      detail: `${heroName} · 30,40 Pkt. für ${homeName}`,
      threshold: 30,
      points: 30.4,
    },
    teamMilestone: {
      ...base,
      type: 'teamMilestone',
      priority: 50,
      style: 'cornerBug',
      rosterIds: [home.rosterId],
      headline: '💯 DREISTELLIG',
      detail: `${homeName} knackt die 100`,
      threshold: 100,
      points: 100.4,
    },
    benchShame: {
      ...base,
      ...(benchId ? { playerId: benchId, nflTeam: ctx.playerTeam(benchId) ?? undefined } : {}),
      type: 'benchShame',
      priority: 40,
      style: 'cornerBug',
      rosterIds: [home.rosterId],
      headline: '🪑 BANK-CHECK',
      detail: `${benchId ? ctx.playerName(benchId) : 'Bankspieler'} auf der Bank: 18,20 · ${heroName} in der Startelf: 3,10`,
      benchPoints: 18.2,
      starterId: hero ?? '',
      starterPoints: 3.1,
    },
    exPlayer: {
      ...base,
      ...heroInfo,
      type: 'exPlayer',
      priority: 70,
      style: 'lowerThird',
      rosterIds: [home.rosterId, away.rosterId],
      headline: '💀 DER EX HAT GETROFFEN',
      detail: `${awayName} hat ${heroName} in Woche 4 gedroppt – jetzt punktet er für ${homeName}`,
      formerRosterId: away.rosterId,
      how: 'dropped',
      week: 4,
      points: 8.2,
    },
    seasonRecord: {
      ...base,
      type: 'seasonRecord',
      priority: 85,
      style: 'takeover',
      rosterIds: [home.rosterId],
      headline: 'NEUER SAISONREKORD',
      detail: `${homeName} ${formatPoints(Math.max(home.points, 168.4))} (bisher 161,20, Woche 7)`,
      record: 'teamHigh',
      value: Math.max(home.points, 168.4),
      previous: 161.2,
    },
    playoffRace: {
      ...base,
      type: 'playoffRace',
      priority: 85,
      style: 'takeover',
      rosterIds: [home.rosterId],
      headline: 'PLAYOFFS!',
      detail: `${homeName} ist als Nummer 4 in den Playoffs`,
      change: 'clinched',
      seed: 4,
    },
  };

  const event = events[scenarioId];
  return event ? { kind: 'events', events: [event] } : null;
}
