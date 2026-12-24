import { writtenAccidentalToAlter, type WrittenAccidental } from '../shared/music/accidentals';
import { midiNoteToPitch, type MidiPitch } from './midi-input';
import { pitchFromDiatonicIndex, topLineDiatonicIndex, type Clef } from './staff-pitch';

/** Fingers that land within this time play one chord. A later key is the next note, even while the one before is still down. */
export const CHORD_WINDOW_MS = 100;
export const LOWEST_OCTAVE = 1;
export const HIGHEST_OCTAVE = 7;

const WHITE_KEYS = [0, 2, 4, 5, 7, 9, 11];

export type KeyboardPitch = MidiPitch & { writtenAccidental?: WrittenAccidental };

export interface PianoKey {
  midi: number;
  black: boolean;
  /** In widths of a white key from the left edge: the left side of a white key, the middle of a black one. */
  at: number;
}

export function pianoKeys(startOctave: number, whiteCount: number): PianoKey[] {
  const keys: PianoKey[] = [];
  for (let index = 0; index < whiteCount; index += 1) {
    const step = index % 7;
    const midi = 12 * (startOctave + 1 + Math.floor(index / 7)) + WHITE_KEYS[step]!;
    if (midi > 127) break;
    keys.push({ midi, black: false, at: index });
    // No black key after E and B, and none cut off by the right edge.
    if (step !== 2 && step !== 6 && index < whiteCount - 1) keys.push({ midi: midi + 1, black: true, at: index + 1 });
  }
  return keys;
}

/** The octave whose C lies just under the staff of this clef, or in it. */
export function homeOctave(clef: Clef) {
  const bottomLine = pitchFromDiatonicIndex(topLineDiatonicIndex(clef) - 8);
  return Math.max(LOWEST_OCTAVE, Math.min(HIGHEST_OCTAVE - 1, bottomLine.octave));
}

/** How many white keys fit, each wide enough for a fingertip. */
export function whiteKeyCount(width: number) {
  return Math.max(7, Math.min(22, Math.floor(width / 58)));
}

/**
 * The note of a key. An armed sign spells a black key (C♯ or D♭); on a white key it is the sign of
 * the note, as for a typed letter: ♯ and F give F♯.
 */
export function keyPitch(midi: number, accidental: WrittenAccidental | null, preferFlats: boolean): KeyboardPitch {
  const plain = midiNoteToPitch(midi, accidental === 'flat' || (accidental !== 'sharp' && preferFlats));
  if (plain.alter !== 0 || !accidental) return plain;
  const alter = writtenAccidentalToAlter(accidental);
  return { ...plain, alter, midi: midi + alter, writtenAccidental: accidental };
}
