import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import { fold, keyNameIn, languageOf, namedPart } from '@/src/nex-note/intent/request-words';
import { concertKey } from '@/src/score-core/part-key';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * "Transpose to B flat" is arithmetic: it needs no AI provider, no key and no network (FB6). Only an
 * order that is understood word for word is answered here; everything else goes to the assistant.
 */

const VERBS = /\b(?:tansponiere?|transponire|transpose|transposer|transposez|transponiere?|transponieren|transpone|transponer|transpón)(?![\p{L}])/iu;
/** "Bring it to F major" and "everything an octave lower" transpose too, when the rest leaves no doubt. */
const LOOSE_VERBS = /\b(?:bring|bringe|bump|knock|drop|baisse|monte|mach|mache|setz|setze|setzen|verschieb|verschiebe|move|shift|put|take|mets|pon|sube|baja)(?![\p{L}])/iu;
const WHOLE_FIRST = /^\s*(?:bitte\s+|please\s+)?(?:alles|das ganze|everything|the whole (?:thing|piece|score))(?![\p{L}])/iu;
const POLITE = /\b(?:please|bitte|can (?:you|u)|could (?:you|u)|kannst du|por favor|stp|svp|pls)(?![\p{L}])|s'il (?:vous|te) pla[iî]t/giu;
const WHOLE_SCORE = /\b(?:(?:the|this|das|die|den|dieses|diese|le|la|el|toda|todo|tout|toute)\s+)?(?:(?:whole|entire|complete|ganze[ns]?|gesamte[ns]?)\s+)?(?:score|piece|song|music|everything|thing|it|stück|partitur|lied|musik|alles|es(?=\s+(?:um|in|nach|eine[n]?|\d))|morceau|partition|pieza|partitura|tout(?=\s+(?:d|en)))(?![\p{L}])/giu;
const UP = /\b(?:up(?:wards)?|higher|vers le haut|plus haut|hacia arriba|más arriba|hoch|höher|hinauf|rauf|nach oben|aufwärts)(?![\p{L}])/iu;
const DOWN = /\b(?:down(?:wards)?|lower|vers le bas|plus bas|hacia abajo|más abajo|tiefer|hinunter|runter|nach unten|abwärts)(?![\p{L}])/iu;

const NATURALS: Record<string, number> = { f: -1, c: 0, g: 1, d: 2, a: 3, e: 4, b: 5 };
const SOLFEGE: Record<string, string> = { do: 'c', ré: 'd', re: 'd', mi: 'e', fa: 'f', sol: 'g', la: 'a', si: 'b' };
const NUMBERS: Record<string, number> = {
  un: 1, une: 1, una: 1, deux: 2, dos: 2, trois: 3, tres: 3, quatre: 4, cuatro: 4, a: 1, an: 1, one: 1, ein: 1, eine: 1, einen: 1, two: 2, zwei: 2, three: 3, drei: 3, four: 4, vier: 4, five: 5, fünf: 5, six: 6, sechs: 6, seven: 7, sieben: 7,
};
const INTERVALS: Array<[RegExp, number]> = [
  [/^(?:minor second|kleine sekunde|seconde mineure|segunda menor)$/, 1], [/^(?:major second|große sekunde|seconde majeure|segunda mayor)$/, 2],
  [/^(?:minor third|kleine terz|tierce mineure|tercera menor)$/, 3], [/^(?:major third|große terz|tierce majeure|tercera mayor)$/, 4],
  [/^(?:perfect )?fourth$|^(?:reine )?quarte$|^cuarta$/, 5], [/^(?:perfect )?fifth$|^(?:reine )?quinte$|^quinta$/, 7],
  [/^(?:minor sixth|kleine sexte)$/, 8], [/^(?:major sixth|große sexte)$/, 9],
  [/^(?:minor seventh|kleine septime)$/, 10], [/^(?:major seventh|große septime)$/, 11],
];

const MAJOR_KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];

const wrapKey = (fifths: number) => {
  let key = fifths;
  while (key > 6) key -= 12;
  while (key < -6) key += 12;
  return key;
};

/** The key signature a key asks for, or null when the text names no key. */
export function readKey(text: string, german: boolean): number | null {
  const match = text.match(/^(do|ré|re|mi|fa|sol|la|si|[a-h])\s*-?\s*(?:(♭|flat|bémol|bemol|es|s|b)|(♯|#|sharp|dièse|diese|sostenido|is))?\s*-?\s*(major|maj|dur|majeur|mayor|minor|min|moll|mineur|menor)?$/iu);
  if (!match) return null;
  const [, name, flat, sharp, mode] = match;
  let letter = SOLFEGE[name.toLowerCase()] ?? name.toLowerCase();
  let accidental = flat ? -1 : sharp ? 1 : 0;
  if (flat?.toLowerCase() === 's' && letter !== 'a' && letter !== 'e') return null;
  if (letter === 'h') letter = 'b';
  else if (letter === 'b' && german && !flat && !sharp) accidental = -1;
  const fifths = NATURALS[letter]! + accidental * 7 - (/^(?:min|moll|men)/i.test(mode ?? '') ? 3 : 0);
  return wrapKey(fifths);
}

function readSemitones(text: string): number | null {
  // "Eine grosse Sekund" is how it is said in Austria.
  const amount = text.replace(/^(?:by|um|d['’]|de |du )\s*/, '').replace(/^(?:eine?|a)\s+(?=(?:klein|gro[sß]|rein|minor|major|perfect))/, '').replace(/gross/g, 'groß').replace(/\b(sekund|quart|quint|sext|septim)$/, '$1e').trim();
  const [, first, rest] = amount.match(/^(\d{1,2}|\p{L}+)\s+(.+)$/u) ?? [];
  const count = first ? (/^\d+$/.test(first) ? Number(first) : NUMBERS[first]) : undefined;
  const unit = count === undefined ? amount : rest!;
  const times = count ?? 1;
  if (/^(?:semitones?|half[ -]?(?:steps?|tones?)|halbt(?:on|öne|önen)|demi-tons?|semitonos?)$/.test(unit)) return times;
  if (/^(?:whole[ -]?(?:steps?|tones?)|tons?|tonos?|steps?|tones?|ganzt(?:on|öne|önen)|t(?:on|öne|önen))$/.test(unit)) return times * 2;
  if (/^(?:octaves?|oktaven?)$/.test(unit)) return times * 12;
  const interval = times === 1 ? INTERVALS.find(([pattern]) => pattern.test(unit)) : undefined;
  return interval ? interval[1] : null;
}

/** Every bar with a key signature, as it sounds. */
function keysOf(document: ScoreDocumentModel) {
  const keys = new Map<number, number>();
  for (const part of document.score.parts) {
    for (const measure of part.staves[0]?.measures ?? []) {
      const written = measure.attributes.find((attribute) => typeof attribute.keyFifths === 'number')?.keyFifths;
      if (typeof written === 'number' && !keys.has(measure.measureNumber)) keys.set(measure.measureNumber, concertKey(written, part));
    }
  }
  if (!keys.has(1)) keys.set(1, 0);
  return [...keys].sort(([left], [right]) => left - right);
}

export function readLocalTransposeIntent(
  message: string,
  document: ScoreDocumentModel | null,
  appLocale?: SupportedAppLocale,
): ParsedIntentJson | null {
  if (/\p{Script=Han}/u.test(message)) {
    const [, sign, letter, mode] = message.match(/^\s*(?:请)?(?:(?:把|将)?(?:整首|全曲|整个乐谱|乐谱)(?:曲子)?)?移调?到\s*(降|升)?\s*([A-Ga-g])\s*(大|小)调\s*[。！]?\s*$/u) ?? [];
    if (letter) {
      const moved = readLocalTransposeIntent(`transpose to ${letter}${sign === '降' ? ' flat' : sign === '升' ? ' sharp' : ''} ${mode === '小' ? 'minor' : 'major'}`, document);
      const key = `${sign ?? ''}${letter.toUpperCase()}${mode}调`;
      return moved && { ...moved, explanation: moved.commands?.length ? `已将整首乐曲移到${key}。` : `乐谱已经是${key}。` };
    }
    const [, up, minor, step] = message.match(/^\s*(?:请)?(?:把|将)?(?:整首|全曲|整个乐谱|乐谱)(?:曲子)?(?:移(高|低)|(?:升|降)[高低]?|向[上下]移)[^大小纯度]*(?:一个)?(大|小|纯)?([二三四五八])度\s*[。！]?\s*$/u) ?? [];
    if (!step) return null;
    const down = up === '低' || /降|向下/u.test(message);
    const size = { 二: minor === '小' ? 1 : 2, 三: minor === '小' ? 3 : 4, 四: 5, 五: 7, 八: 12 }[step as '二']!;
    if ((step === '二' || step === '三') && !minor) return null;
    const moved = readLocalTransposeIntent(`transpose ${down ? 'down' : 'up'} ${size} semitones`, document);
    return moved && { ...moved, explanation: `已将整首乐曲${down ? '降低' : '升高'}${minor === '大' ? '大' : minor === '小' ? '小' : '纯'}${step}度。` };
  }
  const plain = message.match(VERBS)?.[0];
  const verb = plain ?? message.match(LOOSE_VERBS)?.[0] ?? message.match(WHOLE_FIRST)?.[0];
  if (!verb || !document || message.length > 120 || (!plain && /\?/.test(message))) return null;
  const germanOrder = plain ? /^transponier/i.test(plain) : /\b(?:dur|moll|alles|das|tiefer|höher|oktave|bringe?|setze?|mache?)\b/i.test(message);
  const german = germanOrder || (appLocale === 'de' && !/^transpose/i.test(verb) && languageOf(message, 'de') === 'de');
  const guess = languageOf(message);
  // "Mayor" and "sol" alone leave French and Spanish open; the verb does not.
  const language = german ? 'de' : /^transp(?:oner?|ón)$/i.test(verb) ? 'es' : guess === 'fr' || guess === 'es' ? guess : 'en';
  let text = message.replace(plain ? VERBS : LOOSE_VERBS, ' ').replace(plain ? /(?!)/ : /\bdas ganze\b/iu, ' ').replace(POLITE, ' ').replace(/[.!?,]/g, ' ');
  const said = fold(verb);
  const direction = said === 'drop' || said === 'baisse' ? -1 : said === 'monte' ? 1 : UP.test(text) ? 1 : DOWN.test(text) ? -1 : 0;
  text = text.replace(UP, ' ').replace(DOWN, ' ');
  const part = document.score.parts.length > 1
    ? text.split(/\s+/).map((word) => ({ word, part: word.length > 3 ? namedPart([fold(word)], document) : null })).find((entry) => entry.part) : undefined;
  if (part) text = text.replace(part.word, ' ').replace(/\b(?:the|die|das|der|den|la|le|el|part|stimme|voice)(?![\p{L}])/giu, ' ');
  text = text.replace(WHOLE_SCORE, ' ').replace(/^\s*(?:this|that|das|es|it)\s+(?=\S)/iu, ' ').replace(/\s+/g, ' ').trim();

  const keys = keysOf(document);
  const home = keys[0]![1];
  const target = text.match(/^(?:(?:in|to|into|nach|auf|en|vers|a|à)\s+)(?:the key of\s+|die tonart\s+)?(.+)$/iu)?.[1];
  // "Put it in a" is no key; the other verbs need the mode as well.
  const targetKey = target && (plain || /(?:major|maj|dur|majeur|mayor|minor|min|moll|mineur|menor)$/i.test(target)) ? readKey(target, germanOrder) : null;
  let semitones: number;
  if (targetKey !== null) {
    const up = (((targetKey - home) * 7) % 12 + 12) % 12;
    semitones = direction > 0 ? up || 12 : direction < 0 ? up - 12 : up > 6 ? up - 12 : up;
  } else {
    const steps = direction ? readSemitones(text.toLowerCase()) : null;
    if (!steps || steps > 24) return null;
    semitones = steps * direction;
  }

  if (part) {
    // A part of its own moves by octaves only: any other step would need a key of its own as well.
    if (targetKey !== null || semitones % 12 !== 0) return null;
    const lanes = part.part!.staves.flatMap((staff) => [...new Set(staff.measures.flatMap((measure) => measure.voices.filter((voice) => voice.events.some((event) => event.kind === 'note')).map((voice) => voice.voiceId)))]
      .map((voiceId): ScoreCommand => {
        const at = { corePartId: part.part!.id, staffIndex: staff.staffIndex, voiceId, timestampDen: 4 };
        return { type: 'transposeRangeChromatic', semitones, range: { start: { ...at, measureNumber: staff.measures[0]!.measureNumber, timestampNum: 0 }, end: { ...at, measureNumber: staff.measures.at(-1)!.measureNumber, timestampNum: 999 } } };
      }));
    if (lanes.length === 0) return null;
    const octaves = Math.abs(semitones) / 12;
    const name = part.part!.name;
    return {
      commands: lanes,
      explanation: german
        ? `${name}: ${octaves === 1 ? 'eine Oktave' : `${octaves} Oktaven`} ${semitones > 0 ? 'höher' : 'tiefer'}.`
        : `${name}: ${octaves === 1 ? 'one octave' : `${octaves} octaves`} ${semitones > 0 ? 'higher' : 'lower'}.`,
      confidence: 'high', ambiguities: [], plan: [],
    };
  }

  const newHome = targetKey ?? wrapKey(home + semitones * 7);
  const keyName = (fifths: number) => (language === 'en' ? `${MAJOR_KEYS[fifths + 7]} major` : keyNameIn(language, fifths));
  if (semitones === 0) {
    return {
      commands: [],
      explanation: { de: `Die Partitur steht schon in ${keyName(home)}.`, en: `The score is in ${keyName(home)} already.`, fr: `La partition est déjà en ${keyName(home)}.`, es: `La partitura ya está en ${keyName(home)}.` }[language],
      confidence: 'high', ambiguities: [], plan: [],
    };
  }
  const shift = newHome - home;
  const newKeys = keys.map(([measureNumber, fifths]) => [measureNumber, fifths === home ? newHome : wrapKey(fifths + shift)] as const);
  // One batch spells its notes for one side of the circle of fifths.
  if (new Set(newKeys.map(([, fifths]) => fifths < 0)).size > 1) return null;
  const commands: ScoreCommand[] = [
    ...newKeys.map(([measureNumber, fifths]): ScoreCommand => (measureNumber === 1 ? { type: 'setKey', fifths } : { type: 'setKey', fifths, measureNumber })).reverse(),
    { type: 'transposeDocumentChromatic', semitones },
  ];
  const size = Math.abs(semitones);
  return {
    commands,
    explanation: {
      de: `Ganze Partitur von ${keyName(home)} nach ${keyName(newHome)} transponiert: ${size} ${size === 1 ? 'Halbton' : 'Halbtöne'} ${semitones > 0 ? 'nach oben' : 'nach unten'}.`,
      en: `Transposed the whole score from ${keyName(home)} to ${keyName(newHome)}: ${size} ${size === 1 ? 'semitone' : 'semitones'} ${semitones > 0 ? 'up' : 'down'}.`,
      fr: `Partition transposée de ${keyName(home)} en ${keyName(newHome)} : ${size} ${size === 1 ? 'demi-ton' : 'demi-tons'} vers le ${semitones > 0 ? 'haut' : 'bas'}.`,
      es: `Partitura transportada de ${keyName(home)} a ${keyName(newHome)}: ${size} ${size === 1 ? 'semitono' : 'semitonos'} hacia ${semitones > 0 ? 'arriba' : 'abajo'}.`,
    }[language],
    confidence: 'high',
    ambiguities: [],
    plan: [],
  };
}
