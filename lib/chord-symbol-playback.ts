import { parseChordSuffix } from '@/src/musicxml-adapter/chord-symbol';

/** Semitones over the root of each MusicXML chord kind, as MuseScore Studio 4 plays them. */
const KIND_TONES: Readonly<Record<string, readonly number[]>> = {
  major: [0, 4, 7], minor: [0, 3, 7], augmented: [0, 4, 8], diminished: [0, 3, 6],
  dominant: [0, 4, 7, 10], 'major-seventh': [0, 4, 7, 11], 'minor-seventh': [0, 3, 7, 10],
  'diminished-seventh': [0, 3, 6, 9], 'augmented-seventh': [0, 4, 8, 10], 'half-diminished': [0, 3, 6, 10],
  'major-minor': [0, 3, 7, 11], 'major-sixth': [0, 4, 7, 9], 'minor-sixth': [0, 3, 7, 9],
  'dominant-ninth': [0, 4, 7, 10, 2], 'major-ninth': [0, 4, 7, 11, 2], 'minor-ninth': [0, 3, 7, 10, 2],
  'dominant-11th': [0, 4, 7, 10, 2, 5], 'major-11th': [0, 4, 7, 11, 2, 5], 'minor-11th': [0, 3, 7, 10, 2, 5],
  'dominant-13th': [0, 4, 7, 10, 2, 5, 9], 'major-13th': [0, 4, 7, 11, 2, 5, 9], 'minor-13th': [0, 3, 7, 10, 2, 5, 9],
  'suspended-second': [0, 2, 7], 'suspended-fourth': [0, 5, 7], power: [0, 7],
};
const DEGREE_TONES: Readonly<Record<string, number>> = { 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 10, 9: 2, 11: 5, 13: 9 };
const STEP_TONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BASS_OCTAVE = 36;
const CHORD_OCTAVE = 60;

function pitchClass(step: string, accidental: string) {
  const alter = accidental.replace(/♭/g, 'b').replace(/♯/g, '#').split('').reduce((sum, sign) => sum + (sign === '#' ? 1 : -1), 0);
  return (STEP_TONES[step]! + alter + 12) % 12;
}

/**
 * The MIDI keys a chord symbol sounds with: the bass in the great octave and every chord tone once
 * from middle C up, the voicing MuseScore Studio 4 writes by default. Null for a symbol that names
 * no chord ("N.C.", free text).
 */
export function chordSymbolMidiKeys(symbol: string, transposeSemitones = 0): number[] | null {
  const match = symbol.trim().match(/^([A-G])([b#♭♯]{0,2})(.*?)(?:\/([A-G])([b#♭♯]{0,2}))?$/);
  if (!match) return null;
  const quality = parseChordSuffix(match[3] ?? '');
  const kindTones = KIND_TONES[quality.kind];
  if (!kindTones) return null;
  const tones = new Set(kindTones);
  for (const { value, alter, type } of quality.degrees) {
    const natural = DEGREE_TONES[value];
    if (natural === undefined) continue;
    if (type !== 'add') tones.delete(natural);
    if (type !== 'subtract') tones.add((natural + alter + 12) % 12);
  }
  const shift = ((transposeSemitones % 12) + 12) % 12;
  const root = pitchClass(match[1]!, match[2] ?? '');
  const bass = match[4] ? pitchClass(match[4], match[5] ?? '') : root;
  const chord = new Set([...tones].map((tone) => CHORD_OCTAVE + ((root + tone + shift) % 12)));
  return [BASS_OCTAVE + ((bass + shift) % 12), ...[...chord].sort((a, b) => a - b)];
}
