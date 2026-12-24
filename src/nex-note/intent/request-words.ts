import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/* What the readers of plain requests share: folded words, small typing mistakes, bar numbers and part names. */

export type RequestLanguage = 'en' | 'de' | 'fr' | 'es' | 'zh';
export type LatinLanguage = Exclude<RequestLanguage, 'zh'>;

export function fold(text: string) {
  return text.toLocaleLowerCase('de-AT').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
}
export const wordsOf = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Words that tell the languages of short requests apart. */
const LANGUAGE_WORDS: Record<Exclude<RequestLanguage, 'zh'>, readonly string[]> = {
  de: ['gibt', 'gibts', 'ist', 'steht', 'wo', 'irgendwo', 'welche', 'spielt', 'zweite', 'stimme', 'stimm', 'terz', 'terzen', 'drunter', 'druber', 'dur', 'moll', 'alles', 'ganze', 'takt', 'takte', 'takten', 'auf', 'das', 'der', 'die', 'den', 'dem', 'ein', 'eine', 'und', 'bitte', 'setz', 'setze', 'mach', 'mache', 'ab', 'bis', 'titel', 'komponist', 'komponistin', 'fur', 'nenn', 'am', 'ende', 'letzte', 'hoher', 'tiefer', 'oktave', 'studierzeichen', 'wiederholen', 'losche', 'losch', 'fermate', 'akzente', 'zum'],
  en: ['is', 'there', 'are', 'any', 'anywhere', 'what', 'where', 'which', 'second', 'voice', 'below', 'above', 'major', 'minor', 'whole', 'up', 'down', 'this', 'bar', 'bars', 'measure', 'measures', 'the', 'to', 'set', 'please', 'title', 'composer', 'change', 'from', 'on', 'last', 'note', 'end', 'add', 'insert', 'delete', 'repeat', 'for', 'octave', 'higher', 'lower', 'call', 'accents'],
  fr: ['il', 'est', 'quelles', 'une', 'haut', 'octave', 'majeur', 'mineur', 'voix', 'deuxieme', 'stp', 'mesure', 'mesures', 'le', 'la', 'les', 'mets', 'met', 'titre', 'compositeur', 'compositrice', 'a', 'au', 'dans', 'derniere', 'plait', 'pour', 'ajoute', 'supprime'],
  es: ['hay', 'que', 'toca', 'la', 'una', 'octava', 'arriba', 'abajo', 'sube', 'baja', 'flauta', 'violonchelo', 'compas', 'compases', 'el', 'los', 'pon', 'titulo', 'compositor', 'compositora', 'por', 'favor', 'ultima', 'en', 'anade', 'borra', 'para'],
};
export function languageOf(message: string, appLocale?: SupportedAppLocale): RequestLanguage {
  if (/\p{Script=Han}/u.test(message)) return 'zh';
  const words = wordsOf(message);
  const scores = (Object.keys(LANGUAGE_WORDS) as Array<keyof typeof LANGUAGE_WORDS>).map((language) => ({ language, hits: words.filter((word) => LANGUAGE_WORDS[language].includes(word)).length }));
  const most = Math.max(...scores.map((entry) => entry.hits));
  const best = scores.filter((entry) => entry.hits === most).map((entry) => entry.language as RequestLanguage);
  const own = (appLocale ?? 'en') as RequestLanguage;
  return most === 0 || best.includes(own) ? own : best[0]!;
}

const KEY_NAMES: Record<RequestLanguage, [names: string[], major: string, minor: string]> = {
  de: [['Ces', 'Ges', 'Des', 'As', 'Es', 'B', 'F', 'C', 'G', 'D', 'A', 'E', 'H', 'Fis', 'Cis', 'Gis', 'Dis', 'Ais'], '-Dur', '-Moll'],
  en: [['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'], ' major', ' minor'],
  fr: [['do bémol', 'sol bémol', 'ré bémol', 'la bémol', 'mi bémol', 'si bémol', 'fa', 'do', 'sol', 'ré', 'la', 'mi', 'si', 'fa dièse', 'do dièse', 'sol dièse', 'ré dièse', 'la dièse'], ' majeur', ' mineur'],
  es: [['do bemol', 'sol bemol', 're bemol', 'la bemol', 'mi bemol', 'si bemol', 'fa', 'do', 'sol', 're', 'la', 'mi', 'si', 'fa sostenido', 'do sostenido', 'sol sostenido', 're sostenido', 'la sostenido'], ' mayor', ' menor'],
  zh: [['降C', '降G', '降D', '降A', '降E', '降B', 'F', 'C', 'G', 'D', 'A', 'E', 'B', '升F', '升C', '升G', '升D', '升A'], ' 大调', ' 小调'],
};
const SYLLABLES: Record<string, string> = { C: 'do', D: 're', E: 'mi', F: 'fa', G: 'sol', A: 'la', B: 'si' };
/** A pitch as players of a language call it: B natural is "H" in German, "si" in French and Spanish. */
export function pitchNameIn(language: RequestLanguage, pitch: { step: string; alter: number; octave: number }) {
  const sign = pitch.alter > 0 ? '♯'.repeat(pitch.alter) : '♭'.repeat(-pitch.alter);
  if (language === 'fr' || language === 'es') return `${language === 'fr' && pitch.step === 'D' ? 'ré' : SYLLABLES[pitch.step] ?? pitch.step}${sign}${pitch.octave}`;
  if (language !== 'de') return `${pitch.step}${sign}${pitch.octave}`;
  if (pitch.step === 'B') return `${pitch.alter === -1 ? 'B' : pitch.alter === 0 ? 'H' : pitch.alter > 0 ? `H${'is'.repeat(pitch.alter)}` : 'Heses'}${pitch.octave}`;
  const flat = pitch.step === 'E' || pitch.step === 'A' ? 's' : 'es';
  return `${pitch.step}${pitch.alter > 0 ? 'is'.repeat(pitch.alter) : pitch.alter < 0 ? `${flat}${'es'.repeat(-pitch.alter - 1)}` : ''}${pitch.octave}`;
}

/** The key of a signature as players of a language call it: "fa majeur", "f-Moll". */
export function keyNameIn(language: RequestLanguage, fifths: number, minor = false) {
  const [names, dur, moll] = KEY_NAMES[language];
  const name = names[fifths + 7 + (minor ? 3 : 0)]!;
  return `${minor && language === 'de' ? name.toLowerCase() : name}${minor ? moll : dur}`;
}

/** One letter wrong, missing, doubled or swapped, in a word long enough to be recognised. */
export function nearly(word: string, wanted: string) {
  if (word === wanted) return true;
  if (wanted.length < 6 || Math.abs(word.length - wanted.length) > 1) return false;
  let at = 0;
  while (at < word.length && word[at] === wanted[at]) at += 1;
  const restIs = (left: number, right: number) => word.slice(at + left) === wanted.slice(at + right);
  return restIs(1, 1) || restIs(1, 0) || restIs(0, 1)
    || (word[at] === wanted[at + 1] && word[at + 1] === wanted[at] && restIs(2, 2));
}
export const isOneOf = (word: string, list: readonly string[]) => list.includes(word) || list.some((entry) => nearly(word, entry));

export const BAR = '(?:bars?|measures?|mm?\\.?|takte?n?|t\\.|mesures?|comp[aá]s(?:es)?)';
const RANGE = new RegExp(`(?:\\b(?:in|from|ab|von|aus|bei|auf|at|on|im|de|des|dans|en|los|les|la|el)\\s+)*\\b${BAR}\\s*(\\d+)(?:\\s*(?:-|–|—|bis|to|through|until|and|und|à|a|al|y|et)\\s*(?:${BAR}\\s*)?(\\d+))?`, 'iu');
const ONWARD = /\b(?:ab|onwards?|on)\b/iu;

const HAN_NUMBERS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
/** "第三小节" with its digits; numbers above ten are written with digits anyway. */
const hanDigits = (text: string) => text.replace(/([一二两三四五六七八九十])(?=\s*(?:个)?小节|\s*(?:到|至)\s*第?\s*[一二三四五六七八九十\d]+\s*小节)/gu, (_, digit: string) => String(digit === '两' ? 2 : HAN_NUMBERS.indexOf(digit)));

/** "第5到8小节" in the form the readers know: "bar 5-8". */
export const barsInWords = (message: string) => hanDigits(message)
  .replace(/(?:在)?第\s*(\d+)\s*(?:(?:到|至|-|–)\s*第?\s*(\d+)\s*)?小节(?:中|里|的)?/gu, (_, from: string, to?: string) => ` bar ${from}${to ? `-${to}` : ''} `).replace(/，/gu, ', ').replace(/：/gu, ': ');

/** The bars a request names, and the request without them. An open end is `Infinity`. */
export function readBars(request: string): { from: number | null; to: number | null; text: string } {
  const message = barsInWords(request);
  const range = message.match(RANGE);
  if (!range) return { from: null, to: null, text: message };
  let from = Number(range[1]);
  let to = range[2] ? Number(range[2]) : null;
  const around = `${message.slice(Math.max(0, range.index! - 4), range.index! + range[0].length)}${message.slice(range.index! + range[0].length)}`;
  const onward = to == null && ONWARD.test(around.replace(/\bon\s+(?=bar|measure)/i, ''));
  let text = message.replace(range[0], ' ');
  if (onward) { to = Number.POSITIVE_INFINITY; text = text.replace(ONWARD, ' '); }
  else to ??= from;
  if (to < from) [from, to] = [to, from];
  return { from, to, text };
}

const NUMBER_WORDS: Record<string, number> = {
  zwei: 2, two: 2, deux: 2, dos: 2, beiden: 2, drei: 3, three: 3, trois: 3, tres: 3, vier: 4, four: 4, quatre: 4, cuatro: 4, funf: 5, five: 5, sechs: 6, six: 6, acht: 8, eight: 8, huit: 8, ocho: 8,
};
const ORDINALS = [
  ['ersten', 'erster', 'erste', 'first', 'premiere', 'primer'], ['zweiten', 'zweiter', 'zweite', 'second', 'deuxieme', 'segundo'], ['dritten', 'dritter', 'dritte', 'third', 'troisieme', 'tercer'],
  ['vierten', 'vierter', 'vierte', 'fourth', 'quatrieme', 'cuarto'], ['funften', 'funfter', 'funfte', 'fifth', 'cinquieme', 'quinto'], ['sechsten', 'sechster', 'sechste', 'sixth', 'sixieme', 'sexto'],
  ['siebten', 'siebter', 'siebte', 'seventh', 'septieme', 'septimo'], ['achten', 'achter', 'achte', 'eighth', 'huitieme', 'octavo'],
];
/** "The last two bars", "erster Takt": the same request with the bar numbers written out. */
export function numberBars(message: string, document: ScoreDocumentModel): string {
  const measures = document.score.parts[0]?.staves[0]?.measures ?? [];
  // A piece may be called "The last bar".
  if (/(?:titel|überschrift|title|titre|título|标题)(?![\p{L}])|(?<![\p{L}])(?:rename|nenne?|call)(?![\p{L}])/iu.test(message)) return message;
  const [first, last] = [measures[0]?.measureNumber ?? 1, measures.at(-1)?.measureNumber ?? 1];
  const place = (word: string, atEnd: boolean, count: number | undefined, whole: string) => {
    if (!count || count > measures.length) return whole;
    const from = atEnd ? last - count + 1 : first;
    return `${/^t/i.test(word) ? 'Takt' : /^m[ei]?s?u/i.test(word) && /mesure/i.test(word) ? 'mesure' : /^c/i.test(word) ? 'compás' : 'bar'} ${from}${count > 1 ? `-${from + count - 1}` : ''}`;
  };
  const ordinal = (word: string) => ORDINALS.findIndex((forms) => forms.includes(fold(word))) + 1;
  const number = (word?: string) => (word ? (/^\d+$/.test(word) ? Number(word) : NUMBER_WORDS[fold(word)]) : 1);
  return message
    .replace(/(?<![\p{L}])(bis|to|until|jusqu['’]à|hasta)\s+(?:(?:zum|the|la|el|ans?)\s+)?(?:ende|schluss|end|fin|final)(?![\p{L}])(?!\s+(?:von\s+|of\s+)?(?:takt|bar|measure|mesure|comp[aá]s))/iu, (whole, until: string, at: number) => (/(?:takt|bars?|measure|mesure|comp[aá]s)\s*\d+[^\d]*$/iu.test(message.slice(0, at)) ? `${until} ${last}` : whole))
    .replace(/(?<![\p{L}])(bis|to|until)\s+(?:zum\s+|the\s+)?(?:ende?|end of)\s+(?=(?:von\s+)?(?:takt|bar|measure)\s*\d)/giu, '$1 ')
    .replace(/(?:(?<![\p{L}])(?:de[nmr]|the)\s+)?(?<![\p{L}])(?:vorletzte[nr]?|penultimate|second to last|next to last)\s+(takt|bar|measure)(?![\p{L}])/giu, (whole, word: string) => (measures.length > 1 ? `${/^t/i.test(word) ? 'Takt' : 'bar'} ${last - 1}` : whole))
    .replace(/(?:(?<![\p{L}])(?:de[nmr]|the|la|el)\s+)?(?<![\p{L}])(\p{L}+)\s+(takt|bar|measure|mesure|comp[aá]s)(?![\p{L}])(?!\s*\d)/giu, (whole, which: string, word: string) => (ordinal(which) > 1 ? `${/^t/i.test(word) ? 'Takt' : word.toLowerCase()} ${ordinal(which)}` : whole))
    .replace(/(?:(?<![\p{L}])(?:de[nmr]|die|the|les|los|las?|el|du)\s+)?(?<![\p{L}])(?:(letzte[nr]?|last|final)|(erste[nr]?|first|opening))\s+(?:(\d+|\p{L}+)\s+)?(takte?n?|bars?|measures?)(?![\p{L}])(?!\s*\d)/giu, (whole, end: string | undefined, _start, count: string | undefined, word: string) => place(word, Boolean(end), number(count), whole))
    .replace(/(?:(?<![\p{L}])(?:les|la)\s+)?(?:(\d+|\p{L}+)\s+)?(derni[eè]res?|premi[eè]res?)\s+(mesures?)(?![\p{L}])/giu, (whole, count: string | undefined, which: string, word: string) => place(word, /^d/i.test(which), number(count), whole))
    .replace(/(?:(?<![\p{L}])(?:los|el)\s+)?(?<![\p{L}])(últimos?|primer(?:os)?)\s+(?:(\d+|\p{L}+)\s+)?(comp[aá]s(?:es)?)(?![\p{L}])/giu, (whole, which: string, count: string | undefined, word: string) => place(word, /^ú/i.test(which), number(count), whole));
}

/** The players' names as a request may say them: "die Flöte" for a part named Flute. */
const PLAYERS = [
  ['flute', 'flote', 'flauta'], ['violin', 'violine', 'geige', 'violon'], ['viola', 'bratsche', 'alto'], ['cello', 'violoncello', 'violoncelle', 'violonchelo'],
  ['clarinet', 'klarinette', 'clarinette', 'clarinete'], ['trumpet', 'trompete', 'trompette', 'trompeta'], ['horn', 'waldhorn', 'cor', 'trompa'], ['trombone', 'posaune', 'trombon'],
  ['voice', 'gesang', 'stimme', 'singstimme', 'voix', 'voz'], ['piano', 'klavier'], ['recorder', 'blockflote', 'flute a bec'], ['harp', 'harfe', 'harpe', 'arpa'], ['organ', 'orgel', 'orgue', 'organo'], ['alto'], ['guitar', 'gitarre', 'guitare', 'guitarra'], ['bass', 'kontrabass', 'contrebasse', 'contrabajo'],
  ['oboe', 'hautbois'], ['bassoon', 'fagott', 'basson', 'fagot'], ['saxophone', 'saxophon', 'sax', 'saxofon'], ['soprano', 'sopran'], ['tenor'], ['tuba'], ['drums', 'schlagzeug', 'drumset', 'batterie', 'bateria'],
];
/** Whether a word names an instrument or a voice, in the score or not. */
export const isPlayerName = (word: string) => PLAYERS.some((player) => player.includes(fold(word)));

/** The one part that all these words name, or null. */
export function namedPart(words: string[], document: ScoreDocumentModel) {
  const same = (word: string, name: string) => word === name || word === `${name}n` || word === `${name}s`
    || PLAYERS.some((player) => player.some((entry) => isOneOf(word.replace(/n$/, ''), [entry]) || word === entry) && player.includes(name));
  const named = words.length === 0 ? [] : document.score.parts.filter((part) => {
    const name = wordsOf(part.name ?? '');
    return words.every((word) => name.some((entry) => same(word, entry)));
  });
  return named.length === 1 ? named[0]! : null;
}
