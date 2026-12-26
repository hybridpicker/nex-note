import { writtenAccidentalToAlter, type WrittenAccidental } from '@/src/shared/music/accidentals';
import { chordSymbol } from './concert-pitch';
import type { NoteEvent, PartNode, ScoreDocumentModel } from './model/types';
import { transposePitchByInterval } from './query/clipboard';

/*
 * Transposing by a named interval (Tools > Transpose in MuseScore): the letters move with the notes, so
 * that a major third up from E is G sharp and never A flat. The keys can move along.
 */

export interface TransposeInterval {
  /** Letters up (or down): a third is 2, an octave 7. */
  diatonic: number;
  /** Semitones. Without it the notes move within their key: C D E becomes D E F sharp in G major. */
  chromatic?: number;
  /** Key signatures move along. Only for the whole score; a passage keeps its key. */
  keys?: boolean;
  chordSymbols?: boolean;
  /** Only these notes; without it the whole score. */
  eventIds?: string[];
}

const ACCIDENTALS: WrittenAccidental[] = ['double-flat', 'flat', 'natural', 'sharp', 'double-sharp'];
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];

/** The interval from one key to another in fifths, and the way with the fewest semitones, up or down. */
export function intervalBetweenKeys(from: number, to: number, direction: 'closest' | 'up' | 'down') {
  const fifths = to - from;
  const up = (((7 * fifths) % 12) + 12) % 12;
  const chromatic = direction === 'down' || (direction === 'closest' && up > 6) ? up - 12 : up;
  return { chromatic, diatonic: (7 * chromatic - fifths) / 12 };
}

/** How many fifths a key moves with an interval: a fifth up is one, a minor third up is three flats. */
const fifthsOf = ({ chromatic, diatonic }: { chromatic: number; diatonic: number }) => 7 * chromatic - 12 * diatonic;

/** The accidental a key gives to a letter. */
export function alterInKey(step: string, fifths: number) {
  const place = SHARPS.indexOf(step);
  return fifths > place ? 1 : fifths < 0 && 6 - place < -fifths ? -1 : 0;
}

function withinKey<T extends { step: string; alter: number; octave: number }>(pitch: T, steps: number, fifths: number): T {
  const position = pitch.octave * 7 + LETTERS.indexOf(pitch.step) + steps;
  const step = LETTERS[((position % 7) + 7) % 7]!;
  const alter = alterInKey(step, fifths) + pitch.alter - alterInKey(pitch.step, fifths);
  return { ...pitch, step, octave: Math.floor(position / 7), alter: Math.max(-2, Math.min(2, alter)) };
}

/** Moves the notes in place. `pairedWith` names the note on the other staff of a notation and TAB pair. */
export function transposeByInterval(
  document: ScoreDocumentModel,
  interval: TransposeInterval,
  helpers: { pairedWith: (part: PartNode, note: NoteEvent) => NoteEvent | null; refinger: (part: PartNode, note: NoteEvent) => void },
) {
  const chosen = interval.eventIds ? new Set(interval.eventIds) : null;
  const moveKeys = Boolean(interval.keys) && !chosen && interval.chromatic != null;
  let moved = 0;
  for (const part of document.score.parts) {
    const ids = chosen && new Set(chosen);
    if (ids) {
      for (const event of part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)))) {
        const paired = chosen.has(event.id) && event.kind === 'note' ? helpers.pairedWith(part, event) : null;
        if (paired) ids.add(paired.id);
      }
    }
    for (const staff of part.staves) {
      let fifths = 0;
      const chosenOnsets = ids && staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events
        .filter((event) => ids.has(event.id)).map((event) => measure.measureNumber * 1000 + event.timestampNum / Math.max(event.timestampDen, 1))));
      for (const measure of staff.measures) {
        fifths = measure.attributes.find((attribute) => attribute.keyFifths != null)?.keyFifths ?? fifths;
        let { diatonic } = interval;
        if (moveKeys) {
          // A key past seven accidentals takes its other name, and the notes under it take theirs.
          let next = fifths + fifthsOf({ chromatic: interval.chromatic!, diatonic });
          while (next > 7) { next -= 12; diatonic += 1; }
          while (next < -7) { next += 12; diatonic -= 1; }
        }
        for (const event of measure.voices.flatMap((voice) => voice.events)) {
          // Drums and the slashes of a rhythm part have a place, not a pitch.
          if (event.kind !== 'note' || event.unpitched || event.notehead === 'slash' || (ids && !ids.has(event.id))) continue;
          event.pitch = interval.chromatic == null
            ? withinKey(event.pitch, diatonic, fifths)
            : transposePitchByInterval(event.pitch, diatonic, interval.chromatic);
          const wanted = event.accidentalCautionary || event.accidentalEnclosure;
          event.writtenAccidental = wanted ? ACCIDENTALS.find((name) => writtenAccidentalToAlter(name) === event.pitch.alter) : undefined;
          if (event.guitar) helpers.refinger(part, event);
          moved += 1;
        }
        if (!interval.chordSymbols || interval.chromatic == null) continue;
        for (const direction of measure.directions) {
          if (direction.kind !== 'harmony') continue;
          const at = measure.measureNumber * 1000 + (direction.timestampNum ?? 0) / Math.max(direction.timestampDen ?? 1, 1);
          if (chosenOnsets && !(chosenOnsets.length && at >= Math.min(...chosenOnsets) - 1e-6 && at <= Math.max(...chosenOnsets) + 1e-6)) continue;
          direction.value = chordSymbol(direction.value, diatonic, interval.chromatic);
          moved += 1;
        }
      }
      if (!moveKeys) continue;
      const [opening] = staff.measures;
      // A file without a key signature is in C (or A minor), and that key moves as well.
      if (opening && !part.drums && opening.attributes.every((attribute) => attribute.keyFifths == null)) {
        if (opening.attributes.length) opening.attributes[0]!.keyFifths = 0;
        else opening.attributes = [{ id: `attr:${opening.id}:0`, clefs: [], keyFifths: 0 }];
      }
      for (const attribute of staff.measures.flatMap((measure) => measure.attributes)) {
        if (attribute.keyFifths == null) continue;
        let next = attribute.keyFifths + fifthsOf({ chromatic: interval.chromatic!, diatonic: interval.diatonic });
        while (next > 7) next -= 12;
        while (next < -7) next += 12;
        attribute.keyFifths = next;
      }
    }
  }
  return moved;
}
