import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';
import { isOneOf, namedPart, readBars, wordsOf, type LatinLanguage, type RequestLanguage } from '@/src/nex-note/intent/request-words';

/*
 * "Delete all chords" needs no AI provider (FB19), as "Transpose to B flat" needs none (FB6). Every
 * word of the order has to be understood: "delete all chords except the last" is left to the assistant.
 */

type Language = RequestLanguage;
type Mark = 'staccato' | 'accent' | 'tenuto' | 'fermata';
type Target = 'harmony' | 'dynamics' | 'wedge' | 'words' | 'lyrics' | Mark;
const isMark = (target: Target): target is Mark => target === 'staccato' || target === 'accent' || target === 'tenuto' || target === 'fermata';

const VERBS: Record<LatinLanguage, string[]> = {
  en: ['ditch', 'lose', 'delete', 'remove', 'erase', 'clear', 'drop', 'strip'],
  de: ['losche', 'loschen', 'losch', 'loesche', 'loeschen', 'entferne', 'entfernen', 'entfern', 'streiche', 'streichen', 'wegmachen', 'wegnehmen', 'wegtun', 'rausnehmen', 'rausmachen', 'rausloschen', 'ausradieren', 'nimm', 'mach', 'tu', 'konnen', 'kann'],
  fr: ['supprime', 'supprimer', 'supprimez', 'enleve', 'enlever', 'enlevez', 'efface', 'effacer', 'effacez', 'retire', 'retirer', 'retirez'],
  es: ['elimina', 'eliminar', 'borra', 'borrar', 'quita', 'quitar', 'suprime', 'suprimir'],
};
/** "Nimm … weg", "mach … raus": the verb means removing only with one of these. */
const NEEDS_PARTICLE = new Set(['nimm', 'mach', 'tu', 'konnen', 'kann']);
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
  wedge: ['crescendo', 'crescendi', 'decrescendo', 'diminuendo', 'hairpin', 'hairpins', 'crescendogabel', 'crescendogabeln', 'gabel', 'gabeln', 'soufflet', 'soufflets', 'regulador', 'reguladores'],
  words: ['spielanweisung', 'spielanweisungen', 'ausdrucksangaben', 'ausdruckstext', 'ausdruckstexte'],
  staccato: ['staccato', 'dots', 'staccatos', 'staccati', 'staccatopunkt', 'staccatopunkte', 'staccatopunkten', 'staccatozeichen'],
  accent: ['accent', 'accents', 'akzent', 'akzente', 'akzenten', 'akzentzeichen', 'acento', 'acentos'],
  tenuto: ['tenuto', 'tenutos', 'tenutostrich', 'tenutostriche', 'tenutostrichen', 'tenutozeichen'],
  fermata: ['fermata', 'fermatas', 'fermate', 'fermaten', 'calderon', 'calderones'],
  lyrics: ['text', 'texte', 'lyric', 'lyrics', 'liedtext', 'liedtexte', 'gesangstext', 'songtext', 'paroles', 'letra', 'letras'],
};
const FILLER = new Set((
  'only completely completly the a all any every of in out from on with please can could would you me my this that it score piece song sheet music mark marks marking markings symbol symbols sign signs now again just '
  + 'nur komplett komplette komplett vollig alle aller alles allen kanst konnten die der das den dem des aus von vom im in bitte kannst konntest du mir mal jetzt wieder ganze ganzen gesamte gesamten partitur stuck stuckes lied noten notenblatt zeichen symbole punkt punkte punkten strich striche tone tonen wieder und sind '
  + 'tous toutes tout toute les le la l du de des d dans partition morceau s il te vous plait '
  + 'todos todas todo toda los las el la lo del de en partitura pieza por favor simbolos simbolo signos'
).split(' '));

/** True when the message holds a word for deleting, whatever else it says. */
export function asksToRemove(message: string) {
  if (/(?:删除|删掉|去掉|移除|清除|去除)/.test(message)) return true;
  const words = wordsOf(message);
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

function readOrder(request: string, document: ScoreDocumentModel): Order | null {
  const message = request.replace(/\bget rid of\b/i, 'remove');
  if (/[\u4e00-\u9fff]/.test(message)) return readChinese(message);
  const { from, to, text } = readBars(message);
  const words = wordsOf(text);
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
    const verb: LatinLanguage | undefined = language ? undefined : (Object.keys(VERBS) as Array<LatinLanguage>).find((key) => isOneOf(word, VERBS[key]));
    if (verb) { language = verb; needsParticle = NEEDS_PARTICLE.has(word); continue; }
    unknown.push(word);
  }
  // "Die Akkorde weg": the particle alone is an order.
  if (!language && particle) language = 'de';
  if (!language || (needsParticle && !particle) || targets.size === 0) return null;
  let corePartId: string | null = null;
  if (unknown.length > 0) {
    const part = namedPart(unknown, document);
    if (!part) return null;
    corePartId = part.id;
  }
  return { language, targets, from, to, corePartId };
}

const NAMES: Record<Language, Record<Target, [one: string, many: string]>> = {
  en: { staccato: ['staccato mark', 'staccato marks'], accent: ['accent', 'accents'], tenuto: ['tenuto mark', 'tenuto marks'], fermata: ['fermata', 'fermatas'], harmony: ['chord symbol', 'chord symbols'], dynamics: ['dynamic', 'dynamics'], wedge: ['hairpin', 'hairpins'], words: ['text', 'texts'], lyrics: ['syllable', 'syllables'] },
  de: { staccato: ['Staccato-Punkt', 'Staccato-Punkte'], accent: ['Akzent', 'Akzente'], tenuto: ['Tenuto-Strich', 'Tenuto-Striche'], fermata: ['Fermate', 'Fermaten'], harmony: ['Akkordsymbol', 'Akkordsymbole'], dynamics: ['Dynamikzeichen', 'Dynamikzeichen'], wedge: ['Crescendo-Gabel', 'Crescendo-Gabeln'], words: ['Spielanweisung', 'Spielanweisungen'], lyrics: ['Textsilbe', 'Textsilben'] },
  fr: { staccato: ['point de staccato', 'points de staccato'], accent: ['accent', 'accents'], tenuto: ['tenuto', 'tenutos'], fermata: ['point d’orgue', 'points d’orgue'], harmony: ['symbole d’accord', 'symboles d’accord'], dynamics: ['nuance', 'nuances'], wedge: ['soufflet', 'soufflets'], words: ['indication', 'indications'], lyrics: ['syllabe', 'syllabes'] },
  es: { staccato: ['punto de staccato', 'puntos de staccato'], accent: ['acento', 'acentos'], tenuto: ['tenuto', 'tenutos'], fermata: ['calderón', 'calderones'], harmony: ['acorde cifrado', 'acordes cifrados'], dynamics: ['matiz', 'matices'], wedge: ['regulador', 'reguladores'], words: ['indicación', 'indicaciones'], lyrics: ['sílaba', 'sílabas'] },
  zh: { staccato: ['个断奏记号', '个断奏记号'], accent: ['个重音记号', '个重音记号'], tenuto: ['个保持音记号', '个保持音记号'], fermata: ['个延长记号', '个延长记号'], harmony: ['个和弦符号', '个和弦符号'], dynamics: ['个力度记号', '个力度记号'], wedge: ['个渐强渐弱记号', '个渐强渐弱记号'], words: ['处文字', '处文字'], lyrics: ['个歌词音节', '个歌词音节'] },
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
    if (isMark(target)) {
      const mark = target;
      const chords = new Set<string>();
      const marked = measures.flatMap(({ part, staff, measure }) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => {
        const onset = `${part.id}:${staff.staffIndex}:${voice.voiceId}:${measure.id}:${event.timestampNum / event.timestampDen}`;
        const holds = mark === 'fermata' ? document.fermataEventIds.has(event.id) : (event.articulations ?? []).includes(mark);
        // The tones of a chord share the mark.
        if (!holds || chords.has(onset)) return [];
        chords.add(onset);
        const at = {
          coreEntityId: event.id, corePartId: part.id, coreMeasureId: measure.id, measureNumber: measure.measureNumber,
          staffIndex: staff.staffIndex, voiceId: voice.voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen,
        };
        return [mark === 'fermata' ? { type: 'removeFermata' as const, ...at } : { type: 'toggleArticulation' as const, articulation: mark, ...at }];
      })));
      counts.push([target, marked.length]);
      commands.push(...marked);
      continue;
    }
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
