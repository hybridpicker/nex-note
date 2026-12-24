import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/* What the readers of plain requests share: folded words, small typing mistakes, bar numbers and part names. */

export type RequestLanguage = 'en' | 'de' | 'fr' | 'es' | 'zh';
export type LatinLanguage = Exclude<RequestLanguage, 'zh'>;

export function fold(text: string) {
  return text.toLocaleLowerCase('de-AT').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
}
export const wordsOf = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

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

/** The bars a request names, and the request without them. An open end is `Infinity`. */
export function readBars(message: string): { from: number | null; to: number | null; text: string } {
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

/** The players' names as a request may say them: "die Flöte" for a part named Flute. */
const PLAYERS = [
  ['flute', 'flote', 'flauta'], ['violin', 'violine', 'geige', 'violon'], ['viola', 'bratsche', 'alto'], ['cello', 'violoncello', 'violoncelle', 'violonchelo'],
  ['clarinet', 'klarinette', 'clarinette', 'clarinete'], ['trumpet', 'trompete', 'trompette', 'trompeta'], ['horn', 'waldhorn', 'cor', 'trompa'], ['trombone', 'posaune', 'trombon'],
  ['voice', 'gesang', 'stimme', 'singstimme', 'voix', 'voz'], ['piano', 'klavier'], ['guitar', 'gitarre', 'guitare', 'guitarra'], ['bass', 'kontrabass', 'contrebasse', 'contrabajo'],
  ['oboe', 'hautbois'], ['bassoon', 'fagott', 'basson', 'fagot'], ['saxophone', 'saxophon', 'sax', 'saxofon'], ['soprano', 'sopran'], ['tenor'], ['tuba'], ['drums', 'schlagzeug', 'drumset', 'batterie', 'bateria'],
];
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
