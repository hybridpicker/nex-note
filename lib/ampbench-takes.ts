import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { TakeNotation } from '@/src/take/notate-melody';
import { writeDownTake } from '@/src/take/write-down-take';

/** A recording of AmpBench that was played to its metronome. File names, notes and tags of the library stay out of it. */
export interface AmpBenchTake {
  id: string;
  createdAt: string;
  /** Seconds. */
  duration: number;
  bpm: number;
  beatsPerBar: number;
}

interface StoredTake extends AmpBenchTake { fileName: string; offset: number; from: number; until?: number }

const ampBenchFolder = () => process.env.NEX_NOTE_AMPBENCH_DIR || path.join(homedir(), 'Music', 'AmpBench', 'Recordings');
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

/** Newest first; null when there is no AmpBench library on this computer. */
export async function listAmpBenchTakes(folder = ampBenchFolder()): Promise<AmpBenchTake[] | null> {
  const takes = await storedTakes(folder);
  return takes && takes.map(({ id, createdAt, duration, bpm, beatsPerBar }) => ({ id, createdAt, duration, bpm, beatsPerBar }));
}

/** Null when the library has no such take. */
export async function writeDownAmpBenchTake(id: string, title: string, folder = ampBenchFolder()): Promise<TakeNotation | null> {
  const take = (await storedTakes(folder))?.find((entry) => entry.id === id);
  if (!take) return null;
  const file = path.join(folder, take.fileName);
  if ((await stat(file)).size > 250_000_000) throw new Error('This take is too long.');
  const bytes = await readFile(file);
  return writeDownTake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer, take, { title, from: take.from, until: take.until });
}
