import { computeFunFacts } from '../../../lib/funFacts';
import { benchWasteTotals } from '../../../lib/seasonAwards';
import { computeStreaks, FORM_GAMES, type GameResult, type TeamStreak } from '../../../lib/streaks';
import { formatPercent, formatProjection } from '../format';
import type { ShowMatchup, ShowModel, ShowSide } from '../model';
import { duelsBetween, type DuelGame, type LeagueHistory } from './leagueHistory';
import { computeFinalWeekStakes, pairingsOf, playoffByeCount, type TeamStakes } from '../../playoffs/playoffStakes';

export type OpponentMoodKind =
  | 'decider'
  | 'bye'
  | 'spoiler'
  | 'matchball'
  | 'allIn'
  | 'byeVsPlayoffs'
  | 'honour'
  | 'top'
  | 'cellar'
  | 'giant'
  | 'bubble'
  | 'rivals'
  | 'revenge'
  | 'openScore'
  | 'rematch'
  | 'first'
  | 'duel';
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
  /** Werte sind Wörter (Playoff-Lage) statt Zahlen: kleiner gesetzt. */
  text?: boolean;
  /** Form-Zeile: letzte Ergebnisse je Seite (ältestes zuerst), als farbige Kästchen gezeigt. */
  form?: [GameResult[], GameResult[]];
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
  decider: 'clash',
  bye: 'beams',
  spoiler: 'crack',
  matchball: 'beams',
  allIn: 'clash',
  byeVsPlayoffs: 'beams',
  honour: 'none',
  top: 'beams',
  bubble: 'beams',
  cellar: 'thud',
  giant: 'giant',
  rivals: 'clash',
  revenge: 'crack',
  openScore: 'clash',
  rematch: 'none',
  first: 'none',
  duel: 'none',
};

/** Siegchance ab der ein Matchup als ungleich gilt (78 % vs 22 % = David gegen Goliath). */
const GIANT_EDGE = 0.25;
const RIVALS_MIN_DUELS = 6;
const CLOSE_DUEL_POINTS = 3;
const DOMINANCE_WINDOW = 5;
/** Ab so vielen Duellen sagt ein Schnitt etwas aus; darunter wäre er nur das eine Ergebnis noch einmal. */
const AVERAGE_MIN_DUELS = 3;
/** Mehr Zeilen passen im Direktvergleich nicht über die Bauchbinden (Layout-Guide). */
const MAX_TAPE_ROWS = 7;
/** Was bei Platzmangel zuerst wegfällt (am wenigsten Aussage neben den anderen Zeilen). */
// Form bleibt am längsten (Owner 2026-12-11 wollte sie ausdrücklich).
const DROP_ORDER = ['Ø Punkte im Duell', 'Ø pro Woche', 'Form'];
/** Revanche nur nach knapper Niederlage im letzten Duell; deutlicher = Rückspiel. */
const REVENGE_MAX_MARGIN = 20;

const PLAYOFF_LABEL: Record<TeamStakes['playoffs'], string> = { clinched: 'Sicher drin', winAndIn: 'Sieg = drin', needsHelp: 'Braucht Hilfe', eliminated: 'Raus' };
const BYE_LABEL: Partial<Record<TeamStakes['bye'], string>> = { clinched: 'Freilos sicher', winForBye: 'Sieg = Freilos', possible: 'Freilos möglich' };

const lead = (first: number, second: number): 0 | 1 | null => (first > second ? 0 : second > first ? 1 : null);
const record = (side: ShowSide) => side.record.replace('-', '–');
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

interface SeasonContext {
  /** Playoff-Lage je Roster am letzten Hauptrunden-Spieltag, sonst null. */
  stakes: Map<number, TeamStakes> | null;
  facts: ReturnType<typeof computeFunFacts> | null;
  benchLeader: { rosterId: number; total: number } | null;
  streaks: Map<number, TeamStreak>;
}

function finalWeekStakes(model: ShowModel): Map<number, TeamStakes> | null {
  if (!model.finalRegularWeek || model.baseStandings.length === 0) return null;
  return computeFinalWeekStakes(model.baseStandings, pairingsOf(model.matchups), model.playoffTeams);
}

function seasonContext(model: ShowModel, history: LeagueHistory | null): SeasonContext {
  const stakes = finalWeekStakes(model);
  if (!history || history.current.weeks.length === 0) return { stakes, facts: null, benchLeader: null, streaks: new Map() };
  const { weeks, matchupsByWeek } = history.current;
  return {
    stakes,
    facts: computeFunFacts(weeks, matchupsByWeek),
    benchLeader: benchWasteTotals(weeks, matchupsByWeek).find((entry) => entry.total > 0) ?? null,
    streaks: new Map(computeStreaks(weeks, matchupsByWeek).map((streak) => [streak.rosterId, streak])),
  };
}

function wins(duels: DuelGame[]): [number, number] {
  return duels.reduce<[number, number]>(([first, second], duel) => [first + (duel.points[0] > duel.points[1] ? 1 : 0), second + (duel.points[1] > duel.points[0] ? 1 : 0)], [0, 0]);
}

function cellarMood(model: ShowModel, seeds: [number | null, number | null]): OpponentMood | null {
  const teamCount = model.standings.length;
  const [seedA, seedB] = seeds;
  if (seedA == null || seedB == null || teamCount < 6) return null;
  const [better, worse] = seedA < seedB ? [seedA, seedB] : [seedB, seedA];
  if (better <= teamCount - 3) return null;
  const reason = worse === teamCount ? `Platz ${better} gegen Platz ${worse} · wer verliert, trägt die Rote Laterne` : `Platz ${better} gegen Platz ${worse} im Tabellenkeller`;
  return { kind: 'cellar', title: 'Kellerduell', reason };
}

/** Letzter Hauptrunden-Spieltag: was für die Playoffs auf dem Spiel steht (null = nichts Besonderes). */
function stakesMood(model: ShowModel, sides: [ShowSide, ShowSide], seeds: [number | null, number | null], stakes: [TeamStakes, TeamStakes]): OpponentMood | null {
  const [first, second] = sides;
  const [stakeA, stakeB] = stakes;
  const alive = (stake: TeamStakes) => stake.playoffs === 'winAndIn' || stake.playoffs === 'needsHelp';
  if (stakeA.playoffs === 'eliminated' && stakeB.playoffs === 'eliminated') {
    return cellarMood(model, seeds) ?? { kind: 'honour', title: 'Ehrenrunde', reason: 'Beide sind raus – es geht um die Ehre' };
  }
  if (stakeA.playoffs === 'winAndIn' && stakeB.playoffs === 'winAndIn') return { kind: 'decider', title: 'Playoff-Endspiel', reason: 'Wer gewinnt, ist in den Playoffs' };
  const byeChance = (stake: TeamStakes) => stake.bye === 'winForBye' || stake.bye === 'possible';
  if (byeChance(stakeA) && byeChance(stakeB)) {
    const [seedA, seedB] = seeds;
    const byes = playoffByeCount(model.playoffTeams);
    const place = seedA != null && seedB != null ? `Platz ${seedA} gegen Platz ${seedB} · ` : '';
    return { kind: 'bye', title: 'Kampf ums Freilos', reason: `${place}die ersten ${byes} überspringen Runde 1` };
  }
  for (const [team, stake, other, otherStake] of [[first, stakeA, second, stakeB], [second, stakeB, first, stakeA]] as const) {
    if (otherStake.playoffs === 'eliminated' && alive(stake)) return { kind: 'spoiler', title: 'Spielverderber', reason: `${other.ownerName} ist raus, kann ${team.ownerName} aber die Playoffs vermiesen` };
  }
  for (const [team, stake, otherStake] of [[first, stakeA, stakeB], [second, stakeB, stakeA]] as const) {
    if (stake.playoffs === 'winAndIn' && otherStake.playoffs === 'clinched') return { kind: 'matchball', title: 'Matchball', reason: `Mit einem Sieg ist ${team.ownerName} sicher in den Playoffs` };
  }
  if (alive(stakeA) && alive(stakeB)) return { kind: 'allIn', title: 'Alles oder nichts', reason: 'Beide brauchen den Sieg für die Playoffs' };
  for (const [team, stake, other, otherStake] of [[first, stakeA, second, stakeB], [second, stakeB, first, stakeA]] as const) {
    if (byeChance(stake) && alive(otherStake)) {
      return { kind: 'byeVsPlayoffs', title: 'Freilos gegen Playoffs', reason: `${team.ownerName} spielt ums Freilos, ${other.ownerName} um die Playoffs` };
    }
  }
  for (const [team, stake] of [[first, stakeA], [second, stakeB]] as const) {
    if (stake.playoffs === 'needsHelp') return { kind: 'allIn', title: 'Alles oder nichts', reason: `${team.ownerName} braucht einen Sieg und Schützenhilfe` };
  }
  for (const [team, stake] of [[first, stakeA], [second, stakeB]] as const) {
    if (stake.bye === 'winForBye') return { kind: 'bye', title: 'Kampf ums Freilos', reason: `Mit einem Sieg holt ${team.ownerName} das Freilos` };
  }
  return null;
}

function chooseMood(
  model: ShowModel,
  matchup: ShowMatchup,
  sides: [ShowSide, ShowSide],
  seeds: [number | null, number | null],
  duels: DuelGame[],
  currentSeason: string | null,
  stakes: [TeamStakes, TeamStakes] | null,
): OpponentMood {
  const [seedA, seedB] = seeds;
  const [first, second] = sides;
  const atStake = stakes ? stakesMood(model, sides, seeds, stakes) : null;
  if (atStake) return atStake;
  if (seedA != null && seedB != null) {
    const [better, worse] = seedA < seedB ? [seedA, seedB] : [seedB, seedA];
    if (worse <= 2) return { kind: 'top', title: 'Spitzenspiel', reason: `Platz ${better} gegen Platz ${worse}` };
  }
  const cellar = cellarMood(model, seeds);
  if (cellar) return cellar;
  const winA = first.winProbability;
  // Entschiedene Matchups (z.B. Donnerstagsspiel schon durch) haben 0/100 % - das ist kein Favoritenduell.
  if (!matchup.finished && winA != null && Math.abs(winA - 0.5) >= GIANT_EDGE) {
    const favourite = winA > 0.5 ? first : second;
    return { kind: 'giant', title: 'David gegen Goliath', reason: `${favourite.ownerName} ist mit ${formatPercent(Math.max(winA, 1 - winA))} Siegchance klarer Favorit` };
  }
  if (!stakes && seedA != null && seedB != null && [seedA, seedB].every((seed) => Math.abs(seed - model.playoffTeams - 0.5) <= 2)) {
    return { kind: 'bubble', title: 'Kampf um die Playoffs', reason: `Platz ${seedA} gegen Platz ${seedB} · beide kämpfen um die Playoffs` };
  }
  const [winsA, winsB] = wins(duels);
  if (duels.length >= RIVALS_MIN_DUELS && Math.abs(winsA - winsB) <= 1) {
    return { kind: 'rivals', title: 'Erzrivalen', reason: `${duels.length} Duelle seit ${duels[0].season} · Bilanz ${winsA}–${winsB}` };
  }
  const last = duels[duels.length - 1];
  if (last && last.season === currentSeason) {
    const score = `${formatProjection(last.points[0])} : ${formatProjection(last.points[1])}`;
    const margin = Math.abs(last.points[0] - last.points[1]);
    if (margin === 0) return { kind: 'openScore', title: 'Offene Rechnung', reason: `Hinspiel Week ${last.week}: ${score} – kein Sieger` };
    const [winner, loser] = last.points[0] > last.points[1] ? [first, second] : [second, first];
    if (margin <= REVENGE_MAX_MARGIN) return { kind: 'revenge', title: 'Revanche', reason: `Week ${last.week}: ${loser.ownerName} verlor mit ${formatProjection(margin)} Punkten` };
    return { kind: 'rematch', title: 'Rückspiel', reason: `Hinspiel Week ${last.week}: ${winner.ownerName} gewann ${score}` };
  }
  if (duels.length === 0) return { kind: 'first', title: 'Premiere', reason: 'Das erste Duell der beiden in der Liga' };
  return { kind: 'duel', title: 'Das Duell', reason: `Bilanz ${winsA}–${winsB} aus ${duels.length} Duellen` };
}

function tapeRows(
  model: ShowModel,
  matchup: ShowMatchup,
  sides: [ShowSide, ShowSide],
  seeds: [number | null, number | null],
  duels: DuelGame[],
  currentSeason: string | null,
  streaks: Map<number, TeamStreak>,
  stakes: [TeamStakes, TeamStakes] | null,
): TapeRow[] {
  const [first, second] = sides;
  const rows: TapeRow[] = [];
  // Direktvergleich nur so ausführlich, wie es Duelle gibt: ein Spiel ist ein Ergebnis, keine Bilanz und kein Schnitt.
  const last = duels[duels.length - 1];
  if (duels.length >= 2) {
    const [winsA, winsB] = wins(duels);
    rows.push({ label: 'Bilanz', sub: `${duels.length} Duelle seit ${duels[0].season}`, values: [String(winsA), String(winsB)], lead: lead(winsA, winsB) });
  }
  if (duels.length >= AVERAGE_MIN_DUELS) {
    const avgA = average(duels.map((duel) => duel.points[0]));
    const avgB = average(duels.map((duel) => duel.points[1]));
    rows.push({ label: 'Ø Punkte im Duell', sub: null, values: [formatProjection(avgA), formatProjection(avgB)], lead: lead(avgA, avgB) });
  }
  if (last) {
    rows.push({
      label: duels.length === 1 && last.season === currentSeason ? 'Hinspiel' : 'Letztes Duell',
      sub: `Week ${last.week} · ${last.season}`,
      values: [formatProjection(last.points[0]), formatProjection(last.points[1])],
      lead: lead(last.points[0], last.points[1]),
    });
  }
  const [seedA, seedB] = seeds;
  rows.push({
    label: 'Saison',
    sub: seedA != null && seedB != null ? `Platz ${seedA} · Platz ${seedB}` : null,
    values: [record(first), record(second)],
    lead: seedA != null && seedB != null ? lead(seedB, seedA) : null,
  });
  const perWeek = (rosterId: number) => {
    const row = model.baseStandings.find((entry) => entry.rosterId === rosterId);
    const games = row ? row.wins + row.losses + row.ties : 0;
    return row && games > 0 ? row.pointsFor / games : null;
  };
  const perWeekA = perWeek(first.rosterId);
  const perWeekB = perWeek(second.rosterId);
  if (stakes) {
    // Schon sicher drin und Freilos noch offen/sicher: das Freilos ist die interessantere Lage.
    const label = (stake: TeamStakes) => (stake.playoffs === 'clinched' && BYE_LABEL[stake.bye]) || PLAYOFF_LABEL[stake.playoffs];
    rows.push({ label: 'Playoffs', sub: null, values: [label(stakes[0]), label(stakes[1])], lead: null, text: true });
  }
  if (perWeekA != null && perWeekB != null) {
    rows.push({ label: 'Ø pro Woche', sub: null, values: [formatProjection(perWeekA), formatProjection(perWeekB)], lead: lead(perWeekA, perWeekB) });
  }
  const streakA = streaks.get(first.rosterId);
  const streakB = streaks.get(second.rosterId);
  if (streakA && streakB) {
    // Form wie im Fußball (Owner 2026-12-11): letzte fünf Spiele statt Serie; Vorteil = Siege minus Niederlagen.
    const letters = (streak: TeamStreak) => streak.recent.map((result) => ({ W: 'S', L: 'N', T: 'U' })[result]).join('-');
    const score = (streak: TeamStreak) => streak.recent.reduce((sum, result) => sum + (result === 'W' ? 1 : result === 'L' ? -1 : 0), 0);
    rows.push({
      label: 'Form',
      sub: `letzte ${FORM_GAMES}`,
      values: [letters(streakA), letters(streakB)],
      lead: lead(score(streakA), score(streakB)),
      form: [streakA.recent, streakB.recent],
    });
  }
  if (matchup.finished) {
    rows.push({ label: 'Ergebnis', sub: null, values: [formatProjection(first.points), formatProjection(second.points)], lead: lead(first.points, second.points) });
  } else if (first.winProbability != null) {
    rows.push({ label: 'Siegchance', sub: null, values: [formatPercent(first.winProbability), formatPercent(1 - first.winProbability)], lead: lead(first.winProbability, 1 - first.winProbability) });
  }
  for (const label of DROP_ORDER) {
    if (rows.length <= MAX_TAPE_ROWS) break;
    const index = rows.findIndex((row) => row.label === label);
    if (index >= 0) rows.splice(index, 1);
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
  const draw = [...duels].reverse().find((duel) => duel.points[0] === duel.points[1]);
  if (draw) {
    const when = draw.season === history?.current.season ? `Das Hinspiel (Week ${draw.week})` : `Das Duell ${draw.season} (Week ${draw.week})`;
    add(first.rosterId, 94, 'Unentschieden', `${when} endete ${formatProjection(draw.points[0])} : ${formatProjection(draw.points[1])} – kein Sieger.`, 'Direktvergleich');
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
  const stakes = context.stakes ? ([context.stakes.get(first.rosterId), context.stakes.get(second.rosterId)] as const) : null;
  const sideStakes: [TeamStakes, TeamStakes] | null = stakes && stakes[0] && stakes[1] ? [stakes[0], stakes[1]] : null;
  const mood = chooseMood(model, matchup, sides, seeds, duels, history?.current.season ?? null, sideStakes);
  const winA = first.winProbability;
  return {
    matchupId: matchup.matchupId,
    mood,
    effect: EFFECT[mood.kind],
    favourite: matchup.finished || winA == null || winA === 0.5 ? null : winA > 0.5 ? 0 : 1,
    seeds,
    lantern: mood.kind === 'cellar' && seeds.includes(model.standings.length),
    rows: tapeRows(model, matchup, sides, seeds, duels, history?.current.season ?? null, context.streaks, sideStakes),
    facts: pickFacts(sides, factCandidates(model, sides, duels, context, history)),
  };
}

/** Opponent-View-Daten je Matchup (ohne Spielfrei), in der Reihenfolge des Intros. */
export function buildOpponentCards(model: ShowModel, history: LeagueHistory | null): OpponentCard[] {
  const context = seasonContext(model, history);
  return model.matchups.map((matchup) => buildCard(model, matchup, history, context)).filter((card): card is OpponentCard => card != null);
}
