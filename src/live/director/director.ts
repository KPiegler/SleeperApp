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

export function createDirector(now: number, mode: ShowMode = 'auto'): DirectorInternal {
  return {
    mode,
    view: mode === 'conference' ? 'conference' : 'spotlight',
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
  const open = matchups.filter((m) => !m.finished);
  const live = open.filter((m) => m.livePlayers > 0);
  return live.length > 0 ? live : open;
}

function score(state: DirectorInternal, m: DirectorMatchup, now: number, candidateCount: number): number {
  let heat = eventHeat(state, m.matchupId, now) + m.closeness * 30 + Math.min(m.livePlayers, 6) * 3;
  const totalAirtime = Object.values(state.airtime).reduce((sum, value) => sum + value, 0);
  if (totalAirtime > 0 && candidateCount > 0 && (state.airtime[m.matchupId] ?? 0) / totalAirtime > 1 / candidateCount) {
    heat *= OVERAIR_FACTOR;
  }
  if (m.matchupId !== state.matchupId || state.view !== 'spotlight') {
    heat += (now - (state.lastOnAir[m.matchupId] ?? state.startedAt)) * WAITING_BONUS_PER_MS;
  }
  return heat;
}

function ranked(state: DirectorInternal, matchups: DirectorMatchup[], now: number): DirectorMatchup[] {
  const candidates = candidatesOf(matchups);
  return [...candidates].sort((a, b) => score(state, b, now, candidates.length) - score(state, a, now, candidates.length) || a.matchupId - b.matchupId);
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
  state = { ...state, signals: [...state.signals, ...signals].filter((s) => now - s.at <= SIGNAL_LIFETIME_MS) };
  if (state.pinnedUntil !== null && state.pinnedUntil <= now) state = { ...state, pinnedUntil: null };

  const order = ranked(state, matchups, now);
  const ids = new Set(order.map((m) => m.matchupId));

  if (state.mode === 'conference') return state.view === 'conference' ? state : { ...state, view: 'conference', viewSince: now };
  if (state.mode === 'spotlight') {
    if (state.matchupId === null && order[0]) return goSpotlight(state, order[0].matchupId, now);
    return state;
  }

  if (order.length === 0) return state.view === 'conference' ? state : { ...state, view: 'conference', viewSince: now };

  if (state.view === 'conference') {
    if (now - state.viewSince < config.conferenceMs) return state;
    return goSpotlight(state, order[0].matchupId, now);
  }

  if (state.matchupId === null) return goSpotlight(state, order[0].matchupId, now);
  if (!ids.has(state.matchupId)) return switchTo(state, order[0].matchupId, now, config);
  if (state.pinnedUntil !== null) return state;

  const cutIn = [...signals]
    .filter((s) => s.weight >= CUT_IN_WEIGHT && s.matchupId !== state.matchupId && ids.has(s.matchupId))
    .sort((a, b) => b.weight - a.weight || b.at - a.at)[0];
  if (cutIn && (state.lastCutIn === null || now - state.lastCutIn >= config.cutInCooldownMs)) {
    return { ...switchTo(state, cutIn.matchupId, now, config), lastCutIn: now };
  }

  const busy = new Set(state.signals.filter((s) => now - s.at <= BUSY_WINDOW_MS).map((s) => s.matchupId));
  const dwell = now - state.viewSince;
  if (busy.size >= BUSY_MATCHUPS && dwell >= config.minDwellMs) {
    return { ...state, view: 'conference', viewSince: now, switchesSinceConference: 0 };
  }

  const current = order.find((m) => m.matchupId === state.matchupId);
  const bestOther = order.find((m) => m.matchupId !== state.matchupId);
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
  const all = [...matchups].sort((a, b) => a.matchupId - b.matchupId);
  const focus = (matchupId: number): DirectorInternal => {
    if (state.mode === 'auto') return { ...goSpotlight(state, matchupId, now), pinnedUntil: now + config.pinMs };
    return { ...goSpotlight(state, matchupId, now), mode: 'spotlight' };
  };
  const step = (direction: 1 | -1): DirectorInternal => {
    if (all.length === 0) return state;
    const index = all.findIndex((m) => m.matchupId === state.matchupId);
    const next = all[(index + direction + all.length) % all.length] ?? all[0];
    return focus(next.matchupId);
  };

  switch (command.type) {
    case 'setMode':
      if (command.mode === 'conference') return { ...state, mode: 'conference', view: 'conference', viewSince: now, pinnedUntil: null };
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
      return state.matchupId === null ? state : { ...state, pinnedUntil: now + config.pinMs };
  }
}

function formatAgo(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60 ? `vor ${seconds} s` : `vor ${Math.round(seconds / 60)} min`;
}

function reasonFor(state: DirectorInternal, m: DirectorMatchup, now: number): string {
  if (m.finished) return 'Final';
  const latest = state.signals
    .filter((s) => s.matchupId === m.matchupId && now - s.at <= SIGNAL_LIFETIME_MS)
    .sort((a, b) => b.at - a.at)[0];
  if (latest) return `${latest.label} · ${formatAgo(now - latest.at)}`;
  if (m.closeness >= CLOSE_GAME && m.livePlayers > 0) {
    return `Knapp · ${m.margin.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Pkt.`;
  }
  if (m.livePlayers > 0) return `${m.livePlayers} live`;
  return '';
}

export function toDirectorState(state: DirectorInternal, matchups: DirectorMatchup[], now: number): DirectorState {
  const reasonByMatchup: Record<number, string> = {};
  for (const m of matchups) reasonByMatchup[m.matchupId] = reasonFor(state, m, now);
  return {
    mode: state.mode,
    view: state.view,
    matchupId: state.matchupId,
    reasonByMatchup,
    upNext: ranked(state, matchups, now)
      .map((m) => m.matchupId)
      .filter((id) => id !== state.matchupId)
      .slice(0, 3),
    pinnedUntil: state.pinnedUntil,
  };
}
