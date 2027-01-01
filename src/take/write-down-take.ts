import type { HandTrack } from './fingering';
import { hearMelody } from './hear-melody';
import { notateMelody, type TakeGrid, type TakeNotation } from './notate-melody';
import { readWav } from './wav';

/** Turns the recording of a melody played to a metronome into a score. `from` and `until` are the part to read, in seconds of the file. */
export function writeDownTake(wav: ArrayBuffer, grid: TakeGrid, options: { title?: string; from?: number; until?: number; tablature?: { hand?: HandTrack } } = {}): TakeNotation {
  const { from = 0, until = Infinity } = options;
  const heard = hearMelody(readWav(wav)).filter((note) => note.start >= from && note.start < until);
  return notateMelody(heard, grid, options.title, options.tablature);
}
