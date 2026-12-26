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

export function keySignatureName(fifths: number, locale: string) {
  const [major, minor] = [MAJOR[fifths + 7]!, MINOR[fifths + 7]!];
  const solfege = (name: string, language: 0 | 1, sharp: string, flat: string) => (
    `${SOLFEGE[name[0]!]![language]}${name[1] === '#' ? ` ${sharp}` : name[1] === 'b' ? ` ${flat}` : ''}`
  );
  switch (locale.slice(0, 2)) {
    case 'de': return `${germanNote(major)}-Dur / ${germanNote(minor).toLowerCase()}-Moll`;
    case 'fr': return `${solfege(major, 0, 'dièse', 'bémol')} majeur / ${solfege(minor, 0, 'dièse', 'bémol')} mineur`;
    case 'es': return `${solfege(major, 1, 'sostenido', 'bemol')} mayor / ${solfege(minor, 1, 'sostenido', 'bemol')} menor`;
    case 'zh': return `${withSign(major)} 大调 / ${withSign(minor)} 小调`;
    default: return `${withSign(major)} major / ${withSign(minor)} minor`;
  }
}
