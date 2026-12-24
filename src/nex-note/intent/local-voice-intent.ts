import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { fold, isOneOf, languageOf, readBars, wordsOf } from '@/src/nex-note/intent/request-words';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { resolveDiatonicIntervalAbove, resolveKeyFifthsAtMeasure } from '@/src/score-input/staff-pitch';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * "A second voice a third lower" is said completely: every tone of the melody gets a partner in the key. The
 * request used to be answered with chord symbols, "cantabile" and a tempo nobody had asked for.
 */

const INTERVALS: Array<[2 | 3 | 4 | 5 | 6 | 8, string[], de: string, en: string, fr: string, es: string]> = [
  [3, ['terz', 'terzen', 'third', 'thirds', 'tierce', 'tierces', 'tercera', 'terceras'], 'Terz', 'third', 'tierce', 'tercera'],
  [4, ['quarte', 'quarten', 'quart', 'fourth', 'fourths', 'cuarta', 'cuartas'], 'Quarte', 'fourth', 'quarte', 'cuarta'],
  [5, ['quinte', 'quinten', 'quint', 'fifth', 'fifths', 'quinta', 'quintas'], 'Quinte', 'fifth', 'quinte', 'quinta'],
  [6, ['sexte', 'sexten', 'sext', 'sixth', 'sixths', 'sixte', 'sixtes', 'sexta', 'sextas'], 'Sexte', 'sixth', 'sixte', 'sexta'],
  [8, ['oktave', 'oktaven', 'octave', 'octaves', 'octava', 'octavas'], 'Oktave', 'octave', 'octave', 'octava'],
];
const BELOW = ['underneath', 'darunter', 'tiefer', 'unter', 'drunter', 'darunter', 'unterhalb', 'unten', 'lower', 'below', 'under', 'dessous', 'abajo', 'debajo'];
const ABOVE = ['hoher', 'uber', 'druber', 'daruber', 'oberhalb', 'oben', 'higher', 'above', 'over', 'dessus', 'arriba', 'encima'];
const FILLER = new Set((
  'eine einen ein die der das den dem zur zum zu im in mit und bitte dazu hinzu noch mir schreib schreibe fug fuge mach mache setz setze erganze melodie hauptstimme oberstimme kannst du parallel parallele immer jeweils '
  + 'a an the to add write make put please melody part tune can you with parallel in always my this '
  + 'une la le les a ajoute ecris avec melodie s il te vous plait una el anade escribe con por favor melodia de du'
).split(' '));
const SECOND = /\b(?:(?:zweite|2\.|weitere)\s+stimme?|(?:second|2nd)\s+(?:voice|part)|(?:deuxième|seconde|2e)\s+voix|segunda\s+voz|harmony\s+(?:voice|line))\b/iu;

export function readLocalSecondVoiceIntent(message: string, document: ScoreDocumentModel | null): ParsedIntentJson | null {
  if (!document || message.length > 160 || /\?/.test(message) || !SECOND.test(message)) return null;
  const language = languageOf(message) as 'de' | 'en' | 'fr' | 'es';
  let interval: (typeof INTERVALS)[number] | null = null;
  let below: boolean | null = null;
  const { from, to, text } = readBars(message);
  for (const word of wordsOf(text.replace(SECOND, ' '))) {
    const found = INTERVALS.find(([, names]) => isOneOf(word, names));
    if (found) { if (interval) return null; interval = found; continue; }
    if (BELOW.includes(word)) { below = true; continue; }
    if (ABOVE.includes(word)) { below = false; continue; }
    if (!FILLER.has(fold(word))) return null;
  }
  // Without an interval the usual one: thirds below the melody. The answer names it.
  interval ??= INTERVALS[0]!;
  below ??= true;

  const part = document.score.parts[0];
  const staff = part?.staves[0];
  if (!part || !staff) return null;
  if (from !== null && !staff.measures.some((measure) => measure.measureNumber === from)) return null;
  const inside = from === null ? staff.measures : staff.measures.filter((measure) => measure.measureNumber >= from && measure.measureNumber <= to!);
  const melody = inside.flatMap((measure) => measure.voices.filter((voice) => voice.voiceId === 1).flatMap((voice) => voice.events));
  const taken = staff.measures.some((measure) => measure.voices.some((voice) => voice.voiceId !== 1 && voice.events.some((event) => event.kind === 'note')));
  // A voice that is there already, or rhythms that take more than a copy, are left to the assistant.
  if (taken || document.tuplets.some((tuplet) => melody.some((event) => tuplet.eventIds.includes(event.id))) || document.graceNotes.length > 0) return null;

  const commands: ScoreCommand[] = [];
  const ties: ScoreCommand[] = [];
  let count = 0;
  for (let index = 0; index < melody.length; index += 1) {
    const event = melody[index]!;
    if (event.kind !== 'note' || event.isChord || !event.durationType) continue;
    const chord = [event];
    while (melody[index + 1]?.kind === 'note' && (melody[index + 1] as typeof event).isChord) { index += 1; chord.push(melody[index] as typeof event); }
    const height = (note: typeof event) => note.pitch.octave * 7 + 'CDEFGAB'.indexOf(note.pitch.step);
    const tone = [...chord].sort((left, right) => (below ? height(left) - height(right) : height(right) - height(left)))[0]!;
    const keyFifths = resolveKeyFifthsAtMeasure(document, { measureNumber: event.measureNumber, staffIndex: staff.staffIndex, partId: part.id });
    const pitch = interval[0] === 8 ? { ...tone.pitch, octave: tone.pitch.octave + (below ? -1 : 1) } : resolveDiatonicIntervalAbove(tone.pitch, interval[0], keyFifths, below);
    const at = { corePartId: part.id, measureNumber: event.measureNumber, staffIndex: staff.staffIndex, voiceId: 2, timestampNum: event.timestampNum, timestampDen: event.timestampDen };
    commands.push({ type: 'insertNoteAt', ...at, step: pitch.step, octave: pitch.octave, alter: pitch.alter, durationType: event.durationType, ...(event.isDotted ? { isDotted: true } : {}) } as ScoreCommand);
    if (tone.tieStart) ties.push({ type: 'toggleTie', ...at, step: pitch.step, octave: pitch.octave, alter: pitch.alter } as ScoreCommand);
    count += 1;
  }
  if (count === 0) return null;
  const [, , de, en, fr, es] = interval;
  return {
    commands: [...commands, ...ties],
    explanation: {
      de: `Zweite Stimme geschrieben: ${count} Töne, jeweils eine ${de} ${below ? 'unter' : 'über'} der Melodie, in der Tonart.`,
      en: `Wrote a second voice: ${count} notes, each ${en === 'octave' ? 'an' : 'a'} ${en} ${below ? 'below' : 'above'} the melody, in the key.`,
      fr: `Deuxième voix écrite : ${count} notes, chacune une ${fr} ${below ? 'sous' : 'au-dessus de'} la mélodie, dans la tonalité.`,
      es: `Segunda voz escrita: ${count} notas, cada una a una ${es} por ${below ? 'debajo' : 'encima'} de la melodía, en la tonalidad.`,
    }[language],
    confidence: 'high', ambiguities: [], plan: [],
  };
}
