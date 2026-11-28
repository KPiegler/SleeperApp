import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerLite } from '../../api/types';
import type { LiveEvent } from '../events/types';
import { getParam, isEnabled, useFeature } from '../settings/store';
import type { ShowModel } from '../show/model';
import { applyCommand, createDirector, tickDirector, toDirectorState } from './director';
import type { DirectorConfig, DirectorInternal } from './director';
import { MomentSignals, toDirectorMatchups } from './signals';
import type { DirectorCommand, DirectorState, ShowMode } from './types';

const TICK_MS = 1_000;
const PIN_MS = 5 * 60 * 1000;
const MODE_STORAGE_KEY = 'watchparty-show-mode';

function readConfig(): DirectorConfig {
  return {
    minDwellMs: getParam<number>('spotlightRotation', 'minDwellSec') * 1000,
    maxDwellMs: getParam<number>('spotlightRotation', 'maxDwellSec') * 1000,
    conferenceMaxGapMs: getParam<number>('spotlightRotation', 'conferenceMaxGapSec') * 1000,
    conferenceMs: getParam<number>('spotlightRotation', 'conferenceSec') * 1000,
    cutInCooldownMs: getParam<number>('spotlightRotation', 'cutInCooldownSec') * 1000,
    pinMs: PIN_MS,
  };
}

function initialMode(): ShowMode {
  try {
    const stored = localStorage.getItem(MODE_STORAGE_KEY);
    if (stored === 'auto' || stored === 'spotlight' || stored === 'conference' || stored === 'ticker') return stored;
  } catch {
    // localStorage nicht verfügbar - Standard gilt.
  }
  return isEnabled('spotlightRotation') ? 'auto' : 'spotlight';
}

/**
 * Konferenz-Regie für die Show: speist neue Live-Ereignisse als Signale ein, tickt jede Sekunde
 * und nimmt Befehle (Tasten, Klicks) entgegen. Der gewählte Modus überlebt einen Reload.
 */
export function useDirector(
  model: ShowModel | null,
  history: LiveEvent[],
  players: Record<string, PlayerLite>,
): { director: DirectorState | null; command(command: DirectorCommand): void } {
  useFeature('spotlightRotation');
  const internalRef = useRef<DirectorInternal>(createDirector(Date.now(), initialMode()));
  const seenEventsRef = useRef(new Set<string>());
  const modelRef = useRef(model);
  modelRef.current = model;
  const [director, setDirector] = useState<DirectorState | null>(null);

  const playerName = useCallback(
    (id: string) => {
      const player = players[id];
      return player ? `${player.first_name} ${player.last_name}`.trim() : id;
    },
    [players],
  );

  // Nur bei echter Änderung veröffentlichen - sonst rendert die ganze Show jede Sekunde neu.
  const publishedKeyRef = useRef('');
  const publish = useCallback(() => {
    const current = modelRef.current;
    if (!current) return;
    const next = toDirectorState(internalRef.current, toDirectorMatchups(current), Date.now());
    const key = JSON.stringify(next);
    if (key === publishedKeyRef.current) return;
    publishedKeyRef.current = key;
    setDirector(next);
  }, []);

  // Neue Ereignisse (History: neueste zuerst) einmalig als Signale einspeisen - im Effect, nicht im Render.
  // Beim ersten Durchlauf und nach einem Reset (History schrumpft) ist die vorhandene History die
  // Basislinie: nach Reload/Zeitsprung sollen alte Ereignisse keine Hitze und keine Zwischenschaltung auslösen.
  const baselinedRef = useRef(false);
  const momentSignalsRef = useRef(new MomentSignals());
  const previousHistoryLengthRef = useRef(0);
  useEffect(() => {
    if (!model) return;
    const now = Date.now();
    const isReset = history.length < previousHistoryLengthRef.current;
    previousHistoryLengthRef.current = history.length;
    if (!baselinedRef.current || isReset) {
      baselinedRef.current = true;
      seenEventsRef.current = new Set(history.map((event) => event.id));
      momentSignalsRef.current.reset();
      internalRef.current = tickDirector(internalRef.current, { now, matchups: toDirectorMatchups(model), signals: [], config: readConfig(), stale: model.status.stale });
      publish();
      return;
    }
    const fresh = history.filter((event) => !seenEventsRef.current.has(event.id));
    for (const event of fresh) seenEventsRef.current.add(event.id);
    // Ein Signal je Moment (smarte Alerts); Fenster wie die Warteschlange ohne Echtzeit-Daten (großzügiger).
    const windowMs = isEnabled('smartAlerts') ? getParam<number>('smartAlerts', 'windowFallbackSec') * 1000 : 0;
    const signals = momentSignalsRef.current.take(fresh, now, playerName, windowMs);
    internalRef.current = tickDirector(internalRef.current, { now, matchups: toDirectorMatchups(model), signals, config: readConfig(), stale: model.status.stale });
    publish();
  }, [model, history, playerName, publish]);

  useEffect(() => {
    const id = setInterval(() => {
      const current = modelRef.current;
      if (!current) return;
      internalRef.current = tickDirector(internalRef.current, { now: Date.now(), matchups: toDirectorMatchups(current), signals: [], config: readConfig(), stale: current.status.stale });
      publish();
    }, TICK_MS);
    return () => clearInterval(id);
  }, [publish]);

  const command = useCallback(
    (directorCommand: DirectorCommand) => {
      const current = modelRef.current;
      if (!current) return;
      internalRef.current = applyCommand(internalRef.current, directorCommand, Date.now(), toDirectorMatchups(current), readConfig());
      if (directorCommand.type === 'setMode') {
        try {
          localStorage.setItem(MODE_STORAGE_KEY, directorCommand.mode);
        } catch {
          // nicht persistierbar - gilt nur für diese Sitzung.
        }
      }
      publish();
    },
    [publish],
  );

  return { director, command };
}
