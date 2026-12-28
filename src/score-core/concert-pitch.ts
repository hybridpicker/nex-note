import { harmonyRootName, NO_CHORD_PATTERN, parseHarmonyRoot, splitHarmonyBass } from '@/src/musicxml-adapter/chord-symbol';
import { writtenAccidentalToAlter, type WrittenAccidental } from '@/src/shared/music/accidentals';
import type { PartNode, ScoreDocumentModel, StaffNode } from './model/types';
import { concertKey, keyInBar, respellingSteps, writtenKey } from './part-key';
import { partTransposition, transposePitchByInterval } from './query/clipboard';

/*
 * In concert pitch every part is written as it sounds, and each one remembers how its player reads it
 * (MusicXML: `<concert-score/>` and `<for-part>`). Octaves alone stay: a double bass is written an octave
 * above its sound in concert pitch too.
 */

const ACCIDENTALS: WrittenAccidental[] = ['double-flat', 'flat', 'natural', 'sharp', 'double-sharp'];
const isTab = (staff: StaffNode) => staff.measures.some((measure) => measure.attributes.some((attribute) => attribute.clefs.some((clef) => clef.sign === 'TAB')));
const clefsOf = (part: PartNode) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => [...measure.attributes.flatMap((attribute) => attribute.clefs), ...(measure.clefChanges ?? [])]));

/** Root and bass of "Bb7/D" moved by an interval, so that the way back gives the same letters. */
export function chordSymbol(value: string | undefined, diatonic: number, chromatic: number) {
  if (!value || NO_CHORD_PATTERN.test(value)) return value;
  const moved = (name: string) => {
    const root = parseHarmonyRoot(name);
    if (!root) return name;
    const pitch = transposePitchByInterval({ step: root.step, alter: root.alter, octave: 4 }, diatonic, chromatic);
    return `${harmonyRootName(Math.abs(pitch.alter) > 1 ? respelled(pitch) : pitch)}${root.suffix}`;
  };
  return splitHarmonyBass(value).filter((part) => part !== undefined).map(moved).join('/');
}

/** A chord on a double accidental is named after the neighbouring letter: E double flat is D. */
const respelled = (pitch: { step: string; alter: number; octave: number }) => transposePitchByInterval(pitch, Math.sign(pitch.alter), 0);

/** Writes a part a number of semitones and steps away; the sound is the business of the caller. */
function rewrite(part: PartNode, chromatic: number, interval: number, keyOf: (fifths: number, measureNumber: number) => number) {
  for (const staff of part.staves) {
    let from = 0;
    for (const measure of staff.measures) {
      from = measure.attributes.findLast((attribute) => attribute.keyFifths != null)?.keyFifths ?? from;
      const diatonic = interval + respellingSteps(from, { chromatic, diatonic: interval }, keyOf(from, measure.measureNumber));
      for (const attribute of measure.attributes) if (attribute.keyFifths != null) attribute.keyFifths = keyOf(attribute.keyFifths, measure.measureNumber);
      for (const direction of measure.directions) {
        if (direction.kind === 'harmony') direction.value = chordSymbol(direction.value, diatonic, chromatic);
      }
      for (const voice of measure.voices) {
        for (const event of voice.events) {
          if (event.kind !== 'note' || event.unpitched) continue;
          event.pitch = transposePitchByInterval(event.pitch, diatonic, chromatic);
          // The engraver sets the accidentals the new key asks for; one the user wants to see stays.
          const wanted = event.accidentalCautionary || event.accidentalEnclosure;
          event.writtenAccidental = wanted ? ACCIDENTALS.find((name) => writtenAccidentalToAlter(name) === event.pitch.alter) : undefined;
        }
      }
    }
  }
}

function toConcert(part: PartNode, others: PartNode[]) {
  // A part whose player changes the instrument has no one interval to go by: it stays as it is written.
  if (!part.chromaticTranspose || part.staves.some(isTab) || part.staves.some((staff) => staff.measures.some((measure) => measure.transposition))) return;
  const { chromatic, diatonic } = partTransposition(part);
  const player = { ...part };
  // Of two names for the same key, B and C flat major, the one the other instruments are written in.
  const sounding = others.find((other) => other !== part && !other.chromaticTranspose && !other.drums)?.staves[0];
  rewrite(part, chromatic, diatonic, (fifths, measureNumber) => {
    const key = concertKey(fifths, player);
    const beside = sounding ? keyInBar(sounding, measureNumber) : key;
    return Math.abs(key - beside) === 12 ? beside : key;
  });
  const clefs = clefsOf(part);
  // A baritone saxophone reads the treble clef and sounds in the bass clef.
  const bass = chromatic <= -12 && clefs.length > 0 && clefs.every((clef) => clef.sign === 'G' && !clef.octaveChange);
  if (bass) for (const clef of clefs) Object.assign(clef, { sign: 'F', line: 4 });
  part.playerPart = {
    chromatic: part.chromaticTranspose,
    diatonic: diatonic - 7 * (part.transposeOctaveChange ?? 0),
    ...(part.transposeOctaveChange ? { octaveChange: part.transposeOctaveChange } : {}),
    ...(bass ? { clef: { sign: 'G', line: 2 } } : {}),
  };
  part.chromaticTranspose = undefined;
  part.diatonicTranspose = undefined;
  part.transposeOctaveChange = undefined;
}

/** A part as its player reads it. */
export function toWritten(part: PartNode) {
  const { playerPart } = part;
  if (!playerPart) return;
  part.playerPart = undefined;
  part.chromaticTranspose = playerPart.chromatic;
  part.diatonicTranspose = playerPart.diatonic;
  part.transposeOctaveChange = playerPart.octaveChange;
  const { chromatic, diatonic } = partTransposition(part);
  rewrite(part, -chromatic, -diatonic, (fifths) => writtenKey(fifths, part));
  if (playerPart.clef) for (const clef of clefsOf(part)) if (clef.sign === 'F' && clef.line === 4) Object.assign(clef, playerPart.clef);
}

/** Switches a whole score between concert and transposed pitch, in place. */
export function setConcertPitch(document: ScoreDocumentModel, on: boolean) {
  for (const part of document.score.parts) if (on) toConcert(part, document.score.parts); else toWritten(part);
  document.concertPitch = on || undefined;
}
