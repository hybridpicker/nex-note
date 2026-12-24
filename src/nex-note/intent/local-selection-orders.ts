import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { CRESCENDO, DELETE, DIMINUENDO, DYNAMICS, MARKS, plainText, say } from '@/src/nex-note/intent/local-plain-orders';
import { isOneOf, languageOf, readBars, type RequestLanguage } from '@/src/nex-note/intent/request-words';
import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import type { NoteEvent, ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * "Make this staccato" with notes selected: the selection says where, the order says what. As in
 * `local-plain-orders.ts`, one word that is not understood gives the request to the assistant.
 */

const THESE = new Set((
  'need needs get unter ein einen bitte whats highlighted highlight should be sollen gehoren con las los a dazu ich hab habe markiert die mit und bekommen kriegen gehort selektierten '
  + 'beide beiden zwei drei zusammen two three both 2 3 hier diese dieser diesem dies dort da stelle stellen passage note noten ton tone auswahl markierung markierte markierten ausgewahlte ausgewahlten druber daruber drunter alles alle es sie dazu drauf bitte '
  + 'this these that those it them all here selected selection note notes passage over everything '
  + 'ces cette cet ceci selection selectionnees notes ici es estas estos esto seleccion seleccionadas notas aqui'
).split(' '));
/** These words speak of a selection, so without one the answer is to select something. */
const SELECTED = ['markierte', 'markierten', 'ausgewahlte', 'ausgewahlten', 'auswahl', 'selected', 'selection', 'selectionnees', 'seleccionadas', 'seleccion', 'highlighted', 'selektierten'];
const SLUR = ['bind', 'connect', 'binde', 'binden', 'bindebogen', 'legatobogen', 'bogen', 'legato', 'slur', 'slurred', 'gebunden', 'verbinden', 'verbinde', 'liaison', 'ligadura'];
const UP = ['hoher', 'rauf', 'hoch', 'higher', 'up', 'arriba', 'haut'];
const DOWN = ['tiefer', 'runter', 'lower', 'down', 'abajo', 'bas'];
const OCTAVE = ['oktave', 'oktav', 'octave', 'octava', 'plus', 'mas', 'transponiere', 'transpose', 'move', 'verschieb', 'verschiebe'];

type What = { kind: 'mark'; mark: string; name: ReturnType<typeof say> } | { kind: 'dynamic'; mark: string } | { kind: 'wedge'; grows: boolean } | { kind: 'slur' } | { kind: 'octave'; up: boolean } | { kind: 'delete' };

function readWhat(words: string[]): What | null {
  const own = words.filter((word) => !THESE.has(word));
  if (own.length > 1 && own.some((word) => /^o[ck]tav/.test(word))) {
    const up = own.some((word) => UP.includes(word));
    return own.every((word) => UP.includes(word) || DOWN.includes(word) || OCTAVE.includes(word)) && up !== own.some((word) => DOWN.includes(word)) ? { kind: 'octave', up } : null;
  }
  if (own.length !== 1) return null;
  const word = own[0]!;
  const mark = MARKS.find(([, names]) => isOneOf(word, names));
  if (mark) return { kind: 'mark', mark: mark[0], name: mark[2] };
  if (DYNAMICS[word]) return { kind: 'dynamic', mark: DYNAMICS[word]! };
  if (CRESCENDO.includes(word) || DIMINUENDO.includes(word)) return { kind: 'wedge', grows: CRESCENDO.includes(word) };
  if (SLUR.includes(word)) return { kind: 'slur' };
  // "Delete" alone, or with "these notes"; "delete all" could mean the whole score.
  if (DELETE.includes(word) && !words.some((entry) => ['alles', 'alle', 'all', 'everything'].includes(entry))) return { kind: 'delete' };
  return null;
}

/** "Tenuto on the selected notes and mf": every part is a wish of its own, and they go together. */
export function readLocalSelectionOrder(message: string, document: ScoreDocumentModel | null, entityIds: readonly string[], appLocale?: SupportedAppLocale): ParsedIntentJson | null {
  const whole = readSelectionOrder(message, document, entityIds, languageOf(message, appLocale));
  if (whole || entityIds.length === 0 || message.length > 160) return whole;
  const parts = message.split(/\s*[,;]\s*(?:und\s+|and\s+)?|\s+(?:und|and|et|y|plus)\s+/iu).filter((part) => part.trim());
  // Something has to say that the selection is meant: "forte and staccato" alone does not.
  if (parts.length < 2 || parts.length > 4 || !(plainText(message) ?? []).some((word) => SELECTED.includes(word) || ['diese', 'these', 'hier', 'here', 'ces', 'estas'].includes(word))) return null;
  const orders = parts.map((part) => readSelectionOrder(part, document, entityIds, languageOf(message, appLocale)));
  if (orders.some((order) => !order || order.commands!.some((command) => ['deleteNote', 'changeNotePitch'].includes((command as { type: string }).type)))) return null;
  return { ...orders[0]!, commands: orders.flatMap((order) => order!.commands ?? []) as ParsedIntentJson['commands'], explanation: orders.map((order) => String(order!.explanation)).join(' ') };
}

function readSelectionOrder(message: string, document: ScoreDocumentModel | null, entityIds: readonly string[], language: RequestLanguage): ParsedIntentJson | null {
  if (!document || message.length > 120 || readBars(message).from !== null) return null;
  const words = plainText(message);
  const what = words && readWhat(words);
  if (!words || !what) return null;
  const answer = (commands: ScoreCommand[], text: ReturnType<typeof say>): ParsedIntentJson => ({ commands, explanation: text[language], confidence: 'high', ambiguities: [], plan: [] });
  if (entityIds.length === 0) {
    return words.some((word) => SELECTED.includes(word))
      ? answer([], say('Es ist nichts markiert. Markiere zuerst die Noten, dann sag es noch einmal.', 'Nothing is selected. Select the notes first, then say it again.', 'Rien n’est sélectionné. Sélectionnez d’abord les notes, puis redites-le.', 'No hay nada seleccionado. Selecciona primero las notas y dilo otra vez.', '没有选中内容。请先选中音符，然后再说一次。'))
      : null;
  }

  const wanted = new Set(entityIds);
  const notes = document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events
    .filter((event): event is NoteEvent => event.kind === 'note' && wanted.has(event.id))
    .map((event) => ({
      event, part, staff, place: measure.measureNumber * 1000 + event.timestampNum / event.timestampDen,
      at: { corePartId: part.id, measureNumber: event.measureNumber, staffIndex: staff.staffIndex, voiceId: voice.voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen },
    })))))).sort((left, right) => left.place - right.place);
  if (notes.length === 0) return null;
  const heads = notes.filter((note, index) => notes.findIndex((other) => other.place === note.place && other.at.voiceId === note.at.voiceId && other.staff === note.staff) === index);
  const [first, last] = [notes[0]!, notes.at(-1)!];
  const oneVoice = notes.every((note) => note.staff === first.staff && note.at.voiceId === first.at.voiceId);
  const count = heads.length;
  const on = (de: string, en: string, fr: string, es: string, zh: string) => (count === 1
    ? say(`${de} auf der markierten Note.`, `${en} on the selected note.`, `${fr} sur la note sélectionnée.`, `${es} en la nota seleccionada.`, `已为选中的音符添加${zh}。`)
    : say(`${de} auf ${count} markierten Noten.`, `${en} on ${count} selected notes.`, `${fr} sur ${count} notes sélectionnées.`, `${es} en ${count} notas seleccionadas.`, `已为选中的 ${count} 个音符添加${zh}。`));

  switch (what.kind) {
    case 'mark': {
      const bare = heads.filter(({ event }) => !event.articulations?.includes(what.mark as never));
      return bare.length === 0 ? null : answer(bare.map(({ at }) => ({ type: 'toggleArticulation', articulation: what.mark, ...at } as ScoreCommand)), on(what.name.de, what.name.en, what.name.fr, what.name.es, what.name.zh));
    }
    case 'dynamic': {
      const starts = [...new Map(notes.map((note) => [note.part.id, note] as const).reverse()).values()];
      return answer(starts.map(({ at }) => ({ type: 'addDynamic', dynamic: what.mark, ...at } as ScoreCommand)), say(`${what.mark} ab Takt ${first.at.measureNumber}.`, `${what.mark} from bar ${first.at.measureNumber}.`, `${what.mark} à partir de la mesure ${first.at.measureNumber}.`, `${what.mark} desde el compás ${first.at.measureNumber}.`, `从第 ${first.at.measureNumber} 小节起 ${what.mark}。`));
    }
    case 'wedge': {
      if (count < 2 || !oneVoice || first.part !== document.score.parts[0]) return null;
      const name = what.grows ? 'Crescendo' : 'Diminuendo';
      return answer([{
        type: 'addWedge', kind: what.grows ? 'crescendo' : 'diminuendo', staffIndex: first.at.staffIndex, placement: 'below',
        startMeasureNumber: first.at.measureNumber, startTimestampNum: first.at.timestampNum, startTimestampDen: first.at.timestampDen,
        stopMeasureNumber: last.at.measureNumber, stopTimestampNum: last.at.timestampNum, stopTimestampDen: last.at.timestampDen,
      }], say(`${name} über die Auswahl.`, `${name} over the selection.`, `${name} sur la sélection.`, `${name} sobre la selección.`, `已在选区添加${what.grows ? '渐强' : '渐弱'}。`));
    }
    case 'slur': {
      if (count < 2 || !oneVoice || document.slurs.some((slur) => slur.startEventId === first.event.id && slur.stopEventId === last.event.id)) return null;
      return answer([{ type: 'toggleSlur', ...first.at, stopLocator: last.at } as ScoreCommand], say('Bindebogen über die Auswahl.', 'Slur over the selection.', 'Liaison sur la sélection.', 'Ligadura sobre la selección.', '已在选区添加圆滑线。'));
    }
    case 'octave':
      return answer(
        notes.map(({ event, at }) => ({ type: 'changeNotePitch', ...at, coreEntityId: event.id, step: event.pitch.step, alter: event.pitch.alter, octave: event.pitch.octave + (what.up ? 1 : -1) } as ScoreCommand)),
        what.up ? say('Die Auswahl steht eine Oktave höher.', 'The selection is one octave higher.', 'La sélection est une octave plus haut.', 'La selección está una octava más arriba.', '选区已升高一个八度。') : say('Die Auswahl steht eine Oktave tiefer.', 'The selection is one octave lower.', 'La sélection est une octave plus bas.', 'La selección está una octava más abajo.', '选区已降低一个八度。'),
      );
    case 'delete':
      return answer(
        notes.map(({ event, at }) => ({ type: 'deleteNote', ...at, coreEntityId: event.id, step: event.pitch.step, alter: event.pitch.alter, octave: event.pitch.octave } as ScoreCommand)),
        notes.length === 1 ? say('Die markierte Note ist gelöscht.', 'Deleted the selected note.', 'La note sélectionnée est supprimée.', 'La nota seleccionada está eliminada.', '已删除选中的音符。')
          : say(`${notes.length} markierte Noten gelöscht.`, `Deleted ${notes.length} selected notes.`, `${notes.length} notes sélectionnées supprimées.`, `${notes.length} notas seleccionadas eliminadas.`, `已删除选中的 ${notes.length} 个音符。`),
      );
  }
}
