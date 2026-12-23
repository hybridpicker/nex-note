/**
 * Where the music of the library lives: complete, in IndexedDB, until the user deletes it.
 *
 * Two object stores share one transaction per write, so a score is either stored with its list entry
 * or not at all: `music` holds the MusicXML, `entries` the small list entry. The list can therefore be
 * rebuilt when `localStorage`, which only caches it, is full or was cleared.
 */

const DB_NAME = 'nex-note-library';
const DB_VERSION = 1;
const ENTRIES = 'entries';
const MUSIC = 'music';

export interface StoredEntry {
  id: string;
}

export interface ScoreStore<Entry extends StoredEntry = StoredEntry> {
  /**
   * Resolves after the write is complete, rejects when it is not. With an open connection the write is
   * handed to the browser before this returns, so it finishes even when the page blocks right after.
   */
  write(records: Array<{ entry: Entry; xml: string }>): Promise<void>;
  /** Update list entries and leave the music alone. */
  writeEntries(entries: Entry[]): Promise<void>;
  readXml(id: string): Promise<string | null>;
  readEntries(): Promise<Entry[]>;
  remove(ids: string[]): Promise<void>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRIES)) db.createObjectStore(ENTRIES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(MUSIC)) db.createObjectStore(MUSIC);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The score library is locked by another window.'));
  });
}

export function createIndexedDbScoreStore<Entry extends StoredEntry>(): ScoreStore<Entry> {
  let connection: Promise<IDBDatabase> | null = null;
  let database: IDBDatabase | null = null;

  function connect() {
    if (!connection) {
      connection = openDatabase().then((db) => {
        // The browser may close the connection (storage cleared, newer version in another tab).
        const forget = () => { connection = null; database = null; };
        db.onclose = forget;
        db.onversionchange = () => { db.close(); forget(); };
        database = db;
        return db;
      });
      connection.catch(() => { connection = null; });
    }
    return connection;
  }

  function transact<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
    return database ? transactOn(database, mode, run) : connect().then((db) => transactOn(db, mode, run));
  }

  function transactOn<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (tx: IDBTransaction) => IDBRequest<T> | void) {
    return new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction([ENTRIES, MUSIC], mode);
      let request: IDBRequest<T> | void;
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onabort = () => reject(tx.error ?? new Error('The library write was aborted.'));
      tx.onerror = () => reject(tx.error);
      try {
        request = run(tx);
        // Without this the transaction waits for the page to answer its events before it commits.
        if (mode === 'readwrite') tx.commit?.();
      } catch (error) {
        reject(error);
        try { tx.abort(); } catch { /* already finished */ }
      }
    });
  }

  return {
    async write(records) {
      await transact('readwrite', (tx) => {
        for (const { entry, xml } of records) {
          tx.objectStore(MUSIC).put(xml, entry.id);
          tx.objectStore(ENTRIES).put(entry);
        }
      });
    },
    async writeEntries(entries) {
      await transact('readwrite', (tx) => {
        for (const entry of entries) tx.objectStore(ENTRIES).put(entry);
      });
    },
    async readXml(id) {
      const xml = await transact<unknown>('readonly', (tx) => tx.objectStore(MUSIC).get(id));
      return typeof xml === 'string' && xml ? xml : null;
    },
    async readEntries() {
      return (await transact<Entry[]>('readonly', (tx) => tx.objectStore(ENTRIES).getAll())) ?? [];
    },
    async remove(ids) {
      await transact('readwrite', (tx) => {
        for (const id of ids) {
          tx.objectStore(ENTRIES).delete(id);
          tx.objectStore(MUSIC).delete(id);
        }
      });
    },
  };
}
