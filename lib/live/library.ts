import { extractXmlFromMxl } from '@/lib/mxl-utils';
import { hashScoreXml, withoutFileEnding } from '@/lib/score-library';
import { currentScores, parseFile, SYNC_FILE, type VersionHead } from '@/lib/score-sync';

/**
 * The library of Nex Note Live: a copy of a folder on Google Drive that is only read.
 *
 * The gig comes first. What is on the iPad stays there until something better is stored whole and was drawn once. A
 * file that is broken, half loaded or missing never takes a score away, and a score that is held keeps its version.
 */

/** The folder inside the chosen one that the library of the other devices is in. */
export const SYNC_FOLDER = 'Nex Note Sync';

export interface LiveFile {
  id: string;
  name: string;
  /** Name of the folder the file is in. */
  folder: string;
  /** Changes when the content changes. */
  stamp: string;
  modifiedAt: number;
}

export interface LiveSource {
  /** Every file of the folder and its subfolders. Throws when that is not known for sure. */
  list(): Promise<LiveFile[]>;
  read(id: string): Promise<Uint8Array>;
}

export type Music = { kind: 'xml'; xml: string } | { kind: 'pdf'; bytes: Uint8Array };

interface FileVersion { hash: string; kind: Music['kind']; composer: string; heading: string }

/** What is known of one file of the folder. Its music is stored under the hash. */
export interface FileRecord {
  id: string;
  name: string;
  stamp: string;
  modifiedAt: number;
  music?: FileVersion;
  head?: VersionHead;
}

export interface ScoreVersionInfo extends FileVersion { title: string; changedAt: number }

export interface LiveScore extends ScoreVersionInfo {
  id: string;
  source: 'library' | 'file';
  /** The version that was open last. */
  openedHash?: string;
  /** A newer version that is stored, but not shown yet. */
  next?: ScoreVersionInfo;
  /** A version that could not be drawn; it is not tried again. */
  brokenHash?: string;
  /** Deleted in Nex Note. It stays only because a setlist needs it. */
  removed?: boolean;
}

export interface LiveStore {
  files(): Promise<FileRecord[]>;
  /** Stores the record together with its music, or neither. */
  putFile(record: FileRecord, music?: Music): Promise<void>;
  removeFiles(ids: string[]): Promise<void>;
  music(hash: string): Promise<Music | null>;
  scores(): Promise<LiveScore[]>;
  saveScores(scores: LiveScore[]): Promise<void>;
}

const SCORE_FILE = /\.(musicxml|mxl|pdf)$/i;

function decodeEntities(text: string) {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos));/gi, (_all, decimal, hex, name) => (
    name ? ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[name.toLowerCase()]
      : String.fromCodePoint(Math.min(0x10ffff, decimal ? Number(decimal) : Number.parseInt(hex, 16)))));
}

const textOf = (pattern: RegExp, xml: string) => decodeEntities(pattern.exec(xml)?.[1] ?? '').replace(/\s+/g, ' ').trim();

export function describeMusic(xml: string) {
  const head = xml.slice(0, Math.max(0, xml.indexOf('<part-list')) || 20_000);
  return {
    composer: textOf(/<creator\b[^>]*\btype=["']composer["'][^>]*>([^<]*)</, head),
    heading: textOf(/<work-title[^>]*>([^<]*)</, head) || textOf(/<movement-title[^>]*>([^<]*)</, head),
  };
}

export function partsOf(xml: string) {
  const list = xml.slice(xml.indexOf('<part-list'), xml.indexOf('</part-list>'));
  return [...list.matchAll(/<score-part\b[^>]*\bid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/score-part>/g)]
    .map(([, id, inside], index) => ({ id, name: textOf(/<part-name[^>]*>([^<]*)</, inside) || String(index + 1) }));
}

function hashBytes(bytes: Uint8Array) {
  let text = '';
  for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return `pdf-${hashScoreXml(text)}`;
}

/** Null when the content is no whole score. */
async function readFile(file: LiveFile, bytes: Uint8Array): Promise<{ record: FileRecord; music?: Music } | null> {
  const record: FileRecord = { id: file.id, name: file.name, stamp: file.stamp, modifiedAt: file.modifiedAt };
  const text = () => new TextDecoder(bytes[0] === 0xfe ? 'utf-16be' : bytes[0] === 0xff ? 'utf-16le' : 'utf-8').decode(bytes);
  if (isSyncFile(file)) {
    const version = parseFile(text());
    if (!version) return null;
    const { xml, ...head } = version;
    if (!head.entry || !xml) return { record: { ...record, head } };
    return { record: { ...record, head, music: { hash: head.entry.contentHash, kind: 'xml', ...describeMusic(xml) } }, music: { kind: 'xml', xml } };
  }
  if (/\.pdf$/i.test(file.name)) {
    const ending = String.fromCharCode(...bytes.subarray(-2048));
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-' || !ending.includes('%%EOF')) return null;
    return { record: { ...record, music: { hash: hashBytes(bytes), kind: 'pdf', composer: '', heading: '' } }, music: { kind: 'pdf', bytes } };
  }
  const xml = /\.mxl$/i.test(file.name) ? (await extractXmlFromMxl(bytes)).xml : text();
  if (!/<score-partwise[\s>]/.test(xml) || !/<\/score-partwise>\s*$/.test(xml)) return null;
  return { record: { ...record, music: { hash: hashScoreXml(xml), kind: 'xml', ...describeMusic(xml) } }, music: { kind: 'xml', xml } };
}

export const isSyncFile = (file: Pick<LiveFile, 'name' | 'folder'>) => file.folder === SYNC_FOLDER && SYNC_FILE.test(file.name);

export interface CheckResult {
  /** Files that could not be read whole yet. */
  waiting: string[];
  /** False when the check stopped because somebody plays. */
  finished: boolean;
}

/** Brings what is new in the folder onto the iPad. It changes no score yet: `arrange` and `takeVersions` do. */
export async function fetchFiles({ source, store, mayGoOn = () => true, onProgress }: {
  source: LiveSource;
  store: LiveStore;
  mayGoOn?(): boolean;
  onProgress?(done: number, all: number): void;
}): Promise<CheckResult> {
  const listed = (await source.list()).filter((file) => isSyncFile(file) || (file.folder !== SYNC_FOLDER && SCORE_FILE.test(file.name)));
  const known = new Map((await store.files()).map((record) => [record.id, record]));
  const changed = listed.filter((file) => known.get(file.id)?.stamp !== file.stamp);
  const waiting: string[] = [];
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < changed.length && mayGoOn()) {
      const file = changed[next];
      next += 1;
      const read = await source.read(file.id).then((bytes) => readFile(file, bytes)).catch(() => null);
      if (read) await store.putFile(read.record, read.music);
      else waiting.push(file.name);
      done += 1;
      onProgress?.(done, changed.length);
    }
  };
  // Each file is a request of most of a second.
  await Promise.all(Array.from({ length: 6 }, worker));
  // Another name for the same content.
  for (const file of listed) {
    const record = known.get(file.id);
    if (record && record.stamp === file.stamp && record.name !== file.name) await store.putFile({ ...record, name: file.name });
  }
  // A file of a device that is missing says nothing, as in `syncScores`. An empty folder is rather a mistake than a wish.
  const present = new Set(listed.map(({ id }) => id));
  const gone = listed.length ? [...known.values()].filter((record) => !record.head && !present.has(record.id)) : [];
  if (gone.length) await store.removeFiles(gone.map(({ id }) => id));
  return { waiting, finished: done === changed.length };
}

/** The list of scores that follows from the files. Newer versions stand beside the ones shown until they are taken. */
export function arrange(scores: LiveScore[], files: FileRecord[], inSetlist: ReadonlySet<string>): LiveScore[] {
  const wanted = new Map<string, ScoreVersionInfo & { source: LiveScore['source'] }>();
  const musicOf = new Map(files.flatMap(({ music }) => (music ? [[music.hash, music] as const] : [])));
  const inLibrary = new Set<string>();
  for (const { id, entry } of currentScores(files.flatMap(({ head }) => (head ? [head] : [])))) {
    const music = musicOf.get(entry.contentHash);
    if (!music) continue;
    inLibrary.add(music.hash);
    if (!entry.trashedAt) wanted.set(id, { ...music, source: 'library', title: withoutFileEnding(entry.name), changedAt: entry.updatedAt });
  }
  const seen = new Set<string>();
  for (const { id, name, modifiedAt, music, head } of files) {
    if (head || !music || inLibrary.has(music.hash) || seen.has(music.hash)) continue;
    seen.add(music.hash);
    wanted.set(`file:${id}`, { ...music, source: 'file', title: name.replace(SCORE_FILE, ''), changedAt: modifiedAt });
  }

  const arranged: LiveScore[] = [];
  for (const score of scores) {
    const version = wanted.get(score.id);
    wanted.delete(score.id);
    if (!version) {
      if (inSetlist.has(score.id)) arranged.push({ ...score, next: undefined, removed: true });
      continue;
    }
    const { source: _source, ...info } = version;
    const { next: _next, removed: _removed, ...kept } = score;
    if (version.hash === score.hash) arranged.push({ ...kept, ...info });
    else arranged.push({ ...kept, ...(version.hash === score.brokenHash ? {} : { next: info }) });
  }
  for (const [id, version] of wanted) arranged.push({ id, ...version });
  return arranged;
}

/**
 * Shows the versions that wait, each only after `draw` has drawn it. A held score is left alone; so is everything once
 * `mayGoOn` says no.
 */
export async function takeVersions({ scores, held, draw, mayGoOn = () => true }: {
  scores: LiveScore[];
  held(): ReadonlySet<string>;
  draw(hash: string): Promise<void>;
  mayGoOn?(): boolean;
}): Promise<{ scores: LiveScore[]; taken: string[] }> {
  const result = [...scores];
  const taken: string[] = [];
  for (const [index, score] of scores.entries()) {
    if (!score.next || held().has(score.id)) continue;
    if (!mayGoOn()) break;
    const { next, ...current } = score;
    const drawn = await draw(next.hash).then(() => true, () => false);
    // Opened while it was drawn.
    if (held().has(score.id)) continue;
    result[index] = drawn ? { ...current, ...next, brokenHash: undefined } : { ...current, brokenHash: next.hash };
    if (drawn) taken.push(score.id);
  }
  return { scores: result, taken };
}

export type LiveOrder = 'newest' | 'title';

export function searchScores(scores: LiveScore[], query: string, order: LiveOrder, locale: string) {
  const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(locale);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return scores
    .filter((score) => { const text = plain(`${score.title} ${score.heading} ${score.composer}`); return words.every((word) => text.includes(word)); })
    .sort((left, right) => (order === 'newest' ? right.changedAt - left.changedAt : 0) || collator.compare(left.title, right.title));
}
