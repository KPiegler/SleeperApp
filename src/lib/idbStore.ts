/**
 * Ein IndexedDB-Object-Store mit lazy geöffneter, wiederverwendeter Verbindung. Jeder Zugriff läuft
 * in einer eigenen Transaktion und löst erst nach `complete` auf (dann sind die Daten wirklich da).
 */
export interface IdbStore {
  run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined>;
}

export function createIdbStore(options: {
  databaseName: string;
  version: number;
  storeName: string;
  keyPath: string;
  messages: { unavailable: string; openFailed: string; failed: string; aborted: string };
}): IdbStore {
  const { databaseName, version, storeName, keyPath, messages } = options;
  let databasePromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (!databasePromise) {
      databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error(messages.unavailable));
          return;
        }
        const request = indexedDB.open(databaseName, version);
        request.onupgradeneeded = () => {
          request.result.createObjectStore(storeName, { keyPath });
        };
        request.onsuccess = () => {
          const database = request.result;
          // Neuere Version in einem anderen Tab: Verbindung freigeben, beim nächsten Zugriff neu öffnen.
          database.onversionchange = () => {
            database.close();
            databasePromise = null;
          };
          resolve(database);
        };
        request.onerror = () => reject(request.error ?? new Error(messages.openFailed));
      }).catch((error: unknown) => {
        databasePromise = null;
        throw error;
      });
    }
    return databasePromise;
  };

  return {
    async run(mode, work) {
      const database = await open();
      return new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = work(transaction.objectStore(storeName));
        transaction.oncomplete = () => resolve(request ? request.result : undefined);
        transaction.onerror = () => reject(transaction.error ?? new Error(messages.failed));
        transaction.onabort = () => reject(transaction.error ?? new Error(messages.aborted));
      });
    },
  };
}
