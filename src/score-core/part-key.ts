import { partTransposition } from './query/clipboard';
import type { PartNode, ScoreDocumentModel } from './model/types';

/*
 * A key is chosen as it sounds; a transposing part is written in a key of its own (concert C is D major
 * for a clarinet in B flat). MuseScore's key palette works the same way.
 */

type Transposing = Pick<PartNode, 'chromaticTranspose' | 'diatonicTranspose' | 'transposeOctaveChange'>;

/** Fifths between the sounding and the written key; keys past seven accidentals change their spelling. */
function shifted(fifths: number, by: number) {
  const result = fifths + by;
  return result > 7 ? result - 12 : result < -7 ? result + 12 : result;
}

function writtenShift(part: Transposing) {
  const { chromatic, diatonic } = partTransposition(part);
  // Without a remainder: the interval of the part in fifths, up to whole circles.
  const fifths = 12 * diatonic - 7 * chromatic;
  return ((fifths + 18) % 12 + 12) % 12 - 6;
}

export const writtenKey = (concertFifths: number, part: Transposing) => shifted(concertFifths, writtenShift(part));
export const concertKey = (writtenFifths: number, part: Transposing) => shifted(writtenFifths, -writtenShift(part));

/** The first key of the score as it sounds. */
export function documentConcertKey(document: ScoreDocumentModel | null | undefined) {
  for (const part of document?.score.parts ?? []) {
    for (const staff of part.staves) {
      for (const measure of [...staff.measures].sort((a, b) => a.measureNumber - b.measureNumber)) {
        const fifths = measure.attributes.find((attribute) => typeof attribute.keyFifths === 'number')?.keyFifths;
        if (typeof fifths === 'number') return concertKey(fifths, part);
      }
    }
  }
  return 0;
}
