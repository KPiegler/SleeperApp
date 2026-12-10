import type { BaseStanding } from '../events/standings';

/** Was das letzte Hauptrunden-Spiel für die Playoffs bedeutet. */
export type PlayoffStake = 'clinched' | 'winAndIn' | 'needsHelp' | 'eliminated';
/** Dasselbe für die Freilose (Top-Seeds überspringen Runde 1). */
export type ByeStake = 'clinched' | 'winForBye' | 'possible' | 'none';

export interface TeamStakes {
  playoffs: PlayoffStake;
  bye: ByeStake;
}

/** Eine Bedingung eines Szenarios; alle Bedingungen eines Szenarios müssen gleichzeitig eintreten. */
export type ScenarioCondition =
  /** Eigenes Spiel: Sieg/Niederlage, optional mit Punkte-Differenz gegen den Gegner (Tiebreak im direkten Duell). */
  | { kind: 'result'; won: boolean; winByMoreThan?: number; loseByLessThan?: number }
  /** Ein anderes Team verliert sein Spiel. */
  | { kind: 'loss'; rosterId: number }
  /** Nach der Woche mehr Gesamtpunkte als `rosterId`; `lead` = Vorsprung davor (negativ = Rückstand). */
  | { kind: 'aheadInPoints'; rosterId: number; lead: number };

export interface Scenario {
  conditions: ScenarioCondition[];
}

export interface StakeScenarios<Stake> {
  stake: Stake;
  /** Jedes Szenario allein reicht („eine davon"); leer bei sicher/raus. */
  scenarios: Scenario[];
}

export interface TeamScenarios {
  playoffs: StakeScenarios<PlayoffStake>;
  bye: StakeScenarios<ByeStake>;
}

/** Paarungen der Woche (Spielfrei ausgelassen) aus Matchups mit zwei Seiten. */
export function pairingsOf(matchups: ReadonlyArray<{ sides: readonly [{ rosterId: number }, { rosterId: number } | null] }>): Array<[number, number]> {
  return matchups.flatMap((matchup): Array<[number, number]> => (matchup.sides[1] ? [[matchup.sides[0].rosterId, matchup.sides[1].rosterId]] : []));
}

/** Freilose im Bracket: Auffüllen bis zur nächsten Zweierpotenz (6 Teams → 2). */
export function playoffByeCount(playoffTeams: number): number {
  if (playoffTeams < 2) return 0;
  return 2 ** Math.ceil(Math.log2(playoffTeams)) - playoffTeams;
}

/** Mehr Punkte-Bedingungen pro Szenario liest niemand; begrenzt zugleich die Suche. */
const MAX_POINTS_CONDITIONS = 3;
/**
 * Die Wege-Suche wächst mit 3^n Teil-Ausgängen × Punkte-Kombinationen × 2^n Ausgängen (Review 2026-12-10:
 * 5 Paarungen 71 ms, 6 ≈ 0,5 s, 7 ≈ 100 s im schlimmsten Fall). Ab 7 Paarungen nur die Einstufung, bei 6
 * höchstens zwei Punkte-Bedingungen je Weg.
 */
const MAX_PATH_PAIRINGS = 6;
const pointsConditionLimit = (pairings: number) => (pairings >= MAX_PATH_PAIRINGS ? 2 : MAX_POINTS_CONDITIONS);

const recordScore = (row: BaseStanding) => row.wins + row.ties / 2;

/**
 * Was ein Team in einem Sieg/Niederlage-Ausgang braucht: 'in', 'out' oder Alternativen von Teams, vor denen
 * es in Gesamtpunkten landen muss (Tiebreak bei gleicher Bilanz, wie Sleeper: Punkte).
 */
type Requirement = 'in' | 'out' | number[][];

interface League {
  pairings: Array<[number, number]>;
  baseScore: Map<number, number>;
  /** Gesamtpunkte: vor der Woche, bei beendeten Matchups inklusive Wochenpunkten. */
  pointsFor: Map<number, number>;
  rosterIds: number[];
  /** Teams, deren Matchup beendet ist: Ergebnis und Gesamtpunkte stehen fest. */
  final: Set<number>;
  /** Ausgänge, die zu den beendeten Matchups passen. */
  masks: number[];
}

/** Gewinner je Paarung im Ausgang `mask`: Bit gesetzt = zweites Team gewinnt. */
const winnerOf = (pairing: [number, number], index: number, mask: number) => (mask & (1 << index) ? pairing[1] : pairing[0]);

function opponentOf(league: League, rosterId: number): { index: number; opponent: number } | null {
  const index = league.pairings.findIndex((pair) => pair.includes(rosterId));
  if (index < 0) return null;
  const [first, second] = league.pairings[index];
  return { index, opponent: first === rosterId ? second : first };
}

function kSubsets(items: number[], size: number): number[][] {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const [head, ...rest] = items;
  return [...kSubsets(rest, size - 1).map((subset) => [head, ...subset]), ...kSubsets(rest, size)];
}

const leadBetween = (league: League, rosterId: number, other: number) => (league.pointsFor.get(rosterId) ?? 0) - (league.pointsFor.get(other) ?? 0);

/**
 * Beide Matchups beendet: der Punkte-Vergleich steht fest (true = vorne, false = hinten). Exakt gleiche
 * Gesamtpunkte bleiben offen: welchen weiteren Tiebreak die Liga dann nutzt, ist unbekannt.
 */
function decidedAhead(league: League, rosterId: number, other: number): boolean | null {
  if (!league.final.has(rosterId) || !league.final.has(other)) return null;
  const lead = leadBetween(league, rosterId, other);
  return lead === 0 ? null : lead > 0;
}

/**
 * Anforderung für `rosterId` im Ausgang `mask` bei `spots` Plätzen. Ein Gleichstand gegen den eigenen Gegner ist
 * durch das Duell entschieden, wenn der Sieger schon vorne lag (sein Vorsprung wächst); alle anderen Gleichstände
 * hängen von den Punkten dieser Woche ab und bleiben offen.
 */
function requirement(league: League, rosterId: number, mask: number, spots: number): Requirement {
  const scores = new Map(league.baseScore);
  league.pairings.forEach((pair, index) => {
    const winner = winnerOf(pair, index, mask);
    scores.set(winner, (scores.get(winner) ?? 0) + 1);
  });
  const own = scores.get(rosterId) ?? 0;
  const duel = opponentOf(league, rosterId);
  const won = duel ? winnerOf(league.pairings[duel.index], duel.index, mask) === rosterId : false;

  let behind = 0;
  const open: number[] = [];
  for (const other of league.rosterIds) {
    if (other === rosterId) continue;
    const otherScore = scores.get(other) ?? 0;
    if (otherScore > own) behind += 1;
    else if (otherScore === own) {
      const lead = leadBetween(league, rosterId, other);
      const decided = decidedAhead(league, rosterId, other);
      if (decided === false) behind += 1;
      else if (decided === true) continue;
      else if (duel?.opponent !== other || (won && lead < 0) || (!won && lead > 0)) open.push(other);
      else if (!won) behind += 1;
    }
  }
  const allowedLosses = spots - 1 - behind;
  if (allowedLosses < 0) return 'out';
  const mustBeat = open.length - allowedLosses;
  return mustBeat <= 0 ? 'in' : kSubsets(open, mustBeat);
}

/** Ausgänge, in denen `aheadOf` überhaupt eintreten kann: vor dem eigenen Gegner nach Niederlage ohne Vorsprung nie. */
function possibleWith(league: League, rosterId: number, mask: number, aheadOf: number[]): boolean {
  if (aheadOf.some((other) => decidedAhead(league, rosterId, other) === false)) return false;
  const duel = opponentOf(league, rosterId);
  if (!duel || !aheadOf.includes(duel.opponent)) return true;
  const won = winnerOf(league.pairings[duel.index], duel.index, mask) === rosterId;
  return won || leadBetween(league, rosterId, duel.opponent) > 0;
}

const satisfied = (needed: Requirement, aheadOf: number[]) =>
  needed === 'in' || (needed !== 'out' && needed.some((alternative) => alternative.every((team) => aheadOf.includes(team))));

/** Teil-Ausgang: je Paarung null (offen), 0 (erstes Team gewinnt) oder 1 (zweites gewinnt). */
type PartialOutcome = Array<0 | 1 | null>;

const matches = (partial: PartialOutcome, mask: number) => partial.every((fixed, index) => fixed === null || ((mask >> index) & 1) === fixed);

interface Term {
  partial: PartialOutcome;
  aheadOf: number[];
}

/** `general` deckt mindestens alles ab, was `specific` abdeckt (weniger festgelegt, weniger Punkte-Bedingungen). */
const generalizes = (general: Term, specific: Term) =>
  general.partial.every((fixed, index) => fixed === null || fixed === specific.partial[index]) &&
  general.aheadOf.every((team) => specific.aheadOf.includes(team));

/** Ergebnisse sind leichter zu lesen als Punkte-Bedingungen: erst nach Punkte-Bedingungen, dann nach Länge. */
const byReadability = (first: Term, second: Term) =>
  first.aheadOf.length - second.aheadOf.length ||
  first.partial.filter((fixed) => fixed !== null).length - second.partial.filter((fixed) => fixed !== null).length;

function allPartials(count: number): PartialOutcome[] {
  if (count === 0) return [[]];
  return allPartials(count - 1).flatMap((rest): PartialOutcome[] => [[null, ...rest], [0, ...rest], [1, ...rest]]);
}

/**
 * Szenarien als „eine davon reicht"-Liste wie in der Sleeper-App: alle Primterme (festgelegte Ergebnisse +
 * Punkte-Bedingungen), die in jedem verbleibenden Ausgang reichen, kürzeste zuerst, ohne bereits abgedeckte.
 */
function scenariosFor(league: League, rosterId: number, needed: Requirement[]): Term[] {
  const masks = league.masks;
  const candidates = [...new Set(needed.flatMap((entry) => (Array.isArray(entry) ? entry.flat() : [])))].sort((a, b) => a - b);
  const aheadSets = Array.from({ length: Math.min(candidates.length, pointsConditionLimit(league.pairings.length)) + 1 }, (_, size) => kSubsets(candidates, size)).flat();
  const reachable = (term: Term) => masks.filter((mask) => matches(term.partial, mask) && possibleWith(league, rosterId, mask, term.aheadOf));

  const valid: Term[] = [];
  const finishedGame = (index: number) => league.pairings[index].some((rosterId) => league.final.has(rosterId));
  const partials = allPartials(league.pairings.length).filter((partial) => partial.every((fixed, index) => fixed === null || !finishedGame(index)));
  for (const partial of partials) {
    for (const aheadOf of aheadSets) {
      const term = { partial, aheadOf };
      const relevant = reachable(term);
      if (relevant.length > 0 && relevant.every((mask) => satisfied(needed[mask], aheadOf))) valid.push(term);
    }
  }
  const prime = valid.filter((term) => !valid.some((other) => other !== term && generalizes(other, term)));
  prime.sort(byReadability);

  const chosen: Term[] = [];
  for (const term of prime) {
    const covered = reachable(term).every((mask) =>
      chosen.some((picked) => matches(picked.partial, mask) && picked.aheadOf.every((team) => term.aheadOf.includes(team))),
    );
    if (!covered) chosen.push(term);
  }
  return chosen;
}

const fixedWinner = (pairing: [number, number], fixed: 0 | 1) => pairing[fixed];

const cents = (value: number) => Math.round(value * 100) / 100;

function describeTerm(league: League, rosterId: number, term: Term): Scenario {
  const conditions: ScenarioCondition[] = [];
  const duel = opponentOf(league, rosterId);
  let aheadOf = term.aheadOf;

  // Vor dem Gegner mit Rückstand landen geht nur mit Sieg: als „Sieg mit X+" anzeigen.
  const impliedWin = duel && term.partial[duel.index] === null && aheadOf.includes(duel.opponent) && leadBetween(league, rosterId, duel.opponent) <= 0;
  const ownFixed = duel ? (impliedWin ? (league.pairings[duel.index][0] === rosterId ? 0 : 1) : term.partial[duel.index]) : null;
  if (duel && ownFixed !== null) {
    const won = fixedWinner(league.pairings[duel.index], ownFixed) === rosterId;
    const result: ScenarioCondition = { kind: 'result', won };
    if (aheadOf.includes(duel.opponent)) {
      const lead = cents(leadBetween(league, rosterId, duel.opponent));
      if (won) result.winByMoreThan = -lead;
      else result.loseByLessThan = lead;
      aheadOf = aheadOf.filter((team) => team !== duel.opponent);
    }
    conditions.push(result);
  }
  term.partial.forEach((fixed, index) => {
    if (fixed === null || index === duel?.index) return;
    const pair = league.pairings[index];
    conditions.push({ kind: 'loss', rosterId: fixedWinner(pair, fixed) === pair[0] ? pair[1] : pair[0] });
  });
  for (const other of aheadOf) conditions.push({ kind: 'aheadInPoints', rosterId: other, lead: cents(leadBetween(league, rosterId, other)) });
  return { conditions };
}

interface Verdict {
  always: boolean;
  never: boolean;
  winSuffices: boolean;
}

function analyze<Stake>(league: League, rosterId: number, spots: number, label: (verdict: Verdict) => Stake, withPaths: boolean): StakeScenarios<Stake> {
  const needed: Requirement[] = [];
  for (const mask of league.masks) needed[mask] = requirement(league, rosterId, mask, spots);
  const entries = league.masks.map((mask) => needed[mask]);
  const duel = opponentOf(league, rosterId);
  const wonIn = (mask: number) => !duel || winnerOf(league.pairings[duel.index], duel.index, mask) === rosterId;
  const always = entries.every((entry) => entry === 'in');
  const verdict: Verdict = {
    always,
    never: entries.every((entry) => entry === 'out'),
    // Eigenes Matchup beendet: der Sieg ist kein Hebel mehr, nur noch „sicher" zählt.
    winSuffices: league.final.has(rosterId) ? always : league.masks.every((mask) => !wonIn(mask) || needed[mask] === 'in'),
  };
  const searchPaths = withPaths && league.pairings.length <= MAX_PATH_PAIRINGS;
  const scenarios = !searchPaths || verdict.always || verdict.never ? [] : scenariosFor(league, rosterId, needed).map((term) => describeTerm(league, rosterId, term));
  return { stake: label(verdict), scenarios };
}

const playoffLabel = ({ always, never, winSuffices }: Verdict): PlayoffStake =>
  always ? 'clinched' : never ? 'eliminated' : winSuffices ? 'winAndIn' : 'needsHelp';
const byeLabel = ({ always, never, winSuffices }: Verdict): ByeStake => (never ? 'none' : always ? 'clinched' : winSuffices ? 'winForBye' : 'possible');

/**
 * Lage jedes Teams am letzten Hauptrunden-Spieltag: alle Sieg/Niederlage-Ausgänge der offenen Paarungen
 * durchspielen (2^n), Tabelle nach Bilanz, bei Gleichstand Gesamtpunkte. Punkte gelten als entschieden im
 * direkten Duell (der vorne liegende Sieger baut aus) und zwischen Teams mit beendetem Matchup; sonst werden sie
 * zur Bedingung im Szenario. `finalPoints` = Wochenpunkte je Team aus beendeten Matchups (Ergebnis fix).
 */
export function computeFinalWeekScenarios(
  base: BaseStanding[],
  pairings: Array<[number, number]>,
  playoffTeams: number,
  finalPoints: ReadonlyMap<number, number> = new Map(),
  /** false = nur die Einstufung (schnell, für die Event-Erkennung je Poll). */
  withPaths = true,
): Map<number, TeamScenarios> {
  // Ein beendetes Matchup zählt nur mit klarem Sieger (Unentschieden kennt die Ausgangs-Maske nicht).
  const finishedPairings = pairings
    .map((pair, index) => ({ pair, index }))
    .filter(({ pair }) => pair.every((rosterId) => finalPoints.has(rosterId)) && finalPoints.get(pair[0]) !== finalPoints.get(pair[1]));
  const final = new Set(finishedPairings.flatMap(({ pair }) => pair));
  const masks = Array.from({ length: 2 ** pairings.length }, (_, mask) => mask).filter((mask) =>
    finishedPairings.every(({ pair, index }) => winnerOf(pair, index, mask) === ((finalPoints.get(pair[0]) ?? 0) > (finalPoints.get(pair[1]) ?? 0) ? pair[0] : pair[1])),
  );
  const league: League = {
    pairings,
    baseScore: new Map(base.map((row) => [row.rosterId, recordScore(row)])),
    pointsFor: new Map(base.map((row) => [row.rosterId, row.pointsFor + (final.has(row.rosterId) ? (finalPoints.get(row.rosterId) ?? 0) : 0)])),
    rosterIds: base.map((row) => row.rosterId),
    final,
    masks,
  };
  const byes = playoffByeCount(playoffTeams);
  const result = new Map<number, TeamScenarios>();
  for (const row of base) {
    result.set(row.rosterId, {
      playoffs: analyze(league, row.rosterId, playoffTeams, playoffLabel, withPaths),
      bye: byes > 0 ? analyze(league, row.rosterId, byes, byeLabel, withPaths) : { stake: 'none', scenarios: [] },
    });
  }
  return result;
}

/** Nur die Einstufung (Karten-Label); Details siehe computeFinalWeekScenarios. */
export function computeFinalWeekStakes(
  base: BaseStanding[],
  pairings: Array<[number, number]>,
  playoffTeams: number,
  finalPoints?: ReadonlyMap<number, number>,
): Map<number, TeamStakes> {
  return new Map(
    [...computeFinalWeekScenarios(base, pairings, playoffTeams, finalPoints, false)].map(([rosterId, team]) => [rosterId, { playoffs: team.playoffs.stake, bye: team.bye.stake }]),
  );
}
