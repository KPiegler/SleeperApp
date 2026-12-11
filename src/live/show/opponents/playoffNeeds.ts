import { conditionState, type LiveConditionState } from '../../playoffs/playoffLive';
import type { ScenarioCondition, TeamScenarios } from '../../playoffs/playoffStakes';
import type { ShowGame } from '../model';
import type { PlayoffOutlook } from './playoffOutlook';

export interface NeedCondition {
  condition: ScenarioCondition;
  state: LiveConditionState;
}

export interface NeedTeam {
  rosterId: number;
  goal: 'Playoffs' | 'Freilos';
  /** Wege mit den Bedingungen, die noch offen sind (beendete Matchups sind schon eingerechnet). */
  paths: NeedCondition[][];
  more: number;
}

export interface PlayoffNeeds {
  teams: NeedTeam[];
  /** Playoffs sicher (inkl. Freilos-Kandidaten, deren Freilos-Frage gleich mit drin steht). */
  sure: number[];
  out: number[];
}

const MAX_PATHS = 2;
const openPlayoffs = (team: TeamScenarios) => team.playoffs.stake === 'winAndIn' || team.playoffs.stake === 'needsHelp';
const openBye = (team: TeamScenarios) => team.playoffs.stake === 'clinched' && (team.bye.stake === 'winForBye' || team.bye.stake === 'possible');

/**
 * „Was jetzt noch passieren muss“ (sketch-v23 P6): je Team mit offener Frage die restlichen Wege, jede Bedingung
 * mit Live-Zustand; sortiert nach Tabellenstand vor dem Spieltag (Reihenfolge der Ausgangslage).
 */
export function buildPlayoffNeeds(outlook: PlayoffOutlook, order: number[]): PlayoffNeeds {
  const teams: NeedTeam[] = [];
  const sure: number[] = [];
  const out: number[] = [];
  for (const rosterId of order) {
    const team = outlook.scenarios.get(rosterId);
    if (!team) continue;
    const goal = openPlayoffs(team) ? 'Playoffs' : openBye(team) ? 'Freilos' : null;
    if (!goal) {
      (team.playoffs.stake === 'eliminated' ? out : sure).push(rosterId);
      continue;
    }
    const scenarios = goal === 'Playoffs' ? team.playoffs.scenarios : team.bye.scenarios;
    teams.push({
      rosterId,
      goal,
      paths: scenarios
        .slice(0, MAX_PATHS)
        .map((scenario) => scenario.conditions.map((condition) => ({ condition, state: conditionState(condition, rosterId, outlook.week) }))),
      more: Math.max(0, scenarios.length - MAX_PATHS),
    });
  }
  return { teams, sure, out };
}

const usWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' });

/**
 * Pause vor Monday Night: kein Spiel läuft, eines ist vorbei, und das nächste ist das Montagsspiel (US-Wochentag;
 * in Wien liegen SNF/MNF auf Montag/Dienstag früh). Nicht nach Thursday Night, nicht Sonntagfrüh (Review 2026-12-10).
 */
export function isBreakBeforeMondayNight(games: ShowGame[], now: number): boolean {
  if (games.some((game) => game.state === 'in') || !games.some((game) => game.state === 'post')) return false;
  const upcoming = games.filter((game) => game.state === 'pre' && game.kickoff != null && game.kickoff > now).map((game) => game.kickoff!);
  if (upcoming.length === 0) return false;
  return usWeekday.format(Math.min(...upcoming)) === 'Mon';
}
