import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { readLocalChordIntent } from '@/src/nex-note/intent/local-chord-intent';
import { readLocalRemoveIntent } from '@/src/nex-note/intent/local-remove-intent';
import { readLocalTransposeIntent } from '@/src/nex-note/intent/local-transpose-intent';
import { barsInWords, fold, isOneOf, isPlayerName, languageOf, namedPart, numberBars, readBars, wordsOf, type RequestLanguage } from '@/src/nex-note/intent/request-words';
import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import type { NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * The small orders of a working day: "Tempo 92", "forte in bar 3", "Titel Sommerregen und Fermate auf die
 * letzte Note". Each says all there is to know, so it needs no provider. An order is taken only when every
 * word of it is understood; one word too many and the whole request goes to the assistant.
 */

interface Order {
  commands: ScoreCommand[];
  says: Record<RequestLanguage, string>;
  /** Bars come or go, so no other order of the same request may name bars. */
  moves?: boolean;
}

const POLITE_QUESTION = /^\s*(?:kannst du|könntest du|can (?:you|u)|could (?:you|u)|would you|peux-tu|tu peux|pourrais-tu|puedes|podrías)(?![\p{L}])/iu;
const POLITE = /^\s*(?:kannst du|könntest du|can (?:you|u)|could (?:you|u)|would you|peux-tu|tu peux|pourrais-tu|puedes|podrías)(?![\p{L}])|(?<![\p{L}])(?:bitte|please|pls|plz|thx|thanks|danke|merci|gracias|stp|svp|por favor|porfa)(?![\p{L}])|s['’]il (?:vous|te) pla[iî]t|请/giu;
/** Words that say nothing of their own in an order. */
const SMALL = new Set((
  'das der die den dem ein eine einen eines im in ab auf bei am an ans zu zum fur bis von uber und mit um mach mache machen setz setze setzen gib soll sollen'
  + ' a hin hinschreiben hineinschreiben dazuschreiben druber daruber oben drauf noch bei kannst konntest steht als text zeichen '
  + '  schreib schreibe spiel spiele spielen andere andern stell stelle '
  + 'the a an in at on to for from of set make put write change play with and around over where starts above should be need back '
  + 'le la les l un une au a dans de du des sur pour mets met ecris change et '
  + 'el los las una en pon escribe cambia para y del al'
).split(' '));
/** The words of an order without courtesy and small words; null when the message is a question. */
export function plainText(message: string): string[] | null {
  if (message.includes('\n') || (/[?？]/.test(message) && !POLITE_QUESTION.test(message))) return null;
  return rest(inKnownWords(message.replace(/[?？]/g, ' ').replace(POLITE, ' ')));
}
const rest = (text: string) => wordsOf(text).filter((word) => !SMALL.has(word));

export const inHands = (text: string) => {
  const hand = text.match(/(?<![\p{L}])(?:(?:in|mit|bei|für|for|with|à|de|en|con)\s+)?(?:(?:der|die|the|la)\s+)?(?:(linken?|left)|(rechten?|right))\s+hand(?![\p{L}])|(?<![\p{L}])(?:à\s+la\s+)?main\s+(?:(gauche)|(droite))|(?<![\p{L}])(?:con\s+la\s+|en\s+la\s+)?mano\s+(?:(izquierda)|(derecha))/iu);
  return hand ? { hand: hand[1] || hand[3] || hand[5] ? 2 : 1, text: text.replace(hand[0], ' ') } : { hand: null, text };
};
const EVERYONE = /(?<![\p{L}])(?:(?:in|für|for|bei|pour|para)\s+)?(?:allen?\s+(?:stimmen|instrumenten?)|all\s+(?:(?:two|three|four|the)\s+)?(?:parts|voices|players|instruments)|all\s+(?:two|three|four)|von\s+allen\s+(?:zwei|drei|vier)|toutes les (?:voix|parties)|todas las voces)(?![\p{L}])/iu;
const withoutAdding = (words: string[]) => words.filter((word) => !ADD.includes(word));

export const DYNAMICS: Record<string, string> = {
  pppp: 'pppp', ppp: 'ppp', pp: 'pp', p: 'p', mp: 'mp', mf: 'mf', f: 'f', ff: 'ff', fff: 'fff', ffff: 'ffff', sf: 'sf', sfz: 'sfz', fp: 'fp',
  piano: 'p', pianissimo: 'pp', mezzopiano: 'mp', mezzoforte: 'mf', forte: 'f', fortissimo: 'ff', sforzato: 'sfz', sforzando: 'sfz',
};
export const MARKS: Array<[string, readonly string[], Record<RequestLanguage, string>]> = [
  ['staccato', ['staccato', 'staccati', 'staccatos'], { de: 'Staccato', en: 'Staccato', fr: 'Staccato', es: 'Staccato', zh: '断奏' }],
  ['accent', ['accent', 'accents', 'akzent', 'akzente', 'akzenten', 'acento', 'acentos'], { de: 'Akzente', en: 'Accents', fr: 'Accents', es: 'Acentos', zh: '重音' }],
  ['strong-accent', ['marcato', 'marcati'], { de: 'Marcato', en: 'Marcato', fr: 'Marcato', es: 'Marcato', zh: '强重音' }],
  ['tenuto', ['tenuto', 'tenuti'], { de: 'Tenuto', en: 'Tenuto', fr: 'Tenuto', es: 'Tenuto', zh: '保持音' }],
];
export const CRESCENDO = ['crescendo', 'cresc'];
export const DIMINUENDO = ['decrescendo', 'decresc', 'diminuendo', 'dim'];
const ADD = ['einfugn', 'einfugen', 'dranhangen', 'anhangen', 'anfugen', 'hinzufugen', 'dazu', 'hinzu', 'ajouter', 'anadir', 'agrega', 'add', 'insert', 'append', 'fug', 'fuge', 'hang', 'hange', 'erganze', 'ajoute', 'anade', 'inserta', 'insere', 'gimme', 'give', 'append'];
export const DELETE = ['delete', 'remove', 'cut', 'losch', 'losche', 'loschen', 'entfern', 'entferne', 'entfernen', 'streich', 'streiche', 'supprime', 'efface', 'enleve', 'borra', 'elimina', 'quita', 'weg', 'raus', 'schmeiss', 'schmeisse', 'ditch', 'kick', 'kill', 'rausschmeiss', 'wegputzen', 'rausnehmen', 'rauswerfen', 'rausschmeissen', 'streichen', 'drop', 'erase', 'supprimer', 'borrar', 'eliminar'];
const EMPTY = ['ausraumen', 'leermachen', 'ausleer', 'leer', 'leeren', 'leere', 'ausleeren', 'clear', 'empty', 'vide', 'vider', 'vacia', 'vaciar'];
const REPEAT = ['wiederholungszeichen', 'wiederholzeichen', 'wiederholung', 'reprise', 'repeat', 'wiederhol', 'wiederhole', 'wiederholen', 'repete', 'repeter', 'repite', 'repetir'];
const COUNT: Record<string, number> = { ein: 1, eine: 1, einen: 1, one: 1, a: 1, an: 1, un: 1, une: 1, una: 1, zwei: 2, two: 2, deux: 2, dos: 2, drei: 3, three: 3, trois: 3, tres: 3, vier: 4, four: 4, quatre: 4, cuatro: 4, acht: 8, eight: 8, huit: 8, ocho: 8 };

const places = (from: number, to: number): Record<RequestLanguage, string> => from === to
  ? { de: `in Takt ${from}`, en: `in bar ${from}`, fr: `à la mesure ${from}`, es: `en el compás ${from}`, zh: `第 ${from} 小节` }
  : { de: `in Takt ${from} bis ${to}`, en: `in bars ${from} to ${to}`, fr: `aux mesures ${from} à ${to}`, es: `en los compases ${from} a ${to}`, zh: `第 ${from} 至 ${to} 小节` };
export const say = (de: string, en: string, fr: string, es: string, zh: string) => ({ de, en, fr, es, zh });
const withPlace = (what: Record<RequestLanguage, string> | string, where: Record<RequestLanguage, string>, part: PartNode | null) => {
  const text = (language: RequestLanguage) => (typeof what === 'string' ? what : what[language]);
  const who = part ? ` (${part.name})` : '';
  return say(`${text('de')} ${where.de}${who}`, `${text('en')} ${where.en}${who}`, `${text('fr')} ${where.fr}${who}`, `${text('es')} ${where.es}${who}`, `${where.zh}：${text('zh')}${who}`);
};

const barsOf = (document: ScoreDocumentModel) => document.score.parts[0]?.staves[0]?.measures ?? [];
/** The staves an order is for: all, those of one player, or one hand of a player with two. */
const stavesFor = (document: ScoreDocumentModel, part: PartNode | null, hand: number | null) => (part ? [part] : document.score.parts)
  .flatMap((entry) => entry.staves.filter((staff) => hand == null || (entry.staves.length > 1 && staff.staffIndex === hand)).map((staff) => ({ entry, staff })));
const isNote = (event: TimedEvent): event is NoteEvent => event.kind === 'note';
const locate = (part: PartNode, staff: StaffNode, voiceId: number, event: TimedEvent) => ({
  corePartId: part.id, measureNumber: event.measureNumber, staffIndex: staff.staffIndex, voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen,
});

type Reader = (text: string, document: ScoreDocumentModel) => Order | null;

const setTempo = (bpm: number): Order | null => (bpm >= 20 && bpm <= 400 ? { commands: [{ type: 'setTempo', bpm }], says: say(`Tempo ${bpm}`, `Tempo ${bpm}`, `Tempo ${bpm}`, `Tempo ${bpm}`, `速度 ${bpm}`) } : null);
const readTempo: Reader = (text) => {
  const chinese = text.match(/^\s*(?:将|把)?速度(?:设为|设置为|改为|改成|调到|调为)?\s*(\d{2,3})\s*$/u);
  const words = rest(text);
  if (/^\s*(?:(?:tempo|metronomzahl|metronome|set|setz|setze|mach)\s+)?(?:viertel|quarter(?: note)?|noire|negra|♩)\s*(?:=|auf|at|à|a)\s*\d{2,3}(?:\s+(?:drüber|oben|above|on top))?\s*$/iu.test(text)) return setTempo(Number(text.match(/\d{2,3}/)![0]));
  const bpm = Number(chinese?.[1] ?? words.find((word) => /^\d{2,3}$/.test(word)));
  if (!(bpm >= 20 && bpm <= 400)) return null;
  if (!chinese && !(words.some((word) => isOneOf(word, ['tempo', 'tepmo', 'temop'])) && words.every((word) => /^\d{2,3}$/.test(word) || ['tempo', 'tepmo', 'temop', 'bpm', 'neu', 'neues', 'new'].includes(word)) && words.filter((word) => /^\d/.test(word)).length === 1)) return null;
  return setTempo(bpm);
};

const NAMED_TEXTS: Array<['setTitle' | 'setSubtitle' | 'setComposer', string, Record<RequestLanguage, string>]> = [
  ['setSubtitle', 'untertitel|subtitle|sous-titre|subtítulo|副标题', say('Untertitel', 'Subtitle', 'Sous-titre', 'Subtítulo', '副标题')],
  ['setTitle', 'titel|überschrift|title|titre|título|titulo|标题', say('Titel', 'Title', 'Titre', 'Título', '标题')],
  ['setComposer', 'komponist(?:in)?|composer|compositeur|compositrice|compositora?|作曲(?:者|家)?', say('Komponist', 'Composer', 'Compositeur', 'Compositor', '作曲')],
];
const readText: Reader = (text) => {
  for (const [type, names, label] of NAMED_TEXTS) {
    const match = text.match(new RegExp(`^\\s*(?:(?:der|the|le|el)\\s+)?(?:${names})( )(?:soll|should be|must be|doit être)\\s+(.+?)(?:\\s+(?:sein|heißen|lauten))?\\s*$`, 'iu'))
      ?? text.match(new RegExp(`^\\s*(?:(?:setz|setze|änder|ändere|set|change|make|mets|change|pon|cambia)\\s+)?(?:(?:den|der|the|le|la|el)\\s+)?(?:${names})(\\s*[:=：]\\s*|\\s*(?:改为|改成|设为)\\s*|\\s+(?:ändern\\s+|geändert\\s+)?(?:auf|zu|to|à|a|en|is|ist)\\s+|\\s+)(.+?)\\s*$`, 'iu'))
      ?? (type === 'setTitle' ? text.match(/^\s*rename\s+(?:it|this|the (?:piece|song|score))( )to\s+(.+?)\s*$/iu) ?? text.match(/^\s*(?:nenn|nenne|call|name)\s+(?:(?:das|the|this|dieses)\s+)?(?:stück|lied|piece|song|score|es|it)( )(.+?)\s*$/iu) : null);
    if (!match) continue;
    const quoted = match[2]!.match(/^[„“"'«‚《](.+)[“”"'»‘》]$/u)?.[1];
    // "Komponist: N. N. eintragen": the verb at the end is no part of the name.
    const value = quoted ?? match[2]!.replace(/\s+(?:eintragen|einsetzen|einfügen|hinschreiben|schreiben|setzen)\s*[.!]?$/u, '').replace(/[.!]$/u, (sign) => (type === 'setComposer' ? sign : ''));
    // "Titel größer" speaks about the title; a name begins with a capital letter or stands after a colon.
    if (!quoted && !/[:=：]/.test(match[1]!) && !/^[\p{Lu}\d\p{Script=Han}]/u.test(value)) return null;
    if (value.length > 100) return null;
    const command = (type === 'setTitle' ? { type, title: value } : type === 'setSubtitle' ? { type, subtitle: value } : { type, composer: value }) as ScoreCommand;
    return { commands: [command], says: say(`${label.de} „${value}“`, `${label.en} “${value}”`, `${label.fr} « ${value} »`, `${label.es} «${value}»`, `${label.zh}“${value}”`) };
  }
  return null;
};

/** What a request says besides the bars and the player: `words` is the rest, or null when it names bars that are not there. */
function readPlace(request: string, document: ScoreDocumentModel) {
  const { hand, text: handless } = inHands(request);
  const { from, to, text: without } = readBars(handless.replace(EVERYONE, ' '));
  const last = barsOf(document).at(-1)?.measureNumber ?? 1;
  const all = rest(without);
  let part: PartNode | null = null;
  const words = all.filter((word) => {
    if (part || document.score.parts.length < 2 || word.length < 4 || DYNAMICS[word]) return true;
    part = namedPart([word], document);
    return !part;
  });
  return { from, to: to === Number.POSITIVE_INFINITY ? last : to, last, words, part: part as PartNode | null, hand };
}

const START = ['anfang', 'beginn', 'beginning', 'start', 'debut', 'principio', 'comienzo'];
const readDynamic: Reader = (text, document) => {
  const { from, to, last, words, part, hand } = readPlace(text, document);
  const start = from ?? (words.some((word) => START.includes(word)) ? barsOf(document)[0]?.measureNumber ?? null : null);
  const named = withoutAdding(words).filter((word) => !START.includes(word));
  const mark = named.length === 1 ? DYNAMICS[named[0]!] : named.join(' ') === 'mezzo forte' ? 'mf' : named.join(' ') === 'mezzo piano' ? 'mp' : undefined;
  if (!mark || start == null || start > last || (to != null && to > last)) return null;
  const staves = stavesFor(document, part, hand).filter(({ entry, staff }) => hand != null || staff === entry.staves[0]);
  if (staves.length === 0) return null;
  const commands = staves.map(({ entry, staff }) => ({
    type: 'addDynamic', dynamic: mark, corePartId: entry.id, measureNumber: start, staffIndex: staff.staffIndex, voiceId: 1, timestampNum: 0, timestampDen: 4,
  } as ScoreCommand));
  return { commands, says: withPlace(mark, say(`ab Takt ${start}`, `from bar ${start}`, `à partir de la mesure ${start}`, `desde el compás ${start}`, `从第 ${start} 小节起`), part) };
};

const readHairpin: Reader = (text, document) => {
  const { from, to, last, words, part, hand } = readPlace(text.replace(/\bgabel auf(?![\p{L}])/iu, 'crescendo').replace(/\bgabel zu(?![\p{L}])/iu, 'diminuendo'), document);
  const own = withoutAdding(words);
  if (own.length !== 1 || from == null || to == null || to > last) return null;
  const kind = CRESCENDO.includes(own[0]!) ? 'crescendo' : DIMINUENDO.includes(own[0]!) ? 'diminuendo' : null;
  if (!kind) return null;
  let time = { beats: 4, beatType: 4 };
  for (const measure of barsOf(document)) { if (measure.measureNumber > to) break; const change = measure.attributes.find((entry) => entry.time)?.time; if (change) time = change; }
  const commands = stavesFor(document, part, hand).filter(({ entry, staff }) => hand != null || staff === entry.staves[0]).flatMap(({ entry, staff }): ScoreCommand[] => {
    const end = staff.measures.find((measure) => measure.measureNumber === to)?.voices[0]?.events.at(-1);
    if (!end) return [];
    // Up to the last note of the last bar; a single long note counts up to its end.
    const alone = end.timestampNum === 0;
    return [{
      type: 'addWedge', kind, corePartId: entry.id, staffIndex: staff.staffIndex, startMeasureNumber: from, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: to,
      stopTimestampNum: alone ? time.beats : end.timestampNum, stopTimestampDen: alone ? time.beatType : end.timestampDen, placement: 'below',
    }];
  });
  return commands.length > 0 ? { commands, says: withPlace(kind === 'crescendo' ? say('Crescendo', 'Crescendo', 'Crescendo', 'Crescendo', '渐强') : say('Diminuendo', 'Diminuendo', 'Diminuendo', 'Diminuendo', '渐弱'), places(from, to), part) } : null;
};

/** Words over the staff that players know. Those about the tempo are for everybody, the others for one player. */
const TERMS: Array<[pattern: RegExp, text: string, everybody: boolean, opening?: boolean]> = [
  ...['Largo', 'Adagio', 'Andante', 'Andantino', 'Moderato', 'Allegretto', 'Allegro', 'Vivace', 'Presto'].map((word): [RegExp, string, boolean, boolean] => [new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, 'iu'), word, true, true]),
  [/(?<![\p{L}])(?:ritardando|rit\.?|rallentando|rall\.?)(?![\p{L}])/iu, 'rit.', true], [/(?<![\p{L}])(?:accelerando|accel\.?)(?![\p{L}])/iu, 'accel.', true],
  [/(?<![\p{L}])a tempo(?![\p{L}])/iu, 'a tempo', true], [/(?<![\p{L}])rubato(?![\p{L}])/iu, 'rubato', true],
  [/(?<![\p{L}])(?:pizzicato|pizz\.?)(?![\p{L}])/iu, 'pizz.', false], [/(?<![\p{L}])arco(?![\p{L}])/iu, 'arco', false],
  [/(?<![\p{L}])con sordino(?![\p{L}])/iu, 'con sordino', false], [/(?<![\p{L}])senza sordino(?![\p{L}])/iu, 'senza sordino', false],
  [/(?<![\p{L}])dolce(?![\p{L}])/iu, 'dolce', false], [/(?<![\p{L}])cantabile(?![\p{L}])/iu, 'cantabile', false],
  [/(?<![\p{L}])(?:espressivo|espr\.?)(?![\p{L}])/iu, 'espr.', false], [/(?<![\p{L}])leggiero(?![\p{L}])/iu, 'leggiero', false],
];
const readTerm: Reader = (text, document) => {
  const term = TERMS.find(([pattern]) => pattern.test(text));
  if (!term) return null;
  const { from: bar, to, last, words, part, hand } = readPlace(text.replace(term[0], ' '), document);
  const from = bar ?? (words.some((word) => START.includes(word)) || (term[3] && /drüber|darüber|oben|above|over|write|schreib/iu.test(text)) ? barsOf(document)[0]!.measureNumber : null);
  if (from == null || from > last || (to ?? 0) > last || hand != null || withoutAdding(words).some((word) => !START.includes(word) && word !== 'ganz')) return null;
  const players = part ? [part] : term[2] ? document.score.parts.slice(0, 1) : document.score.parts;
  return {
    commands: players.map((entry) => ({ type: 'addWords', text: term[1], measureNumber: from, placement: 'above', corePartId: entry.id, staffIndex: entry.staves[0]!.staffIndex, timestampNum: 0, timestampDen: 4 } as ScoreCommand)),
    says: withPlace(term[1], say(`ab Takt ${from}`, `from bar ${from}`, `à partir de la mesure ${from}`, `desde el compás ${from}`, `从第 ${from} 小节起`), part),
  };
};

const readMark: Reader = (text, document) => {
  const { from, to, last, words, part, hand } = readPlace(text, document);
  const off = words.some((word) => DELETE.includes(word));
  const own = withoutAdding(words).filter((word) => !DELETE.includes(word) && !['noten', 'notes', 'tone', 'alle', 'all', 'notas'].includes(word));
  const mark = own.length === 1 ? MARKS.find(([, names]) => isOneOf(own[0]!, names)) : undefined;
  // Without bars only a hand says where; taking marks away from the whole score is read elsewhere.
  if (!mark || (from == null && (hand == null || !off)) || (to != null && to > last) || (off && hand == null)) return null;
  const [first, end] = [from ?? -Infinity, to ?? Infinity];
  const commands: ScoreCommand[] = [];
  for (const { entry, staff } of stavesFor(document, part, hand)) for (const measure of staff.measures) {
    if (measure.measureNumber < first || measure.measureNumber > end) continue;
    for (const voice of measure.voices) for (const event of voice.events) {
      if (isNote(event) && !event.isChord && Boolean(event.articulations?.includes(mark[0] as never)) === off) commands.push({ type: 'toggleArticulation', articulation: mark[0], ...locate(entry, staff, voice.voiceId, event) } as ScoreCommand);
    }
  }
  if (commands.length === 0) return null;
  const where = from == null || to == null ? (hand === 2 ? say('in der linken Hand', 'in the left hand', 'à la main gauche', 'en la mano izquierda', '左手') : say('in der rechten Hand', 'in the right hand', 'à la main droite', 'en la mano derecha', '右手')) : places(from, to);
  const name = off ? say(`${mark[2].de} entfernt`, `Removed ${mark[2].en.toLowerCase()}`, `${mark[2].fr} supprimé`, `${mark[2].es} eliminado`, `已删除${mark[2].zh}`) : mark[2];
  return { commands, says: withPlace(name, where, part) };
};

const SLASHES = ['slash', 'slashes', 'slashs', 'slashnote', 'slashnoten', 'rhythmusslashes', 'schragstrich', 'schragstriche', 'schragstrichen'];
const SOUND = ['ton', 'klang', 'sound', 'wiedergabe', 'playback', 'audio', 'son', 'sonido'];
const MUTE = ['lautlos', 'lautlose', 'lautlosen', 'stumm', 'stumme', 'stummen', 'stummschalten', 'tonlos', 'tonlose', 'tonlosen', 'mute', 'muted', 'silent', 'silence', 'inaudible', 'muet', 'muets', 'muette', 'muettes', 'silencieux', 'silencieuses', 'mudo', 'mudos', 'muda', 'mudas', 'silencia', 'silenciar'];
const SOUND_OFF = ['deaktivier', 'deaktiviere', 'deaktivieren', 'aus', 'ausschalten', 'abschalten', 'abstellen', 'abdrehen', 'ohne', 'kein', 'keinen', 'disable', 'off', 'without', 'no', 'sans', 'sin', 'desactive', 'desactiver', 'desactiva', 'desactivar', 'coupe', 'couper'];
const UNMUTE = ['horbar', 'horbare', 'horbaren', 'audible', 'audibles', 'unmute', 'unmuted'];
const SOUND_ON = ['aktivier', 'aktiviere', 'aktivieren', 'einschalten', 'anschalten', 'enable', 'active', 'activer', 'activa', 'activar'];
/** Words beside them that change nothing: "sind", "sidn" typed fast. */
const SOUND_SMALL = ['sind', 'sidn', 'sein', 'ist', 'schalt', 'schalte', 'schalten', 'stell', 'stelle', 'turn', 'switch', 'are', 'is', 'be', 'sont', 'soient', 'son', 'alle', 'all', 'wieder', 'again', 'jetzt', 'now', 'noten', 'notes'];
/** "Die Slashes ab Takt 3 sind lautlos": they stay written and playback leaves them out. */
const readSlashSound: Reader = (text, document) => {
  const { from, to, last, words, part, hand } = readPlace(text.replace(/(?<![\p{L}])(?:nicht\s+(?:(?:ab|mit)?spielen|(?:ab|mit)?gespielt|(?:er)?klingen|hörbar)|(?:don['’]?t|do\s+not)\s+(?:play|sound))(?![\p{L}])/iu, ' lautlos '), document);
  const has = (list: string[]) => words.some((word) => list.includes(word));
  const sound = has(SOUND);
  const off = has(MUTE) || (sound && has([...SOUND_OFF, ...DELETE]));
  const on = has(UNMUTE) || (sound && has(SOUND_ON));
  if (!words.some((word) => isOneOf(word, SLASHES)) || off === on || (from ?? 0) > last || (to ?? 0) > last) return null;
  const known = [...SOUND, ...SOUND_SMALL, ...(off ? [...MUTE, ...(sound ? [...SOUND_OFF, ...DELETE] : [])] : [...UNMUTE, ...SOUND_ON])];
  if (!words.every((word) => known.includes(word) || isOneOf(word, SLASHES))) return null;
  const staves = stavesFor(document, part, hand);
  const slashes = staves.flatMap(({ staff }) => staff.measures.filter((measure) => from == null || (measure.measureNumber >= from && measure.measureNumber <= to!))
    .flatMap((measure) => measure.voices.flatMap((voice) => voice.events.filter((event) => event.notehead === 'slash' && (isNote(event) || event.unpitched)))));
  const everywhere = say('in der Partitur', 'in the score', 'dans la partition', 'en la partitura', '乐谱中');
  const where = from == null || to == null ? everywhere : places(from, to);
  if (slashes.length === 0) return { commands: [], says: withPlace(say('Keine Slashes', 'No slashes', 'Pas de barres rythmiques', 'No hay barras rítmicas', '没有斜线'), where, part) };
  if (slashes.every((event) => Boolean(event.silent) === off)) {
    return { commands: [], says: withPlace(off ? say('Schon stumm: Slashes', 'Already silent: slashes', 'Déjà muettes : barres rythmiques', 'Ya en silencio: barras rítmicas', '斜线已静音') : say('Schon hörbar: Slashes', 'Already audible: slashes', 'Déjà audibles : barres rythmiques', 'Ya audibles: barras rítmicas', '斜线已有声音'), where, part) };
  }
  const span = from == null || to == null ? {} : { startMeasureNumber: from, endMeasureNumber: to };
  const targets = part || hand != null ? staves.map(({ entry, staff }) => ({ corePartId: entry.id, staffIndex: staff.staffIndex })) : [{}];
  return {
    commands: targets.map((target): ScoreCommand => ({ type: 'setNotesSilent', silent: off, notehead: 'slash', ...span, ...target })),
    says: withPlace(off ? say('Slashes stumm geschaltet', 'Muted the slashes', 'Barres rythmiques rendues muettes', 'Barras rítmicas silenciadas', '斜线已静音') : say('Slashes wieder hörbar', 'The slashes sound again', 'Barres rythmiques de nouveau audibles', 'Barras rítmicas audibles de nuevo', '斜线恢复声音'), where, part),
  };
};

const LAST = ['letzte', 'letzten', 'letzter', 'schlusston', 'schlussnote', 'schlussakkord', 'schluss', 'last', 'final', 'derniere', 'dernier', 'ultima', 'ultimo'];
const readFermata: Reader = (text, document) => {
  const { from, to, last, words, part, hand } = readPlace(text.replace(/point d['’]orgue/iu, 'fermata'), document);
  const isFermata = (word: string) => isOneOf(word, ['fermata', 'fermate']) || word === 'corona' || word === 'calderon';
  const ends = (word: string) => LAST.includes(word) || ['ende', 'end', 'fin'].includes(word);
  const own = withoutAdding(words);
  if (own.filter(isFermata).length !== 1 || !own.every((word) => isFermata(word) || ends(word) || ['note', 'ton', 'akkord', 'chord', 'nota', 'accord'].includes(word)) || from !== to || (from ?? 0) > last) return null;
  const atEnd = own.some(ends);
  if (from == null && !atEnd) return null;
  const commands: ScoreCommand[] = [];
  for (const { entry, staff } of stavesFor(document, part, hand)) {
    const notes = staff.measures.filter((measure) => from == null || measure.measureNumber === from).flatMap((measure) => measure.voices.flatMap((voice) => voice.events.filter((event) => isNote(event) && !event.isChord).map((event) => ({ voiceId: voice.voiceId, event }))));
    if (notes.length === 0) continue;
    // "In bar 3" names one place only when the bar has one note.
    if (from != null && !atEnd && notes.length > 1) return null;
    const lastBar = Math.max(...notes.map(({ event }) => event.measureNumber));
    const final = notes.filter(({ event }) => event.measureNumber === lastBar).sort((left, right) => left.event.timestampNum / left.event.timestampDen - right.event.timestampNum / right.event.timestampDen).at(-1)!;
    if (!document.fermataEventIds.has(final.event.id)) commands.push({ type: 'addFermata', ...locate(entry, staff, final.voiceId, final.event) } as ScoreCommand);
  }
  if (commands.length === 0) return null;
  return { commands, says: from == null ? say('Fermate auf dem letzten Ton', 'Fermata on the last note', 'Point d’orgue sur la dernière note', 'Calderón en la última nota', '最后一个音加延长记号') : withPlace(say('Fermate', 'Fermata', 'Point d’orgue', 'Calderón', '延长记号'), places(from, from), part) };
};

const readRehearsalMark: Reader = (text, document) => {
  const match = text.match(/^\s*(?:(?:setz|setze|add|put|set|ajoute|mets|pon|añade)\s+)?(?:(?:das|ein|den|die|the|a|le|la|une|una|el)\s+)?(?:studierzeichen|probezeichen|probenzeichen|proben?buchstaben?|buchstaben?|rehearsal marks?|rehearsal letters?|repères?|lettres?|letras?)\s+(.+)$/iu);
  if (!match) return null;
  const marks: Array<{ mark: string; bar: number }> = [];
  // "A in bar 1 and B in bar 5"
  for (const piece of match[1]!.split(/\s*,\s*|\s+(?:und|and|et|y)\s+/iu)) {
    const one = piece.match(/^([A-Z]{1,2}|\d{1,3})\s+(.+)$/iu);
    const place = one && readPlace(one[2]!, document);
    if (!one || !place || place.from == null || place.from !== place.to || place.from > place.last || place.words.length > 0 || place.part || place.hand) return null;
    marks.push({ mark: one[1]!.toUpperCase(), bar: place.from });
  }
  const list = (word: string) => marks.map((entry) => `${entry.mark} (${word} ${entry.bar})`).join(', ');
  return {
    commands: marks.map((entry): ScoreCommand => ({ type: 'addRehearsalMark', measureNumber: entry.bar, text: entry.mark })),
    says: say(`Studierzeichen ${list('Takt')}`, `Rehearsal ${marks.length > 1 ? 'marks' : 'mark'} ${list('bar')}`, `${marks.length > 1 ? 'Repères' : 'Repère'} ${list('mesure')}`, `${marks.length > 1 ? 'Letras' : 'Letra'} de ensayo ${list('compás')}`, `排练记号 ${marks.map((entry) => `${entry.mark}（第 ${entry.bar} 小节）`).join('，')}`),
  };
};

const readRepeat: Reader = (text, document) => {
  const place = readPlace(text, document);
  const { last, part, hand } = place;
  const WHOLE = ['ganze', 'ganzes', 'stuck', 'lied', 'alles', 'whole', 'piece', 'song', 'everything', 'tout', 'morceau', 'toda', 'todo', 'pieza'];
  const whole = place.from == null && place.words.some((word) => ['ganze', 'ganzes', 'alles', 'whole', 'everything', 'tout', 'toda', 'todo'].includes(word));
  const words = withoutAdding(place.words).filter((word) => !['einklammern', 'klammern', 'lassen'].includes(word) && !(whole && (WHOLE.includes(word) || word === 'lassen')));
  const [from, to] = whole ? [barsOf(document)[0]!.measureNumber, last] : [place.from, place.to];
  if (from == null || to == null || to > last || part || hand || words.length === 0 || !words.every((word) => REPEAT.includes(word) || word === 'zeichen' || word === 'signs' || word === 'sign') || !words.some((word) => REPEAT.includes(word))) return null;
  const where = places(from, to);
  return {
    commands: [{ type: 'addStartRepeat', measureNumber: from }, { type: 'addEndRepeat', measureNumber: to }],
    says: withPlace(say('Wiederholung', 'Repeat', 'Reprise', 'Repetición', '反复'), where, null),
  };
};

const readBarsInOut: Reader = (text, document) => {
  const last = barsOf(document).at(-1)?.measureNumber ?? 1;
  // "Two bars at the end", "a bar after bar 2"
  const more = text.match(/(?<![\p{L}\d])(\d{1,2}|\p{L}+)\s+(?:leere[nrs]?\s+|weitere[nrs]?\s+|empty\s+|more\s+)?(?:takte?|bars?|measures?|mesures?|comp[aá]s(?:es)?)(?![\p{L}])(?!\s*\d)/iu);
  const count = more ? (/^\d+$/.test(more[1]!) ? Number(more[1]) : COUNT[fold(more[1]!)]) : undefined;
  if (more && count && count <= 64) {
    const left = text.replace(more[0], ' ');
    const place = left.match(/(?<![\p{L}])(nach|hinter|after|après|después de|despues de|vor|before|avant|antes de)(?![\p{L}])/iu);
    const { from, to, words } = readPlace(place ? left.replace(place[0], ' ') : left, document);
    const atEnd = words.some((word) => ['ende', 'schluss', 'hinten', 'end', 'fin', 'final'].includes(word));
    const others = words.filter((word) => !ADD.includes(word) && !['dazu', 'hinzu', 'ein', 'noch', 'hinten', 'dran', 'ende', 'schluss', 'end', 'fin', 'final', 'leere', 'empty'].includes(word));
    const asked = words.some((word) => ADD.includes(word)) || /(?<![\p{L}])(?:dazu|hinzu|dran|an|ein)\s*[.!]?\s*$/iu.test(left);
    if (!asked || others.length > 0) return null;
    if (atEnd && from == null && !place) {
      return {
        moves: true, commands: Array.from({ length: count }, (_, index): ScoreCommand => ({ type: 'insertMeasureAfter', measureNumber: last + index })),
        says: say(`${count} ${count === 1 ? 'Takt' : 'Takte'} am Ende angefügt`, `Added ${count} ${count === 1 ? 'bar' : 'bars'} at the end`, `${count} ${count === 1 ? 'mesure ajoutée' : 'mesures ajoutées'} à la fin`, `${count} ${count === 1 ? 'compás añadido' : 'compases añadidos'} al final`, `已在末尾添加 ${count} 小节`),
      };
    }
    if (!place || from == null || from !== to || from > last || atEnd) return null;
    const before = /^(?:vor|before|avant|antes)/i.test(place[1]!);
    return {
      moves: true, commands: Array.from({ length: count }, (): ScoreCommand => (before ? { type: 'insertMeasureBefore', measureNumber: from } : { type: 'insertMeasureAfter', measureNumber: from })),
      says: say(`${count} ${count === 1 ? 'Takt' : 'Takte'} ${before ? 'vor' : 'nach'} Takt ${from} eingefügt`, `Inserted ${count} ${count === 1 ? 'bar' : 'bars'} ${before ? 'before' : 'after'} bar ${from}`, `${count} ${count === 1 ? 'mesure insérée' : 'mesures insérées'} ${before ? 'avant' : 'après'} la mesure ${from}`, `${count} ${count === 1 ? 'compás insertado' : 'compases insertados'} ${before ? 'antes' : 'después'} del compás ${from}`, `已在第 ${from} 小节${before ? '前' : '后'}插入 ${count} 小节`),
    };
  }
  const { from, to, words, part, hand } = readPlace(text, document);
  if (from == null || to == null || to > last || words.length === 0) return null;
  const where = places(from, to);
  if (!part && !hand && words.every((word) => DELETE.includes(word)) && to - from + 1 < barsOf(document).length) {
    return {
      moves: true, commands: Array.from({ length: to - from + 1 }, (_, index): ScoreCommand => ({ type: 'deleteMeasure', measureNumber: to - index })),
      says: say(from === to ? `Takt ${from} gelöscht` : `Takt ${from} bis ${to} gelöscht`, from === to ? `Deleted bar ${from}` : `Deleted bars ${from} to ${to}`, from === to ? `Mesure ${from} supprimée` : `Mesures ${from} à ${to} supprimées`, from === to ? `Compás ${from} eliminado` : `Compases ${from} a ${to} eliminados`, `已删除第 ${from}${from === to ? '' : ` 至 ${to}`} 小节`),
    };
  }
  if (words.length === 1 && EMPTY.includes(words[0]!)) {
    const commands = stavesFor(document, part, hand).flatMap(({ entry, staff }) => (staff.measures.filter((measure) => measure.measureNumber >= from && measure.measureNumber <= to)
      .flatMap((measure) => measure.voices.filter((voice) => voice.events.some(isNote)).map((voice): ScoreCommand => ({ type: 'clearMeasureVoice', corePartId: entry.id, measureNumber: measure.measureNumber, staffIndex: staff.staffIndex, voiceId: voice.voiceId })))));
    return commands.length > 0 ? { commands, says: withPlace(say('Noten gelöscht', 'Cleared the notes', 'Notes effacées', 'Notas borradas', '已清除音符'), where, part) } : null;
  }
  return null;
};

const readOctave: Reader = (text, document) => {
  const place = readPlace(text.replace(/(?<!\d)8\s*v[ab](?![\p{L}])/iu, ' octave '), document);
  const { last, words, part, hand } = place;
  // A player or a hand alone means all of its bars.
  const [from, to] = place.from == null && (part || hand) ? [barsOf(document)[0]!.measureNumber, last] : [place.from, place.to];
  if (from == null || to == null || to > last) return null;
  const up = words.some((word) => ['hoher', 'rauf', 'hinauf', 'hoch', 'higher', 'up', 'arriba', 'haut', 'sube', 'raise', 'monte'].includes(word));
  const down = words.some((word) => ['tiefer', 'runter', 'hinunter', 'lower', 'down', 'abajo', 'bas', 'baja', 'descends'].includes(word));
  const count = words.some((word) => ['zwei', 'two', 'deux', 'dos', '2'].includes(word)) ? 2 : 1;
  const known = ['takes', 'geht', 'gehen', 'only', 'nur', 'hinauf', 'hinunter', 'sube', 'raise', 'monte', 'baja', 'descends', 'oktav', 'spielt', 'hoher', 'rauf', 'hoch', 'higher', 'up', 'arriba', 'haut', 'tiefer', 'runter', 'lower', 'down', 'abajo', 'bas', 'zwei', 'two', 'deux', 'dos', '2', 'one', '1', 'eine', 'oktave', 'oktaven', 'octave', 'octaves', 'octava', 'octavas', 'plus', 'mas', 'transponiere', 'transponier', 'transponieren', 'transpose', 'move', 'verschieb', 'verschiebe', 'bring', 'bringe', 'spielen'];
  if (up === down || !words.some((word) => /^o[ck]ta/.test(word)) || !words.every((word) => known.includes(word))) return null;
  const semitones = (up ? 12 : -12) * count;
  const commands = stavesFor(document, part, hand).flatMap(({ entry, staff }) => {
    const inside = staff.measures.filter((measure) => measure.measureNumber >= from && measure.measureNumber <= to);
    const voices = new Set(inside.flatMap((measure) => measure.voices.filter((voice) => voice.events.some(isNote)).map((voice) => voice.voiceId)));
    return [...voices].map((voiceId): ScoreCommand => {
      const at = { corePartId: entry.id, staffIndex: staff.staffIndex, voiceId, timestampDen: 4 };
      return { type: 'transposeRangeChromatic', semitones, range: { start: { ...at, measureNumber: from, timestampNum: 0 }, end: { ...at, measureNumber: to, timestampNum: 999 } } };
    });
  });
  const what = up
    ? say(count === 1 ? 'Eine Oktave höher' : 'Zwei Oktaven höher', count === 1 ? 'One octave higher' : 'Two octaves higher', count === 1 ? 'Une octave plus haut' : 'Deux octaves plus haut', count === 1 ? 'Una octava más arriba' : 'Dos octavas más arriba', `高 ${count} 个八度`)
    : say(count === 1 ? 'Eine Oktave tiefer' : 'Zwei Oktaven tiefer', count === 1 ? 'One octave lower' : 'Two octaves lower', count === 1 ? 'Une octave plus bas' : 'Deux octaves plus bas', count === 1 ? 'Una octava más abajo' : 'Dos octavas más abajo', `低 ${count} 个八度`);
  return commands.length > 0 ? { commands, says: withPlace(what, places(from, to), part) } : null;
};

const READERS: Reader[] = [readTempo, readText, readRehearsalMark, readRepeat, readBarsInOut, readOctave, readFermata, readDynamic, readHairpin, readMark, readTerm, readSlashSound];
const readOrder = (text: string, document: ScoreDocumentModel) => {
  for (const reader of READERS) { const order = reader(text, document); if (order) return order; }
  return null;
};

/** A bar or a player the score does not have: said at once, before a provider invents something for it. */
function readMiss(text: string, document: ScoreDocumentModel): Record<RequestLanguage, string> | null {
  const { from, to, last } = readPlace(text, document);
  const longer = (bars: number) => ({ ...document, score: { ...document.score, parts: document.score.parts.map((part) => ({ ...part, staves: part.staves.map((staff) => ({ ...staff, measures: [...staff.measures, ...Array.from({ length: Math.max(0, bars - last) }, (_, index) => ({ ...staff.measures.at(-1)!, measureNumber: last + 1 + index }))] })) })) } });
  const highest = Math.max(from ?? 0, to ?? 0);
  if (highest > last && highest <= 2000 && readOrder(text, longer(highest))) {
    return say(`Takt ${highest} gibt es nicht, die Partitur hat ${last} Takte.`, `There is no bar ${highest}; the score has ${last} bars.`, `Il n’y a pas de mesure ${highest} : la partition a ${last} mesures.`, `No hay compás ${highest}; la partitura tiene ${last} compases.`, `没有第 ${highest} 小节，乐谱共有 ${last} 小节。`);
  }
  const player = text.split(/[^\p{L}]+/u).find((word) => word.length > 3 && !DYNAMICS[fold(word)] && isPlayerName(word) && !namedPart([fold(word)], document));
  if (!player || !readOrder(text.replace(player, ' '), document)) return null;
  const names = document.score.parts.map((part) => part.name).filter(Boolean).join(', ');
  return say(`„${player}“ kommt in dieser Partitur nicht vor. Es spielen: ${names}.`, `This score has no part named “${player}”. Its parts: ${names}.`, `Cette partition n’a pas de partie « ${player} ». Parties : ${names}.`, `Esta partitura no tiene ninguna parte «${player}». Partes: ${names}.`, `乐谱中没有“${player}”声部。现有声部：${names}。`);
}

/** The terms of a Chinese order in the words the readers know. */
const inKnownWords = (request: string) => {
  const text = request.replace(/(?<![\p{L}])(?:gabel|hairpin)\s+(?:zum\s+leiser\s*werden|down|closing)(?![\p{L}])/giu, 'diminuendo').replace(/(?<![\p{L}])(?:gabel|hairpin)\s+(?:zum\s+lauter\s*werden|opening\s+up|opening|up)(?![\p{L}])/giu, 'crescendo')
    .replace(/(?<![\p{L}])((?:de)?cresc(?:endo)?|dim(?:inuendo)?)[\s.-]*(?:gabel|hairpin)(?![\p{L}])/giu, '$1')
    .replace(/(?<![\p{L}])8\s*v[eab](?![\p{L}])/giu, 'octave');
  return /\p{Script=Han}/u.test(text) && !/标题|作曲|速度/u.test(text) ? barsInWords(text).replace(/顿音/gu, ' staccato ').replace(/拨奏/gu, ' pizz ').replace(/大提琴/gu, ' cello ').replace(/小提琴/gu, ' violin ').replace(/中提琴/gu, ' viola ').replace(/长笛/gu, ' flute ').replace(/从|开始/gu, ' ').replace(/删除|删掉|去掉/gu, ' delete ').replace(/渐强/gu, ' crescendo ').replace(/渐弱/gu, ' diminuendo ').replace(/断奏/gu, ' staccato ').replace(/重音/gu, ' accent ').replace(/连线|圆滑线/gu, ' slur ').replace(/反复/gu, ' repeat ').replace(/选中的?/gu, ' selected ')
    .replace(/音符|记号|符号|加上|添加|请|给|把|将|在|的|加|音/gu, ' ') : text;
};

const SEPARATOR = /(\s*[,;]\s*(?:und\s+|and\s+|dann\s+|then\s+)?|\s+(?:und|and|et|y|dann|then)\s+(?:dann\s+|then\s+)?|，|；|。(?=.))/iu;

export function readLocalPlainOrders(message: string, document: ScoreDocumentModel | null, appLocale?: SupportedAppLocale): ParsedIntentJson | null {
  if (!document || barsOf(document).length === 0 || message.length > 200 || message.includes('\n')) return null;
  if (/[?？]/.test(message) && !POLITE_QUESTION.test(message)) return null;
  const text = inKnownWords(message.replace(/[?？]/g, ' ').replace(POLITE, ' ').replace(/(?<!(?<![\p{L}])\p{Lu})\s*[.!。]+\s*$/u, '')).trim();
  if (!text) return null;
  const language = languageOf(message, appLocale);

  // The parts between "," and "and" are orders of their own, or belong together ("bars 7 and 8").
  const pieces = text.split(SEPARATOR);
  const read = (start: number): Array<Order | ParsedIntentJson> | null => {
    if (start >= pieces.length) return [];
    for (let end = start; end < pieces.length; end += 2) {
      const clause = pieces.slice(start, end + 1).join('');
      const order = readOrder(clause, document) ?? (pieces.length > 1
        ? readLocalRemoveIntent(clause, document, appLocale) ?? readLocalChordIntent(clause, document) ?? readLocalTransposeIntent(clause, document, appLocale) : null);
      const after = order && read(end + 2);
      if (order && after) return [order, ...after];
    }
    return null;
  };
  const orders = pieces.length <= 13 ? read(0) : null;
  if (!orders) {
    const miss = pieces.length <= 3 ? readMiss(text, document) : null;
    return miss ? { commands: [], explanation: miss[language], confidence: 'high', ambiguities: [], plan: [] } : null;
  }
  // Orders of the other readers alone are theirs to answer.
  if (orders.length === 1 && !('says' in orders[0]!)) return null;
  if (orders.length > 1 && orders.some((order) => 'says' in order && order.moves)) return null;
  const sentence = (order: Order | ParsedIntentJson) => ('says' in order ? order.says[language] : String(order.explanation ?? '').replace(/[.。]$/u, ''));
  return {
    commands: orders.flatMap((order) => order.commands ?? []) as ParsedIntentJson['commands'],
    explanation: `${orders.map(sentence).filter(Boolean).join(language === 'zh' ? '；' : '; ')}${language === 'zh' ? '。' : '.'}`,
    confidence: 'high', ambiguities: [], plan: [],
  };
}
