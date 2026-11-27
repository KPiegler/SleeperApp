import { getAllMedia, replaceAllMedia, validateMediaFile } from './mediaStore';
import type { MediaKind, OwnerMediaRecord } from './mediaStore';
import { exportSettingsOverrides, importSettingsOverrides } from './store';
import type { SettingsOverrides } from './store';

/**
 * Sicherung aller Watchparty-Einstellungen inkl. Bilder und Sounds als eine JSON-Datei,
 * um sie auf ein anderes Gerät oder nach dem Löschen der Browserdaten zurückzuspielen.
 */

const BACKUP_VERSION = 1;

export interface BackupMediaEntry {
  image?: string;
  sound?: string;
  names: { image?: string; sound?: string };
}

export interface WatchpartyBackup {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  settings: SettingsOverrides;
  media: Record<string, BackupMediaEntry>;
}

export interface ImportSummary {
  /** Features mit eigenen Einstellungen. */
  features: number;
  /** Teams mit mindestens einem Bild oder Sound. */
  teams: number;
  images: number;
  sounds: number;
  /** Übersprungene, ungültige Einträge (deutsche Begründung). */
  skipped: string[];
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const BASE64_CHUNK = 0x8000;

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

const DATA_URL_PATTERN = /^data:([^;,]*)(?:;[^;,]*)*;base64,([A-Za-z0-9+/]*={0,2})$/;

/** Wandelt eine base64-Data-URL zurück in einen Blob, `null` bei ungültiger Eingabe. */
export function dataUrlToBlob(value: unknown): Blob | null {
  if (typeof value !== 'string') return null;
  const match = DATA_URL_PATTERN.exec(value);
  if (!match) return null;
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: match[1] });
  } catch {
    return null;
  }
}

export function backupFileName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `watchparty-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

export async function exportBackup(): Promise<WatchpartyBackup> {
  const media: Record<string, BackupMediaEntry> = {};
  for (const record of await getAllMedia()) {
    const entry: BackupMediaEntry = { names: {} };
    if (record.image) {
      entry.image = await blobToDataUrl(record.image);
      entry.names.image = record.imageName;
    }
    if (record.sound) {
      entry.sound = await blobToDataUrl(record.sound);
      entry.names.sound = record.soundName;
    }
    media[String(record.rosterId)] = entry;
  }
  return { version: BACKUP_VERSION, exportedAt: new Date().toISOString(), settings: exportSettingsOverrides(), media };
}

/** Exportiert und startet den Download als `watchparty-backup-YYYY-MM-DD.json`. */
export async function downloadBackup(): Promise<void> {
  const backup = await exportBackup();
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = backupFileName();
  document.body.append(link);
  link.click();
  link.remove();
  // Erst freigeben, wenn der Browser den Download übernommen hat.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const KIND_LABELS: Record<MediaKind, string> = { image: 'Bild', sound: 'Sound' };

function decodeMedia(kind: MediaKind, value: unknown, name: unknown, teamLabel: string, skipped: string[]): { blob: Blob; name: string } | null {
  if (value === undefined) return null;
  const blob = dataUrlToBlob(value);
  if (!blob) {
    skipped.push(`${teamLabel}: ${KIND_LABELS[kind]} übersprungen (Daten beschädigt).`);
    return null;
  }
  const fileName = typeof name === 'string' && name.trim() !== '' ? name : KIND_LABELS[kind];
  const error = validateMediaFile(kind, { name: fileName, type: blob.type, size: blob.size });
  if (error) {
    skipped.push(`${teamLabel}: ${KIND_LABELS[kind]} übersprungen (${error})`);
    return null;
  }
  return { blob, name: fileName };
}

function parseInput(input: unknown): Record<string, unknown> {
  let parsed = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new BackupError('Die Datei ist kein gültiges JSON.');
    }
  }
  if (!isPlainObject(parsed) || !('version' in parsed)) {
    throw new BackupError('Das ist keine Watchparty-Sicherung.');
  }
  if (parsed.version !== BACKUP_VERSION) {
    throw new BackupError(`Unbekannte Version der Sicherung (${String(parsed.version)}).`);
  }
  if (!isPlainObject(parsed.settings)) {
    throw new BackupError('Die Sicherung enthält keine gültigen Einstellungen.');
  }
  if (parsed.media !== undefined && !isPlainObject(parsed.media)) {
    throw new BackupError('Die Medien in der Sicherung sind beschädigt.');
  }
  return parsed;
}

/**
 * Prüft die Sicherung vollständig und ersetzt erst dann Einstellungen und Medien.
 * Bei einer unbrauchbaren Datei wirft es `BackupError` und lässt alles unverändert.
 */
export async function importBackup(input: unknown): Promise<ImportSummary> {
  const backup = parseInput(input);
  const skipped: string[] = [];
  const records: OwnerMediaRecord[] = [];
  let images = 0;
  let sounds = 0;

  for (const [key, rawEntry] of Object.entries(isPlainObject(backup.media) ? backup.media : {})) {
    const rosterId = Number(key);
    const teamLabel = `Team ${key}`;
    if (!/^\d+$/.test(key) || !Number.isSafeInteger(rosterId) || !isPlainObject(rawEntry)) {
      skipped.push(`${teamLabel}: Eintrag übersprungen (ungültig).`);
      continue;
    }
    const names = isPlainObject(rawEntry.names) ? rawEntry.names : {};
    const image = decodeMedia('image', rawEntry.image, names.image, teamLabel, skipped);
    const sound = decodeMedia('sound', rawEntry.sound, names.sound, teamLabel, skipped);
    if (!image && !sound) continue;
    const record: OwnerMediaRecord = { rosterId, updatedAt: Date.now() };
    if (image) {
      record.image = image.blob;
      record.imageName = image.name;
      images += 1;
    }
    if (sound) {
      record.sound = sound.blob;
      record.soundName = sound.name;
      sounds += 1;
    }
    records.push(record);
  }

  // Medien zuerst: scheitert der Speicher, bleiben auch die Einstellungen unverändert.
  await replaceAllMedia(records);
  const features = importSettingsOverrides(backup.settings);
  return { features, teams: records.length, images, sounds, skipped };
}
