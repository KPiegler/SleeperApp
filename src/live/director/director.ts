import type { DirectorCommand, DirectorState, DirectorView, ShowMode } from './types';

export interface DirectorConfig {
  minDwellMs: number;
  maxDwellMs: number;
  /** Nach so vielen Spotlight-Wechseln kommt die Konferenz-Ansicht. */
  conferenceEvery: number;
  conferenceMs: number;
  /** Mindestabstand zwischen zwei Zwischenschaltungen (Touchdown woanders). */
  cutInCooldownMs: number;
  pinMs: number;
}

/** Was die Regie über ein Matchup wissen muss. */
export interface DirectorMatchup {
  matchupId: number;
  /** 0 = Blowout, 1 = völlig offen. */
  closeness: number;
  livePlayers: number;
  /** Live, aber die eigene Einheit ist nicht auf dem Feld (kann gerade nicht punkten). */
  idlePlayers: number;
  /** Live-Spieler, deren Team in der Red Zone den Ball hat. */
  redZonePlayers: number;
  finished: boolean;
  /** Abstand in Punkten (für "Knapp · 2,20 Pkt."). */
  margin: number;
}

/** Ein Ereignis, das ein Matchup "heiß" macht (aus den Live-Events abgeleitet). */
export interface DirectorSignal {
  matchupId: number;
  /** Echtzeit-ms. */
  at: number;
  /** Gewicht, z.B. Touchdown 40, Führungswechsel 30. Ab 30 darf es zwischenschalten. */
  weight: number;
  /** Kurzer Text, z.B. "Touchdown Kelce". */
  label: string;
}

export interface DirectorInternal {
  mode: ShowMode;
  view: DirectorView;
  matchupId: number | null;
  viewSince: number;
  startedAt: number;
  lastTick: number;
  switchesSinceConference: number;
  lastCutIn: number | null;
  pinnedUntil: number | null;
  signals: DirectorSignal[];
  lastOnAir: Record<number, number>;
  airtime: Record<number, number>;
}

const SIGNAL_LIFETIME_MS = 4 * 60 * 1000;
const CUT_IN_WEIGHT = 30;
/** Ein anderes Matchup muss so viel heißer sein, damit nach der Mindestdauer gewechselt wird. */
const SWITCH_MARGIN = 2;
/** Wartebonus: +1 Hitze je 10 s ohne Sendezeit - so wird niemand vergessen. */
const WAITING_BONUS_PER_MS = 1 / 10_000;
/** Wer mehr als seinen fairen Anteil Sendezeit hatte, bekommt weniger Hitze. */
const OVERAIR_FACTOR = 0.8;
const BUSY_WINDOW_MS = 60_000;
const BUSY_MATCHUPS = 3;
const CLOSE_GAME = 0.75;
const ON_FIELD_HEAT = 3;
const IDLE_HEAT = 1;
const RED_ZONE_HEAT = 4;

export function createDirector(now: number, mode: ShowMode = 'auto'): DirectorInternal {
  return {
    mode,
    view: mode === 'conference' || mode === 'ticker' ? mode : 'spotlight',
    matchupId: null,
    viewSince: now,
    startedAt: now,
    lastTick: now,
    switchesSinceConference: 0,
    lastCutIn: null,
    pinnedUntil: null,
    signals: [],
    lastOnAir: {},
    airtime: {},
  };
}

function eventHeat(state: DirectorInternal, matchupId: number, now: number): number {
  let heat = 0;
  for (const signal of state.signals) {
    if (signal.matchupId !== matchupId) continue;
    const age = now - signal.at;
    if (age < 0 || age > SIGNAL_LIFETIME_MS) continue;
    heat += signal.weight * (1 - age / SIGNAL_LIFETIME_MS);
  }
  return heat;
}

function candidatesOf(matchups: DirectorMatchup[]): DirectorMatchup[] {
  const open = matchups.filter((candidate) => !candidate.finished);
  const live = open.filter((candidate) => candidate.livePlayers > 0);
  return live.length > 0 ? live : open;
}

function score(state: DirectorInternal, candidate: DirectorMatchup, now: number, candidateCount: number): number {
  // Spieler auf dem Feld können gleich punkten (H7): voll zählen; Live-Spieler an der Seitenlinie kaum.
  const onField = candidate.livePlayers - candidate.idlePlayers;
  let heat =
    eventHeat(state, candidate.matchupId, now) +
    candidate.closeness * 30 +
    Math.min(onField, 6) * ON_FIELD_HEAT +
    Math.min(candidate.idlePlayers, 6) * IDLE_HEAT +
    Math.min(candidate.redZonePlayers, 2) * RED_ZONE_HEAT;
  const totalAirtime = Object.values(state.airtime).reduce((sum, value) => sum + value, 0);
  if (totalAirtime > 0 && candidateCount > 0 && (state.airtime[candidate.matchupId] ?? 0) / totalAirtime > 1 / candidateCount) {
    heat *= OVERAIR_FACTOR;
  }
  if (candidate.matchupId !== state.matchupId || state.view !== 'spotlight') {
    heat += (now - (state.lastOnAir[candidate.matchupId] ?? state.startedAt)) * WAITING_BONUS_PER_MS;
  }
  return heat;
}

function ranked(state: DirectorInternal, matchups: DirectorMatchup[], now: number): DirectorMatchup[] {
  const candidates = candidatesOf(matchups);
  return [...candidates].sort(
    (first, second) => score(state, second, now, candidates.length) - score(state, first, now, candidates.length) || first.matchupId - second.matchupId,
  );
}

function goSpotlight(state: DirectorInternal, matchupId: number, now: number): DirectorInternal {
  return { ...state, view: 'spotlight', matchupId, viewSince: now, lastOnAir: { ...state.lastOnAir, [matchupId]: now } };
}

/** Wechsel im Auto-Modus: zählt für den Konferenz-Rhythmus. */
function switchTo(state: DirectorInternal, matchupId: number, now: number, config: DirectorConfig): DirectorInternal {
  const switches = state.switchesSinceConference + 1;
  if (switches >= config.conferenceEvery) {
    return { ...state, view: 'conference', matchupId, viewSince: now, switchesSinceConference: 0 };
  }
  return { ...goSpotlight(state, matchupId, now), switchesSinceConference: switches };
}

function accumulateAirtime(state: DirectorInternal, now: number): DirectorInternal {
  const elapsed = Math.max(0, now - state.lastTick);
  if (state.view !== 'spotlight' || state.matchupId === null) return { ...state, lastTick: now };
  return {
    ...state,
    lastTick: now,
    airtime: { ...state.airtime, [state.matchupId]: (state.airtime[state.matchupId] ?? 0) + elapsed },
    lastOnAir: { ...state.lastOnAir, [state.matchupId]: now },
  };
}

/**
 * Konferenz-Regie, ein Schritt: wählt das Spotlight-Matchup nach Hitze (Ereignisse, Enge,
 * Live-Spieler), hält Mindest-/Höchstdauer ein, schaltet bei großen Momenten zwischen, zeigt
 * regelmäßig die Konferenz und sorgt per Wartebonus dafür, dass jedes Matchup drankommt.
 */
export function tickDirector(
  previous: DirectorInternal,
  { now, matchups, signals, config }: { now: number; matchups: DirectorMatchup[]; signals: DirectorSignal[]; config: DirectorConfig },
): DirectorInternal {
  let state = accumulateAirtime(previous, now);
  state = { ...state, signals: [...state.signals, ...signals].filter((signal) => now - signal.at <= SIGNAL_LIFETIME_MS) };
  if (state.pinnedUntil !== null && state.pinnedUntil <= now) state = { ...state, pinnedUntil: null };

  const order = ranked(state, matchups, now);
  const ids = new Set(order.map((candidate) => candidate.matchupId));

  if (state.mode === 'conference' || state.mode === 'ticker') {
    return state.view === state.mode ? state : { ...state, view: state.mode, viewSince: now };
  }
  if (state.mode === 'spotlight') {
    if (state.matchupId === null && order[0]) return goSpotlight(state, order[0].matchupId, now);
    return state;
  }

  if (order.length === 0) return state.view === 'conference' ? state : { ...state, view: 'conference', viewSince: now };

  if (state.view === 'conference') {
    if (now - state.viewSince < config.conferenceMs) return state;
    // Angekündigtes (bzw. angepinntes) Matchup kommt nach der Konferenz dran, sofern noch offen.
    const announced = state.matchupId !== null && ids.has(state.matchupId) ? state.matchupId : order[0].matchupId;
    return goSpotlight(state, announced, now);
  }

  if (state.matchupId === null) return goSpotlight(state, order[0].matchupId, now);
  if (!ids.has(state.matchupId)) return switchTo(state, order[0].matchupId, now, config);
  if (state.pinnedUntil !== null) return state;

  const cutIn = [...signals]
    .filter((signal) => signal.weight >= CUT_IN_WEIGHT && signal.matchupId !== state.matchupId && ids.has(signal.matchupId))
    .sort((first, second) => second.weight - first.weight || second.at - first.at)[0];
  if (cutIn && (state.lastCutIn === null || now - state.lastCutIn >= config.cutInCooldownMs)) {
    return { ...switchTo(state, cutIn.matchupId, now, config), lastCutIn: now };
  }

  const busy = new Set(state.signals.filter((signal) => now - signal.at <= BUSY_WINDOW_MS).map((signal) => signal.matchupId));
  const dwell = now - state.viewSince;
  if (busy.size >= BUSY_MATCHUPS && dwell >= config.minDwellMs) {
    return { ...state, view: 'conference', viewSince: now, switchesSinceConference: 0 };
  }

  const current = order.find((candidate) => candidate.matchupId === state.matchupId);
  const bestOther = order.find((candidate) => candidate.matchupId !== state.matchupId);
  if (!current || !bestOther) return state;
  if (dwell >= config.maxDwellMs) return switchTo(state, bestOther.matchupId, now, config);
  if (dwell >= config.minDwellMs) {
    const candidateCount = order.length;
    if (score(state, bestOther, now, candidateCount) > score(state, current, now, candidateCount) + SWITCH_MARGIN) {
      return switchTo(state, bestOther.matchupId, now, config);
    }
  }
  return state;
}

export function applyCommand(
  state: DirectorInternal,
  command: DirectorCommand,
  now: number,
  matchups: DirectorMatchup[],
  config: DirectorConfig,
): DirectorInternal {
  // Reihenfolge wie auf dem Screen (Modell-Reihenfolge), damit Taste 1–5 die sichtbare Kachel trifft.
  const all = matchups;
  const focus = (matchupId: number): DirectorInternal => {
    if (state.mode === 'auto') return { ...goSpotlight(state, matchupId, now), pinnedUntil: now + config.pinMs };
    return { ...goSpotlight(state, matchupId, now), mode: 'spotlight' };
  };
  const step = (direction: 1 | -1): DirectorInternal => {
    if (all.length === 0) return state;
    const index = all.findIndex((candidate) => candidate.matchupId === state.matchupId);
    const next = all[(index + direction + all.length) % all.length] ?? all[0];
    return focus(next.matchupId);
  };

  switch (command.type) {
    case 'setMode':
      if (command.mode === 'conference' || command.mode === 'ticker') {
        return { ...state, mode: command.mode, view: command.mode, viewSince: now, pinnedUntil: null };
      }
      return {
        ...state,
        mode: command.mode,
        view: 'spotlight',
        viewSince: now,
        pinnedUntil: null,
        matchupId: state.matchupId ?? ranked(state, matchups, now)[0]?.matchupId ?? all[0]?.matchupId ?? null,
      };
    case 'focus':
      return focus(command.matchupId);
    case 'focusIndex':
      return all[command.index] ? focus(all[command.index].matchupId) : state;
    case 'next':
      return step(1);
    case 'previous':
      return step(-1);
    case 'togglePin':
      if (state.pinnedUntil !== null) return { ...state, pinnedUntil: null };
      // In Konferenz und Ticker ist kein einzelnes Matchup im Bild - nichts anzupinnen.
      if (state.mode === 'conference' || state.mode === 'ticker') return state;
      return state.matchupId === null ? state : { ...state, pinnedUntil: now + config.pinMs };
  }
}

/** Minutengenau statt sekundengenau - sonst tickt der Text ständig und unruhig. */
function formatAgo(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  return minutes < 1 ? 'gerade eben' : `vor ${minutes} min`;
}

function reasonFor(state: DirectorInternal, matchup: DirectorMatchup, now: number): string {
  if (matchup.finished) return 'Final';
  const latest = state.signals
    .filter((signal) => signal.matchupId === matchup.matchupId && now - signal.at <= SIGNAL_LIFETIME_MS)
    .sort((first, second) => second.at - first.at)[0];
  if (latest) return `${latest.label} · ${formatAgo(now - latest.at)}`;
  if (matchup.closeness >= CLOSE_GAME && matchup.livePlayers > 0) {
    return `Knapp · ${matchup.margin.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Pkt.`;
  }
  if (matchup.livePlayers > 0) return `${matchup.livePlayers} live`;
  return '';
}

function upNextFor(state: DirectorInternal, matchups: DirectorMatchup[], now: number): number[] {
  const others = ranked(state, matchups, now)
    .map((candidate) => candidate.matchupId)
    .filter((matchupId) => matchupId !== state.matchupId);
  // Während der Konferenz ist das angekündigte Matchup als nächstes dran.
  if (state.view === 'conference' && state.matchupId !== null) return [state.matchupId, ...others].slice(0, 3);
  return others.slice(0, 3);
}

export function toDirectorState(state: DirectorInternal, matchups: DirectorMatchup[], now: number): DirectorState {
  const reasonByMatchup: Record<number, string> = {};
  for (const matchup of matchups) reasonByMatchup[matchup.matchupId] = reasonFor(state, matchup, now);
  return {
    mode: state.mode,
    view: state.view,
    matchupId: state.matchupId,
    reasonByMatchup,
    upNext: upNextFor(state, matchups, now),
    pinnedUntil: state.pinnedUntil,
  };
}
