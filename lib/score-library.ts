'use client';

import { buildNxnFilename } from '@/lib/nxn-file';
import { createRandomId } from '@/lib/random-id';
import { createIndexedDbScoreStore, type ScoreStore } from '@/lib/score-store';

/**
 * The score library. The music is in the score store (IndexedDB); `localStorage` holds the list only.
 * `saveLibraryScore` is the one way music gets in: it resolves after the store has written it and
 * rejects when it has not, so nothing may be called saved before that.
 */

export interface LibraryScore {
  id: string;
  name: string;
  /** Name of the additional copy in the .nxn project folder, when there is one. */
  nativeName?: string;
  /**
   * Empty when the music is in the store. Filled only for entries of older versions until the
   * migration has moved them, and where the browser has no IndexedDB.
   */
  xml: string;
  /** Fingerprint of the stored music; tells whether a file opened again is the same score. */
  contentHash?: string;
  format: string;
  sizeBytes: number;
  measures: number;
  parts: number;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
}

export interface SaveLibraryScoreInput {
  id?: string;
  name: string;
  xml: string;
  nativeName?: string | null;
  format?: string;
  favorite?: boolean;
}

const KEY = 'nex-note:score-library';

let store: ScoreStore<LibraryScore> | null | undefined;
/** The list of this window when `localStorage` cannot take it; the store has it as well. */
let unsavedList: LibraryScore[] | null = null;
let hydration: Promise<void> | null = null;
const listeners = new Set<() => void>();

function canUseStorage() {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

function getStore() {
  if (store === undefined) {
    store = typeof indexedDB === 'undefined' ? null : createIndexedDbScoreStore<LibraryScore>();
  }
  return store;
}

/** Tests put another store in place; `undefined` goes back to the default. */
export function setScoreStoreForTests(next: ScoreStore<LibraryScore> | null | undefined) {
  store = next;
  unsavedList = null;
  hydration = null;
}

function parseLibrary(raw: string | null): LibraryScore[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && item.id)
      .map((item) => {
        // The oldest builds stored the whole .nxn payload in the list; its source MusicXML is the music.
        const { nativeProject, ...metadata } = item;
        const nativeName = typeof item.nativeName === 'string'
          ? item.nativeName
          : (nativeProject ? buildNxnFilename(String(item.name ?? 'score')) : undefined);
        const legacyXml = typeof nativeProject?.sourceMusicXml === 'string' ? nativeProject.sourceMusicXml : '';
        return { ...metadata, nativeName, xml: String(item.xml || legacyXml || '') };
      });
  } catch {
    return [];
  }
}

function isQuotaError(error: unknown) {
  const name = (error as { name?: string } | null)?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

/**
 * Write the list. With a store behind it a full `localStorage` costs nothing: the list stays in this
 * window and is rebuilt from the store on the next start. Without a store the error goes to the caller.
 */
function persistList(items: LibraryScore[]) {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    unsavedList = null;
  } catch (error) {
    if (!isQuotaError(error) || !getStore()) throw error;
    unsavedList = items;
  }
  for (const listener of listeners) listener();
}

function readList(): LibraryScore[] {
  if (!canUseStorage()) return [];
  return unsavedList ?? parseLibrary(localStorage.getItem(KEY));
}

/** Fingerprint of the music (FNV-1a over two lanes); not for security. */
export function hashScoreXml(xml: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let index = 0; index < xml.length; index += 1) {
    const code = xml.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b + code, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${xml.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

function getFormatFromName(name: string, fallback?: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext) return ext;
  return fallback?.toLowerCase() ?? 'musicxml';
}

function summarizeXml(xml: string) {
  return {
    measures: xml.includes('<part ')
      ? (xml.slice(xml.indexOf('<part '), xml.indexOf('</part>') + 1 || undefined).match(/<measure\b/g) ?? []).length
      : (xml.match(/<measure\b/g) ?? []).length,
    parts: (xml.match(/<score-part\b/g) ?? []).length || (xml.match(/<part\b/g) ?? []).length,
    sizeBytes: new Blob([xml]).size,
  };
}

export function getLibraryScores(): LibraryScore[] {
  return readList().sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

/** Called after every change of the list in this window. Returns the function that stops it. */
export function subscribeToLibrary(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * The entry a score that is being opened belongs to, before anything is written. The same music under
 * the same name is the same entry. Other music under a name that is taken gets an entry of its own:
 * opening `song.musicxml` again must not overwrite the edited `song.musicxml` in the library.
 */
export function resolveLibraryScoreId(input: { name: string; xml: string }) {
  const contentHash = hashScoreXml(input.xml);
  const same = readList().find((item) => item.name === input.name && (
    item.contentHash ? item.contentHash === contentHash : Boolean(item.xml) && item.xml === input.xml
  ));
  return same?.id ?? createRandomId();
}

/** Store a score. Resolves with its entry once the music is written; rejects when it is not. */
export async function saveLibraryScore(input: SaveLibraryScoreInput): Promise<LibraryScore> {
  const now = Date.now();
  const id = input.id ?? resolveLibraryScoreId(input);
  const existing = readList().find((item) => item.id === id);
  const scoreStore = getStore();
  const entry: LibraryScore = {
    id,
    name: input.name,
    nativeName: input.nativeName === null ? undefined : input.nativeName ?? existing?.nativeName,
    xml: scoreStore ? '' : input.xml,
    contentHash: hashScoreXml(input.xml),
    format: input.format?.toLowerCase() ?? getFormatFromName(input.name, existing?.format),
    ...summarizeXml(input.xml),
    favorite: input.favorite ?? existing?.favorite ?? false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    lastOpenedAt: now,
  };
  await scoreStore?.write([{ entry, xml: input.xml }]);
  // Read the list again: it may have changed while the music was written.
  persistList([entry, ...readList().filter((item) => item.id !== id)]);
  return entry;
}

/** The music of an entry, or null when it is nowhere in this browser. */
export async function readLibraryScoreXml(score: Pick<LibraryScore, 'id' | 'xml'>): Promise<string | null> {
  return (await getStore()?.readXml(score.id)) ?? (score.xml || null);
}

/**
 * Once per start: move music that older versions kept in `localStorage` into the store, and put
 * entries back into the list that only the store has. The old copy goes only after the write is complete.
 */
export function hydrateLibrary(): Promise<void> {
  hydration ??= (async () => {
    const scoreStore = getStore();
    if (!scoreStore || !canUseStorage()) return;
    const stored = await scoreStore.readEntries();
    const storedIds = new Set(stored.map((entry) => entry.id));
    const legacy = readList().filter((item) => item.xml && !storedIds.has(item.id));
    const migrated = legacy.map((item) => ({ ...item, xml: '', contentHash: hashScoreXml(item.xml) }));
    if (legacy.length > 0) {
      await scoreStore.write(migrated.map((entry, index) => ({ entry, xml: legacy[index].xml })));
    }
    const inStore = new Map([...stored, ...migrated].map((entry) => [entry.id, entry]));
    const list = readList();
    const listed = new Set(list.map((item) => item.id));
    const missing = [...inStore.values()].filter((entry) => !listed.has(entry.id));
    if (missing.length === 0 && !list.some((item) => item.xml && inStore.has(item.id))) return;
    persistList([
      ...list.map((item) => (item.xml && inStore.has(item.id)
        ? { ...item, xml: '', contentHash: inStore.get(item.id)!.contentHash }
        : item)),
      ...missing,
    ]);
  })().catch((error) => {
    // Nothing was removed: the old entries still open from the list. Try again on the next call.
    hydration = null;
    throw error;
  });
  return hydration;
}

async function updateEntry(id: string, change: (entry: LibraryScore) => LibraryScore) {
  const items = readList();
  const existing = items.find((item) => item.id === id);
  if (!existing) return;
  const next = change(existing);
  persistList(items.map((item) => (item.id === id ? next : item)));
  if (!next.xml) await getStore()?.writeEntries([next]);
}

export function touchLibraryScore(id: string) {
  return updateEntry(id, (entry) => ({ ...entry, lastOpenedAt: Date.now() }));
}

export function toggleLibraryFavorite(id: string) {
  return updateEntry(id, (entry) => ({ ...entry, favorite: !entry.favorite }));
}

export async function deleteLibraryScore(id: string) {
  await getStore()?.remove([id]);
  persistList(readList().filter((item) => item.id !== id));
}

export async function clearLibraryScores() {
  if (!canUseStorage()) return;
  const scoreStore = getStore();
  if (scoreStore) await scoreStore.remove((await scoreStore.readEntries()).map((entry) => entry.id));
  localStorage.removeItem(KEY);
  unsavedList = null;
  for (const listener of listeners) listener();
}
