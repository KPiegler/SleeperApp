import type { BaseStanding } from '../../events/standings';
import type { Scenario, ScenarioCondition, TeamScenarios } from './playoffStakes';

/** Teams, die einer Seite eines Matchups die Daumen drücken (ihr Weg braucht die Niederlage der anderen Seite). */
export interface RootingSides {
  first: number[];
  second: number[];
}

const openGoals = (team: TeamScenarios) =>
  [
    team.playoffs.stake === 'winAndIn' || team.playoffs.stake === 'needsHelp' ? team.playoffs.scenarios : [],
    team.bye.stake === 'winForBye' || team.bye.stake === 'possible' ? team.bye.scenarios : [],
  ].flat();

const needsLossOf = (scenarios: Scenario[], rosterId: number) =>
  scenarios.some((scenario) => scenario.conditions.some((condition) => condition.kind === 'loss' && condition.rosterId === rosterId));

/**
 * Wer hofft auf welches Ergebnis: ein Team drückt Seite A die Daumen, wenn einer seiner offenen Wege (Playoffs oder
 * Freilos) die Niederlage von Seite B braucht und keiner die von A. Abgeleitet aus denselben Wegen wie im Intro.
 */
export function rootingInterests(scenarios: ReadonlyMap<number, TeamScenarios>, pairing: [number, number]): RootingSides {
  const sides: RootingSides = { first: [], second: [] };
  for (const [rosterId, team] of scenarios) {
    if (pairing.includes(rosterId)) continue;
    const paths = openGoals(team);
    const againstFirst = needsLossOf(paths, pairing[0]);
    const againstSecond = needsLossOf(paths, pairing[1]);
    if (againstSecond && !againstFirst) sides.first.push(rosterId);
    if (againstFirst && !againstSecond) sides.second.push(rosterId);
  }
  return sides;
}

/** erfüllt/vorbei = Matchups beendet; auf Kurs/wackelt = gilt bzw. gilt nicht beim aktuellen Stand. */
export type LiveConditionState = 'met' | 'failed' | 'onCourse' | 'shaky';

export interface LiveWeek {
  /** Wochenpunkte je Team (live). */
  points: ReadonlyMap<number, number>;
  /** Teams mit beendetem Matchup. */
  finished: ReadonlySet<number>;
  /** Gegner je Team in dieser Woche. */
  opponent: ReadonlyMap<number, number>;
  /** Gesamtpunkte vor der Woche. */
  pointsBefore: ReadonlyMap<number, number>;
}

export function liveWeekFrom(base: BaseStanding[], pairings: Array<[number, number]>, points: ReadonlyMap<number, number>, finished: ReadonlySet<number>): LiveWeek {
  const opponent = new Map<number, number>();
  for (const [first, second] of pairings) {
    opponent.set(first, second);
    opponent.set(second, first);
  }
  return { points, finished, opponent, pointsBefore: new Map(base.map((row) => [row.rosterId, row.pointsFor])) };
}

const pts = (week: LiveWeek, rosterId: number) => week.points.get(rosterId) ?? 0;

function state(holds: boolean, decided: boolean): LiveConditionState {
  if (decided) return holds ? 'met' : 'failed';
  return holds ? 'onCourse' : 'shaky';
}

/** Live-Zustand einer Bedingung des Teams `owner`. */
export function conditionState(condition: ScenarioCondition, owner: number, week: LiveWeek): LiveConditionState {
  switch (condition.kind) {
    case 'result': {
      const opponent = week.opponent.get(owner);
      const margin = opponent == null ? 0 : pts(week, owner) - pts(week, opponent);
      const holds = condition.won
        ? margin > (condition.winByMoreThan ?? 0)
        : margin < 0 && (condition.loseByLessThan == null || -margin < condition.loseByLessThan);
      return state(holds, week.finished.has(owner));
    }
    case 'loss': {
      const opponent = week.opponent.get(condition.rosterId);
      const holds = opponent != null && pts(week, condition.rosterId) < pts(week, opponent);
      return state(holds, week.finished.has(condition.rosterId));
    }
    case 'aheadInPoints': {
      const total = (rosterId: number) => (week.pointsBefore.get(rosterId) ?? 0) + pts(week, rosterId);
      return state(total(owner) > total(condition.rosterId), week.finished.has(owner) && week.finished.has(condition.rosterId));
    }
  }
}

/** Zustand eines Weges: vorbei, sobald eine Bedingung vorbei ist; erfüllt, wenn alle erfüllt sind. */
export function pathState(scenario: Scenario, owner: number, week: LiveWeek): LiveConditionState {
  const states = scenario.conditions.map((condition) => conditionState(condition, owner, week));
  if (states.includes('failed')) return 'failed';
  if (states.every((entry) => entry === 'met')) return 'met';
  return states.every((entry) => entry === 'met' || entry === 'onCourse') ? 'onCourse' : 'shaky';
}
