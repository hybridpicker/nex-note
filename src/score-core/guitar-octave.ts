import type { PartNode } from '@/src/score-core/model/types';

/*
 * How the pitches of a guitar's notation staff relate to its tablature, which always holds sounding
 * pitches. Under a treble clef with an 8 below (MuseScore's guitar) a pitch in the file is the
 * sounding one. Under a plain treble clef, as in files of older versions, the notation is an octave
 * above. Small instruments such as ukulele and mandolin, known by their open strings, are written
 * where they sound.
 */

/** G3, the lowest string of a mandolin; guitars and basses reach far below it. */
const LOWEST_STRING_OF_SMALL_INSTRUMENTS = 55;

type Pitch = { step: string; alter?: number; octave: number };

function isNotationClef(sign: string | undefined) {
  return Boolean(sign) && sign!.toUpperCase() !== 'TAB';
}

/** Octaves from the tablature up to the notation staff of a part: 1, or 0 under an octave clef. */
export function notationOctavesAboveTab(part: PartNode | null | undefined) {
  const strings = part?.tabTunings?.[0]?.strings;
  if (strings?.length && Math.min(...strings) >= LOWEST_STRING_OF_SMALL_INSTRUMENTS) return 0;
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

export function isTabStaff(part: PartNode, staffIndex: number) {
  return part.staves
    .find((staff) => staff.staffIndex === staffIndex)
    ?.measures.some((measure) => measure.attributes.some((attribute) => (
      attribute.clefs.some((clef) => clef.staffIndex === staffIndex && clef.sign?.toUpperCase() === 'TAB')
    ))) ?? false;
}
