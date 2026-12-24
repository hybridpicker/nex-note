import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * "Delete all chords" needs no AI provider (FB19), as "Transpose to B flat" needs none (FB6). Every
 * word of the order has to be understood: "delete all chords except the last" is left to the assistant.
 */

type Language = 'en' | 'de' | 'fr' | 'es' | 'zh';
type Target = 'harmony' | 'dynamics' | 'wedge' | 'words' | 'lyrics';

const VERBS: Record<Exclude<Language, 'zh'>, string[]> = {
  en: ['delete', 'remove', 'erase', 'clear', 'drop', 'strip'],
  de: ['losche', 'loschen', 'losch', 'loesche', 'loeschen', 'entferne', 'entfernen', 'entfern', 'streiche', 'streichen', 'nimm', 'mach', 'tu'],
  fr: ['supprime', 'supprimer', 'supprimez', 'enleve', 'enlever', 'enlevez', 'efface', 'effacer', 'effacez', 'retire', 'retirer', 'retirez'],
  es: ['elimina', 'eliminar', 'borra', 'borrar', 'quita', 'quitar', 'suprime', 'suprimir'],
};
/** "Nimm … weg", "mach … raus": the verb means removing only with one of these. */
const NEEDS_PARTICLE = new Set(['nimm', 'mach', 'tu']);
const PARTICLES = new Set(['weg', 'raus', 'heraus']);

const TARGETS: Record<Target, string[]> = {
  harmony: [
    'chord', 'chords', 'chordsymbol', 'chordsymbols', 'akkord', 'akkorde', 'akkorden', 'akkordsymbol', 'akkordsymbole', 'akkordsymbolen',
    'akkordbezeichnung', 'akkordbezeichnungen', 'akkordzeichen', 'accord', 'accords', 'chiffrage', 'chiffrages', 'acorde', 'acordes', 'cifrado', 'cifrados',
  ],
  dynamics: [
    'dynamic', 'dynamics', 'dynamik', 'dynamikzeichen', 'dynamikangaben', 'dynamikangabe', 'lautstarkezeichen', 'lautstarkeangaben',
    'nuance', 'nuances', 'dinamica', 'dinamicas', 'matiz', 'matices',
  ],
  wedge: ['hairpin', 'hairpins', 'crescendogabel', 'crescendogabeln', 'gabel', 'gabeln', 'soufflet', 'soufflets', 'regulador', 'reguladores'],
  words: ['spielanweisung', 'spielanweisungen', 'ausdrucksangaben', 'ausdruckstext', 'ausdruckstexte'],
  lyrics: ['lyric', 'lyrics', 'liedtext', 'liedtexte', 'gesangstext', 'songtext', 'paroles', 'letra', 'letras'],
};
const FILLER = new Set((
  'the a all any every of in out from on with please can could would you me my this that it score piece song sheet music mark marks marking markings symbol symbols sign signs now again just '
  + 'alle aller alles allen die der das den dem des aus von vom im in bitte kannst konntest du mir mal jetzt wieder ganze ganzen gesamte gesamten partitur stuck stuckes lied noten notenblatt zeichen symbole wieder und sind '
  + 'tous toutes tout toute les le la l du de des d dans partition morceau s il te vous plait '
  + 'todos todas todo toda los las el la lo del de en partitura pieza por favor simbolos simbolo signos'
).split(' '));

const BAR = '(?:bars?|measures?|mm?\\.?|takte?n?|t\\.|mesures?|comp[aá]s(?:es)?)';
const RANGE = new RegExp(`(?:\\b(?:in|from|ab|von|aus|im|de|des|dans|en|los|les|la|el)\\s+)*\\b${BAR}\\s*(\\d+)(?:\\s*(?:-|–|—|bis|to|through|until|and|und|à|a|al|y|et)\\s*(?:${BAR}\\s*)?(\\d+))?`, 'iu');
const ONWARD = /\b(?:ab|onwards?|on)\b/iu;

function fold(text: string) {
  return text.toLocaleLowerCase('de-AT').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
}

/** One letter wrong, missing, doubled or swapped, in a word long enough to be recognised. */
function nearly(word: string, wanted: string) {
  if (word === wanted) return true;
  if (wanted.length < 6 || Math.abs(word.length - wanted.length) > 1) return false;
  let at = 0;
  while (at < word.length && word[at] === wanted[at]) at += 1;
  const restIs = (left: number, right: number) => word.slice(at + left) === wanted.slice(at + right);
  return restIs(1, 1) || restIs(1, 0) || restIs(0, 1)
    || (word[at] === wanted[at + 1] && word[at + 1] === wanted[at] && restIs(2, 2));
}
const isOneOf = (word: string, list: readonly string[]) => list.includes(word) || list.some((entry) => nearly(word, entry));

/** True when the message holds a word for deleting, whatever else it says. */
export function asksToRemove(message: string) {
  if (/(?:删除|删掉|去掉|移除|清除|去除)/.test(message)) return true;
  const words = fold(message).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const particle = words.some((word) => PARTICLES.has(word)) || /\b(?:get rid of|take (?:out|away))\b/i.test(message);
  return particle || words.some((word) => !NEEDS_PARTICLE.has(word) && (
    Object.values(VERBS).some((list) => isOneOf(word, list.filter((entry) => !NEEDS_PARTICLE.has(entry)))) || /^(?:geloscht|loscht|entfernt|deleted|removed)$/.test(word)
  ));
}

interface Order { language: Language; targets: Set<Target>; from: number | null; to: number | null; corePartId: string | null }

function readChinese(message: string): Order | null {
  if (!/(?:删除|删掉|去掉|移除|清除|去除)/.test(message)) return null;
  const range = message.match(/第?\s*(\d+)\s*(?:(?:小节)?\s*(?:到|至|-|–)\s*第?\s*(\d+)\s*)?小节/);
  const targets = new Set<Target>();
  if (/和弦/.test(message)) targets.add('harmony');
  if (/力度/.test(message)) targets.add('dynamics');
  if (/歌词/.test(message)) targets.add('lyrics');
  const rest = message.replace(range?.[0] ?? '', '').replace(/删除|删掉|去掉|移除|清除|去除|和弦|力度|歌词|所有|全部|乐谱|请|把|将|都|的|中|里|在|符号|记号|标记|这|份|首|吧|[\s。，！!.,]/g, '');
  if (rest || targets.size === 0) return null;
  const from = range ? Number(range[1]) : null;
  return { language: 'zh', targets, from, to: range ? Number(range[2] ?? range[1]) : null, corePartId: null };
}

function readOrder(message: string, document: ScoreDocumentModel): Order | null {
  if (/[\u4e00-\u9fff]/.test(message)) return readChinese(message);
  const range = message.match(RANGE);
  let from: number | null = null;
  let to: number | null = null;
  let text = message;
  if (range) {
    from = Number(range[1]);
    to = range[2] ? Number(range[2]) : null;
    const around = `${message.slice(Math.max(0, range.index! - 4), range.index! + range[0].length)}${message.slice(range.index! + range[0].length)}`;
    const onward = to == null && ONWARD.test(around);
    text = message.replace(range[0], ' ');
    if (onward) { to = Number.POSITIVE_INFINITY; text = text.replace(ONWARD, ' '); }
    else to ??= from;
    if (to < from) [from, to] = [to, from];
  }
  const words = fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length > 16) return null;

  let language: Language | null = null;
  let particle = false;
  let needsParticle = false;
  const targets = new Set<Target>();
  const unknown: string[] = [];
  for (const word of words) {
    if (PARTICLES.has(word)) { particle = true; continue; }
    const target = (Object.keys(TARGETS) as Target[]).find((key) => isOneOf(word, TARGETS[key]));
    if (target) { targets.add(target); continue; }
    if (FILLER.has(word)) continue;
    const verb: Exclude<Language, 'zh'> | undefined = language ? undefined : (Object.keys(VERBS) as Array<Exclude<Language, 'zh'>>).find((key) => isOneOf(word, VERBS[key]));
    if (verb) { language = verb; needsParticle = NEEDS_PARTICLE.has(word); continue; }
    unknown.push(word);
  }
  // "Die Akkorde weg": the particle alone is an order.
  if (!language && particle) language = 'de';
  if (!language || (needsParticle && !particle) || targets.size === 0) return null;
  let corePartId: string | null = null;
  if (unknown.length > 0) {
    const named = document.score.parts.filter((part) => {
      const name = fold(part.name ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      return unknown.every((word) => name.includes(word));
    });
    if (named.length !== 1) return null;
    corePartId = named[0]!.id;
  }
  return { language, targets, from, to, corePartId };
}

const NAMES: Record<Language, Record<Target, [one: string, many: string]>> = {
  en: { harmony: ['chord symbol', 'chord symbols'], dynamics: ['dynamic', 'dynamics'], wedge: ['hairpin', 'hairpins'], words: ['text', 'texts'], lyrics: ['syllable', 'syllables'] },
  de: { harmony: ['Akkordsymbol', 'Akkordsymbole'], dynamics: ['Dynamikzeichen', 'Dynamikzeichen'], wedge: ['Crescendo-Gabel', 'Crescendo-Gabeln'], words: ['Spielanweisung', 'Spielanweisungen'], lyrics: ['Textsilbe', 'Textsilben'] },
  fr: { harmony: ['symbole d’accord', 'symboles d’accord'], dynamics: ['nuance', 'nuances'], wedge: ['soufflet', 'soufflets'], words: ['indication', 'indications'], lyrics: ['syllabe', 'syllabes'] },
  es: { harmony: ['acorde cifrado', 'acordes cifrados'], dynamics: ['matiz', 'matices'], wedge: ['regulador', 'reguladores'], words: ['indicación', 'indicaciones'], lyrics: ['sílaba', 'sílabas'] },
  zh: { harmony: ['个和弦符号', '个和弦符号'], dynamics: ['个力度记号', '个力度记号'], wedge: ['个渐强渐弱记号', '个渐强渐弱记号'], words: ['处文字', '处文字'], lyrics: ['个歌词音节', '个歌词音节'] },
};

function explain(order: Order, counts: Array<[Target, number]>) {
  const { language, from, to } = order;
  const found = counts.filter(([, count]) => count > 0);
  const names = NAMES[language];
  const open = to === Number.POSITIVE_INFINITY;
  const single = from === to;
  const where = from == null ? '' : {
    en: open ? ` from bar ${from} on` : single ? ` in bar ${from}` : ` in bars ${from} to ${to}`,
    de: open ? ` ab Takt ${from}` : single ? ` in Takt ${from}` : ` in den Takten ${from} bis ${to}`,
    fr: open ? ` à partir de la mesure ${from}` : single ? ` à la mesure ${from}` : ` aux mesures ${from} à ${to}`,
    es: open ? ` desde el compás ${from}` : single ? ` en el compás ${from}` : ` en los compases ${from} a ${to}`,
    zh: single ? `第 ${from} 小节中` : open ? `从第 ${from} 小节起` : `第 ${from} 至 ${to} 小节中`,
  }[language];
  const and = { en: ' and ', de: ' und ', fr: ' et ', es: ' y ', zh: '和' }[language];
  if (found.length === 0) {
    const missing = counts.map(([target]) => names[target][1]).join({ en: ' or ', de: ' oder ', fr: ' ni ', es: ' ni ', zh: '或' }[language]);
    return {
      en: `There are no ${missing}${where || ' in this score'}, so nothing changed.`,
      de: `Es gibt${where || ' in dieser Partitur'} keine ${missing}. Es wurde nichts geändert.`,
      fr: `Il n’y a pas de ${missing}${where || ' dans cette partition'} : rien n’a été modifié.`,
      es: `No hay ${missing}${where || ' en esta partitura'}: no se ha cambiado nada.`,
      zh: `${where || '乐谱中'}没有${missing.replace(/[个处]/g, '')}，未作任何更改。`,
    }[language];
  }
  const list = found.map(([target, count]) => (language === 'zh' ? `${count} ${names[target][1]}` : `${count} ${names[target][count === 1 ? 0 : 1]}`)).join(and);
  return {
    en: `Deleted ${list}${where}.`, de: `${list}${where} gelöscht.`, fr: `Supprimé : ${list}${where}.`, es: `Eliminado: ${list}${where}.`, zh: `已删除${where}${list}。`,
  }[language];
}

export function readLocalRemoveIntent(message: string, document: ScoreDocumentModel | null, _appLocale?: SupportedAppLocale): ParsedIntentJson | null {
  if (!document || message.length > 160) return null;
  const order = readOrder(message, document);
  if (!order) return null;
  // Whoever asks for the dynamics means the hairpins as well.
  if (order.targets.has('dynamics')) order.targets.add('wedge');
  const parts = document.score.parts.filter((part) => !order.corePartId || part.id === order.corePartId);
  const inRange = (measureNumber: number) => order.from == null || (measureNumber >= order.from && measureNumber <= order.to!);
  const measures = parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.filter((measure) => inRange(measure.measureNumber)).map((measure) => ({ part, staff, measure }))));

  const counts: Array<[Target, number]> = [];
  const commands: ScoreCommand[] = [];
  for (const target of order.targets) {
    if (target === 'lyrics') {
      const syllables = measures.flatMap(({ part, staff, measure }) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => (
        event.kind === 'note' ? (event.lyrics ?? []).map((lyric) => ({
          type: 'removeLyricLine' as const, verseNumber: lyric.verseNumber ?? 1, coreEntityId: event.id, corePartId: part.id, coreMeasureId: measure.id,
          measureNumber: measure.measureNumber, staffIndex: staff.staffIndex, voiceId: voice.voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen,
        })) : []
      ))));
      counts.push([target, syllables.length]);
      commands.push(...syllables);
      continue;
    }
    const found = new Set(measures.flatMap(({ part, measure }) => measure.directions
      .filter((direction) => direction.kind === target && !(target === 'wedge' && direction.value === 'stop')).map((direction) => `${part.id}:${direction.id}`)));
    counts.push([target, found.size]);
    if (found.size === 0) continue;
    commands.push({
      type: 'removeDirections', kind: target,
      ...(order.from != null ? { startMeasureNumber: order.from } : {}),
      ...(order.to != null && Number.isFinite(order.to) ? { endMeasureNumber: order.to } : {}),
      ...(order.corePartId ? { corePartId: order.corePartId } : {}),
    });
  }
  // "No dynamics and no hairpins" is more than was asked for.
  const said = counts.some(([, count]) => count > 0) ? counts : counts.filter(([target]) => target !== 'wedge' || !order.targets.has('dynamics'));
  return { commands, explanation: explain(order, said), confidence: 'high', ambiguities: [], plan: [] };
}
