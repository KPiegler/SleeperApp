import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { initials } from '../../lib/avatar';
import { BackupError, downloadBackup, importBackup } from './backup';
import { MEDIA_ACCEPT, MediaValidationError, removeImage, removeSound, saveImage, saveSound, useOwnerMedia } from './mediaStore';
import type { MediaKind, OwnerMediaEntry } from './mediaStore';
import { CATEGORY_LABELS, FEATURES } from './registry';
import type { FeatureCategory, FeatureDefinition, FeatureId, FeatureParam, FeatureParamValue } from './registry';
import { resetAll, resetFeature, sanitizeParamValue, setEnabled, setParam, useFeatureSettings } from './store';
import type { FeatureState } from './store';
import './settings.css';

export interface SettingsTeam {
  rosterId: number;
  teamName: string;
  ownerName: string;
  avatarUrl: string | null;
}

export interface SettingsPanelProps {
  onPreview?: (scenarioId: string) => void;
  teams: SettingsTeam[];
}

type StatusMessage = { tone: 'ok' | 'error'; text: string };

const CATEGORY_ORDER: FeatureCategory[] = ['alerts', 'storylines', 'sound', 'motion', 'layout', 'data', 'simulation'];
const FEATURE_LIST: readonly FeatureDefinition[] = FEATURES;
const MEDIA_SECTION_ID = 'wps-teams-medien';
const BACKUP_SECTION_ID = 'wps-backup';

function errorText(error: unknown, fallback: string): string {
  if (error instanceof MediaValidationError || error instanceof BackupError) return error.message;
  return error instanceof Error && error.message ? `${fallback} (${error.message})` : fallback;
}

function formatNumber(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

function parseLocalizedNumber(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function SettingsPanel({ onPreview, teams }: SettingsPanelProps) {
  const settings = useFeatureSettings();
  const [status, setStatus] = useState<StatusMessage | null>(null);

  const sections = CATEGORY_ORDER.map((category) => ({
    category,
    features: FEATURE_LIST.filter((feature) => feature.category === category),
  })).filter((section) => section.features.length > 0);

  const handleResetAll = () => {
    if (!window.confirm('Alle Einstellungen auf die Standardwerte zurücksetzen? Hochgeladene Bilder und Sounds bleiben erhalten.')) return;
    resetAll();
    setStatus({ tone: 'ok', text: 'Alle Einstellungen wurden zurückgesetzt.' });
  };

  return (
    <div className="wps">
      <header className="wps-header">
        <div>
          <h1>Watchparty-Einstellungen</h1>
          <p className="wps-lead">
            Schalte Funktionen der Show an oder aus und passe sie an. Änderungen gelten sofort und werden in diesem Browser gespeichert.
          </p>
        </div>
        <nav className="wps-nav" aria-label="Bereiche">
          {sections.map(({ category, features }) => (
            <a key={category} className="chip wps-nav-chip" href={`#wps-${category}`}>
              {CATEGORY_LABELS[category].title}
              <span className="wps-nav-count">
                {features.filter((feature) => settings[feature.id as FeatureId].enabled).length}/{features.length}
              </span>
            </a>
          ))}
          <a className="chip wps-nav-chip" href={`#${MEDIA_SECTION_ID}`}>
            Teams &amp; Medien
          </a>
          <a className="chip wps-nav-chip" href={`#${BACKUP_SECTION_ID}`}>
            Backup
          </a>
        </nav>
      </header>

      <div className="wps-status" role="status" aria-live="polite">
        {status && (
          <p className={`wps-status-message wps-status-${status.tone}`}>
            <span>{status.text}</span>
            <button type="button" className="wps-icon-btn" onClick={() => setStatus(null)} aria-label="Meldung schließen">
              ×
            </button>
          </p>
        )}
      </div>

      {sections.map(({ category, features }) => (
        <section key={category} id={`wps-${category}`} className="wps-section" aria-labelledby={`wps-${category}-title`}>
          <div className="wps-section-head">
            <h2 id={`wps-${category}-title`}>{CATEGORY_LABELS[category].title}</h2>
            <p className="muted">{CATEGORY_LABELS[category].description}</p>
          </div>
          <div className="wps-grid">
            {features.map((feature) => (
              <FeatureCard key={feature.id} feature={feature} state={settings[feature.id as FeatureId]} onPreview={onPreview} />
            ))}
          </div>
        </section>
      ))}

      <TeamMediaSection teams={teams} onStatus={setStatus} />
      <BackupSection onStatus={setStatus} />

      <section className="wps-section wps-danger" aria-labelledby="wps-reset-title">
        <div className="wps-section-head">
          <h2 id="wps-reset-title">Alles zurücksetzen</h2>
          <p className="muted">Setzt alle Funktionen und Werte auf die Standardeinstellungen. Bilder und Sounds bleiben erhalten.</p>
        </div>
        <button type="button" className="btn btn-ghost wps-btn wps-btn-danger" onClick={handleResetAll}>
          Alles zurücksetzen
        </button>
      </section>
    </div>
  );
}

function Switch({ checked, onChange, labelledBy }: { checked: boolean; onChange: (checked: boolean) => void; labelledBy: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      className={`wps-switch${checked ? ' wps-switch-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="wps-switch-thumb" aria-hidden="true" />
    </button>
  );
}

function FeatureCard({ feature, state, onPreview }: { feature: FeatureDefinition; state: FeatureState; onPreview?: (scenarioId: string) => void }) {
  const featureId = feature.id as FeatureId;
  const titleId = useId();
  const hintId = useId();
  const previewScenario = feature.previewScenario;

  return (
    <article className={`wps-card${state.enabled ? '' : ' wps-card-off'}`} aria-labelledby={titleId}>
      <div className="wps-card-head">
        <h3 id={titleId}>{feature.title}</h3>
        <Switch checked={state.enabled} onChange={(enabled) => setEnabled(featureId, enabled)} labelledBy={titleId} />
      </div>
      <p className="wps-card-desc">{feature.description}</p>
      <dl className="wps-card-meta">
        <div>
          <dt>Beispiel:</dt>
          <dd>{feature.example}</dd>
        </div>
        <div>
          <dt>So testest du es:</dt>
          <dd>{feature.howToTest}</dd>
        </div>
      </dl>
      {feature.params.length > 0 && (
        <div className="wps-params">
          {feature.params.map((param) => (
            <ParamControl key={param.key} featureId={featureId} param={param} value={state.params[param.key]} />
          ))}
        </div>
      )}
      <div className="wps-card-actions">
        <button type="button" className="btn btn-ghost wps-btn wps-btn-small" onClick={() => resetFeature(featureId)}>
          Zurücksetzen
        </button>
        {previewScenario && (
          <>
            <button
              type="button"
              className="btn wps-btn wps-btn-small"
              disabled={!onPreview}
              aria-describedby={onPreview ? undefined : hintId}
              onClick={() => onPreview?.(previewScenario)}
            >
              ▶ Vorschau
            </button>
            {!onPreview && (
              <span id={hintId} className="wps-hint">
                Vorschau in der Show-Ansicht verfügbar
              </span>
            )}
          </>
        )}
      </div>
    </article>
  );
}

function ParamControl({ featureId, param, value }: { featureId: FeatureId; param: FeatureParam; value: FeatureParamValue }) {
  const inputId = useId();
  const update = (next: FeatureParamValue) => setParam(featureId, param.key, next);

  switch (param.type) {
    case 'number':
      return (
        <div className="wps-param">
          <label htmlFor={inputId}>{param.label}</label>
          <NumberInput id={inputId} param={param} value={value as number} onCommit={update} />
        </div>
      );
    case 'numberList':
      return (
        <div className="wps-param wps-param-wide">
          <span className="wps-param-label" id={inputId}>
            {param.label}
          </span>
          <NumberListInput labelId={inputId} label={param.label} unit={param.unit} values={value as number[]} onChange={update} />
        </div>
      );
    case 'boolean':
      return (
        <div className="wps-param wps-param-inline">
          <input id={inputId} type="checkbox" className="wps-checkbox" checked={value as boolean} onChange={(event) => update(event.target.checked)} />
          <label htmlFor={inputId}>{param.label}</label>
        </div>
      );
    case 'select':
      return (
        <div className="wps-param wps-param-wide">
          <label htmlFor={inputId}>{param.label}</label>
          <select id={inputId} className="wps-input" value={value as string} onChange={(event) => update(event.target.value)}>
            {param.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      );
  }
}

type NumberParam = Extract<FeatureParam, { type: 'number' }>;

/** Freie Eingabe; übernommen (und auf min/max begrenzt) wird beim Verlassen oder mit Enter. */
function NumberInput({ id, param, value, onCommit }: { id: string; param: NumberParam; value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const rangeId = useId();

  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    const parsed = parseLocalizedNumber(draft);
    const clamped = parsed === null ? undefined : sanitizeParamValue(param, parsed);
    if (typeof clamped !== 'number') {
      setDraft(String(value));
      return;
    }
    // Auch wenn der begrenzte Wert dem bisherigen entspricht, soll das Feld ihn anzeigen.
    setDraft(String(clamped));
    onCommit(clamped);
  };

  const hasRange = param.min !== undefined || param.max !== undefined;

  return (
    <div className="wps-number">
      <div className="wps-number-field">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className="wps-input"
          value={draft}
          min={param.min}
          max={param.max}
          step={param.step}
          aria-describedby={hasRange ? rangeId : undefined}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
        />
        {param.unit && <span className="wps-unit">{param.unit}</span>}
      </div>
      {hasRange && (
        <span id={rangeId} className="wps-range">
          {param.min !== undefined ? formatNumber(param.min) : '…'}–{param.max !== undefined ? formatNumber(param.max) : '…'}
          {param.unit ? ` ${param.unit}` : ''}
        </span>
      )}
    </div>
  );
}

function NumberListInput({
  labelId,
  label,
  unit,
  values,
  onChange,
}: {
  labelId: string;
  label: string;
  unit?: string;
  values: number[];
  onChange: (values: number[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const addId = useId();

  const add = () => {
    const parsed = parseLocalizedNumber(draft);
    if (parsed === null) return;
    onChange([...values, parsed]);
    setDraft('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      add();
    }
  };

  return (
    <div className="wps-chips" role="group" aria-labelledby={labelId}>
      {values.map((entry) => (
        <span key={entry} className="wps-chip">
          {formatNumber(entry)}
          {unit ? ` ${unit}` : ''}
          <button
            type="button"
            className="wps-chip-remove"
            aria-label={`${formatNumber(entry)} aus ${label} entfernen`}
            onClick={() => onChange(values.filter((candidate) => candidate !== entry))}
          >
            ×
          </button>
        </span>
      ))}
      <span className="wps-chip-add">
        <label htmlFor={addId} className="wps-sr-only">
          Wert zu {label} hinzufügen
        </label>
        <input
          id={addId}
          type="text"
          inputMode="decimal"
          className="wps-input wps-chip-input"
          placeholder="+ Wert"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="wps-chip-add-btn" onClick={add} disabled={parseLocalizedNumber(draft) === null}>
          Hinzufügen
        </button>
      </span>
    </div>
  );
}

function TeamMediaSection({ teams, onStatus }: { teams: SettingsTeam[]; onStatus: (status: StatusMessage) => void }) {
  const media = useOwnerMedia();
  const [playing, setPlaying] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopSound = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(null);
  };

  useEffect(() => () => audioRef.current?.pause(), []);

  const toggleSound = (rosterId: number, url: string) => {
    const wasPlaying = playing === rosterId;
    stopSound();
    if (wasPlaying) return;
    const audio = new Audio(url);
    audio.addEventListener('ended', () => setPlaying((current) => (current === rosterId ? null : current)));
    audioRef.current = audio;
    setPlaying(rosterId);
    audio.play().catch(() => {
      setPlaying(null);
      onStatus({ tone: 'error', text: 'Der Sound konnte nicht abgespielt werden.' });
    });
  };

  const sortedTeams = [...teams].sort((left, right) => left.teamName.localeCompare(right.teamName, 'de'));

  return (
    <section id={MEDIA_SECTION_ID} className="wps-section" aria-labelledby={`${MEDIA_SECTION_ID}-title`}>
      <div className="wps-section-head">
        <h2 id={`${MEDIA_SECTION_ID}-title`}>Teams &amp; Medien</h2>
        <p className="muted">
          Eigenes Bild und Einlauf-Sound pro Team für den Owner-Moment. Ohne Upload wird das Sleeper-Bild genutzt. Bilder: PNG, JPG, WebP, GIF,
          SVG · Sounds: MP3, WAV, OGG, M4A, AAC · je höchstens 3 MB.
        </p>
      </div>
      {sortedTeams.length === 0 ? (
        <p className="muted wps-empty">Noch keine Teams geladen.</p>
      ) : (
        <ul className="wps-team-list">
          {sortedTeams.map((team) => (
            <TeamMediaRow
              key={team.rosterId}
              team={team}
              entry={media.get(team.rosterId)}
              playing={playing === team.rosterId}
              onToggleSound={toggleSound}
              onStopSound={stopSound}
              onStatus={onStatus}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function TeamMediaRow({
  team,
  entry,
  playing,
  onToggleSound,
  onStopSound,
  onStatus,
}: {
  team: SettingsTeam;
  entry: OwnerMediaEntry | undefined;
  playing: boolean;
  onToggleSound: (rosterId: number, url: string) => void;
  onStopSound: () => void;
  onStatus: (status: StatusMessage) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imageInputId = useId();
  const soundInputId = useId();
  const errorId = useId();
  const imageUrl = entry?.imageUrl ?? team.avatarUrl;

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onStatus({ tone: 'ok', text: success });
    } catch (caught) {
      setError(errorText(caught, 'Speichern fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  };

  const onFile = (kind: MediaKind) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (kind === 'sound' && playing) onStopSound();
    const label = kind === 'image' ? 'Bild' : 'Sound';
    void run(() => (kind === 'image' ? saveImage(team.rosterId, file) : saveSound(team.rosterId, file)), `${label} für ${team.teamName} gespeichert.`);
  };

  return (
    <li className="wps-team" aria-describedby={error ? errorId : undefined}>
      <div className="wps-team-identity">
        {imageUrl ? (
          <img src={imageUrl} alt="" className="wps-team-avatar" />
        ) : (
          <div className="wps-team-avatar wps-team-avatar-fallback" aria-hidden="true">
            {initials(team.teamName)}
          </div>
        )}
        <div className="wps-team-names">
          <span className="wps-team-name">{team.teamName}</span>
          <span className="muted">{team.ownerName}</span>
          <span className={`wps-badge${entry?.imageUrl ? ' wps-badge-custom' : ''}`}>{entry?.imageUrl ? 'Eigenes Bild' : 'Sleeper-Bild'}</span>
        </div>
      </div>

      <div className="wps-team-media">
        <div className="wps-media-group" role="group" aria-label={`Bild für ${team.teamName}`}>
          <span className="wps-media-label">Bild</span>
          <div className="wps-media-actions">
            <label className={`btn btn-ghost wps-btn wps-btn-small wps-file${busy ? ' wps-file-disabled' : ''}`} htmlFor={imageInputId}>
              {entry?.imageUrl ? 'Ersetzen' : 'Hochladen'}
              <input
                id={imageInputId}
                type="file"
                accept={MEDIA_ACCEPT.image}
                className="wps-sr-only"
                disabled={busy}
                aria-label={`Bild für ${team.teamName} ${entry?.imageUrl ? 'ersetzen' : 'hochladen'}`}
                onChange={onFile('image')}
              />
            </label>
            {entry?.imageUrl && (
              <button
                type="button"
                className="btn btn-ghost wps-btn wps-btn-small"
                disabled={busy}
                aria-label={`Bild für ${team.teamName} entfernen`}
                onClick={() => void run(() => removeImage(team.rosterId), `Bild für ${team.teamName} entfernt.`)}
              >
                Entfernen
              </button>
            )}
          </div>
          {entry?.imageName && <span className="wps-file-name">{entry.imageName}</span>}
        </div>

        <div className="wps-media-group" role="group" aria-label={`Sound für ${team.teamName}`}>
          <span className="wps-media-label">Sound</span>
          <div className="wps-media-actions">
            {entry?.soundUrl && (
              <button
                type="button"
                className={`btn btn-ghost wps-btn wps-btn-small wps-play${playing ? ' wps-play-active' : ''}`}
                aria-label={`Sound für ${team.teamName} ${playing ? 'stoppen' : 'abspielen'}`}
                aria-pressed={playing}
                onClick={() => onToggleSound(team.rosterId, entry.soundUrl!)}
              >
                {playing ? '■ Stopp' : '▶ Abspielen'}
              </button>
            )}
            <label className={`btn btn-ghost wps-btn wps-btn-small wps-file${busy ? ' wps-file-disabled' : ''}`} htmlFor={soundInputId}>
              {entry?.soundUrl ? 'Ersetzen' : 'Hochladen'}
              <input
                id={soundInputId}
                type="file"
                accept={MEDIA_ACCEPT.sound}
                className="wps-sr-only"
                disabled={busy}
                aria-label={`Sound für ${team.teamName} ${entry?.soundUrl ? 'ersetzen' : 'hochladen'}`}
                onChange={onFile('sound')}
              />
            </label>
            {entry?.soundUrl && (
              <button
                type="button"
                className="btn btn-ghost wps-btn wps-btn-small"
                disabled={busy}
                aria-label={`Sound für ${team.teamName} entfernen`}
                onClick={() => {
                  if (playing) onStopSound();
                  void run(() => removeSound(team.rosterId), `Sound für ${team.teamName} entfernt.`);
                }}
              >
                Entfernen
              </button>
            )}
          </div>
          {entry?.soundName && <span className="wps-file-name">{entry.soundName}</span>}
        </div>
      </div>

      {error && (
        <p id={errorId} className="wps-team-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function BackupSection({ onStatus }: { onStatus: (status: StatusMessage) => void }) {
  const [busy, setBusy] = useState(false);
  const importInputId = useId();

  const handleExport = async () => {
    setBusy(true);
    try {
      await downloadBackup();
      onStatus({ tone: 'ok', text: 'Backup wurde heruntergeladen.' });
    } catch (caught) {
      onStatus({ tone: 'error', text: errorText(caught, 'Backup konnte nicht erstellt werden.') });
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!window.confirm('Backup importieren? Das ersetzt alle aktuellen Einstellungen, Bilder und Sounds in diesem Browser.')) return;
    setBusy(true);
    try {
      const summary = await importBackup(await file.text());
      const parts = [
        `${summary.features} angepasste Funktionen`,
        `${summary.images} Bilder`,
        `${summary.sounds} Sounds`,
      ];
      const skipped = summary.skipped.length > 0 ? ` ${summary.skipped.length} Einträge übersprungen: ${summary.skipped.join(' ')}` : '';
      onStatus({ tone: summary.skipped.length > 0 ? 'error' : 'ok', text: `Backup importiert: ${parts.join(', ')}.${skipped}` });
    } catch (caught) {
      onStatus({ tone: 'error', text: errorText(caught, 'Import fehlgeschlagen.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id={BACKUP_SECTION_ID} className="wps-section" aria-labelledby={`${BACKUP_SECTION_ID}-title`}>
      <div className="wps-section-head">
        <h2 id={`${BACKUP_SECTION_ID}-title`}>Backup</h2>
        <p className="muted">
          Einstellungen, Bilder und Sounds sind in diesem Browser gespeichert und überstehen Absturz und Neustart. Für ein anderes Gerät oder
          nach dem Löschen der Browserdaten: Backup exportieren und dort importieren.
        </p>
      </div>
      <div className="wps-backup-actions">
        <button type="button" className="btn wps-btn" disabled={busy} onClick={() => void handleExport()}>
          Backup exportieren
        </button>
        <label className={`btn btn-ghost wps-btn wps-file${busy ? ' wps-file-disabled' : ''}`} htmlFor={importInputId}>
          Backup importieren
          <input
            id={importInputId}
            type="file"
            accept="application/json,.json"
            className="wps-sr-only"
            disabled={busy}
            onChange={(event) => void handleImport(event)}
          />
        </label>
      </div>
    </section>
  );
}
