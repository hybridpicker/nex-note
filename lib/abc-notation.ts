/** What the ABC export and the ABC import have to agree on. */

const SHARPS = 'FCGDAEB';
const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
/** How many fifths the signature of a mode is away from the major key with the same tonic. */
const MODES: Record<string, number> = { major: 0, ionian: 0, lydian: 1, mixolydian: -1, dorian: -2, minor: -3, aeolian: -3, phrygian: -4, locrian: -5 };
const SHORT: Record<string, string> = { minor: 'm', aeolian: 'm', lydian: 'lyd', mixolydian: 'mix', dorian: 'dor', phrygian: 'phr', locrian: 'loc' };
// The tonic of a mode can lie beyond C#, where a major key would need more than seven sharps.
const TONICS = ['Fb', ...MAJOR, 'G#', 'D#', 'A#', 'E#', 'B#'];

export function abcKey(fifths: number, mode?: string) {
  const offset = MODES[mode ?? 'major'] ?? 0;
  const tonic = TONICS[fifths - offset + 8];
  return tonic ? `${tonic}${SHORT[mode ?? ''] ?? ''}` : MAJOR[fifths + 7] ?? 'C';
}

/** "Am", "G mix", "Eb major", "HP": the signature, or null for a text that is no key. */
export function readAbcKey(text: string): { fifths: number; mode: string } | null {
  if (/^H[Pp]\b/.test(text)) return { fifths: 2, mode: 'major' };
  const match = /^([A-G])([#b♯♭]?)\s*(maj|major|ion|ionian|m|min|minor|aeo|aeolian|mix|mixolydian|dor|dorian|phr|phrygian|lyd|lydian|loc|locrian)?(?![a-z=])/i.exec(text);
  if (!match) return null;
  const tonic = TONICS.indexOf(`${match[1]!.toUpperCase()}${match[2]!.replace('♯', '#').replace('♭', 'b')}`);
  const short = (match[3] ?? 'maj');
  const mode = short === 'm' ? 'minor' : Object.keys(MODES).find((name) => name.startsWith(short.toLowerCase().slice(0, 3))) ?? 'major';
  const fifths = tonic - 8 + (MODES[mode] ?? 0);
  return tonic < 0 || Math.abs(fifths) > 7 ? null : { fifths, mode };
}

/** What the signature does to a step: 1, -1 or 0. */
export function keyAlter(step: string, fifths: number) {
  const place = SHARPS.indexOf(step);
  return fifths > place ? 1 : -fifths > 6 - place ? -1 : 0;
}

/** Articulations of the document and how ABC writes them. */
export const ABC_ARTICULATIONS: Record<string, string> = {
  staccato: '.', staccatissimo: '!wedge!', tenuto: '!tenuto!', accent: '!accent!', 'strong-accent': '!marcato!', fermata: '!fermata!', 'breath-mark': '!breath!',
};
/** MusicXML elements and how ABC writes them. */
export const ABC_ORNAMENTS: Record<string, string> = {
  'trill-mark': '!trill!', 'inverted-mordent': '!uppermordent!', mordent: '!lowermordent!', turn: '!turn!', 'up-bow': '!upbow!', 'down-bow': '!downbow!',
};
