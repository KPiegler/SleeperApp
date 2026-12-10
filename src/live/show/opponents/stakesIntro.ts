import type { BaseStanding } from '../../events/standings';
import { computeFinalWeekScenarios, type Scenario, type TeamScenarios } from '../../playoffs/playoffStakes';

/** Farbe des Status-Worts: sicher grün, Sieg-reicht hell, offen gelb, raus grau (sketch-v23). */
export type StakeTone = 'safe' | 'win' | 'help' | 'out';

export interface StakesTableRow {
  rosterId: number;
  seed: number;
  record: string;
  tone: StakeTone;
  label: string;
}

export interface StakesRaceTeam {
  rosterId: number;
  /** Höchstens zwei Wege, kürzeste zuerst (Owner 2026-12-10: nicht überladen). */
  paths: Scenario[];
  /** Weitere Wege, die nicht gezeigt werden. */
  more: number;
}

export interface StakesRace {
  title: string;
  goal: 'Freilos' | 'Playoffs';
  teams: StakesRaceTeam[];
}

export interface StakesIntro {
  table: StakesTableRow[];
  races: StakesRace[];
  /** Direktes Duell, in dem der Sieger drin ist (beide „Sieg = drin“). */
  decider: [number, number] | null;
  byeSpots: number;
  playoffSpots: number;
}

const MAX_PATHS = 2;

function label(team: TeamScenarios): { tone: StakeTone; label: string } {
  const { playoffs, bye } = team;
  if (playoffs.stake === 'eliminated') return { tone: 'out', label: 'Raus' };
  if (playoffs.stake === 'clinched') {
    if (bye.stake === 'clinched') return { tone: 'safe', label: 'Freilos sicher' };
    if (bye.stake === 'winForBye') return { tone: 'win', label: 'Sieg = Freilos' };
    if (bye.stake === 'possible') return { tone: 'help', label: 'Freilos möglich' };
    return { tone: 'safe', label: 'Sicher drin' };
  }
  return playoffs.stake === 'winAndIn' ? { tone: 'win', label: 'Sieg = drin' } : { tone: 'help', label: 'Braucht Hilfe' };
}

const record = (row: BaseStanding) => `${row.wins}–${row.losses}${row.ties > 0 ? `–${row.ties}` : ''}`;

const raceTeam = (rosterId: number, scenarios: Scenario[]): StakesRaceTeam => ({
  rosterId,
  paths: scenarios.slice(0, MAX_PATHS),
  more: Math.max(0, scenarios.length - MAX_PATHS),
});

/**
 * Intro-Szene „Was auf dem Spiel steht“ (sketch-v23): Tabelle vor dem Spieltag mit Status je Team, dann je
 * offenem Rennen die Wege. Rennen ohne Teams entfallen, damit kein leerer Schritt kommt.
 */
export function buildStakesIntro(base: BaseStanding[], pairings: Array<[number, number]>, playoffTeams: number, byeSpots: number): StakesIntro {
  const scenarios = computeFinalWeekScenarios(base, pairings, playoffTeams);
  const ordered = [...base].sort((first, second) => second.wins + second.ties / 2 - (first.wins + first.ties / 2) || second.pointsFor - first.pointsFor);
  const table = ordered.map((row, index) => ({ rosterId: row.rosterId, seed: index + 1, record: record(row), ...label(scenarios.get(row.rosterId)!) }));

  const inRace = (pick: (team: TeamScenarios) => Scenario[] | null) =>
    ordered.flatMap((row) => {
      const paths = pick(scenarios.get(row.rosterId)!);
      return paths ? [raceTeam(row.rosterId, paths)] : [];
    });
  const races: StakesRace[] = [
    {
      title: 'Kampf ums Freilos',
      goal: 'Freilos' as const,
      teams: inRace((team) => (team.playoffs.stake === 'clinched' && (team.bye.stake === 'winForBye' || team.bye.stake === 'possible') ? team.bye.scenarios : null)),
    },
    { title: 'Kampf um die Playoffs', goal: 'Playoffs' as const, teams: inRace((team) => (team.playoffs.stake === 'winAndIn' ? team.playoffs.scenarios : null)) },
    { title: 'Nur mit Hilfe', goal: 'Playoffs' as const, teams: inRace((team) => (team.playoffs.stake === 'needsHelp' ? team.playoffs.scenarios : null)) },
  ].filter((race) => race.teams.length > 0);

  const decider = pairings.find((pair) => pair.every((rosterId) => scenarios.get(rosterId)?.playoffs.stake === 'winAndIn')) ?? null;
  return { table, races, decider, byeSpots, playoffSpots: playoffTeams };
}
