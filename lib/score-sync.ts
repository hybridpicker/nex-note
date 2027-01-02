import type { LibraryScore } from '@/lib/score-library';
import { hashScoreXml, withoutFileEnding } from '@/lib/score-library';

/**
 * Keeps the score libraries of several devices alike through a folder they share (iCloud Drive or any
 * other). There is no server, and no device can lock the folder, so:
 *
 * - A device writes only files of its own, one per score. A cloud service can therefore never have to
 *   choose between two versions of one file.
 * - Every file says which changes it has `seen`, counted per device. A version that has seen all of
 *   the other one follows it. When neither has, both were changed apart: the newer one keeps the
 *   score, the other one becomes a score of its own. Every device comes to the same result alone.
 * - Only a score that was deleted for good on purpose is deleted elsewhere. A missing file or a
 *   missing entry never deletes anything.
 */

export interface SyncFolderFile {
  name: string;
  /** Changes when the file changes. */
  stamp: string;
  /** Known to the cloud service, but not on this device yet. */
  pending?: boolean;
}

export interface SyncFolder {
  list(): Promise<SyncFolderFile[]>;
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
}

type SyncedEntry = Pick<LibraryScore, 'name' | 'format' | 'favorite' | 'trashedAt' | 'createdAt' | 'updatedAt'> & { contentHash: string };
type Seen = Record<string, number>;

interface ScoreVersion {
  id: string;
  seen: Seen;
  device: { id: string; name: string };
  /** Missing when the score was deleted for good. */
  entry?: SyncedEntry;
  xml?: string;
}

/** What a file says about its version, without the music: enough to choose between versions. */
export type VersionHead = Omit<ScoreVersion, 'xml'>;

interface SyncFileContent extends ScoreVersion { format: 'nex-note-sync'; version: 1 }

export interface SyncState {
  device: { id: string; name: string };
  /** `rev` is the state of the score `seen` stands for; `written` is false until the file is there. */
  scores: Record<string, { seen: Seen; rev: string; written: boolean }>;
  /** The files of other devices that are dealt with. */
  files: Record<string, string>;
}

export interface SyncLibrary {
  /** All entries, those in the trash too. */
  entries(): LibraryScore[];
  /** Scores the user deleted for good. */
  deletedIds(): string[];
  readXml(id: string): Promise<string | null>;
  /** Stores a version, or refuses with false when the entry is no longer as it was in `expected`. */
  put(id: string, version: { entry: SyncedEntry; xml: string }, expected: string | null): Promise<boolean>;
  remove(id: string, expected: string): Promise<boolean>;
}

export interface SyncOptions {
  folder: SyncFolder;
  library: SyncLibrary;
  state: SyncState;
  saveState(state: SyncState): void;
  /** False while a score must not change under the user's hands; it is looked at again next time. */
  mayReplace?(id: string): boolean;
}

export interface SyncResult {
  /** Scores that came from another device. */
  received: string[];
  sent: string[];
  /** Scores that were changed apart; the other version is in the library under `copyId`. */
  conflicts: Array<{ id: string; copyId: string }>;
  /** Something could not be read or written yet; the next run tries again. */
  waiting: number;
}

export const DELETED = 'deleted';
export const SYNC_FILE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.json$/;

export function newSyncState(device: SyncState['device']): SyncState {
  return { device, scores: {}, files: {} };
}

/** What makes two states of an entry different for the other devices. When it was opened does not. */
export function revisionOf(entry: Pick<LibraryScore, 'name' | 'contentHash' | 'favorite' | 'trashedAt'> | null | undefined) {
  if (!entry) return DELETED;
  return hashScoreXml(JSON.stringify([entry.name, entry.contentHash ?? '', Boolean(entry.favorite), Boolean(entry.trashedAt)]));
}

function fileNameOf(id: string, deviceId: string) {
  return `${/^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : `x${hashScoreXml(id)}`}.${deviceId}.json`;
}

function hasSeen(a: Seen, b: Seen) {
  return Object.entries(b).every(([device, count]) => (a[device] ?? 0) >= count);
}

function together(a: Seen, b: Seen): Seen {
  const all = { ...a };
  for (const [device, count] of Object.entries(b)) all[device] = Math.max(all[device] ?? 0, count);
  return all;
}

export function parseFile(text: string | null): ScoreVersion | null {
  if (!text) return null;
  try {
    const file = JSON.parse(text) as SyncFileContent;
    if (file.format !== 'nex-note-sync' || file.version !== 1 || typeof file.id !== 'string' || !file.id || !file.seen || !file.device?.id) return null;
    if (!Object.values(file.seen).every((count) => Number.isSafeInteger(count) && count >= 0)) return null;
    // A file that is only half there is no version of the score.
    if (file.entry && (typeof file.entry.name !== 'string' || typeof file.xml !== 'string' || hashScoreXml(file.xml) !== file.entry.contentHash)) return null;
    return file;
  } catch {
    return null;
  }
}

function syncedEntry(entry: LibraryScore): SyncedEntry {
  const { name, format, favorite, trashedAt, createdAt, updatedAt, contentHash } = entry;
  return { name, format, favorite, ...(trashedAt ? { trashedAt } : {}), createdAt, updatedAt, contentHash: contentHash ?? '' };
}

/** The same choice on every device: the later change, and for equal times the larger fingerprint. */
function isLater(a: SyncedEntry, b: SyncedEntry) {
  return a.updatedAt === b.updatedAt ? a.contentHash + a.name > b.contentHash + b.name : a.updatedAt > b.updatedAt;
}

function copyName(name: string, device: string) {
  const base = withoutFileEnding(name);
  return `${base} (${device})${name.slice(base.length)}`;
}

/**
 * The scores all devices end up with, for a reader that never writes. It follows the rules of `syncScores`: what was
 * seen is replaced, and of versions changed apart the later one keeps the score and the others become copies.
 */
export function currentScores(versions: VersionHead[]): Array<{ id: string; entry: SyncedEntry }> {
  const byId = new Map<string, VersionHead[]>();
  for (const version of versions) byId.set(version.id, [...(byId.get(version.id) ?? []), version]);
  const scores: Array<{ id: string; entry: SyncedEntry }> = [];
  for (const [id, all] of byId) {
    const open = all.filter((version) => !all.some((other) => hasSeen(other.seen, version.seen) && !hasSeen(version.seen, other.seen)));
    const entries = open.flatMap(({ entry, device }) => (entry ? [{ entry, device: device.name }] : []));
    if (!entries.length) continue;
    const latest = entries.reduce((best, next) => (isLater(next.entry, best.entry) ? next : best));
    const alike = entries.filter(({ entry }) => entry.contentHash === latest.entry.contentHash);
    const { trashedAt, ...kept } = latest.entry;
    scores.push({ id, entry: {
      ...kept,
      favorite: alike.some(({ entry }) => entry.favorite),
      ...(trashedAt && (entries.length > alike.length || alike.every(({ entry }) => entry.trashedAt)) ? { trashedAt } : {}),
    } });
    for (const { entry, device } of entries) {
      if (entry.contentHash === latest.entry.contentHash) continue;
      const copyId = `${id}-${revisionOf(entry)}`;
      if (byId.has(copyId) || scores.some((score) => score.id === copyId)) continue;
      const { trashedAt: _trashedAt, ...copy } = entry;
      scores.push({ id: copyId, entry: { ...copy, favorite: false, name: copyName(copy.name, device) } });
    }
  }
  return scores;
}

/** One run. Throws only when the folder itself cannot be read. */
export async function syncScores({ folder, library, state, saveState, mayReplace = () => true }: SyncOptions): Promise<SyncResult> {
  const result: SyncResult = { received: [], sent: [], conflicts: [], waiting: 0 };
  const me = state.device.id;
  const listed = (await folder.list()).filter((file) => SYNC_FILE.test(file.name));
  const present = new Set(listed.map((file) => file.name));
  const local = (id: string) => library.entries().find((entry) => entry.id === id);

  // 1. Count what changed here since the last run. This is stored before a file says so.
  const note = (id: string, rev: string) => {
    const known = state.scores[id];
    if (known?.rev === rev) return;
    state.scores[id] = { seen: { ...known?.seen, [me]: (known?.seen[me] ?? 0) + 1 }, rev, written: false };
  };
  for (const entry of library.entries()) if (entry.contentHash) note(entry.id, revisionOf(entry));
  for (const id of library.deletedIds()) if (state.scores[id] && !local(id)) note(id, DELETED);
  for (const [id, known] of Object.entries(state.scores)) {
    // Gone without having been deleted: forget it, so that the version of another device comes back.
    if (known.rev !== DELETED && !local(id)) {
      delete state.scores[id];
      state.files = {};
    } else if (known.written && !present.has(fileNameOf(id, me)) && known.seen[me]) known.written = false;
  }
  saveState(state);

  // 2. Versions of the other devices.
  for (const file of listed) {
    if (file.name.endsWith(`.${me}.json`) || state.files[file.name] === file.stamp) continue;
    const version = file.pending ? null : parseFile(await folder.read(file.name).catch(() => null));
    if (!version || !(await take(version).catch(() => false))) {
      result.waiting += 1;
      continue;
    }
    state.files[file.name] = file.stamp;
    saveState(state);
  }

  /** True when the version is dealt with. */
  async function take(remote: ScoreVersion): Promise<boolean> {
    const { id } = remote;
    const known = state.scores[id];
    const theirs = revisionOf(remote.entry);
    if (known && hasSeen(known.seen, remote.seen) && (known.rev === theirs || !hasSeen(remote.seen, known.seen))) return true;
    const mine = local(id);
    // Changed again while this run was under way: the next one counts that first.
    if (known ? revisionOf(mine) !== known.rev : mine) return false;
    const seen = known ? together(known.seen, remote.seen) : { ...remote.seen };
    const settle = (rev: string, written: boolean) => { state.scores[id] = { seen, rev, written }; };

    // What comes out of two versions that were changed apart is told to the others: a third device
    // meets them in another order.
    const apart = Boolean(known) && (!hasSeen(remote.seen, known!.seen) || hasSeen(known!.seen, remote.seen));

    if (known?.rev === theirs) {
      settle(theirs, !apart);
      return true;
    }
    if (!known || !apart) return follow(remote.entry, remote.xml);

    // Changed apart. A score that somebody still works on is not deleted.
    if (!remote.entry) { settle(known.rev, false); return true; }
    if (!mine) return follow(remote.entry, remote.xml);
    const here = syncedEntry(mine);
    const later = isLater(here, remote.entry) ? here : remote.entry;
    if (here.contentHash === remote.entry.contentHash) {
      const { trashedAt: _trashedAt, ...entry } = later;
      return follow({
        ...entry,
        favorite: here.favorite || remote.entry.favorite,
        ...(here.trashedAt && remote.entry.trashedAt ? { trashedAt: Math.max(here.trashedAt, remote.entry.trashedAt) } : {}),
      }, remote.xml);
    }
    if (later !== here && !mayReplace(id)) return false;
    const music = await library.readXml(id);
    if (!music || hashScoreXml(music) !== here.contentHash) return false;
    const other = later === here
      ? { entry: remote.entry, xml: remote.xml!, device: remote.device.name }
      : { entry: here, xml: music, device: state.device.name };
    const copyId = `${id}-${revisionOf(other.entry)}`;
    if (!local(copyId) && !state.scores[copyId]) {
      const { trashedAt: _trashedAt, ...entry } = other.entry;
      if (!(await library.put(copyId, { entry: { ...entry, favorite: false, name: copyName(entry.name, other.device) }, xml: other.xml }, null))) return false;
      note(copyId, revisionOf(local(copyId)));
      result.conflicts.push({ id, copyId });
    }
    if (later === here) { settle(known.rev, false); return true; }
    return follow(remote.entry, remote.xml);

    async function follow(entry: SyncedEntry | undefined, xml: string | undefined) {
      if (!entry) {
        if (mine && (!mayReplace(id) || !(await library.remove(id, known!.rev)))) return false;
        settle(DELETED, true);
        return true;
      }
      const newMusic = mine?.contentHash !== entry.contentHash || mine?.name !== entry.name;
      if (mine && newMusic && !mayReplace(id)) return false;
      if (!(await library.put(id, { entry, xml: xml! }, mine ? known!.rev : null))) return false;
      settle(revisionOf(entry), !apart);
      if (newMusic) result.received.push(id);
      return true;
    }
  }

  // 3. What the others do not have yet.
  for (const [id, known] of Object.entries(state.scores)) {
    if (known.written) continue;
    const entry = local(id);
    if (revisionOf(entry) !== known.rev) { result.waiting += 1; continue; }
    const xml = entry ? await library.readXml(id) : undefined;
    // The list can be ahead of the music for a moment while a score is stored.
    if (entry && (!xml || hashScoreXml(xml) !== entry.contentHash)) { result.waiting += 1; continue; }
    const content: SyncFileContent = {
      format: 'nex-note-sync', version: 1, id, seen: known.seen, device: state.device,
      ...(entry ? { entry: syncedEntry(entry), xml: xml! } : {}),
    };
    try {
      await folder.write(fileNameOf(id, me), JSON.stringify(content));
    } catch {
      result.waiting += 1;
      continue;
    }
    known.written = true;
    result.sent.push(id);
    saveState(state);
  }
  saveState(state);
  return result;
}
