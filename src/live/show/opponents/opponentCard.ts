import { computeFunFacts } from '../../../lib/funFacts';
import { benchWasteTotals } from '../../../lib/seasonAwards';
import { computeStreaks, type TeamStreak } from '../../../lib/streaks';
import { formatPercent, formatProjection } from '../format';
import type { ShowMatchup, ShowModel, ShowSide } from '../model';
import { duelsBetween, type DuelGame, type LeagueHistory } from './leagueHistory';

export type OpponentMoodKind = 'top' | 'cellar' | 'giant' | 'bubble' | 'rivals' | 'revenge' | 'first' | 'duel';
/** Einmal-Effekt der Stimmung im Face-off (siehe OpponentView). */
export type OpponentEffect = 'beams' | 'thud' | 'giant' | 'clash' | 'crack' | 'none';

export interface OpponentMood {
  kind: OpponentMoodKind;
  title: string;
  reason: string;
}

/** Zeile im Direktvergleich; `lead` = Index der führenden Seite (null = gleich/keine Wertung). */
export interface TapeRow {
  label: string;
  sub: string | null;
  values: [string, string];
  lead: 0 | 1 | null;
}

export interface OpponentFact {
  rosterId: number;
  value: string;
  text: string;
  source: string;
}

export interface OpponentCard {
  matchupId: number;
  mood: OpponentMood;
  effect: OpponentEffect;
  /** Seite mit der höheren Siegchance (für David gegen Goliath), null bei offen. */
  favourite: 0 | 1 | null;
  seeds: [number | null, number | null];
  /** Kellerduell mit dem Tabellenletzten: Verlierer erbt die Rote Laterne. */
  lantern: boolean;
  rows: TapeRow[];
  facts: OpponentFact[];
}

const EFFECT: Record<OpponentMoodKind, OpponentEffect> = {
  top: 'beams',
  bubble: 'beams',
  cellar: 'thud',
  giant: 'giant',
  rivals: 'clash',
  revenge: 'crack',
  first: 'none',
  duel: 'none',
};

/** Siegchance ab der ein Matchup als ungleich gilt (78 % vs 22 % = David gegen Goliath). */
const GIANT_EDGE = 0.25;
const RIVALS_MIN_DUELS = 6;
const CLOSE_DUEL_POINTS = 3;
const DOMINANCE_WINDOW = 5;

const lead = (first: number, second: number): 0 | 1 | null => (first > second ? 0 : second > first ? 1 : null);
const record = (side: ShowSide) => side.record.replace('-', '–');
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

interface SeasonContext {
  facts: ReturnType<typeof computeFunFacts> | null;
  benchLeader: { rosterId: number; total: number } | null;
  streaks: Map<number, TeamStreak>;
}

function seasonContext(history: LeagueHistory | null): SeasonContext {
  if (!history || history.current.weeks.length === 0) return { facts: null, benchLeader: null, streaks: new Map() };
  const { weeks, matchupsByWeek } = history.current;
  return {
    facts: computeFunFacts(weeks, matchupsByWeek),
    benchLeader: benchWasteTotals(weeks, matchupsByWeek).find((entry) => entry.total > 0) ?? null,
    streaks: new Map(computeStreaks(weeks, matchupsByWeek).map((streak) => [streak.rosterId, streak])),
  };
}

function wins(duels: DuelGame[]): [number, number] {
  return duels.reduce<[number, number]>(([first, second], duel) => [first + (duel.points[0] > duel.points[1] ? 1 : 0), second + (duel.points[1] > duel.points[0] ? 1 : 0)], [0, 0]);
}

function chooseMood(model: ShowModel, matchup: ShowMatchup, sides: [ShowSide, ShowSide], seeds: [number | null, number | null], duels: DuelGame[], currentSeason: string | null): OpponentMood {
  const teamCount = model.standings.length;
  const [seedA, seedB] = seeds;
  const [first, second] = sides;
  if (seedA != null && seedB != null) {
    const [better, worse] = seedA < seedB ? [seedA, seedB] : [seedB, seedA];
    if (worse <= 2) return { kind: 'top', title: 'Spitzenspiel', reason: `Platz ${better} gegen Platz ${worse}` };
    if (teamCount >= 6 && better > teamCount - 3) {
      const reason = worse === teamCount ? `Platz ${better} gegen Platz ${worse} · wer verliert, trägt die Rote Laterne` : `Platz ${better} gegen Platz ${worse} im Tabellenkeller`;
      return { kind: 'cellar', title: 'Kellerduell', reason };
    }
  }
  const winA = first.winProbability;
  // Entschiedene Matchups (z.B. Donnerstagsspiel schon durch) haben 0/100 % - das ist kein Favoritenduell.
  if (!matchup.finished && winA != null && Math.abs(winA - 0.5) >= GIANT_EDGE) {
    const favourite = winA > 0.5 ? first : second;
    return { kind: 'giant', title: 'David gegen Goliath', reason: `${favourite.ownerName} ist mit ${formatPercent(Math.max(winA, 1 - winA))} Siegchance klarer Favorit` };
  }
  if (seedA != null && seedB != null && [seedA, seedB].every((seed) => Math.abs(seed - model.playoffTeams - 0.5) <= 2)) {
    return { kind: 'bubble', title: 'Playoff-Endspiel', reason: `Platz ${seedA} gegen Platz ${seedB} · beide kämpfen um die Playoffs` };
  }
  const [winsA, winsB] = wins(duels);
  if (duels.length >= RIVALS_MIN_DUELS && Math.abs(winsA - winsB) <= 1) {
    return { kind: 'rivals', title: 'Erzrivalen', reason: `${duels.length} Duelle seit ${duels[0].season} · Bilanz ${winsA}–${winsB}` };
  }
  const last = duels[duels.length - 1];
  if (last && last.season === currentSeason && last.points[0] !== last.points[1]) {
    const loser = last.points[0] < last.points[1] ? first : second;
    return { kind: 'revenge', title: 'Revanche', reason: `Week ${last.week}: ${loser.ownerName} verlor mit ${formatProjection(Math.abs(last.points[0] - last.points[1]))} Punkten` };
  }
  if (duels.length === 0) return { kind: 'first', title: 'Premiere', reason: 'Das erste Duell der beiden in der Liga' };
  return { kind: 'duel', title: 'Das Duell', reason: `Bilanz ${winsA}–${winsB} aus ${duels.length} Duellen` };
}

function tapeRows(matchup: ShowMatchup, sides: [ShowSide, ShowSide], seeds: [number | null, number | null], duels: DuelGame[], streaks: Map<number, TeamStreak>): TapeRow[] {
  const [first, second] = sides;
  const rows: TapeRow[] = [];
  if (duels.length > 0) {
    const [winsA, winsB] = wins(duels);
    rows.push({ label: 'Bilanz', sub: `${duels.length} ${duels.length === 1 ? 'Duell' : 'Duelle'} seit ${duels[0].season}`, values: [String(winsA), String(winsB)], lead: lead(winsA, winsB) });
    const avgA = average(duels.map((duel) => duel.points[0]));
    const avgB = average(duels.map((duel) => duel.points[1]));
    rows.push({ label: 'Ø Punkte im Duell', sub: null, values: [formatProjection(avgA), formatProjection(avgB)], lead: lead(avgA, avgB) });
    const last = duels[duels.length - 1];
    rows.push({ label: 'Letztes Duell', sub: `Week ${last.week} · ${last.season}`, values: [formatProjection(last.points[0]), formatProjection(last.points[1])], lead: lead(last.points[0], last.points[1]) });
  }
  const [seedA, seedB] = seeds;
  rows.push({
    label: 'Saison',
    sub: seedA != null && seedB != null ? `Platz ${seedA} · Platz ${seedB}` : null,
    values: [record(first), record(second)],
    lead: seedA != null && seedB != null ? lead(seedB, seedA) : null,
  });
  const streakA = streaks.get(first.rosterId);
  const streakB = streaks.get(second.rosterId);
  if (streakA && streakB) {
    const label = (streak: TeamStreak) => `${{ W: 'S', L: 'N', T: 'U' }[streak.result]}${streak.length}`;
    const score = (streak: TeamStreak) => (streak.result === 'W' ? streak.length : streak.result === 'L' ? -streak.length : 0);
    rows.push({ label: 'Serie', sub: null, values: [label(streakA), label(streakB)], lead: lead(score(streakA), score(streakB)) });
  }
  if (matchup.finished) {
    rows.push({ label: 'Ergebnis', sub: null, values: [formatProjection(first.points), formatProjection(second.points)], lead: lead(first.points, second.points) });
  } else if (first.winProbability != null) {
    rows.push({ label: 'Siegchance', sub: null, values: [formatPercent(first.winProbability), formatPercent(1 - first.winProbability)], lead: lead(first.winProbability, 1 - first.winProbability) });
  }
  return rows;
}

interface RankedFact extends OpponentFact {
  score: number;
}

function factCandidates(model: ShowModel, sides: [ShowSide, ShowSide], duels: DuelGame[], context: SeasonContext, history: LeagueHistory | null): RankedFact[] {
  const [first, second] = sides;
  const bySide = new Map(sides.map((side) => [side.rosterId, side]));
  const candidates: RankedFact[] = [];
  const add = (rosterId: number, score: number, value: string, text: string, source: string) => {
    if (bySide.has(rosterId)) candidates.push({ rosterId, score, value, text, source });
  };

  const decided = duels.filter((duel) => duel.points[0] !== duel.points[1]);
  const closest = decided.reduce<DuelGame | null>((best, duel) => (!best || Math.abs(duel.points[0] - duel.points[1]) < Math.abs(best.points[0] - best.points[1]) ? duel : best), null);
  if (closest && Math.abs(closest.points[0] - closest.points[1]) <= CLOSE_DUEL_POINTS) {
    const winner = closest.points[0] > closest.points[1] ? first : second;
    add(winner.rosterId, 90, `${formatProjection(Math.abs(closest.points[0] - closest.points[1]))} Punkte`, `Das knappste Duell der beiden: ${winner.ownerName} gewann ${closest.season} in Week ${closest.week}.`, 'Direktvergleich');
  }
  const recent = decided.slice(-DOMINANCE_WINDOW);
  if (recent.length >= 4) {
    const [recentA, recentB] = wins(recent);
    const [dominant, other, count] = recentA >= recentB ? [first, second, recentA] : [second, first, recentB];
    if (count >= recent.length - 1) add(dominant.rosterId, 85, `${count} von ${recent.length}`, `${dominant.ownerName} gewann ${count} der letzten ${recent.length} Duelle gegen ${other.ownerName}.`, 'Direktvergleich');
  }

  const facts = context.facts;
  if (facts?.highestTeamWeek) {
    const owner = bySide.get(facts.highestTeamWeek.rosterId);
    if (owner) add(owner.rosterId, 92, formatProjection(facts.highestTeamWeek.points), `${owner.ownerName} hält die höchste Wochenpunktzahl der Saison (Week ${facts.highestTeamWeek.week}).`, 'Fun Facts · Beste Wochenpunktzahl');
  }
  if (facts?.biggestBlowout) {
    const owner = bySide.get(facts.biggestBlowout.winnerRosterId);
    if (owner) add(owner.rosterId, 75, `+${formatProjection(facts.biggestBlowout.margin)}`, `${owner.ownerName} feierte den höchsten Sieg der Saison (Week ${facts.biggestBlowout.week}).`, 'Fun Facts · Höchster Sieg');
  }
  if (facts?.lowestTeamWeek) {
    const owner = bySide.get(facts.lowestTeamWeek.rosterId);
    if (owner) add(owner.rosterId, 70, formatProjection(facts.lowestTeamWeek.points), `${owner.ownerName} hält die schwächste Wochenpunktzahl der Saison – heute die Chance zur Wiedergutmachung.`, 'Fun Facts · Schwächste Wochenpunktzahl');
  }
  for (const side of sides) {
    const streak = context.streaks.get(side.rosterId);
    if (streak && streak.length >= 3 && streak.result !== 'T') {
      add(side.rosterId, 68, `${streak.length} in Folge`, `${side.ownerName} hat die letzten ${streak.length} Spiele ${streak.result === 'W' ? 'gewonnen' : 'verloren'}.`, 'Serien');
    }
  }
  if (context.benchLeader) {
    const owner = bySide.get(context.benchLeader.rosterId);
    if (owner) add(owner.rosterId, 66, `${formatProjection(context.benchLeader.total)} Bankpunkte`, `${owner.ownerName} hat diese Saison die meisten Punkte auf der Bank liegen lassen.`, 'Awards · Bankwärmer');
  }
  const pointsLeader = model.standings.reduce<ShowModel['standings'][number] | null>((best, row) => (!best || row.pointsFor > best.pointsFor ? row : best), null);
  if (pointsLeader && pointsLeader.pointsFor > 0) {
    const owner = bySide.get(pointsLeader.rosterId);
    if (owner) add(owner.rosterId, 64, formatProjection(pointsLeader.pointsFor), `${owner.ownerName} hat die meisten Punkte der Liga erzielt.`, 'Tabelle · Punkte');
  }
  // Grundlage für jede Seite: eigener Saison-Bestwert (schwächer gewichtet als alle Liga-Fakten).
  for (const side of sides) {
    const best = seasonBest(history, side.rosterId);
    if (best) add(side.rosterId, 40, formatProjection(best.points), `Bestwert der Saison für ${side.ownerName}: Week ${best.week}.`, 'Saison · Bestwert');
  }
  return candidates;
}

function seasonBest(history: LeagueHistory | null, rosterId: number): { week: number; points: number } | null {
  if (!history) return null;
  let best: { week: number; points: number } | null = null;
  for (const week of history.current.weeks) {
    const entry = history.current.matchupsByWeek.get(week)?.find((candidate) => candidate.roster_id === rosterId);
    if (entry && entry.points > 0 && (!best || entry.points > best.points)) best = { week, points: entry.points };
  }
  return best;
}

/** Bester Fakt je Seite, links → rechts; eine Seite ohne Fakt bleibt leer (die Karte steht auf ihrer Seite). */
function pickFacts(sides: [ShowSide, ShowSide], candidates: RankedFact[]): OpponentFact[] {
  const ranked = [...candidates].sort((first, second) => second.score - first.score);
  return sides
    .map((side) => ranked.find((fact) => fact.rosterId === side.rosterId))
    .filter((fact): fact is RankedFact => fact != null)
    .map(({ score: _score, ...fact }) => fact);
}

function buildCard(model: ShowModel, matchup: ShowMatchup, history: LeagueHistory | null, context: SeasonContext): OpponentCard | null {
  const [first, second] = matchup.sides;
  if (!second) return null;
  const sides: [ShowSide, ShowSide] = [first, second];
  const seedOf = (rosterId: number) => model.standings.find((row) => row.rosterId === rosterId)?.seed ?? null;
  const seeds: [number | null, number | null] = [seedOf(first.rosterId), seedOf(second.rosterId)];
  const ownerA = history?.current.ownerByRoster.get(first.rosterId);
  const ownerB = history?.current.ownerByRoster.get(second.rosterId);
  const duels = history && ownerA && ownerB ? duelsBetween(history, ownerA, ownerB) : [];
  const mood = chooseMood(model, matchup, sides, seeds, duels, history?.current.season ?? null);
  const winA = first.winProbability;
  return {
    matchupId: matchup.matchupId,
    mood,
    effect: EFFECT[mood.kind],
    favourite: matchup.finished || winA == null || winA === 0.5 ? null : winA > 0.5 ? 0 : 1,
    seeds,
    lantern: mood.kind === 'cellar' && seeds.includes(model.standings.length),
    rows: tapeRows(matchup, sides, seeds, duels, context.streaks),
    facts: pickFacts(sides, factCandidates(model, sides, duels, context, history)),
  };
}

/** Opponent-View-Daten je Matchup (ohne Spielfrei), in der Reihenfolge des Intros. */
export function buildOpponentCards(model: ShowModel, history: LeagueHistory | null): OpponentCard[] {
  const context = seasonContext(history);
  return model.matchups.map((matchup) => buildCard(model, matchup, history, context)).filter((card): card is OpponentCard => card != null);
}
