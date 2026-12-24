import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { BAR, barsInWords, fold, isOneOf, readBars, type RequestLanguage } from '@/src/nex-note/intent/request-words';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/*
 * "Chords: F Dm Gm C7" and "a G7 in bar 2" say everything there is to write. They need no AI service, and
 * nobody may answer them with chords of their own. A request with any word beyond that is not read here.
 */

const CHORD = /^([A-H])(#|♯|b|♭)?((?:maj|min|dim|aug|sus|add|alt|m|M|°|ø|\+|-|Δ)?(?:\d{1,2})?(?:(?:maj|sus|add|b|#|♭|♯)\d{1,2}|\((?:[b#♭♯]?\d{1,2},?)+\))*)(?:\/([A-H])(#|♯|b|♭)?)?$/;
const CHORD_WORDS: Record<Exclude<RequestLanguage, 'zh'>, string[]> = {
  de: ['akkord', 'akkorde', 'akkorden', 'akkordsymbol', 'akkordsymbole', 'akkordfolge'],
  en: ['chord', 'chords', 'chordsymbol', 'chordsymbols', 'progression'],
  fr: ['accord', 'accords'],
  es: ['acorde', 'acordes'],
};
const GERMAN = new Set('statt anstatt dem akkord gehort hin a auf andern andere ander setz setze schreib schreibe fug fuge gib mach mache nimm ein eine einen den die das bitte hinzu dazu rein und uber noten kannst du mir folgende'.split(' '));
const ENGLISH = new Set('of instead change to add put write insert place set make a an the please symbol symbols and over then can you with'.split(' '));
const OTHER = new Set('mets ajoute ecris un une des aux dans les le s il te vous plait et pon anade escribe los el la por favor y'.split(' '));

/** The symbol as the score writes it, or null. In German requests H is B natural, and a bare B says too little. */
function readSymbol(token: string, german: boolean) {
  const match = token.match(CHORD);
  if (!match) return null;
  const letter = (name: string, accidental?: string) => {
    if (name === 'H') return accidental ? (/[b♭]/.test(accidental) ? 'Bb' : null) : 'B';
    if (name === 'B' && !accidental && german) return null;
    return `${name}${accidental ? (/[b♭]/.test(accidental) ? 'b' : '#') : ''}`;
  };
  const root = letter(match[1]!, match[2]);
  const bass = match[4] ? letter(match[4], match[5]) : '';
  if (root === null || bass === null) return null;
  return `${root}${match[3] ?? ''}${bass ? `/${bass}` : ''}`;
}

export function readLocalChordIntent(request: string, document: ScoreDocumentModel | null): ParsedIntentJson | null {
  const chinese = /\p{Script=Han}/u.test(request);
  const message = chinese ? barsInWords(request).replace(/和弦(?:符号)?/gu, ' chords ').replace(/请|添加|加上|写上|写入|加|写/gu, ' ') : request;
  if (!document || message.length > 240 || /\?/.test(message)) return null;
  const last = document.score.parts[0]?.staves[0]?.measures.at(-1)?.measureNumber ?? 0;
  const german = /\b(?:akkord|takt|setz|schreib|bitte|füge?|ein)/i.test(message);
  let chordWord = false;
  let language: Exclude<RequestLanguage, 'zh'> = german ? 'de' : 'en';

  /** The symbols of a stretch of text; null when a word is not understood. */
  const read = (text: string): string[] | null => {
    const symbols: string[] = [];
    for (const token of text.split(/[\s,;:|–—-]+/).filter(Boolean)) {
      const bare = token.replace(/[.!]+$/, '');
      const symbol = readSymbol(bare, german);
      const word = fold(bare).replace(/[^\p{L}\p{N}]/gu, '');
      // "A" and "E" open a sentence as well as they name a chord.
      if (symbol && !(bare === 'A' && !chordWord && symbols.length === 0)) { symbols.push(symbol); continue; }
      const named = (Object.keys(CHORD_WORDS) as Array<keyof typeof CHORD_WORDS>).find((key) => isOneOf(word, CHORD_WORDS[key]));
      if (named) { chordWord = true; language = named; continue; }
      if (!word || GERMAN.has(word) || ENGLISH.has(word) || OTHER.has(word)) continue;
      return null;
    }
    return symbols;
  };

  const byBar = new Map<number, string[]>();
  const put = (bar: number, symbols: string[]) => byBar.set(bar, [...(byBar.get(bar) ?? []), ...symbols]);
  const barName = new RegExp(`\\b(?:(?:in|on|at|bei|auf|im|über|over|dans|à|en)\\s+)?(?:(?:the|den|dem|la|el)\\s+)?${BAR}\\s*(\\d+)(?!\\s*(?:-|–|—|bis|to|and|und)\\s*\\d)`, 'giu');
  const named = [...message.matchAll(barName)];
  if (named.length > 1) {
    // "C in bar 1, Am in bar 2" or "bar 1: C, bar 2: Am": the symbols stand all before or all after their bar.
    const pieces = message.split(barName).filter((_, index) => index % 2 === 0).map(read);
    if (pieces.some((piece) => piece === null)) return null;
    const lists = pieces as string[][];
    const before = lists.slice(0, -1);
    const after = lists.slice(1);
    const rows = before.every((entry) => entry.length > 0) && lists.at(-1)!.length === 0 ? before
      : after.every((entry) => entry.length > 0) && lists[0]!.length === 0 ? after : null;
    if (!rows) return null;
    named.forEach((entry, index) => put(Number(entry[1]), rows[index]!));
  } else {
    const { from, to, text } = readBars(message);
    const bars = text.split('|').map(read);
    if (bars.some((entry) => entry === null)) return null;
    const lists = (bars as string[][]).filter((entry) => entry.length > 0);
    const all = lists.flat();
    if (all.length === 0 || (!chordWord && from === null && all.length < 3)) return null;
    if (from !== null && from === to) put(from, all);
    else {
      const rows = lists.length > 1 ? lists : all.map((entry) => [entry]);
      const first = from ?? 1;
      if (to !== null && Number.isFinite(to) && rows.length !== to - first + 1) return null;
      rows.forEach((entry, index) => put(first + index, entry));
    }
  }
  if (byBar.size === 0 || [...byBar.keys()].some((bar) => bar < 1 || bar > last)) return null;

  const entries = [...byBar].sort(([left], [right]) => left - right);
  const list = entries.map(([bar, symbols]) => `${bar}: ${symbols.join(' ')}`).join(', ');
  const explanation = {
    de: `Akkorde geschrieben – Takt ${list}.`, en: `Wrote the chords – bar ${list}.`,
    fr: `Accords écrits – mesure ${list}.`, es: `Acordes escritos – compás ${list}.`, zh: `已写入和弦：${entries.map(([bar, symbols]) => `第 ${bar} 小节 ${symbols.join(' ')}`).join('，')}。`,
  }[chinese ? 'zh' : language];
  return {
    commands: [{ type: 'addChords', chords: entries.flatMap(([bar, symbols]) => symbols.map((symbol) => `${bar}:${symbol}`)).join(',') }],
    explanation, confidence: 'high', ambiguities: [], plan: [],
  };
}
