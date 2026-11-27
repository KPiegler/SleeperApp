import { useEffect, useState } from 'react';
import type { OwnerMedia } from '../show/model';

/**
 * Eigene Bilder und Einlauf-Sounds pro Fantasy-Team, dauerhaft im Browser (IndexedDB) gespeichert,
 * damit sie Absturz und Neustart überleben.
 */

export interface OwnerMediaRecord {
  rosterId: number;
  image?: Blob;
  sound?: Blob;
  imageName?: string;
  soundName?: string;
  updatedAt: number;
}

export interface OwnerMediaEntry extends OwnerMedia {
  imageName: string | null;
  soundName: string | null;
}

export type MediaKind = 'image' | 'sound';

export const MAX_MEDIA_BYTES = 3 * 1024 * 1024;

const MEDIA_RULES: Record<MediaKind, { mimeTypes: string[]; extensions: string[]; label: string; formats: string }> = {
  image: {
    mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'],
    extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'],
    label: 'Bildformat',
    formats: 'PNG, JPG, WebP, GIF oder SVG',
  },
  sound: {
    mimeTypes: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/x-aac'],
    extensions: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac'],
    label: 'Soundformat',
    formats: 'MP3, WAV, OGG, M4A oder AAC',
  },
};

/** `accept`-Filter für `<input type="file">`. */
export const MEDIA_ACCEPT: Record<MediaKind, string> = {
  image: [...MEDIA_RULES.image.mimeTypes, ...MEDIA_RULES.image.extensions.map((extension) => `.${extension}`)].join(','),
  sound: [...MEDIA_RULES.sound.mimeTypes, ...MEDIA_RULES.sound.extensions.map((extension) => `.${extension}`)].join(','),
};

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

function fileExtension(name: string | undefined): string {
  const dot = name?.lastIndexOf('.') ?? -1;
  return dot >= 0 && name ? name.slice(dot + 1).toLowerCase() : '';
}

/** Liefert eine deutsche Fehlermeldung oder `null`, wenn die Datei passt. */
export function validateMediaFile(kind: MediaKind, candidate: { name?: string; type: string; size: number }): string | null {
  const rules = MEDIA_RULES[kind];
  const type = candidate.type.toLowerCase();
  // Manche Browser liefern für m4a/aac keinen oder einen generischen Typ - dann entscheidet die Endung.
  const typeKnown = type !== '' && type !== 'application/octet-stream';
  const formatOk = typeKnown ? rules.mimeTypes.includes(type) : rules.extensions.includes(fileExtension(candidate.name));
  if (!formatOk) return `Dieses ${rules.label} wird nicht unterstützt. Erlaubt sind ${rules.formats}.`;
  if (candidate.size <= 0) return 'Die Datei ist leer.';
  if (candidate.size > MAX_MEDIA_BYTES) {
    const megabytes = (candidate.size / 1024 / 1024).toFixed(1).replace('.', ',');
    return `Die Datei ist ${megabytes} MB groß. Erlaubt sind höchstens 3 MB.`;
  }
  return null;
}

const DB_NAME = 'watchparty-media';
const DB_VERSION = 1;
const STORE_NAME = 'ownerMedia';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('Dieser Browser kann keine Medien speichern (IndexedDB fehlt).'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'rosterId' });
      };
      request.onsuccess = () => {
        const database = request.result;
        // Neuere Version in einem anderen Tab: Verbindung freigeben, beim nächsten Zugriff neu öffnen.
        database.onversionchange = () => {
          database.close();
          dbPromise = null;
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error ?? new Error('Medienspeicher konnte nicht geöffnet werden.'));
    }).catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

/** Führt `work` in einer Transaktion aus und löst erst nach `complete` auf. */
async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const database = await openDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = work(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error ?? new Error('Medienspeicher-Fehler.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Speichern abgebrochen (Speicher voll?).'));
  });
}

const listeners = new Set<() => void>();

export function subscribeMedia(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  listeners.forEach((listener) => listener());
}

let persistRequested = false;

/** Bittet den Browser, die Daten nicht bei Speicherknappheit zu löschen (nur sicherer Kontext, localhost zählt). */
async function requestPersistentStorage() {
  if (persistRequested) return;
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!storage || typeof storage.persist !== 'function') return;
  persistRequested = true;
  try {
    await storage.persist();
  } catch {
    // Kein Problem: Daten bleiben trotzdem gespeichert, nur ohne Schutz vor Räumung
  }
}

export async function getAllMedia(): Promise<OwnerMediaRecord[]> {
  return (await withStore<OwnerMediaRecord[]>('readonly', (store) => store.getAll())) ?? [];
}

/** Liest, ändert und schreibt den Datensatz eines Teams in einer Transaktion; leere Datensätze werden gelöscht. */
async function updateRecord(rosterId: number, change: (record: OwnerMediaRecord) => OwnerMediaRecord) {
  await withStore('readwrite', (store) => {
    const getRequest = store.get(rosterId);
    getRequest.onsuccess = () => {
      const existing = getRequest.result as OwnerMediaRecord | undefined;
      const next = change({ ...(existing ?? { rosterId }), updatedAt: Date.now() });
      if (next.image || next.sound) store.put(next);
      else store.delete(rosterId);
    };
  });
  notify();
}

async function saveMedia(kind: MediaKind, rosterId: number, file: File) {
  const error = validateMediaFile(kind, file);
  if (error) throw new MediaValidationError(error);
  void requestPersistentStorage();
  await updateRecord(rosterId, (record) =>
    kind === 'image' ? { ...record, image: file, imageName: file.name } : { ...record, sound: file, soundName: file.name },
  );
}

export function saveImage(rosterId: number, file: File): Promise<void> {
  return saveMedia('image', rosterId, file);
}

export function saveSound(rosterId: number, file: File): Promise<void> {
  return saveMedia('sound', rosterId, file);
}

export function removeImage(rosterId: number): Promise<void> {
  return updateRecord(rosterId, ({ image: _image, imageName: _imageName, ...rest }) => rest);
}

export function removeSound(rosterId: number): Promise<void> {
  return updateRecord(rosterId, ({ sound: _sound, soundName: _soundName, ...rest }) => rest);
}

/** Ersetzt alle gespeicherten Medien in einer Transaktion (Backup-Import). */
export async function replaceAllMedia(records: OwnerMediaRecord[]): Promise<void> {
  if (records.length > 0) void requestPersistentStorage();
  await withStore('readwrite', (store) => {
    store.clear();
    records.forEach((record) => store.put(record));
  });
  notify();
}

/**
 * Medien aller Teams als Object-URLs (für `<img>`/`<audio>`). URLs werden bei jeder Änderung und beim
 * Unmount wieder freigegeben.
 */
export function useOwnerMedia(): Map<number, OwnerMediaEntry> {
  const [media, setMedia] = useState<Map<number, OwnerMediaEntry>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    let latestLoad = 0;
    let createdUrls: string[] = [];

    const releaseUrls = () => {
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
      createdUrls = [];
    };

    const load = async () => {
      const loadNumber = ++latestLoad;
      let records: OwnerMediaRecord[];
      try {
        records = await getAllMedia();
      } catch {
        records = [];
      }
      if (cancelled || loadNumber !== latestLoad) return;
      releaseUrls();
      const next = new Map<number, OwnerMediaEntry>();
      for (const record of records) {
        const imageUrl = record.image ? URL.createObjectURL(record.image) : null;
        const soundUrl = record.sound ? URL.createObjectURL(record.sound) : null;
        if (imageUrl) createdUrls.push(imageUrl);
        if (soundUrl) createdUrls.push(soundUrl);
        next.set(record.rosterId, {
          imageUrl,
          soundUrl,
          imageName: record.imageName ?? null,
          soundName: record.soundName ?? null,
        });
      }
      setMedia(next);
    };

    void load();
    const unsubscribe = subscribeMedia(() => void load());
    return () => {
      cancelled = true;
      unsubscribe();
      releaseUrls();
    };
  }, []);

  return media;
}
