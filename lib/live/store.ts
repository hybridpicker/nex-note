import type { Drawing } from '@/lib/live/draw';
import type { FileRecord, LiveScore, LiveStore, Music } from '@/lib/live/library';

/** Where Nex Note Live keeps everything, in a database of its own beside the one of the editor. */

const DB_NAME = 'nex-note-live';
const STORES = ['files', 'music', 'drawings', 'state'] as const;
type StoreName = typeof STORES[number];

export interface LiveDatabase extends LiveStore {
  drawing(key: string): Promise<Drawing | null>;
  putDrawing(key: string, drawing: Drawing): Promise<void>;
  state<T>(key: string): Promise<T | null>;
  saveState(key: string, value: unknown): Promise<void>;
  /** Of these hashes, those whose music is not there. */
  missingMusic(hashes: Iterable<string>): Promise<string[]>;
  /** Drops music and drawings that nothing shows any more. */
  tidy(hashes: ReadonlySet<string>, keepDrawing: (key: string) => boolean): Promise<void>;
  /** Forgets the folder, when another one is chosen. Setlists stay. */
  forgetFiles(): Promise<void>;
}

export function openLiveDatabase(): LiveDatabase {
  let connection: Promise<IDBDatabase> | null = null;
  const connect = () => {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => { for (const name of STORES) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name); };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => { connection = null; };
        db.onversionchange = () => { db.close(); connection = null; };
        resolve(db);
      };
    });
    connection.catch(() => { connection = null; });
    return connection;
  };

  async function run<T>(names: StoreName[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
    const db = await connect();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' });
      const request = work(tx);
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onabort = () => reject(tx.error ?? new Error('The write was aborted.'));
      tx.onerror = () => reject(tx.error);
    });
  }
  const read = async <T>(name: StoreName, key: string) => ((await run<unknown>([name], 'readonly', (tx) => tx.objectStore(name).get(key))) as T | undefined) ?? null;

  return {
    files: async () => (await run<FileRecord[]>(['files'], 'readonly', (tx) => tx.objectStore('files').getAll())) ?? [],
    async putFile(record, music) {
      await run(['files', 'music'], 'readwrite', (tx) => {
        if (music && record.music) tx.objectStore('music').put(music, record.music.hash);
        tx.objectStore('files').put(record, record.id);
      });
    },
    async removeFiles(ids) { await run(['files'], 'readwrite', (tx) => { for (const id of ids) tx.objectStore('files').delete(id); }); },
    music: (hash) => read<Music>('music', hash),
    scores: async () => (await read<LiveScore[]>('state', 'scores')) ?? [],
    async saveScores(scores) { await run(['state'], 'readwrite', (tx) => { tx.objectStore('state').put(scores, 'scores'); }); },
    drawing: (key) => read<Drawing>('drawings', key),
    async putDrawing(key, drawing) { await run(['drawings'], 'readwrite', (tx) => { tx.objectStore('drawings').put(drawing, key); }); },
    state: <T>(key: string) => read<T>('state', key),
    async saveState(key, value) { await run(['state'], 'readwrite', (tx) => { tx.objectStore('state').put(value, key); }); },
    async missingMusic(hashes) {
      const keys = new Set((await run<IDBValidKey[]>(['music'], 'readonly', (tx) => tx.objectStore('music').getAllKeys())) ?? []);
      return [...hashes].filter((hash) => !keys.has(hash));
    },
    async tidy(hashes, keepDrawing) {
      const keys = async (name: StoreName) => ((await run<IDBValidKey[]>([name], 'readonly', (tx) => tx.objectStore(name).getAllKeys())) ?? []).map(String);
      const music = (await keys('music')).filter((key) => !hashes.has(key));
      const drawings = (await keys('drawings')).filter((key) => !keepDrawing(key));
      if (!music.length && !drawings.length) return;
      await run(['music', 'drawings'], 'readwrite', (tx) => {
        for (const key of music) tx.objectStore('music').delete(key);
        for (const key of drawings) tx.objectStore('drawings').delete(key);
      });
    },
    async forgetFiles() {
      await run(['files', 'state'], 'readwrite', (tx) => { tx.objectStore('files').clear(); tx.objectStore('state').delete('scores'); });
    },
  };
}
