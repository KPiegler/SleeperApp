import type { DirectorCommand, DirectorState, DirectorView, ShowMode } from './types';

export interface DirectorConfig {
  minDwellMs: number;
  maxDwellMs: number;
  /** Spätestens nach so langer Zeit ohne Konferenz kommt sie als Überblick. */
  conferenceMaxGapMs: number;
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
  /** Spannung aus Spielsituation (tension.ts), gleiche Skala wie Ereignis-Hitze. */
  tension: number;
  /** Mindestens ein Live-Spieler hat gerade eine echte Chance zu punkten; sonst kein Spotlight-Kandidat. */
  canScore: boolean;
  /** Alle Live-Spieler sind in Spielen, die gerade Halbzeit haben. */
  halftime: boolean;
  /** Grund aus der Spielsituation, z.B. "Crunchtime · Q4 1:48". */
  driver: string | null;
  /** Score steht unmittelbar bevor (Goal-to-go): Zwischenschaltung, einmal je `key`. */
  imminent: { key: string; label: string } | null;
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

export type ConferenceCause = 'equal' | 'busy' | 'overview' | 'lull';

const CONFERENCE_CAUSE_LABEL: Record<Exclude<ConferenceCause, 'lull'>, string> = {
  equal: 'Mehrere gleich spannend',
  busy: 'Überall viel los',
  overview: 'Überblick',
};

export interface DirectorInternal {
  mode: ShowMode;
  view: DirectorView;
  matchupId: number | null;
  viewSince: number;
  startedAt: number;
  lastTick: number;
  lastConferenceAt: number;
  /** Seit wann niemand punkten kann (Halbzeit, zwischen den Spielfenstern). */
  lullSince: number | null;
  /** Zuletzt verlassenes Spotlight-Matchup - kein sofortiges Zurück (Ping-Pong). */
  lastLeft: { matchupId: number; at: number } | null;
  /** Bereits ausgelöste Goal-to-go-Zwischenschaltungen je Drive-Key (Echtzeit-ms). */
  imminentFired: Record<string, number>;
  /** Warum die Auto-Regie gerade Konferenz/Ticker zeigt. */
  conferenceCause: ConferenceCause | null;
  lastCutIn: number | null;
  pinnedUntil: number | null;
  signals: DirectorSignal[];
  lastOnAir: Record<number, number>;
  airtime: Record<number, number>;
}

const SIGNAL_LIFETIME_MS = 4 * 60 * 1000;
const CUT_IN_WEIGHT = 30;
/** Reason zeigt ein Ereignis nur so lange; danach erklärt die Spielsituation. */
const SIGNAL_REASON_MS = 90_000;
/** Spitzenreiter so viel heißer als der Zweite → klar Spotlight. */
const DOMINANCE_RATIO = 1.3;
/** Drei Matchups innerhalb von 15 % des Spitzenreiters → Konferenz. */
const NEAR_EQUAL_RATIO = 0.85;
const NEAR_EQUAL_COUNT = 3;
/** "Gleich spannend" zählt erst, wenn wirklich etwas los ist - ruhige Gleichstände rotieren fair. */
const NEAR_EQUAL_MIN_HEAT = 10;
const CONFERENCE_MAX_MS = 60_000;
const LULL_TICKER_MS = 2 * 60 * 1000;
const HOLD_AFTER_MOMENT_MS = 15_000;
/** Nach einem großen Moment bleibt ein Matchup so lange Spotlight-Kandidat, auch wenn das Spiel pausiert. */
const MOMENT_CANDIDATE_MS = 60_000;
const NO_RETURN_MS = 45_000;
const IMMINENT_REFIRE_MS = 5 * 60 * 1000;
/** Mitten in der Goal-Line-Szene nicht wegschalten - höchstens bis zur doppelten Höchstdauer. */
const IMMINENT_MAX_DWELL_FACTOR = 2;
/** Ein anderes Matchup muss so viel heißer sein, damit nach der Mindestdauer gewechselt wird. */
const SWITCH_MARGIN = 2;
/** Wartebonus: +1 Hitze je 10 s ohne Sendezeit (mal Sendezeit-Anspruch) - so wird niemand vergessen. */
const WAITING_BONUS_PER_MS = 1 / 10_000;
/** Wer mehr als seinen (nach Offenheit gewichteten) Anteil Sendezeit hatte, bekommt weniger Hitze. */
const OVERAIR_FACTOR = 0.8;
/** Ab dieser Offenheit (Siegchance 40–60 %) hat ein Matchup vollen Anspruch auf Sendezeit. */
const OPEN_GAME_CLOSENESS = 0.8;
/** Auch ein klares Matchup behält diesen Rest-Anspruch, damit es nicht ganz verschwindet. */
const MIN_AIRTIME_WEIGHT = 0.25;
const BUSY_WINDOW_MS = 60_000;
const BUSY_MATCHUPS = 3;
const CLOSE_GAME = 0.75;

export function createDirector(now: number, mode: ShowMode = 'auto'): DirectorInternal {
  return {
    mode,
    view: mode === 'conference' || mode === 'ticker' ? mode : 'spotlight',
    matchupId: null,
    viewSince: now,
    startedAt: now,
    lastTick: now,
    lastConferenceAt: now,
    lullSince: null,
    lastLeft: null,
    imminentFired: {},
    conferenceCause: null,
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

function recentMoment(state: DirectorInternal, matchupId: number, now: number): boolean {
  return state.signals.some((signal) => signal.matchupId === matchupId && signal.weight >= CUT_IN_WEIGHT && now - signal.at < MOMENT_CANDIDATE_MS);
}

/**
 * Spotlight-Kandidaten: offene Matchups mit Live-Spielern, davon nur die, in denen gerade jemand
 * punkten kann (Owner: Pause/Halbzeit/nur Defense auf dem Feld → nicht ins Spotlight), außer kurz
 * nach einem großen Moment. Kann nirgends jemand punkten, zählen wieder alle Live-Matchups.
 */
function candidatesOf(state: DirectorInternal, matchups: DirectorMatchup[], now: number): DirectorMatchup[] {
  const open = matchups.filter((candidate) => !candidate.finished);
  const live = open.filter((candidate) => candidate.livePlayers > 0);
  const scoring = live.filter((candidate) => candidate.canScore || recentMoment(state, candidate.matchupId, now));
  if (scoring.length > 0) return scoring;
  return live.length > 0 ? live : open;
}

/** Hitze ohne Fairness: Ereignisse + Spannung der Spielsituation. */
function rawHeat(state: DirectorInternal, candidate: DirectorMatchup, now: number): number {
  return eventHeat(state, candidate.matchupId, now) + candidate.tension;
}

/** Anspruch auf Sendezeit nach Offenheit: 50/50 ± 10 voll, 80/20 die Hälfte, entschieden der Rest-Anspruch. */
function airtimeWeight(candidate: DirectorMatchup): number {
  return Math.max(MIN_AIRTIME_WEIGHT, Math.min(1, candidate.closeness / OPEN_GAME_CLOSENESS));
}

/**
 * Hitze plus Fairness. Fairer Anteil und Wartebonus richten sich nach der Offenheit relativ zum
 * offensten Kandidaten: enge Matchups kommen öfter dran als klare, sind alle gleich offen, rotiert es wie gehabt.
 */
function score(state: DirectorInternal, candidate: DirectorMatchup, now: number, candidates: DirectorMatchup[]): number {
  let heat = rawHeat(state, candidate, now);
  const weights = candidates.map(airtimeWeight);
  const totalWeight = weights.reduce((sum, value) => sum + value, 0);
  const relativeWeight = airtimeWeight(candidate) / Math.max(...weights, airtimeWeight(candidate));
  const totalAirtime = Object.values(state.airtime).reduce((sum, value) => sum + value, 0);
  if (totalAirtime > 0 && totalWeight > 0 && (state.airtime[candidate.matchupId] ?? 0) / totalAirtime > airtimeWeight(candidate) / totalWeight) {
    heat *= OVERAIR_FACTOR;
  }
  if (candidate.matchupId !== state.matchupId || state.view !== 'spotlight') {
    heat += (now - (state.lastOnAir[candidate.matchupId] ?? state.startedAt)) * WAITING_BONUS_PER_MS * relativeWeight;
  }
  return heat;
}

function ranked(state: DirectorInternal, matchups: DirectorMatchup[], now: number): DirectorMatchup[] {
  const candidates = candidatesOf(state, matchups, now);
  return [...candidates].sort(
    (first, second) => score(state, second, now, candidates) - score(state, first, now, candidates) || first.matchupId - second.matchupId,
  );
}

function goSpotlight(state: DirectorInternal, matchupId: number, now: number): DirectorInternal {
  return { ...state, view: 'spotlight', matchupId, viewSince: now, lastOnAir: { ...state.lastOnAir, [matchupId]: now } };
}

/** Wechsel im Auto-Modus; merkt sich das verlassene Matchup gegen Ping-Pong. */
function switchTo(state: DirectorInternal, matchupId: number, now: number): DirectorInternal {
  const left = state.view === 'spotlight' && state.matchupId !== null && state.matchupId !== matchupId ? { matchupId: state.matchupId, at: now } : state.lastLeft;
  return { ...goSpotlight(state, matchupId, now), lastLeft: left };
}

/** Konferenz; `announced` kommt danach ins Spotlight. */
function goConference(state: DirectorInternal, announced: number | null, now: number, cause: ConferenceCause): DirectorInternal {
  const left = state.view === 'spotlight' && state.matchupId !== null ? { matchupId: state.matchupId, at: now } : state.lastLeft;
  return { ...state, view: 'conference', matchupId: announced ?? state.matchupId, viewSince: now, lastConferenceAt: now, lastLeft: left, conferenceCause: cause };
}

/** Mehrere Matchups gleich heiß und wirklich etwas los → Konferenz statt Spotlight. */
function nearEqual(state: DirectorInternal, order: DirectorMatchup[], now: number): boolean {
  if (order.length < NEAR_EQUAL_COUNT) return false;
  const heats = order.map((candidate) => rawHeat(state, candidate, now)).sort((first, second) => second - first);
  return heats[0] >= NEAR_EQUAL_MIN_HEAT && heats[NEAR_EQUAL_COUNT - 1] >= heats[0] * NEAR_EQUAL_RATIO;
}

function dominant(state: DirectorInternal, order: DirectorMatchup[], now: number): boolean {
  if (order.length < 2) return true;
  const heats = order.map((candidate) => rawHeat(state, candidate, now)).sort((first, second) => second - first);
  return heats[0] >= heats[1] * DOMINANCE_RATIO;
}

/** Goal-to-go-Szenen als Zwischenschalt-Signal, einmal je Drive (Dedupe über `imminentFired`). */
function imminentSignals(state: DirectorInternal, matchups: DirectorMatchup[], now: number): { signals: DirectorSignal[]; fired: Record<string, number> } {
  const fired = Object.fromEntries(Object.entries(state.imminentFired).filter(([, at]) => now - at < IMMINENT_REFIRE_MS));
  const signals: DirectorSignal[] = [];
  for (const candidate of matchups) {
    if (!candidate.imminent || candidate.finished || fired[candidate.imminent.key] !== undefined) continue;
    fired[candidate.imminent.key] = now;
    signals.push({ matchupId: candidate.matchupId, at: now, weight: CUT_IN_WEIGHT, label: candidate.imminent.label });
  }
  return { signals, fired };
}

function accumulateAirtime(state: DirectorInternal, now: number, matchups: DirectorMatchup[]): DirectorInternal {
  const elapsed = Math.max(0, now - state.lastTick);
  // In der Konferenz sind alle im Bild: kein Wartebonus, sonst gleichen sich alle an und die Konferenz endet nie.
  if (state.view === 'conference') {
    const lastOnAir = { ...state.lastOnAir };
    for (const candidate of matchups) lastOnAir[candidate.matchupId] = now;
    return { ...state, lastTick: now, lastOnAir };
  }
  if (state.view !== 'spotlight' || state.matchupId === null) return { ...state, lastTick: now };
  return {
    ...state,
    lastTick: now,
    airtime: { ...state.airtime, [state.matchupId]: (state.airtime[state.matchupId] ?? 0) + elapsed },
    lastOnAir: { ...state.lastOnAir, [state.matchupId]: now },
  };
}

/**
 * Konferenz-Regie, ein Schritt: Spotlight auf das spannendste Matchup (Ereignisse + Spielsituation),
 * Konferenz, wenn mehrere gleich spannend sind (oder als Überblick nach spätestens
 * `conferenceMaxGapMs`), Konferenz/Ticker, wenn niemand punkten kann. Hält Mindest-/Höchstdauer,
 * schaltet bei großen Momenten und Goal-to-go zwischen, bleibt kurz nach einem Moment, kein
 * Ping-Pong; per Wartebonus kommt jedes Matchup dran. Veraltete Daten: keine Wechsel.
 */
export function tickDirector(
  previous: DirectorInternal,
  {
    now,
    matchups,
    signals: eventSignals,
    config,
    stale = false,
  }: { now: number; matchups: DirectorMatchup[]; signals: DirectorSignal[]; config: DirectorConfig; stale?: boolean },
): DirectorInternal {
  let state = accumulateAirtime(previous, now, candidatesOf(previous, matchups, now));
  const imminent = stale ? { signals: [], fired: state.imminentFired } : imminentSignals(state, matchups, now);
  const signals = [...eventSignals, ...imminent.signals];
  state = {
    ...state,
    imminentFired: imminent.fired,
    signals: [...state.signals, ...signals].filter((signal) => now - signal.at <= SIGNAL_LIFETIME_MS),
  };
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
  if (stale && state.matchupId !== null) return state;

  if (order.length === 0) return state.view === 'conference' ? state : { ...state, view: 'conference', viewSince: now, lastConferenceAt: now, conferenceCause: null };

  // Niemand kann punkten: Halbzeit überall bzw. zwischen den Spielfenstern → Konferenz, dann Ticker.
  const lull = state.pinnedUntil === null && order.every((candidate) => candidate.livePlayers === 0 || candidate.halftime);
  if (lull) {
    const lullSince = state.lullSince ?? now;
    const view = now - lullSince >= LULL_TICKER_MS ? 'ticker' : 'conference';
    if (state.view === view) return { ...state, lullSince, conferenceCause: 'lull' };
    return { ...state, lullSince, view, viewSince: now, conferenceCause: 'lull', ...(view === 'conference' ? { lastConferenceAt: now } : {}) };
  }
  if (state.lullSince !== null || state.view === 'ticker') {
    state = { ...state, lullSince: null };
    if (state.view === 'ticker') return goSpotlight(state, order[0].matchupId, now);
  }

  if (state.view === 'conference') {
    const elapsed = now - state.viewSince;
    if (elapsed < config.conferenceMs) return state;
    // Solange mehrere gleich spannend sind, bleibt die Konferenz (gedeckelt), sonst Spotlight.
    if (elapsed < CONFERENCE_MAX_MS && state.pinnedUntil === null && nearEqual(state, order, now) && !dominant(state, order, now)) return state;
    // Angekündigtes (bzw. angepinntes) Matchup kommt nach der Konferenz dran, sofern noch offen.
    const announced = state.matchupId !== null && ids.has(state.matchupId) ? state.matchupId : order[0].matchupId;
    return goSpotlight(state, announced, now);
  }

  if (state.matchupId === null) return goSpotlight(state, order[0].matchupId, now);
  const currentId = state.matchupId;
  const stillOpen = matchups.some((candidate) => candidate.matchupId === currentId && !candidate.finished);
  if (state.pinnedUntil !== null && stillOpen) return state;
  if (!ids.has(currentId)) {
    // Drive vorbei / Pause: nicht sofort weg, sondern nach der Mindestdauer (kein Flackern bei jedem Punt).
    if (stillOpen && now - state.viewSince < config.minDwellMs) return state;
    return switchTo(state, order[0].matchupId, now);
  }

  const cutIn = [...signals]
    .filter((signal) => signal.weight >= CUT_IN_WEIGHT && signal.matchupId !== state.matchupId && ids.has(signal.matchupId))
    .sort((first, second) => second.weight - first.weight || second.at - first.at)[0];
  if (cutIn && (state.lastCutIn === null || now - state.lastCutIn >= config.cutInCooldownMs)) {
    return { ...switchTo(state, cutIn.matchupId, now), lastCutIn: now };
  }

  // Nach einem großen Moment im Bild kurz bleiben: Insert, Punkte und Siegchance landen gemeinsam.
  const justHappened = state.signals.some((signal) => signal.matchupId === state.matchupId && signal.weight >= CUT_IN_WEIGHT && now - signal.at < HOLD_AFTER_MOMENT_MS);
  if (justHappened) return state;

  const current = order.find((candidate) => candidate.matchupId === state.matchupId);
  const dwell = now - state.viewSince;
  // Alles kurz unterbrochen (Timeouts, nach Scores): nicht hin- und herschalten.
  const allPaused = order.every((candidate) => !candidate.canScore);
  if (allPaused && dwell < config.maxDwellMs) return state;

  if (dwell >= config.minDwellMs) {
    const busy = new Set(state.signals.filter((signal) => now - signal.at <= BUSY_WINDOW_MS).map((signal) => signal.matchupId));
    const nextUp = order.find((candidate) => candidate.matchupId !== state.matchupId)?.matchupId ?? null;
    if (busy.size >= BUSY_MATCHUPS) return goConference(state, nextUp, now, 'busy');
    if (nearEqual(state, order, now)) return goConference(state, nextUp, now, 'equal');
    if (now - state.lastConferenceAt >= config.conferenceMaxGapMs) return goConference(state, nextUp, now, 'overview');
  }

  const recentlyLeft = state.lastLeft !== null && now - state.lastLeft.at < NO_RETURN_MS ? state.lastLeft.matchupId : null;
  const bestOther = order.find((candidate) => candidate.matchupId !== state.matchupId && candidate.matchupId !== recentlyLeft);
  if (!current || !bestOther) return state;
  const midScene = current.imminent !== null && dwell < config.maxDwellMs * IMMINENT_MAX_DWELL_FACTOR;
  if (dwell >= config.maxDwellMs && !midScene) return switchTo(state, bestOther.matchupId, now);
  if (dwell >= config.minDwellMs) {
    if (score(state, bestOther, now, order) > score(state, current, now, order) + SWITCH_MARGIN) {
      return switchTo(state, bestOther.matchupId, now);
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
  // Frisches Ereignis zuerst; danach erklärt die Spielsituation, ältere Ereignisse nur ohne sie.
  if (latest && now - latest.at <= SIGNAL_REASON_MS) return `${latest.label} · ${formatAgo(now - latest.at)}`;
  if (matchup.driver) return matchup.driver;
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

function viewReasonFor(state: DirectorInternal, matchups: DirectorMatchup[], reasonByMatchup: Record<number, string>): string | null {
  if (state.mode !== 'auto') return null;
  if (state.view === 'spotlight') return state.matchupId === null ? null : reasonByMatchup[state.matchupId] || null;
  if (state.conferenceCause === 'lull') return matchups.some((matchup) => matchup.halftime) ? 'Halbzeit' : 'Gerade kein Spiel live';
  return state.conferenceCause ? CONFERENCE_CAUSE_LABEL[state.conferenceCause] : null;
}

/** Inaktiv = offen, live, niemand kann punkten, kein frischer Moment. Ist das überall so, wird niemand markiert. */
function inactiveOf(state: DirectorInternal, matchups: DirectorMatchup[], now: number): number[] {
  const live = matchups.filter((candidate) => !candidate.finished && candidate.livePlayers > 0);
  const inactive = live.filter((candidate) => !candidate.canScore && !recentMoment(state, candidate.matchupId, now));
  return inactive.length < live.length ? inactive.map((candidate) => candidate.matchupId) : [];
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
    viewReason: viewReasonFor(state, matchups, reasonByMatchup),
    inactive: inactiveOf(state, matchups, now),
  };
}
