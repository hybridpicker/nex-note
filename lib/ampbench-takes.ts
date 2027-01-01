import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { TakeNotation } from '@/src/take/notate-melody';
import type { HandTrack } from '@/src/take/fingering';
import { writeDownTake } from '@/src/take/write-down-take';

/** A recording of AmpBench that was played to its metronome. File names, notes and tags of the library stay out of it. */
export interface AmpBenchTake {
  id: string;
  createdAt: string;
  /** Seconds. */
  duration: number;
  bpm: number;
  beatsPerBar: number;
  /** A camera saw the fretting hand, so the tablature can show what was played. */
  hand: boolean;
}

interface StoredTake extends Omit<AmpBenchTake, 'hand'> { fileName: string; offset: number; from: number; until?: number }

const ampBenchFolder = () => process.env.NEX_NOTE_AMPBENCH_DIR || path.join(homedir(), 'Music', 'AmpBench', 'Recordings');
/**
 * What a camera beside AmpBench saw, one file for each take: `<take id>.json` with `{ version: 1, hand: [[seconds, fret], ...] }`.
 * Only positions on the neck, never pictures.
 */
const handFolder = () => process.env.NEX_NOTE_HANDS_DIR || path.join(homedir(), 'Music', 'Nex Note', 'Hands');
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** AmpBench owns the library: it is only read here, and an entry that looks different is left out. */
async function storedTakes(folder: string): Promise<StoredTake[] | null> {
  let library: { recordings?: unknown };
  try {
    library = JSON.parse(await readFile(path.join(folder, 'Library.json'), 'utf8')) as typeof library;
  } catch {
    return null;
  }
  if (!Array.isArray(library?.recordings)) return null;
  return (library.recordings as Array<Record<string, any>>).flatMap((entry) => {
    const grid = entry?.grid;
    if (typeof entry?.id !== 'string' || typeof entry.fileName !== 'string' || path.basename(entry.fileName) !== entry.fileName || !/\.wav$/i.test(entry.fileName)) return [];
    if (!grid || !isNumber(grid.bpm) || grid.bpm < 20 || grid.bpm > 400 || !isNumber(grid.offset) || !Number.isInteger(grid.beatsPerBar) || grid.beatsPerBar < 1 || grid.beatsPerBar > 16) return [];
    return [{
      id: entry.id, fileName: entry.fileName, createdAt: String(entry.createdAt ?? ''), duration: isNumber(entry.duration) ? entry.duration : 0,
      bpm: grid.bpm, beatsPerBar: grid.beatsPerBar, offset: grid.offset,
      from: isNumber(entry.edit?.trimStart) ? entry.edit.trimStart : 0, until: isNumber(entry.edit?.trimEnd) ? entry.edit.trimEnd : undefined,
    }];
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function handOf(id: string): Promise<HandTrack | undefined> {
  if (!/^[\w-]+$/.test(id)) return undefined;
  try {
    const file = path.join(handFolder(), `${id}.json`);
    if ((await stat(file)).size > 5_000_000) return undefined;
    const track = JSON.parse(await readFile(file, 'utf8')) as { version?: unknown; hand?: unknown };
    if (track?.version !== 1 || !Array.isArray(track.hand)) return undefined;
    const hand = track.hand.filter((entry): entry is [number, number] => Array.isArray(entry) && isNumber(entry[0]) && isNumber(entry[1]) && entry[1] >= 0 && entry[1] <= 24);
    return hand.length ? hand : undefined;
  } catch {
    return undefined;
  }
}

/** Newest first; null when there is no AmpBench library on this computer. */
export async function listAmpBenchTakes(folder = ampBenchFolder()): Promise<AmpBenchTake[] | null> {
  const takes = await storedTakes(folder);
  return takes && Promise.all(takes.map(async ({ id, createdAt, duration, bpm, beatsPerBar }) => ({ id, createdAt, duration, bpm, beatsPerBar, hand: Boolean(await handOf(id)) })));
}

/** Null when the library has no such take. Tablature comes along when a camera saw the hand, or when it is asked for. */
export async function writeDownAmpBenchTake(id: string, title: string, tablature?: boolean, folder = ampBenchFolder()): Promise<TakeNotation | null> {
  const take = (await storedTakes(folder))?.find((entry) => entry.id === id);
  if (!take) return null;
  const file = path.join(folder, take.fileName);
  if ((await stat(file)).size > 250_000_000) throw new Error('This take is too long.');
  const [bytes, hand] = await Promise.all([readFile(file), handOf(id)]);
  return writeDownTake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer, take, { title, from: take.from, until: take.until, tablature: tablature ?? Boolean(hand) ? { hand } : undefined });
}
