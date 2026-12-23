import type { PartNode } from '@/src/score-core/model/types';
import { GUITAR_TUNINGS, resolveGuitarTuning, type GuitarStringTuning, type GuitarTuningPreset } from '@/src/score-input/guitar-fretboard';

/*
 * The open strings of a tablature belong to the score (`<staff-tuning>`): a bass or a ukulele counts
 * its frets by its own strings, and other programs read the frets by what the file says.
 */

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function openStringName(midi: number) {
  return `${PITCH_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** Open strings of a guitar tuning from the lowest line of the tablature up, as the model holds them. */
export function openStringsOf(tuning: GuitarTuningPreset): number[] {
  return [...tuning.strings].sort((left, right) => right.string - left.string).map((string) => string.openMidi);
}

/** The tuning a part states for its tablature; one of the guitar tunings by its own id. */
export function tuningOfPart(part: Pick<PartNode, 'tabTunings'> | null | undefined): GuitarTuningPreset | null {
  const open = part?.tabTunings?.find((entry) => entry.strings.length > 0)?.strings;
  if (!open) return null;
  const known = GUITAR_TUNINGS.find((tuning) => openStringsOf(tuning).join() === open.join());
  if (known) return known;
  // String 1 is the top line. The model of a note counts six strings.
  const strings = [...open].reverse().slice(0, 6).map((openMidi, index): GuitarStringTuning => ({
    string: (index + 1) as GuitarStringTuning['string'],
    label: openStringName(openMidi),
    openMidi,
  }));
  return { id: 'score', label: open.map(openStringName).join(' '), strings };
}

/** The tuning frets of a part are counted by: one chosen by name for six strings, else that of the score. */
export function tuningForPart(part: Pick<PartNode, 'tabTunings'> | null | undefined, chosen?: string | null): GuitarTuningPreset {
  const own = tuningOfPart(part);
  if (!own) return resolveGuitarTuning(chosen);
  if (!chosen || chosen === 'score' || own.strings.length !== 6) return own;
  return resolveGuitarTuning(chosen);
}
