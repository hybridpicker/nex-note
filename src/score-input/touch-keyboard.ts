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

/** The key a written note stands for. */
export const writtenKey = (note: { step: string; alter: number; octave: number }) => (
  12 * (note.octave + 1) + WHITE_KEYS['CDEFGAB'.indexOf(note.step)]! + note.alter
);

/** The octave whose C lies just under the staff of this clef, or in it. */
export function homeOctave(clef: Clef) {
  const bottomLine = pitchFromDiatonicIndex(topLineDiatonicIndex(clef) - 8);
  return Math.max(LOWEST_OCTAVE, Math.min(HIGHEST_OCTAVE - 1, bottomLine.octave));
}

/** Who presses the keys: a fingertip needs wider ones than the mouse. */
export type KeySize = 'finger' | 'pointer';

export function whiteKeyCount(width: number, size: KeySize = 'finger') {
  return size === 'finger' ? Math.max(7, Math.min(22, Math.floor(width / 58))) : Math.max(7, Math.min(36, Math.floor(width / 42)));
}

/** The last octave to start with before the keys end on the right (G9 is the highest MIDI note). */
export function highestStartOctave(whiteCount: number) {
  return Math.max(LOWEST_OCTAVE, Math.min(HIGHEST_OCTAVE - 1, Math.floor((75 - whiteCount) / 7) - 1));
}

/**
 * The octave to start with for a staff whose home octave is `home`. `current` stays as long as the
 * two octaves of the staff are in view, so that a wide keyboard stands still between two hands.
 */
export function octaveInView(current: number | null, home: number, whiteCount: number) {
  const octaves = Math.floor(whiteCount / 7);
  if (current !== null && octaves > 2 && current <= home && home + 2 <= current + octaves) return current;
  return Math.max(LOWEST_OCTAVE, Math.min(highestStartOctave(whiteCount), octaves > 2 ? home - 1 : home));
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
