'use client';

import { buildNxnFilename } from '@/lib/nxn-file';
import { createRandomId } from '@/lib/random-id';
import { createIndexedDbScoreStore, type ScoreStore } from '@/lib/score-store';

/**
 * The score library. The music is in the score store (IndexedDB); `localStorage` holds the list only.
 * `saveLibraryScore` is the one way music gets in: it resolves after the store has written it and
 * rejects when it has not, so nothing may be called saved before that.
 */

export interface LibraryScoreFile {
  id: string;
  name: string;
  format: string;
}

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
  /** The file of the desktop app that Save writes to, chosen with Save As. */
  file?: LibraryScoreFile;
  /** Set while the entry is in the trash. */
  trashedAt?: number;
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
  file?: LibraryScoreFile;
}

const KEY = 'nex-note:score-library';
/** Scores deleted for good, so that a shared folder does not bring them back. */
const DELETED_KEY = 'nex-note:deleted-scores';
const MAX_DELETED = 2000;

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
  return readList().filter((item) => !item.trashedAt).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export function getTrashedScores(): LibraryScore[] {
  return readList().filter((item) => item.trashedAt).sort((a, b) => b.trashedAt! - a.trashedAt!);
}

export function getLibraryScore(id: string) {
  return readList().find((item) => item.id === id) ?? null;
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
export function resolveLibraryScoreId(input: { name: string; xml: string; /** The file as this app writes it: that is what the library holds once a score is open. */ written?: () => string | null | undefined }) {
  const named = readList().filter((item) => item.name === input.name);
  const holding = (xml: string) => {
    const contentHash = hashScoreXml(xml);
    return named.find((item) => (item.contentHash ? item.contentHash === contentHash : Boolean(item.xml) && item.xml === xml));
  };
  const same = holding(input.xml);
  if (same || !named.length) return same?.id ?? createRandomId();
  const written = input.written?.();
  return (written ? holding(written) : undefined)?.id ?? createRandomId();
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
    ...((input.file ?? existing?.file) ? { file: input.file ?? existing?.file } : {}),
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

/**
 * Add scores another library of this device held. Nothing that is already here changes: the same music
 * under the same name is skipped, and an id that is taken gets a new one. Returns how many were added.
 */
export async function addFormerLibrary(raw: unknown): Promise<number> {
  await hydrateLibrary();
  const scoreStore = getStore();
  if (!scoreStore) return 0;
  const signature = (name: string, contentHash?: string) => `${contentHash}\n${name}`;
  const known = readList();
  const ids = new Set(known.map((item) => item.id));
  const signatures = new Set(known.map((item) => signature(item.name, item.contentHash)));
  const added: Array<{ entry: LibraryScore; xml: string }> = [];
  for (const item of parseLibrary(JSON.stringify(raw ?? []))) {
    const contentHash = hashScoreXml(item.xml);
    if (!item.xml || signatures.has(signature(item.name, contentHash))) continue;
    const id = ids.has(item.id) ? createRandomId() : item.id;
    ids.add(id);
    signatures.add(signature(item.name, contentHash));
    added.push({ entry: { ...item, id, xml: '', contentHash }, xml: item.xml });
  }
  if (added.length === 0) return 0;
  await scoreStore.write(added);
  persistList([...readList(), ...added.map(({ entry }) => entry)]);
  return added.length;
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

export function setLibraryScoreFile(id: string, file: LibraryScoreFile) {
  return updateEntry(id, (entry) => ({ ...entry, file }));
}

/** Into the trash or back. The music stays; saving a score that is in the trash brings it back too. */
export async function setLibraryScoresTrashed(ids: string[], trashed: boolean) {
  const wanted = new Set(ids);
  const trashedAt = trashed ? Date.now() : undefined;
  const next = readList().map((item) => (wanted.has(item.id) ? { ...item, trashedAt } : item));
  await getStore()?.writeEntries(next.filter((item) => wanted.has(item.id) && !item.xml));
  persistList(next);
}

/** Delete for good. Only from the trash, after the user has said so. */
export async function deleteLibraryScores(ids: string[]) {
  await dropLibraryScores(ids);
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify([...new Set([...getDeletedScoreIds(), ...ids])].slice(-MAX_DELETED)));
  } catch { /* Without room for the note another device may bring the score back; nothing is lost. */ }
}

async function dropLibraryScores(ids: string[]) {
  const gone = new Set(ids);
  await getStore()?.remove(ids);
  persistList(readList().filter((item) => !gone.has(item.id)));
}

export function getDeletedScoreIds(): string[] {
  if (!canUseStorage()) return [];
  try {
    const ids = JSON.parse(localStorage.getItem(DELETED_KEY) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Every entry, those in the trash too. */
export function getAllLibraryScores(): LibraryScore[] {
  return readList();
}

/**
 * Put in a version from another device. `unchanged` is asked right before the write whether the entry
 * is still the one the version was compared with. The file and the times of this device stay.
 */
export async function putSyncedScore(
  id: string,
  version: { entry: Pick<LibraryScore, 'name' | 'format' | 'favorite' | 'trashedAt' | 'createdAt' | 'updatedAt'>; xml: string },
  unchanged: (entry: LibraryScore | undefined) => boolean,
): Promise<boolean> {
  const existing = readList().find((item) => item.id === id);
  const scoreStore = getStore();
  if (!scoreStore || !unchanged(existing)) return false;
  const { name, format, favorite, trashedAt, createdAt, updatedAt } = version.entry;
  const entry: LibraryScore = {
    ...(existing ?? { lastOpenedAt: updatedAt }),
    id, name, format, favorite, trashedAt, createdAt, updatedAt,
    xml: '',
    contentHash: hashScoreXml(version.xml),
    ...summarizeXml(version.xml),
  };
  await scoreStore.write([{ entry, xml: version.xml }]);
  persistList([...readList().filter((item) => item.id !== id), entry]);
  return true;
}

/** Another device deleted the score for good. */
export async function removeSyncedScore(id: string, unchanged: (entry: LibraryScore | undefined) => boolean): Promise<boolean> {
  if (!unchanged(readList().find((item) => item.id === id))) return false;
  await dropLibraryScores([id]);
  return true;
}

/** The name of a score as a card shows it: without the ending of the file it came from. */
export function withoutFileEnding(name: string) {
  return name.replace(/\.(nxn|mxl|musicxml|xml|mscz|mscx|mid|midi|gp[345x]?|pdf)$/i, '') || name;
}
