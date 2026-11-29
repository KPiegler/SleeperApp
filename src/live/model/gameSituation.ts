import type { EspnScoreboardEvent } from '../../api/espn';
import { espnTeamToSleeperTeam } from '../../lib/nflTeamAliases';
import type { ShowGameSituation } from '../show/model';

const FIELD_LENGTH = 100;
const GOAL_TO_GO_MAX_YARDS = 10;
const BREAK_STATUS_NAMES = new Set(['STATUS_END_PERIOD', 'STATUS_DELAYED', 'STATUS_RAIN_DELAY']);
/** Letzter Play-Typ, nach dem bis zum nächsten Snap Pause ist (ESPN play type text). */
const BREAK_PLAY_TYPE = /timeout|end period|two-minute warning|injury|review/i;
const HALFTIME_PLAY_TYPE = /end of half/i;
const DOWN_TEXT = /^(1st|2nd|3rd|4th)\s*&\s*(Goal|\d+)/i;

export function parseClock(displayClock: string | undefined): number | null {
  const match = displayClock?.match(/^(\d+):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function validDown(down: number | undefined): number | null {
  return down !== undefined && down >= 1 && down <= 4 ? down : null;
}

/**
 * Spielsituation eines NFL-Spiels aus dem ESPN-Scoreboard (live) bzw. der Simulation: Phase
 * (Snap kommt / Pause / Halbzeit), Uhr, Ballbesitz, Feldposition, Down & Distance.
 */
export function parseGameSituation(event: EspnScoreboardEvent): ShowGameSituation {
  const competition = event.competitions?.[0];
  const competitors = competition?.competitors ?? [];
  const situation = competition?.situation;
  const state = event.status.type.state;
  const period = event.status.period ?? null;
  const clockSeconds = event.status.clock ?? parseClock(event.status.displayClock);
  const empty: ShowGameSituation = {
    phase: state === 'pre' ? 'pre' : 'post',
    period,
    clockSeconds,
    possession: null,
    yardsToEndzone: null,
    down: null,
    distance: null,
    goalToGo: false,
    offenseScoreDiff: null,
  };
  if (state !== 'in') return empty;

  const text = situation?.downDistanceText ?? '';
  const textMatch = text.match(DOWN_TEXT);
  const noSnapPending = situation?.down === -1;
  const down = noSnapPending ? null : (validDown(situation?.down) ?? (textMatch ? ['1st', '2nd', '3rd', '4th'].indexOf(textMatch[1].toLowerCase()) + 1 : null));
  const goalToGo = !noSnapPending && /&\s*Goal/i.test(text);

  const possessor = situation?.possession ? competitors.find((competitor) => competitor.id === situation.possession) : undefined;
  const yardsToEndzone = (() => {
    if (noSnapPending || down === null) return null;
    if (situation?.yardsToEndzone !== undefined) return situation.yardsToEndzone;
    if (situation?.yardLine === undefined || !possessor) return null;
    return possessor.homeAway === 'home' ? FIELD_LENGTH - situation.yardLine : situation.yardLine;
  })();
  const distance = (() => {
    if (down === null) return null;
    if (goalToGo) return yardsToEndzone ?? situation?.distance ?? null;
    if (situation?.distance !== undefined && situation.distance > 0) return situation.distance;
    return textMatch && /^\d+$/.test(textMatch[2]) ? Number(textMatch[2]) : null;
  })();

  const opponent = possessor ? competitors.find((competitor) => competitor !== possessor) : undefined;
  const offenseScoreDiff = possessor && opponent ? Number(possessor.score ?? 0) - Number(opponent.score ?? 0) : null;

  const lastPlayType = situation?.lastPlay?.type?.text ?? '';
  const statusName = event.status.type.name ?? '';
  const phase: ShowGameSituation['phase'] =
    statusName === 'STATUS_HALFTIME' || HALFTIME_PLAY_TYPE.test(lastPlayType)
      ? 'halftime'
      : BREAK_STATUS_NAMES.has(statusName) || BREAK_PLAY_TYPE.test(lastPlayType) || down === null
        ? 'break'
        : 'play';

  return {
    phase,
    period,
    clockSeconds,
    possession: possessor ? espnTeamToSleeperTeam(possessor.team.abbreviation) : null,
    yardsToEndzone,
    down,
    distance,
    goalToGo: goalToGo || (yardsToEndzone !== null && distance !== null && yardsToEndzone <= GOAL_TO_GO_MAX_YARDS && distance >= yardsToEndzone),
    offenseScoreDiff,
  };
}
