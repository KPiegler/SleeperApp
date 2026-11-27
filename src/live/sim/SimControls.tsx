import { useEffect, useMemo, useState } from 'react';
import { kickoffSlots } from '../feed/useShowFeed';
import type { LiveEvent, LiveEventType } from '../events/types';
import type { SimFeed } from './simFeed';
import './simControls.css';

const SPEEDS = [1, 10, 30, 60, 120, 300, 600];

const TYPE_LABELS: Record<LiveEventType, string> = {
  touchdown: 'Touchdowns',
  bigPlay: 'Big Plays',
  leadChange: 'Führungswechsel',
  matchupFinal: 'Endstände',
  matchupDecided: 'Vorentscheidungen',
  winProbSwing: 'Siegchance-Swings',
  playerMilestone: 'Spieler-Meilensteine',
  teamMilestone: 'Team-Meilensteine',
  benchShame: 'Bank-Checks',
  exPlayer: 'Ex-Spieler',
  seasonRecord: 'Rekorde',
  playoffRace: 'Playoff-Rennen',
};

function formatTime(time: number): string {
  const date = new Date(time);
  const weekday = date.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
  return `${weekday} ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
}

/**
 * Steuerleiste der Simulation: Play/Pause, Tempo, Zeitsprung (Anstoßzeiten oder Regler), Neustart
 * und eine Live-Statistik der bisher erzeugten Alerts dieses Durchlaufs.
 */
export function SimControls({ sim, history, onRestart, onSeek }: { sim: SimFeed; history: LiveEvent[]; onRestart(): void; onSeek(): void }) {
  const [state, setState] = useState(sim.clock.getState());
  const [showReport, setShowReport] = useState(false);
  const { recording, clock } = sim;
  const slots = useMemo(() => kickoffSlots(recording), [recording]);

  useEffect(() => {
    const id = setInterval(() => setState(clock.getState()), 500);
    const unsubscribe = clock.subscribe(setState);
    return () => {
      clearInterval(id);
      unsubscribe();
    };
  }, [clock]);

  const seek = (time: number) => {
    clock.seek(time);
    // Nach einem Zeitsprung neu beginnen, sonst würden alle übersprungenen Ereignisse auf einmal kommen.
    onSeek();
  };

  const counts = useMemo(() => {
    const byType = new Map<LiveEventType, number>();
    for (const event of history) byType.set(event.type, (byType.get(event.type) ?? 0) + 1);
    return [...byType.entries()].sort(([, a], [, b]) => b - a);
  }, [history]);

  const byHour = useMemo(() => {
    const hours = new Map<number, number>();
    for (const event of history) {
      const hour = Math.floor(event.occurredAt / 3_600_000) * 3_600_000;
      hours.set(hour, (hours.get(hour) ?? 0) + 1);
    }
    return [...hours.entries()].sort(([a], [b]) => a - b);
  }, [history]);

  return (
    <div className="sim-controls" role="region" aria-label="Simulation">
      <span className="sim-controls-tag">SIM · Woche {recording.sourceWeek}</span>
      <button type="button" className="sim-btn" onClick={() => clock.setPaused(!state.paused)} aria-label={state.paused ? 'Abspielen' : 'Pausieren'}>
        {state.paused ? '▶' : '❚❚'}
      </button>
      <label className="sim-speed">
        <span className="sim-sr-only">Geschwindigkeit</span>
        <select value={state.speed} onChange={(e) => clock.setSpeed(Number(e.target.value))}>
          {SPEEDS.map((speed) => (
            <option key={speed} value={speed}>
              {speed}×
            </option>
          ))}
        </select>
      </label>
      <span className="sim-time">{formatTime(state.time)}</span>
      <input
        className="sim-scrubber"
        type="range"
        min={recording.start}
        max={recording.end}
        step={60_000}
        value={state.time}
        onChange={(e) => seek(Number(e.target.value))}
        aria-label="Zeitpunkt"
      />
      <div className="sim-slots">
        {slots.map((slot) => (
          <button key={slot.time} type="button" className="sim-chip" onClick={() => seek(slot.time - 5 * 60_000)}>
            {slot.label}
          </button>
        ))}
      </div>
      <button type="button" className="sim-btn" onClick={onRestart} title="Simulation neu starten">
        ⟲
      </button>
      <button type="button" className="sim-chip sim-count" onClick={() => setShowReport((v) => !v)} aria-expanded={showReport}>
        {history.length} Alerts
      </button>
      {showReport && (
        <div className="sim-report">
          <h3>Alerts in diesem Durchlauf</h3>
          {counts.length === 0 && <p className="muted">Noch keine.</p>}
          <ul>
            {counts.map(([type, count]) => (
              <li key={type}>
                <span>{TYPE_LABELS[type]}</span>
                <strong>{count}</strong>
              </li>
            ))}
          </ul>
          {byHour.length > 0 && (
            <>
              <h3>Pro Stunde</h3>
              <ul>
                {byHour.map(([hour, count]) => (
                  <li key={hour}>
                    <span>{formatTime(hour).slice(0, -3)}</span>
                    <strong>{count}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
