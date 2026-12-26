import type { SupportedAppLocale } from '@/src/nex-note/language/local-response-language';
import { chordSymbolMidiKeys } from '@/lib/chord-symbol-playback';
import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { fold, wordsOf } from '@/src/nex-note/intent/request-words';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { partTransposition } from '@/src/score-core/query/clipboard';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * "Write a piano accompaniment" over a melody with chord symbols: a piano under the score, the bass in the
 * left hand and the chords after the beat in the right. The symbols decide every tone, so nothing is guessed;
 * a melody without symbols, or a score that has its keyboard already, is left to the assistant.
 */

const REQUEST = /\b(?:klavier-?begleitung|begleitung|piano\s+accompaniment|accompaniment|accompagnement|acompañamiento)\b/iu;
/** "With broken chords": the right hand plays the tones one after the other in eighths. */
const BROKEN = /(?<![\p{L}])(?:(?:mit|with|en|avec|con)\s+)?(?:gebrochenen?\s+akkorden?|broken\s+chords?|arpeggi(?:en|os?|ated)?|(?:accords\s+)?arp[eé]g[eé]s|arpegios)(?![\p{L}])/iu;
const PIANO = /(?:klavier|piano)/iu;
const FILLER = new Set((
  'eine einen ein die der das den dem zur zum zu im in mit und bitte dazu hinzu noch mir uns schreib schreibe fug fuge mach mache setz setze erganze melodie einfache einfach schlichte leichte kannst du fur furs klavier dieses stuck lied '
  + 'a an the to add write make put please melody tune can you with my this simple easy for piano song piece '
  + 'une un la le les ajoute ecris avec melodie s il te vous plait simple de du pour el anade escribe con por favor melodia sencillo para al'
).split(' '));

const STEPS = 'CDEFGAB';
const STEP_KEYS = [0, 2, 4, 5, 7, 9, 11];
/** How many letters a tone lies over the root, by semitones: a minor third is written on the third letter. */
const LETTERS = [0, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 6];
const VALUES: Array<[number, string, boolean]> = [[1, 'whole', false], [0.75, 'half', true], [0.5, 'half', false], [0.375, 'quarter', true], [0.25, 'quarter', false], [0.125, 'eighth', false]];

interface Tone { key: number; step: string; alter: number; octave: number }

/** The tone of a MIDI key as the chord spells it: the third of Dm is F, the third of D is F sharp. */
function spell(key: number, root: { letter: number; pc: number }, seventhIsSixth: boolean): Tone {
  const interval = (((key - root.pc) % 12) + 12) % 12;
  const letter = (root.letter + (interval === 9 && seventhIsSixth ? 6 : LETTERS[interval]!)) % 7;
  let alter = (((key - STEP_KEYS[letter]!) % 12) + 12) % 12;
  if (alter > 6) alter -= 12;
  return { key, step: STEPS[letter]!, alter, octave: Math.floor((key - alter) / 12) - 1 };
}

/** The chord in the right hand: three tones close together, as near as possible to the chord before. */
function voicing(keys: number[], root: number, before: number[] | null) {
  let classes = [...new Set(keys.map((key) => key % 12))];
  if (classes.length > 3) classes = classes.filter((pc) => pc !== root);
  // A fifth over the root says least when there are still more than three tones.
  if (classes.length > 3) classes = classes.filter((pc) => pc !== (root + 7) % 12);
  classes = classes.slice(0, 3);
  const choices: number[][] = [];
  for (let lowest = 55; lowest <= 66; lowest += 1) {
    if (!classes.includes(lowest % 12)) continue;
    choices.push(classes.map((pc) => lowest + ((pc - (lowest % 12) + 12) % 12)).sort((left, right) => left - right));
  }
  const centre = (chord: number[]) => chord.reduce((sum, key) => sum + key, 0) / chord.length;
  const wanted = before ? centre(before) : 64;
  return choices.sort((left, right) => Math.abs(centre(left) - wanted) - Math.abs(centre(right) - wanted))[0] ?? null;
}

export function readLocalAccompanimentIntent(message: string, document: ScoreDocumentModel | null, appLocale?: SupportedAppLocale): ParsedIntentJson | null {
  if (!document || message.length > 120 || /\?/.test(message) || !REQUEST.test(message) || !PIANO.test(message)) return null;
  const broken = BROKEN.test(message);
  if (wordsOf(message.replace(REQUEST, ' ').replace(BROKEN, ' ')).some((word) => !FILLER.has(fold(word)))) return null;
  const { parts } = document.score;
  const source = parts.find((part) => part.staves.some((staff) => staff.measures.some((measure) => measure.directions.some((entry) => entry.kind === 'harmony'))));
  if (!source || parts.some((part) => part.staves.length > 1) || partTransposition(source).chromatic % 12 !== 0) return null;

  // The number `arrangeParts` gives a new part.
  const taken = new Set(parts.map((part) => part.sourcePartId));
  let number = parts.length + 1;
  while (taken.has(`P${number}`)) number += 1;
  const corePartId = `part:P${number}`;

  const staff = source.staves[0]!;
  const commands: ScoreCommand[] = [{ type: 'arrangeParts', parts: [...parts.map((part) => ({ partId: part.sourcePartId })), { instrumentId: 'piano' }], ...(appLocale ? { language: appLocale } : {}) }];
  const write = (measureNumber: number, staffIndex: number, onset: number, length: number, tones: Tone[]) => {
    const value = VALUES.find(([size]) => size <= length + 1e-6);
    if (!value) return;
    tones.forEach((tone, index) => commands.push({
      type: 'insertNoteAt', corePartId, measureNumber, staffIndex, voiceId: 1, timestampNum: Math.round(onset * 16), timestampDen: 16,
      step: tone.step, alter: tone.alter, octave: tone.octave, durationType: value[1], ...(value[2] ? { isDotted: true } : {}), ...(index > 0 ? { asChord: true } : {}),
    } as ScoreCommand));
  };

  let time = { beats: 4, beatType: 4 };
  let sounding: string | null = null;
  let before: number[] | null = null;
  const last = staff.measures.at(-1);
  for (const measure of staff.measures) {
    const change = measure.attributes.find((entry) => entry.time)?.time;
    if (change) time = { beats: change.beats, beatType: change.beatType };
    if (measure.implicit) continue;
    const length = time.beats / time.beatType;
    const beat = 1 / time.beatType;
    const symbols = source.staves.flatMap((entry) => entry.measures.find((candidate) => candidate.measureNumber === measure.measureNumber)?.directions ?? [])
      .filter((entry) => entry.kind === 'harmony' && entry.value)
      .map((entry) => ({ at: Math.round(((entry.timestampNum ?? 0) / Math.max(entry.timestampDen ?? 1, 1)) / beat) * beat, value: String(entry.value) }))
      .filter((entry) => entry.at < length)
      .sort((left, right) => left.at - right.at);
    if (symbols[0]?.at !== 0 && sounding) symbols.unshift({ at: 0, value: sounding });
    symbols.forEach((symbol, index) => {
      sounding = symbol.value;
      const keys = chordSymbolMidiKeys(symbol.value);
      const name = symbol.value.match(/^([A-G])([b#♭♯]*)/);
      if (!keys || !name) return;
      const letter = STEPS.indexOf(name[1]!);
      const pc = (STEP_KEYS[letter]! + [...name[2]!].reduce((sum, sign) => sum + (sign === '#' || sign === '♯' ? 1 : -1), 0) + 12) % 12;
      const root = { letter, pc };
      const diminished = /dim7|°7|o7/.test(symbol.value);
      const right = voicing(keys.slice(1), pc, before);
      if (!right) return;
      before = right;
      const end = symbols[index + 1]?.at ?? length;
      const chord = right.map((key) => spell(key, root, diminished));
      const bass = spell(keys[0]! + (keys[0]! < 40 ? 12 : 0), root, diminished);
      write(measure.measureNumber, 2, symbol.at, end - symbol.at, [bass]);
      if (broken && measure !== last && time.beatType <= 8) {
        // Low, middle, high, middle: the hand keeps its place.
        const order = [0, 1, 2, 1];
        for (let step = 0; symbol.at + step / 8 < end - 1e-6; step += 1) {
          const inGroup = time.beatType === 8 && time.beats % 3 === 0 ? step % 3 : step % 4;
          write(measure.measureNumber, 1, symbol.at + step / 8, 1 / 8, [chord[Math.min(order[inGroup]!, chord.length - 1)]!]);
        }
        return;
      }
      if (measure === last || end - symbol.at <= beat + 1e-6) return write(measure.measureNumber, 1, symbol.at, end - symbol.at, chord);
      for (let at = symbol.at + beat, step = 1; at < end - 1e-6; at += beat, step += 1) {
        // In 6/8 the bass has the first of every three beats.
        if (time.beatType === 8 && time.beats % 3 === 0 && step % 3 === 0) continue;
        write(measure.measureNumber, 1, at, beat, chord);
      }
    });
  }
  if (commands.length < 2) return null;
  const german = /begleitung/i.test(message);
  const french = /accompagnement/i.test(message);
  const spanish = /acompañamiento/i.test(message);
  return {
    commands,
    explanation: german ? `Klavierbegleitung aus den Akkordsymbolen geschrieben: links der Bass, rechts ${broken ? 'gebrochene Akkorde in Achteln' : 'die Akkorde nach dem Schlag'}.`
      : french ? `Accompagnement de piano écrit d’après les accords : la basse à gauche, ${broken ? 'des accords arpégés en croches' : 'les accords après le temps'} à droite.`
        : spanish ? `Acompañamiento de piano escrito a partir de los acordes: el bajo a la izquierda, ${broken ? 'acordes arpegiados en corcheas' : 'los acordes tras el tiempo'} a la derecha.`
          : `Wrote a piano accompaniment from the chord symbols: the bass in the left hand, ${broken ? 'broken chords in eighths' : 'the chords after the beat'} in the right.`,
    confidence: 'high', ambiguities: [], plan: [],
  };
}
