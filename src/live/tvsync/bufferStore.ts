import { createIdbStore } from '../../lib/idbStore';
import type { EspnScoreboard } from '../../api/espn';
import type { SleeperMatchup } from '../../api/types';
import type { SerializedKeyedTimeline, TimelineEntry } from './timeline';

/**
 * Gespeicherter TV-Sync-Puffer: was die Show in den nächsten Sekunden noch zeigen muss. Überlebt
 * einen Reload, damit danach nicht der aktuelle (dem TV vorauseilende) Stand erscheint.
 * Play-by-Play wird nicht gespeichert - ESPN liefert die Historie mit Snap-Zeiten ohnehin neu.
 */
export interface SerializedBuffer {
  scoreboards: Record<string, TimelineEntry<EspnScoreboard>[]>;
  matchups: Record<string, TimelineEntry<SleeperMatchup[]>[]>;
  weekStats: Record<string, SerializedKeyedTimeline<Record<string, number>>>;
}

interface StoredBuffer {
  key: 'current';
  scope: string;
  savedAt: number;
  buffer: SerializedBuffer;
}

/** Älterer Puffer passt nicht mehr zu einer realistischen TV-Verzögerung. */
export const BUFFER_MAX_AGE_MS = 30 * 60 * 1000;

const bufferDatabase = createIdbStore({
  databaseName: 'watchparty-tvsync',
  version: 1,
  storeName: 'buffers',
  keyPath: 'key',
  messages: {
    unavailable: 'Dieser Browser kann den TV-Puffer nicht speichern (IndexedDB fehlt).',
    openFailed: 'TV-Puffer konnte nicht geöffnet werden.',
    failed: 'TV-Puffer-Fehler.',
    aborted: 'TV-Puffer: Speichern abgebrochen (Speicher voll?).',
  },
});

/** Es gibt immer nur einen Puffer (den des laufenden Spieltags); ein neuer ersetzt den alten. */
export async function saveBuffer(scope: string, buffer: SerializedBuffer, savedAt: number): Promise<void> {
  const record: StoredBuffer = { key: 'current', scope, savedAt, buffer };
  await bufferDatabase.run('readwrite', (store) => {
    store.put(record);
  });
}

export async function loadBuffer(scope: string, realNow: number): Promise<SerializedBuffer | null> {
  const record = await bufferDatabase.run<StoredBuffer | undefined>('readonly', (store) => store.get('current'));
  if (!record || record.scope !== scope || realNow - record.savedAt > BUFFER_MAX_AGE_MS) return null;
  return record.buffer;
}

export async function clearBuffer(): Promise<void> {
  await bufferDatabase.run('readwrite', (store) => {
    store.clear();
  });
}

export interface BufferPersistence {
  load(scope: string, realNow: number): Promise<SerializedBuffer | null>;
  save(scope: string, buffer: SerializedBuffer, savedAt: number): Promise<void>;
}

export const indexedDbBufferPersistence: BufferPersistence = { load: loadBuffer, save: saveBuffer };
