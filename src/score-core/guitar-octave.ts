import type { PartNode } from '@/src/score-core/model/types';

/*
 * How the pitches of a guitar's notation staff relate to its tablature, which always holds sounding
 * pitches. Under a treble clef with an 8 below (MuseScore's guitar) a pitch in the file is the
 * sounding one. Under a plain treble clef, as in files of older versions, the notation is an octave
 * above.
 */

type Pitch = { step: string; alter?: number; octave: number };

function isNotationClef(sign: string | undefined) {
  return Boolean(sign) && sign!.toUpperCase() !== 'TAB';
}

/** Octaves from the tablature up to the notation staff of a part: 1, or 0 under an octave clef. */
export function notationOctavesAboveTab(part: PartNode | null | undefined) {
  for (const staff of part?.staves ?? []) {
    for (const measure of staff.measures) {
      for (const attribute of measure.attributes) {
        const clef = attribute.clefs.find((entry) => entry.staffIndex === staff.staffIndex && isNotationClef(entry.sign));
        if (clef) return clef.octaveChange === -1 ? 0 : 1;
      }
    }
  }
  return 1;
}

export function notationToTabPitch<T extends Pitch>(part: PartNode | null | undefined, pitch: T): T {
  return { ...pitch, octave: pitch.octave - notationOctavesAboveTab(part) };
}

export function tabToNotationPitch<T extends Pitch>(part: PartNode | null | undefined, pitch: T): T {
  return { ...pitch, octave: pitch.octave + notationOctavesAboveTab(part) };
}
