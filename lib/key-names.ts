/** The names of a key signature as musicians of each language say them: "D major / B minor", "D-Dur / h-Moll". */
const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];

const SOLFEGE: Record<string, [string, string]> = { C: ['Do', 'Do'], D: ['Ré', 'Re'], E: ['Mi', 'Mi'], F: ['Fa', 'Fa'], G: ['Sol', 'Sol'], A: ['La', 'La'], B: ['Si', 'Si'] };

function germanNote(name: string) {
  const [letter, sign] = [name[0]!, name[1] ?? ''];
  if (letter === 'B') return sign === 'b' ? 'B' : 'H';
  if (sign === '#') return `${letter}is`;
  if (sign === 'b') return letter === 'E' || letter === 'A' ? `${letter}s` : `${letter}es`;
  return letter;
}

const withSign = (name: string) => name.replace('#', '♯').replace(/(?<=.)b$/, '♭');

/** "Bb major", "B-Dur", "Si bémol mineur": one key, in letters that can be typed. */
export function keyName(fifths: number, mode: 'major' | 'minor', locale: string) {
  const name = (mode === 'major' ? MAJOR : MINOR)[fifths + 7]!;
  const solfege = (language: 0 | 1, sharp: string, flat: string) => (
    `${SOLFEGE[name[0]!]![language]}${name[1] === '#' ? ` ${sharp}` : name[1] === 'b' ? ` ${flat}` : ''}`
  );
  const of = (note: string, major: string, minor: string) => `${note}${mode === 'major' ? major : minor}`;
  switch (locale.slice(0, 2)) {
    case 'de': return mode === 'major' ? `${germanNote(name)}-Dur` : `${germanNote(name).toLowerCase()}-Moll`;
    case 'fr': return of(solfege(0, 'dièse', 'bémol'), ' majeur', ' mineur');
    case 'es': return of(solfege(1, 'sostenido', 'bemol'), ' mayor', ' menor');
    case 'zh': return of(name, ' 大调', ' 小调');
    default: return of(name, ' major', ' minor');
  }
}

export function keySignatureName(fifths: number, locale: string) {
  return (['major', 'minor'] as const).map((mode) => keyName(fifths, mode, locale).replace(/^([A-G][b#]?)(?= )/, withSign)).join(' / ');
}
