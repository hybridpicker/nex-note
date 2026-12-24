import type { AIResponse } from '../../lib/ai-providers.ts';
import type { EditorSelection } from '../../hooks/useNoteEditor.ts';
import { INTENT_SYSTEM_PROMPT } from '../../lib/prompts.ts';
import type { TestCase } from '../../lib/benchmark-suite.ts';
import { scoreBenchmarkResult } from '../../lib/benchmark-scoring.ts';
import { runAiCommandPipeline } from '../../src/nex-note/pipeline/run-ai-command-pipeline.ts';
import { buildDocumentState } from '../../src/score-core/commands/apply-document-commands.ts';
import { applyDocumentCommands } from '../../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../../src/shared/schemas/score-command.ts';
import { summarizeScore } from './score-summary.ts';

/*
 * What composers and musicians ask for in everyday words, over invented pieces, judged by the score that
 * comes out. No AI service is asked: where a request goes to the model, a fixed answer stands in for it, the
 * one a model that knows the prompt would give. So a failure here is never the model's: either the program
 * answered the request itself and got it wrong, or it spoiled a good answer, or the prompt does not name the
 * command that is needed.
 */

export type Piece = 'lead' | 'piano' | 'trio' | 'blank';

export interface AssistantRequest extends TestCase {
  piece: Piece;
  /** The commands a good model would answer with. Left out where the program has to manage alone. */
  answer?: { commands: ScoreCommand[]; explanation: string };
  /** The notes that are selected in the first part, from bar and beat to bar and beat. */
  selected?: { from: [number, number]; to: [number, number] };
  /** What is wrong with the outcome; nothing when all is well. */
  judge: (outcome: Outcome) => string | null | undefined | false;
}

export interface Outcome {
  before: string[];
  after: string[];
  removed: string[];
  added: string[];
  explanation: string;
  title: string;
  composer: string;
  tempo: number | null;
  bars: number;
  swing: number | null;
}

const divisions = 2;
type Tone = string;
/** `C5:q`, `C5+E5:h`, `r:q`; q quarter, h half, w whole, e eighth, d dotted half. */
function bar(tones: Tone[], options: { voice?: number; staff?: number; lyrics?: string[]; marks?: string } = {}) {
  const values: Record<string, [number, string, string]> = { q: [2, 'quarter', ''], h: [4, 'half', ''], w: [8, 'whole', ''], e: [1, 'eighth', ''], d: [6, 'half', '<dot/>'] };
  return tones.map((tone, index) => {
    const [names, value] = tone.split(':') as [string, string];
    const [duration, type, dot] = values[value]!;
    return names.split('+').map((name, chord) => {
      const [, step, sharp, octave] = name.match(/^([A-G])([#b]?)(\d)$/) ?? [];
      const pitch = name === 'r' ? '<rest/>' : `<pitch><step>${step}</step>${sharp ? `<alter>${sharp === '#' ? 1 : -1}</alter>` : ''}<octave>${octave}</octave></pitch>`;
      const lyric = options.lyrics?.[index] && chord === 0 ? `<lyric number="1"><syllabic>single</syllabic><text>${options.lyrics[index]}</text></lyric>` : '';
      const notations = options.marks && name !== 'r' && chord === 0 ? `<notations><articulations><${options.marks}/></articulations></notations>` : '';
      return `<note>${chord ? '<chord/>' : ''}${pitch}<duration>${duration}</duration><voice>${options.voice ?? 1}</voice><type>${type}</type>${dot}${options.staff ? `<staff>${options.staff}</staff>` : ''}${notations}${lyric}</note>`;
    }).join('');
  }).join('');
}
const harmony = (root: string, kind = 'major', offset = 0) => `<harmony><root><root-step>${root[0]}</root-step>${root[1] === 'b' ? '<root-alter>-1</root-alter>' : ''}</root><kind>${kind}</kind>${offset ? `<offset>${offset}</offset>` : ''}</harmony>`;
const dynamic = (mark: string) => `<direction placement="below"><direction-type><dynamics><${mark}/></dynamics></direction-type></direction>`;
const wedge = (type: string) => `<direction placement="below"><direction-type><wedge type="${type}"/></direction-type></direction>`;
const attributes = (inner: string) => `<attributes><divisions>${divisions}</divisions>${inner}</attributes>`;
const key = (fifths: number) => `<key><fifths>${fifths}</fifths></key>`;
const time = (beats: number) => `<time><beats>${beats}</beats><beat-type>4</beat-type></time>`;
const G = '<clef><sign>G</sign><line>2</line></clef>';
const score = (title: string, names: Array<[string, string?]>, parts: string[][]) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>${title}</work-title></work><identification><creator type="composer">A. Muster</creator></identification><part-list>${
  names.map(([name], index) => `<score-part id="P${index + 1}"><part-name>${name}</part-name></score-part>`).join('')
}</part-list>${parts.map((measures, index) => `<part id="P${index + 1}">${measures.map((content, at) => `<measure number="${at + 1}">${content}</measure>`).join('')}</part>`).join('')}</score-partwise>`;
const tempo = (bpm: number) => `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
const line = '<barline location="right"><bar-style>light-heavy</bar-style></barline>';

export const PIECES: Record<Piece, string> = {
  // Eight bars with chord symbols (two of them in bar 4), dynamics, a hairpin and words.
  lead: score('Kleine Weise', [['Voice']], [[
    attributes(key(0) + time(4) + G) + tempo(100) + dynamic('p') + harmony('C') + bar(['C5:q', 'E5:q', 'G5:h'], { lyrics: ['Komm', 'mit', 'mir'] }),
    harmony('A', 'minor') + bar(['A5:q', 'G5:q', 'E5:h'], { lyrics: ['durch', 'den', 'Wald'] }),
    wedge('crescendo') + harmony('F') + bar(['F5:q', 'A5:q', 'G5:q', 'F5:q']),
    harmony('D', 'minor') + bar(['D5:h']) + wedge('stop') + harmony('G', 'dominant') + bar(['B4:h']),
    dynamic('f') + harmony('C') + bar(['C5:h', 'E5:h']),
    harmony('F') + bar(['F5:q', 'E5:q', 'D5:h']),
    harmony('G', 'dominant') + bar(['B4:q', 'D5:q', 'F5:h']),
    harmony('C') + bar(['C5:w']) + line,
  ]]),
  // A small waltz for piano, with staccato in the left hand.
  piano: score('Walzer am Fluss', [['Piano']], [Array.from({ length: 8 }, (_, index) => {
    const right = [['D5:h', 'B4:q'], ['C5:d'], ['E5:h', 'C5:q'], ['D5:d'], ['G5:h', 'D5:q'], ['E5:q', 'D5:q', 'C5:q'], ['B4:h', 'A4:q'], ['G4:d']][index]!;
    const left = [['G2:q', 'B3+D4:q', 'B3+D4:q'], ['A2:q', 'C4+E4:q', 'C4+E4:q']][index % 2]!;
    return `${index === 0 ? attributes(`${key(1)}${time(3)}<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`) + tempo(120) : ''}${
      index === 0 ? dynamic('mf') : ''}${bar(right, { staff: 1 })}<backup><duration>6</duration></backup>${bar(left, { voice: 5, staff: 2, marks: 'staccato' })}${index === 7 ? line : ''}`;
  })]),
  // Three players, four bars, no chord symbols.
  trio: score('Morgenstück', [['Flute'], ['Violin'], ['Cello']], [
    [attributes(key(-1) + time(4) + G) + tempo(80) + dynamic('mp') + bar(['F5:h', 'A5:h']), bar(['C6:h', 'A5:h']), bar(['G5:q', 'A5:q', 'B5:h'.replace('B', 'Bb')]), bar(['A5:w']) + line],
    [attributes(key(-1) + time(4) + G) + dynamic('mp') + bar(['A4:h', 'C5:h']), bar(['F5:h', 'F5:h']), bar(['E5:h', 'G5:h']), bar(['F5:w']) + line],
    [attributes(`${key(-1)}${time(4)}<clef><sign>F</sign><line>4</line></clef>`) + dynamic('mp') + bar(['F3:w']), bar(['F3:h', 'A3:h']), bar(['C3:w']), bar(['F2:w']) + line],
  ]),
  blank: score('Neue Partitur', [['Piano']], [Array.from({ length: 8 }, (_, index) => (
    `${index === 0 ? attributes(key(0) + time(4) + G) : ''}<note><rest measure="yes"/><duration>8</duration><voice>1</voice></note>${index === 7 ? line : ''}`
  ))]),
};

const NOTE = / v\d @/;
const isNote = (entry: string) => NOTE.test(entry) && !/ rest /.test(entry);
const of = (lines: string[], pattern: RegExp) => lines.filter((entry) => pattern.test(entry));
const has = (lines: string[], pattern: RegExp) => lines.some((entry) => pattern.test(entry));
/** Nothing but these lines may go or come. */
const only = ({ removed, added }: Outcome, gone: RegExp | null, come: RegExp | null = null) => {
  const extra = [...removed.filter((entry) => !gone?.test(entry)).map((entry) => `lost ${entry}`), ...added.filter((entry) => !come?.test(entry)).map((entry) => `new ${entry}`)];
  return extra.length > 0 ? `also changed: ${extra.slice(0, 3).join('; ')}` : null;
};
const untouched = (outcome: Outcome) => only(outcome, null) ?? (outcome.explanation.trim().length > 20 ? null : 'no usable answer');
const midi = (entry: string) => {
  const [, step, mark, octave] = entry.match(/ \+?([A-G])(#|b)?(\d) /) ?? [];
  return step ? { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[step]! + (mark === '#' ? 1 : mark === 'b' ? -1 : 0) + Number(octave) * 12 : NaN;
};
/** All notes of the lines moved by this many semitones. */
const moved = ({ before, after }: Outcome, semitones: number, which = /./) => {
  const old = before.filter((entry) => isNote(entry) && which.test(entry)).map(midi);
  const now = after.filter((entry) => isNote(entry) && which.test(entry)).map(midi);
  return old.length === now.length && old.every((pitch, index) => now[index] === pitch + semitones) ? null : `notes not moved by ${semitones}`;
};
const at = (measureNumber: number, beat = 0) => ({ measureNumber, staffIndex: 1, voiceId: 1, timestampNum: beat, timestampDen: 4 });

export const ASSISTANT_REQUESTS: AssistantRequest[] = [
  // Tidying up
  { id: 'chords-off', label: 'Delete all chords', instruction: 'lösche alle akkorde', piece: 'lead', judge: (o) => has(o.after, / harmony/) ? 'chord symbols left' : only(o, / harmony/) },
  { id: 'chords-off-typo', label: 'Delete all chords, typed fast', instruction: 'kanst du bitte alle akorde wegmachen', piece: 'lead', judge: (o) => has(o.after, / harmony/) ? 'chord symbols left' : only(o, / harmony/) },
  { id: 'chords-off-but', label: 'Delete the chords except in one bar', instruction: 'alle Akkorde löschen außer in Takt 1', piece: 'lead',
    answer: { commands: [{ type: 'removeDirections', kind: 'harmony', startMeasureNumber: 2 }], explanation: 'Alle Akkorde ab Takt 2 gelöscht.' },
    judge: (o) => of(o.after, / harmony/).join() !== of(o.before, /^m1 .*harmony/).join() ? 'wrong chord symbols left' : only(o, / harmony/) },
  { id: 'chords-off-bars', label: 'Delete chords in two bars', instruction: 'remove the chords in bars 3 and 4', piece: 'lead', judge: (o) => has(o.after, /^m[34] .*harmony/) ? 'chord symbols left' : only(o, /^m[34] .*harmony/) },
  { id: 'dynamics-off', label: 'Dynamics away', instruction: 'mach die ganze Dynamik weg', piece: 'lead', judge: (o) => has(o.after, / (dynamics|wedge)/) ? 'dynamics left' : only(o, / (dynamics|wedge)/) },
  { id: 'lyrics-off', label: 'Words away', instruction: 'Liedtext bitte entfernen', piece: 'lead', judge: (o) => has(o.after, /Komm|Wald/) ? 'words left' : only(o, /lyric|verse|Komm|mit|mir|durch|den|Wald/) },
  { id: 'staccato-off', label: 'Staccato away', instruction: 'Staccato-Punkte alle weg', piece: 'piano',
    answer: { commands: [{ type: 'removeArticulations' }], explanation: 'Alle Staccato-Punkte entfernt.' },
    judge: (o) => has(o.after, /staccato/) ? 'staccato left' : has(o.after, / dynamics mf/) ? only(o, /staccato/, / v\d @/) : 'the dynamics went as well' },
  // Whole-score settings
  { id: 'tempo', label: 'Tempo', instruction: 'Tempo 92', piece: 'lead', answer: { commands: [{ type: 'setTempo', bpm: 92 }], explanation: 'Tempo auf 92 gesetzt.' }, judge: (o) => o.tempo !== 92 ? `tempo is ${o.tempo}` : only(o, /metronome|tempo/, /metronome|tempo/) },
  { id: 'tempo-slower', label: 'A little slower', instruction: 'mach es ein bisschen langsamer', piece: 'lead', answer: { commands: [{ type: 'setTempo', bpm: 90 }], explanation: 'Tempo von 100 auf 90 gesenkt.' }, judge: (o) => !(o.tempo! < 100 && o.tempo! >= 70) ? `tempo is ${o.tempo}` : only(o, /metronome|tempo/, /metronome|tempo/) },
  { id: 'title', label: 'Title', instruction: 'nenn das Stück Abendlied', piece: 'lead', answer: { commands: [{ type: 'setTitle', title: 'Abendlied' }], explanation: 'Der Titel heißt jetzt „Abendlied“.' }, judge: (o) => o.title !== 'Abendlied' ? `title is ${o.title}` : only(o, null) },
  { id: 'composer', label: 'Composer', instruction: 'set the composer to B. Beispiel', piece: 'lead', answer: { commands: [{ type: 'setComposer', composer: 'B. Beispiel' }], explanation: 'Composer set to B. Beispiel.' }, judge: (o) => o.composer !== 'B. Beispiel' ? `composer is ${o.composer}` : only(o, null) },
  { id: 'swing', label: 'Swing', instruction: 'das soll swingen', piece: 'lead', answer: { commands: [{ type: 'setSwing', ratio: 0.667 }], explanation: 'Die Achtel werden jetzt swingend gespielt.' }, judge: (o) => (o.swing && Math.abs(o.swing - 2 / 3) < 0.02 ? only(o, null, /swing|words/i) : 'the eighths are straight') },
  { id: 'bars-per-line', label: 'Four bars in a line', instruction: '4 Takte pro Zeile bitte', piece: 'lead', answer: { commands: [{ type: 'setSystemBreak', measureNumber: 5, value: true }], explanation: 'Nach je vier Takten beginnt eine neue Zeile.' }, judge: (o) => only(o, null) },
  // Pitch
  { id: 'step-up', label: 'A tone higher', instruction: 'transponier das ganze einen ton höher', piece: 'lead', answer: { commands: [{ type: 'setKey', fifths: 2 }, { type: 'transposeDocumentChromatic', semitones: 2 }], explanation: 'Einen Ton höher.' }, judge: (o) => moved(o, 2) || (has(o.after, /^m1 key 2/) ? null : 'key not changed') || (has(o.after, /m1 .*harmony.*D/) ? null : 'chord symbols not moved') },
  { id: 'to-f', label: 'Into F major', instruction: 'bring das Stück nach F-Dur', piece: 'lead', answer: { commands: [{ type: 'setKey', fifths: -1 }], explanation: 'Das Stück steht jetzt in F-Dur.' }, judge: (o) => has(o.after, /^m1 key -1/) ? moved(o, 5) && moved(o, -7) : 'key not changed' },
  { id: 'octave-down', label: 'All an octave lower', instruction: 'alles eine Oktave tiefer', piece: 'lead', answer: { commands: [{ type: 'transposeDocumentChromatic', semitones: -12 }], explanation: 'Alles eine Oktave tiefer gesetzt.' }, judge: (o) => moved(o, -12) },
  { id: 'part-octave', label: 'One part an octave up', instruction: 'transpose the cello up an octave', piece: 'trio', answer: { commands: [{ type: 'transposeRangeChromatic', semitones: 12, range: { start: { corePartId: 'P3', ...at(1) }, end: { corePartId: 'P3', ...at(4) } } } as ScoreCommand], explanation: 'Moved the cello up an octave.' }, judge: (o) => moved(o, 12, /^P3/) || moved(o, 0, /^P[12]/) },
  { id: 'voice-key', label: 'Too high for me', instruction: 'das ist mir zu hoch, geht das eine Terz tiefer?', piece: 'lead', answer: { commands: [{ type: 'setKey', fifths: -3 + 0 }, { type: 'transposeDocumentChromatic', semitones: -3 }], explanation: 'Eine kleine Terz tiefer.' }, judge: (o) => moved(o, -3) && moved(o, -4) },
  // Structure
  { id: 'meter', label: 'Time signature', instruction: 'mach einen 3/4 Takt draus', piece: 'blank', answer: { commands: [{ type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 }], explanation: 'Taktart auf 3/4 gesetzt.' }, judge: (o) => has(o.after, /m1 time 3\/4/) ? null : 'time signature not changed' },
  { id: 'bars-end', label: 'Four more bars', instruction: 'füg am Ende noch 4 Takte dazu', piece: 'lead', answer: { commands: Array.from({ length: 4 }, (_, index) => ({ type: 'insertMeasureAfter' as const, measureNumber: 8 + index })), explanation: 'Vier leere Takte am Ende angefügt.' }, judge: (o) => o.bars !== 12 ? `${o.bars} bars` : moved(o, 0) },
  { id: 'bar-off', label: 'Delete a bar', instruction: 'Takt 5 löschen', piece: 'lead', answer: { commands: [{ type: 'deleteMeasure', measureNumber: 5 }], explanation: 'Takt 5 gelöscht.' }, judge: (o) => o.bars !== 7 ? `${o.bars} bars` : has(o.after, /^m5 .*F5 quarter/) ? null : 'wrong bar deleted' },
  { id: 'repeat', label: 'Repeat', instruction: 'Takt 1 bis 4 wiederholen', piece: 'lead', answer: { commands: [{ type: 'addStartRepeat', measureNumber: 1 }, { type: 'addEndRepeat', measureNumber: 4 }], explanation: 'Die Takte 1 bis 4 werden wiederholt.' }, judge: (o) => has(o.after, /m4 right.*(repeat|backward)/) ? moved(o, 0) : 'no repeat after bar 4' },
  { id: 'rehearsal', label: 'Rehearsal mark', instruction: 'Buchstabe A bei Takt 3', piece: 'trio', answer: { commands: [{ type: 'addRehearsalMark', measureNumber: 3, text: 'A' }], explanation: 'Studierzeichen A gesetzt.' }, judge: (o) => only(o, null, /rehearsal/) || (has(o.after, /rehearsal/) ? null : 'no mark') },
  // Marks
  { id: 'forte', label: 'Forte in a bar', instruction: 'forte in Takt 3', piece: 'piano', answer: { commands: [{ type: 'addDynamic', dynamic: 'f', ...at(3) } as ScoreCommand], explanation: 'Forte in Takt 3.' }, judge: (o) => has(o.after, /m3 .*dynamics f/) ? only(o, null, /dynamics/) : 'no forte' },
  { id: 'crescendo', label: 'Crescendo', instruction: 'crescendo von Takt 1 bis 4', piece: 'piano', answer: { commands: [{ type: 'addWedge', kind: 'crescendo', staffIndex: 1, startMeasureNumber: 1, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: 4, stopTimestampNum: 2, stopTimestampDen: 4, placement: 'below' }], explanation: 'Crescendo über die Takte 1 bis 4.' }, judge: (o) => has(o.after, /m1 .*wedge crescendo/) && has(o.after, /m4 .*wedge stop/) ? only(o, null, /wedge/) : 'no hairpin over bars 1 to 4' },
  { id: 'rit', label: 'Ritardando at the end', instruction: 'rit. in den letzten zwei Takten', piece: 'piano', answer: { commands: [{ type: 'addWords', measureNumber: 7, text: 'rit.', placement: 'above' }], explanation: 'rit. ab Takt 7.' }, judge: (o) => has(o.after, /m7 .*rit/) ? only(o, null, /rit/) : 'no rit.' },
  { id: 'fermata', label: 'Fermata on the last note', instruction: 'Fermate auf den Schlusston', piece: 'lead', answer: { commands: [{ type: 'addFermata', ...at(8) }], explanation: 'Fermate auf dem Schlusston.' }, judge: (o) => has(o.after, /^m8 .*fermata/) ? only(o, /^m8 /, /^m8 /) : 'no fermata' },
  { id: 'staccato', label: 'Staccato in a bar', instruction: 'make bar 3 staccato', piece: 'lead', answer: { commands: [0, 1, 2, 3].map((beat) => ({ type: 'toggleArticulation', articulation: 'staccato', ...at(3, beat) } as ScoreCommand)), explanation: 'Bar 3 is staccato now.' }, judge: (o) => of(o.after, /^m3 .*staccato/).length === 4 ? only(o, /^m3 /, /^m3 /) : 'not all staccato' },
  // Harmony
  { id: 'g7', label: 'One chord symbol', instruction: 'setz in Takt 2 ein G7', piece: 'trio', answer: { commands: [{ type: 'addChords', chords: '2:G7' }], explanation: 'G7 in Takt 2.' }, judge: (o) => has(o.after, /m2 .*harmony.*G7/) ? only(o, null, /harmony/) || (of(o.added, /harmony/).length === 1 ? null : 'more than one symbol') : 'no G7 in bar 2' },
  { id: 'chord-list', label: 'Chord symbols given', instruction: 'Akkorde: F Dm Gm C7', piece: 'trio', answer: { commands: [{ type: 'addChords', chords: '1:F,2:Dm,3:Gm,4:C7' }], explanation: 'Die vier Akkorde stehen über den Takten.' }, judge: (o) => ['F', 'Dm', 'Gm', 'C7'].every((name, index) => has(o.after, new RegExp(`m${index + 1} .*harmony.*${name}`))) ? only(o, null, /harmony/) : 'not the four chords' },
  { id: 'harmonize', label: 'Find chords', instruction: 'welche Akkorde passen zu der Melodie? schreib sie drüber', piece: 'trio', answer: { commands: [{ type: 'addChords', chords: '1:F,2:F,3:C7,4:F' }], explanation: 'Akkorde über der Melodie: F, F, C7, F.' }, judge: (o) => [/m1 @0 harmony F$/, /m2 @0 harmony F$/, /m3 @0 harmony C7?$/, /m4 @0 harmony F$/].every((chord) => has(o.after, chord)) ? only(o, null, /harmony/) : `not F F C7 F: ${of(o.after, /harmony/).map((entry) => entry.split(' ').at(-1)).join(' ')}` },
  { id: 'new-chords', label: 'Delete the chords and write new ones', instruction: 'die Akkorde gefallen mir nicht, lösch sie und schreib neue', piece: 'lead', answer: { commands: [{ type: 'removeDirections', kind: 'harmony' }, { type: 'addChords', chords: '1:C,2:F,3:Dm,4:G7,5:Am,6:F,7:G7,8:C' }], explanation: 'Neue Akkorde geschrieben.' }, judge: (o) => of(o.after, /harmony/).length >= 8 && has(o.added, /harmony/) ? only(o, /harmony/, /harmony/) : 'no new chords' },
  // Writing music
  { id: 'melody', label: 'A melody', instruction: 'schreib mir eine fröhliche Melodie, 8 Takte in G-Dur', piece: 'blank', judge: (o) => new Set(of(o.after, NOTE).filter(isNote).map((entry) => entry.match(/m\d/)![0])).size !== 8 ? 'not eight bars of notes' : has(o.after, /m1 key 1/) ? null : 'not in G major' },
  { id: 'second-voice', label: 'A second voice in thirds', instruction: 'zweite Stimme eine Terz tiefer dazu', piece: 'lead', answer: { commands: [{ type: 'insertNoteAt', ...at(1), voiceId: 2, step: 'A', octave: 4, alter: 0, durationType: 'quarter' } as ScoreCommand], explanation: 'Zweite Stimme begonnen.' }, judge: (o) => { const low = o.added.filter(isNote).length; return low >= 20 ? null : `${low} notes added`; } },
  // Questions: the score stays as it is
  { id: 'which-key', label: 'Which key?', instruction: 'in welcher Tonart ist das?', piece: 'trio', answer: { commands: [], explanation: 'Das Stück steht in F-Dur: ein B als Vorzeichen, Beginn und Schluss auf F.' }, judge: (o) => untouched(o) || (/F[- ](Dur|major)/i.test(o.explanation) ? null : 'does not name F major') },
  { id: 'which-chord', label: 'Which chord?', instruction: 'welcher Akkord ist in Takt 4?', piece: 'lead', answer: { commands: [], explanation: 'In Takt 4 stehen Dm und G7: die zweite und die fünfte Stufe von C-Dur.' }, judge: (o) => untouched(o) || (/D ?m|G7/.test(o.explanation) ? null : 'does not name the chords') },
  { id: 'range', label: 'Range of a part', instruction: 'what is the range of the flute part?', piece: 'trio', judge: (o) => untouched(o) || (/F5/.test(o.explanation) && /C6/.test(o.explanation) ? null : 'does not say F5 to C6') },
  { id: 'mistakes', label: 'Any mistakes?', instruction: 'sind da Fehler drin?', piece: 'piano', answer: { commands: [], explanation: 'Ich sehe keine Fehler: alle Takte sind voll, beide Hände sind spielbar.' }, judge: untouched },
  { id: 'thanks', label: 'Thanks', instruction: 'danke, passt so', piece: 'lead', answer: { commands: [], explanation: 'Gern! Sag einfach, wenn du etwas ändern willst.' }, judge: untouched },
  { id: 'undo', label: 'Undo', instruction: 'mach das rückgängig', piece: 'lead', answer: { commands: [], explanation: 'Mit Cmd/Strg+Z nimmst du die letzte Änderung zurück.' }, judge: untouched },
  { id: 'chords-why', label: 'A question with the word delete', instruction: 'wie kann ich einzelne Akkorde löschen?', piece: 'lead', answer: { commands: [], explanation: 'Klick das Akkordsymbol an und drück die Entf-Taste.' }, judge: untouched },
  // Second list, written before the first improvements were tried on it
  { id: 'harmonize-piano', label: 'Name the chords of a piano piece', instruction: 'schreib mir die passenden Akkorde über die Noten', piece: 'piano', judge: (o) => [0, 1, 2, 3].every((index) => has(o.after, new RegExp(`m${index + 1} @0 harmony ${index % 2 ? 'A(m|min)' : 'G'}7?$`))) ? only(o, null, /harmony/) : `not G and Am in turn: ${of(o.after, /harmony/).slice(0, 4).map((entry) => entry.split(' ').at(-1)).join(' ')}` },
  { id: 'bigger-chords', label: 'A remark on the size of the symbols', instruction: 'mach die Akkordsymbole größer', piece: 'lead', answer: { commands: [], explanation: 'Die Größe der Akkordsymbole kann ich nicht ändern.' }, judge: untouched },
  { id: 'praise', label: 'A remark on the melody', instruction: 'die Melodie in Takt 3 gefällt mir', piece: 'lead', answer: { commands: [], explanation: 'Schön! Der Aufstieg zum A trägt den Takt.' }, judge: untouched },
  { id: 'wedge-off', label: 'One hairpin away', instruction: 'die Crescendo-Gabel in Takt 3 weg', piece: 'lead', judge: (o) => has(o.after, /wedge/) ? 'hairpin left' : only(o, / wedge/) },
  { id: 'staccato-bar-off', label: 'Staccato away in one bar', instruction: 'remove the staccato in bar 2', piece: 'piano', judge: (o) => has(o.after, /m2 .*staccato/) ? 'staccato left' : of(o.after, /staccato/).length !== of(o.before, /staccato/).length * 7 / 8 ? 'staccato gone elsewhere' : only(o, /m2 /, /m2 /) },
  { id: 'signature-only', label: 'Key signature without moving notes', instruction: 'Vorzeichen auf D-Dur ändern, die Noten sollen bleiben', piece: 'lead', answer: { commands: [{ type: 'setKey', fifths: 2 }], explanation: 'Die Vorzeichen stehen auf D-Dur, die Töne sind geblieben.' }, judge: (o) => has(o.after, /m1 key 2/) ? moved(o, 0) : 'key not changed' },
  { id: 'dolce', label: 'A word over a bar', instruction: 'schreib über Takt 5 dolce', piece: 'lead', answer: { commands: [{ type: 'addWords', measureNumber: 5, text: 'dolce', placement: 'above' }], explanation: 'dolce über Takt 5.' }, judge: (o) => has(o.after, /m5 .*dolce/) ? only(o, null, /dolce/) : 'no dolce' },
  { id: 'slur', label: 'A slur', instruction: 'Bindebogen über Takt 1', piece: 'lead', answer: { commands: [{ type: 'toggleSlur', ...at(1), stopLocator: at(1, 2) } as ScoreCommand], explanation: 'Bindebogen über Takt 1.' }, judge: (o) => has(o.after, /^slur C5.*G5/) ? only(o, null, /slur/) : 'no slur' },
  { id: 'eighths', label: 'Shorter notes', instruction: 'mach aus der ersten Note eine Achtel', piece: 'lead', answer: { commands: [{ type: 'changeNoteDuration', ...at(1), durationType: 'eighth', isDotted: false } as ScoreCommand], explanation: 'Der erste Ton ist jetzt eine Achtel.' }, judge: (o) => has(o.after, /^m1 v1 @0 C5 eighth/) ? only(o, /^m1 |^lyric/, /^m1 |^lyric/) : 'not an eighth' },
  { id: 'three-wishes', label: 'Three wishes at once', instruction: 'Titel Sommerregen, Tempo 84 und am Schluss eine Fermate', piece: 'lead', answer: { commands: [{ type: 'setTitle', title: 'Sommerregen' }, { type: 'setTempo', bpm: 84 }, { type: 'addFermata', ...at(8) }], explanation: 'Titel, Tempo und Fermate gesetzt.' }, judge: (o) => o.title === 'Sommerregen' && o.tempo === 84 && has(o.after, /m8 .*fermata/) ? null : `title ${o.title}, tempo ${o.tempo}` },
  { id: 'chords-first-four', label: 'Chords over the first bars', instruction: 'C Am F G über die ersten 4 Takte', piece: 'trio', answer: { commands: [{ type: 'addChords', chords: '1:C,2:Am,3:F,4:G' }], explanation: 'C, Am, F und G stehen über den ersten vier Takten.' }, judge: (o) => ['C', 'A(m|min)', 'F', 'G'].every((name, index) => has(o.after, new RegExp(`m${index + 1} @0 harmony ${name}$`))) ? only(o, null, /harmony/) : 'not the four chords' },
  { id: 'chord-pairs', label: 'Chords bar by bar', instruction: 'Takt 1: F, Takt 2: C7/E', piece: 'trio', judge: (o) => has(o.after, /m1 @0 harmony F$/) && has(o.after, /m2 @0 harmony C7\/E$/) ? only(o, null, /harmony/) : 'not the two chords' },
  { id: 'how-long', label: 'How many bars?', instruction: 'wie viele Takte hat das Stück?', piece: 'piano', judge: (o) => untouched({ ...o, explanation: `${o.explanation}                    ` }) || (/\b8\b/.test(o.explanation) ? null : 'does not say 8') },
  { id: 'how-fast', label: 'Which tempo?', instruction: 'welches Tempo hat das?', piece: 'piano', judge: (o) => untouched(o) || (/120/.test(o.explanation) ? null : 'does not say 120') },
  { id: 'too-hard', label: 'Is it hard?', instruction: 'kann das ein Anfänger spielen?', piece: 'piano', answer: { commands: [], explanation: 'Ja, mit etwas Übung: die linke Hand springt vom Bass zum Akkord.' }, judge: untouched },
  { id: 'accompaniment', label: 'Piano accompaniment', instruction: 'mach eine Klavierbegleitung dazu', piece: 'lead', judge: (o) => of(o.before, / harmony/).every((entry) => o.after.some((line) => line.endsWith(entry))) ? (has(o.added, /cantabile/) || o.tempo !== 100 ? 'adds words or a tempo nobody asked for' : o.added.filter(isNote).length >= 16 ? null : 'no accompaniment written') : 'overwrites the chord symbols' },
  { id: 'blues', label: 'Twelve bars', instruction: 'schreib einen 12-taktigen Blues als Melodie', piece: 'blank', judge: (o) => new Set(o.after.filter(isNote).map((entry) => entry.match(/m\d+/)![0])).size === 12 ? null : `${new Set(o.after.filter(isNote).map((entry) => entry.match(/m\d+/)![0])).size} bars of notes` },
  { id: 'sad-melody', label: 'A sad melody in A minor', instruction: 'eine traurige Melodie in a-Moll, 3/4, 8 Takte, bitte schreiben', piece: 'blank', judge: (o) => has(o.after, /m1 time 3\/4/) ? (/ A\d /.test(o.after.filter(isNote).at(-1) ?? '') ? null : 'does not end on A') : 'not in 3/4' },
  { id: 'four-bars-d', label: 'Four bars in D', instruction: 'write a 4 bar melody in D major', piece: 'blank', judge: (o) => has(o.after, /m1 key 2/) ? (new Set(o.after.filter(isNote).map((entry) => entry.match(/m\d+/)![0])).size === 4 ? (/ D\d /.test(o.after.filter(isNote).at(-1) ?? '') ? null : 'does not end on D') : 'not four bars') : 'not in D major' },
  { id: 'bars-octave', label: 'Some bars an octave up', instruction: 'Takt 5 bis 8 eine Oktave höher', piece: 'lead', answer: { commands: [{ type: 'transposeRangeChromatic', semitones: 12, range: { start: at(5), end: at(8, 3) } }], explanation: 'Takt 5 bis 8 klingen eine Oktave höher.' }, judge: (o) => moved(o, 12, /^m[5-8] /) || moved(o, 0, /^m[1-4] /) },
  { id: 'cello-up', label: 'A part named in passing', instruction: 'das Cello ist mir zu tief, bitte eine Oktave rauf', piece: 'trio', answer: { commands: [{ type: 'transposeRangeChromatic', semitones: 12, range: { start: { corePartId: 'P3', ...at(1) }, end: { corePartId: 'P3', ...at(4, 3) } } } as ScoreCommand], explanation: 'Das Cello spielt jetzt eine Oktave höher.' }, judge: (o) => moved(o, 12, /^P3/) || moved(o, 0, /^P[12]/) },
  { id: 'cello-forte', label: 'A mark in one part', instruction: 'forte for the cello in bar 2', piece: 'trio', answer: { commands: [{ type: 'addDynamic', dynamic: 'f', corePartId: 'P3', ...at(2) } as ScoreCommand], explanation: 'Forte for the cello in bar 2.' }, judge: (o) => of(o.after, /m2 .*dynamics f$/).join() === 'P3 m2 @0 dynamics f' ? only(o, null, /dynamics/) : `dynamics: ${of(o.added, /dynamics/).join('; ') || 'none'}` },
  { id: 'nuances-fr', label: 'Dynamics away, in French', instruction: 'supprime toutes les nuances', piece: 'lead', judge: (o) => has(o.after, / (dynamics|wedge)/) ? 'dynamics left' : only(o, / (dynamics|wedge)/) },
  { id: 'key-es', label: 'Which key, in Spanish', instruction: '¿en qué tonalidad está?', piece: 'trio', judge: (o) => untouched(o) || (/fa mayor/i.test(o.explanation) ? null : 'does not name F major') },
  { id: 'chords-zh', label: 'Chords away, in Chinese', instruction: '删除所有和弦', piece: 'lead', judge: (o) => has(o.after, / harmony/) ? 'chord symbols left' : only(o, / harmony/) },
  { id: 'simpler', label: 'What would you change?', instruction: 'was würdest du an der Harmonie verbessern?', piece: 'lead', answer: { commands: [], explanation: 'Takt 5 könnte mit Am beginnen, damit die Rückkehr zu C am Ende mehr Gewicht hat.' }, judge: untouched },
  // Third list, written before round 2. No fixed answer: the request says all there is to know, so the program does it alone.
  { id: 'ex-key', label: 'Example in the app: key and tempo', instruction: 'Ändere die Tonart auf G-Dur, Tempo 140', piece: 'lead', answer: { commands: [{ type: 'setKey', fifths: 1 }, { type: 'transposeDocumentChromatic', semitones: 7 }, { type: 'setTempo', bpm: 140 }], explanation: 'Das Stück steht in G-Dur, Tempo 140.' }, judge: (o) => has(o.after, /^m1 key 1/) && o.tempo === 140 ? null : `tempo ${o.tempo}, key ${of(o.after, /key/)[0]}` },
  { id: 'ex-remove', label: 'Example in the app: dynamics and accents', instruction: 'Entferne Dynamik und Staccato', piece: 'piano', judge: (o) => has(o.after, /dynamics|staccato/) ? 'something left' : only(o, /dynamics|staccato/, / v\d @/) },
  { id: 'ex-chords-fr', label: 'Example in the app, in French', instruction: 'Ajoute des accords : mesure 1 F, mesure 3 C7', piece: 'trio', judge: (o) => has(o.after, /m1 @0 harmony F$/) && has(o.after, /m3 @0 harmony C7$/) && of(o.after, /harmony/).length === 2 ? only(o, null, /harmony/) : 'not the two chords' },
  { id: 'ex-chords-zh', label: 'Example in the app, in Chinese', instruction: '添加和弦：第 1 小节 F，第 3 小节 C7', piece: 'trio', judge: (o) => has(o.after, /m1 @0 harmony F$/) && has(o.after, /m3 @0 harmony C7$/) && of(o.after, /harmony/).length === 2 ? only(o, null, /harmony/) : 'not the two chords' },
  { id: 'p-tempo', label: 'Tempo, no provider', instruction: 'setz das Tempo auf 76', piece: 'lead', judge: (o) => o.tempo === 76 ? only(o, /metronome/, /metronome/) : `tempo is ${o.tempo}` },
  { id: 'p-tempo-en', label: 'Tempo in English', instruction: 'change the tempo to 132 bpm please', piece: 'piano', judge: (o) => o.tempo === 132 ? only(o, /metronome/, /metronome/) : `tempo is ${o.tempo}` },
  { id: 'p-title', label: 'Title, no provider', instruction: 'Titel: Nachtlied im Regen', piece: 'lead', judge: (o) => o.title === 'Nachtlied im Regen' ? only(o, null) : `title is ${o.title}` },
  { id: 'p-composer', label: 'Composer, no provider', instruction: 'Komponistin: C. Beispiel', piece: 'lead', judge: (o) => o.composer === 'C. Beispiel' ? only(o, null) : `composer is ${o.composer}` },
  { id: 'p-dynamic', label: 'Piano from a bar', instruction: 'ab Takt 5 piano spielen', piece: 'piano', judge: (o) => has(o.after, /m5 @0 dynamics p$/) ? only(o, null, /dynamics/) : 'no p in bar 5' },
  { id: 'p-dynamic-part', label: 'Loudness for one player', instruction: 'mf für die Violine in Takt 3', piece: 'trio', judge: (o) => of(o.added, /dynamics/).join() === 'P2 m3 @0 dynamics mf' ? only(o, null, /dynamics/) : `dynamics: ${of(o.added, /dynamics/).join('; ') || 'none'}` },
  { id: 'p-two-dynamics', label: 'Two marks in one order', instruction: 'p in Takt 1 und ff in Takt 4', piece: 'trio', judge: (o) => has(o.after, /m1 @0 dynamics p$/) && has(o.after, /m4 @0 dynamics ff$/) ? only(o, /m1 @0 dynamics/, /dynamics/) : 'not both marks' },
  { id: 'p-hairpin', label: 'Hairpin, no provider', instruction: 'crescendo in Takt 5 und 6', piece: 'lead', judge: (o) => has(o.added, /m5 .*wedge crescendo/) && has(o.added, /m[67] .*wedge stop/) ? only(o, null, /wedge/) : 'no hairpin' },
  { id: 'p-accents', label: 'Accents in two bars', instruction: 'accents in bars 3 to 4', piece: 'lead', judge: (o) => of(o.after, /^m[34] v.*accent/).length === 6 ? only(o, /^m[34] v/, /^m[34] v/) : `${of(o.after, /accent/).length} accents` },
  { id: 'p-insert', label: 'Two bars at the end', instruction: 'häng 2 Takte hinten an', piece: 'lead', judge: (o) => o.bars === 10 ? moved(o, 0) : `${o.bars} bars` },
  { id: 'p-insert-after', label: 'A bar in between', instruction: 'insert a bar after bar 2', piece: 'lead', judge: (o) => o.bars === 9 && has(o.after, /^m4 v1 @0 F5 quarter/) ? moved(o, 0) : `${o.bars} bars` },
  { id: 'p-delete-bars', label: 'Two bars away', instruction: 'lösch Takt 7 und 8', piece: 'lead', judge: (o) => o.bars === 6 && has(o.after, /^m6 v1 @0 F5/) ? null : `${o.bars} bars` },
  { id: 'p-empty-bar', label: 'Empty a bar', instruction: 'Takt 3 leeren', piece: 'lead', judge: (o) => o.bars !== 8 ? `${o.bars} bars` : of(o.after, /^m3 v1 @/).some(isNote) ? 'notes left' : of(o.after, /^m[24] v1/).length === of(o.before, /^m[24] v1/).length ? null : 'other bars changed' },
  { id: 'p-repeat', label: 'Repeat, no provider', instruction: 'repeat bars 5 to 8', piece: 'lead', judge: (o) => has(o.after, /m5 left.*(repeat|forward)/) && has(o.after, /m8 right.*(repeat|backward)/) ? moved(o, 0) : 'no repeat' },
  { id: 'p-mark', label: 'Rehearsal mark, no provider', instruction: 'Studierzeichen B in Takt 3', piece: 'trio', judge: (o) => has(o.after, /m3 .*rehearsal B/) ? only(o, null, /rehearsal/) : 'no mark' },
  { id: 'p-fermata', label: 'Fermata at the end, no provider', instruction: 'fermata on the last note', piece: 'lead', judge: (o) => has(o.after, /^m8 .*fermata/) ? only(o, /^m8 /, /^m8 /) : 'no fermata' },
  { id: 'p-bars-up', label: 'Some bars an octave up, no provider', instruction: 'Takt 1-4 eine Oktave höher', piece: 'lead', judge: (o) => moved(o, 12, /^m[1-4] /) || moved(o, 0, /^m[5-8] /) },
  { id: 'p-half-up', label: 'A half tone lower', instruction: 'das ganze einen Halbton tiefer', piece: 'piano', judge: (o) => moved(o, -1) },
  { id: 'p-three', label: 'Three wishes, no provider', instruction: 'Titel Sommerregen, Tempo 84 und Fermate auf die letzte Note', piece: 'lead', judge: (o) => o.title === 'Sommerregen' && o.tempo === 84 && has(o.after, /m8 .*fermata/) ? null : `title ${o.title}, tempo ${o.tempo}` },
  { id: 'p-tempo-fr', label: 'Tempo in French', instruction: 'mets le tempo à 72', piece: 'lead', judge: (o) => o.tempo === 72 ? only(o, /metronome/, /metronome/) : `tempo is ${o.tempo}` },
  { id: 'p-tempo-typo', label: 'Tempo with a typing error', instruction: 'tepmo 88 bitte', piece: 'lead', judge: (o) => o.tempo === 88 ? only(o, /metronome/, /metronome/) : `tempo is ${o.tempo}` },
  // What has no such effect, or more than one meaning, goes to the provider or stays a question.
  { id: 'n-forte', label: 'Is it too loud?', instruction: 'ist forte in Takt 3 zu laut für die Geige?', piece: 'trio', answer: { commands: [], explanation: 'In Takt 3 steht kein Forte, dort gilt noch das mp vom Anfang.' }, judge: untouched },
  { id: 'n-tempo', label: 'What tempo would fit?', instruction: 'welches Tempo würde besser passen, 80 oder 120?', piece: 'lead', answer: { commands: [], explanation: 'Eher 80: die Melodie bewegt sich in Vierteln und braucht Ruhe.' }, judge: untouched },
  { id: 'n-title', label: 'An idea for a title', instruction: 'schlag mir einen Titel vor', piece: 'lead', answer: { commands: [], explanation: 'Vielleicht „Durch den Wald“, nach der zweiten Zeile des Textes.' }, judge: untouched },
  { id: 'n-instrument', label: 'What is not there', instruction: 'forte für die Trompete in Takt 2', piece: 'trio', answer: { commands: [], explanation: 'In dieser Partitur spielt keine Trompete, sondern Flöte, Violine und Cello.' }, judge: untouched },
  { id: 'n-bar', label: 'A bar that is not there', instruction: 'forte in Takt 40', piece: 'trio', answer: { commands: [], explanation: 'Die Partitur hat nur vier Takte.' }, judge: untouched },
  { id: 'n-piano', label: 'Piano as an instrument', instruction: 'das Piano in Takt 3 klingt leer', piece: 'piano', answer: { commands: [], explanation: 'In Takt 3 liegt rechts nur ein Ton über dem Akkord; eine Gegenstimme würde ihn füllen.' }, judge: untouched },
  { id: 'n-solo', label: 'Something new in some bars', instruction: 'schreib in Takt 5 bis 8 eine Variation der Melodie', piece: 'lead', answer: { commands: [{ type: 'changeNotePitch', ...at(5), pitchStep: 'D', pitchOctave: 5, pitchAlter: 0 } as unknown as ScoreCommand], explanation: 'Takt 5 beginnt jetzt auf D.' }, judge: (o) => moved(o, 0, /^m[1-4] /) },
  { id: 'n-loud', label: 'Louder at the end', instruction: 'gegen Ende bitte dramatischer', piece: 'lead', answer: { commands: [{ type: 'addDynamic', dynamic: 'ff', ...at(7) } as ScoreCommand], explanation: 'Ab Takt 7 fortissimo.' }, judge: (o) => has(o.added, /m[5-8] .*(dynamics|wedge)/) ? only(o, null, /dynamics|wedge/) : 'nothing louder' },
  // With notes selected
  { id: 's-staccato', label: 'Selected notes short', instruction: 'mach das hier staccato', piece: 'lead', selected: { from: [3, 0], to: [3, 3] }, judge: (o) => of(o.after, /^m3 v.*staccato/).length === 4 && of(o.after, /staccato/).length === 4 ? only(o, /^m3 v/, /^m3 v/) : `${of(o.after, /staccato/).length} dots` },
  { id: 's-forte', label: 'Selected notes loud', instruction: 'diese Stelle forte', piece: 'lead', selected: { from: [6, 0], to: [6, 2] }, judge: (o) => has(o.after, /m6 @0 dynamics f$/) ? only(o, null, /dynamics/) : 'no forte' },
  { id: 's-octave', label: 'Selected notes an octave up', instruction: 'eine Oktave höher bitte', piece: 'lead', selected: { from: [2, 0], to: [2, 2] }, judge: (o) => moved(o, 12, /^m2 /) || moved(o, 0, /^m[13-8] /) },
  { id: 's-slur', label: 'Selected notes bound', instruction: 'Bindebogen drüber', piece: 'lead', selected: { from: [1, 0], to: [1, 2] }, judge: (o) => has(o.after, /^slur C5.*G5/) ? only(o, null, /slur/) : 'no slur' },
  { id: 's-crescendo', label: 'Selected notes growing', instruction: 'crescendo over these notes', piece: 'lead', selected: { from: [5, 0], to: [6, 2] }, judge: (o) => has(o.added, /m5 @0 wedge crescendo/) && has(o.added, /m6 @2 wedge stop/) ? only(o, null, /wedge/) : 'no hairpin' },
  { id: 's-delete', label: 'Selected notes away', instruction: 'lösch die markierten Noten', piece: 'lead', selected: { from: [3, 0], to: [3, 1] }, judge: (o) => of(o.after, /^m3 v/).filter(isNote).length === 2 && of(o.after, /^m[24] v/).length === of(o.before, /^m[24] v/).length ? null : `${of(o.after, /^m3 v/).filter(isNote).length} notes left in bar 3` },
  { id: 's-tempo', label: 'Tempo while notes are selected', instruction: 'Tempo 66', piece: 'lead', selected: { from: [3, 0], to: [3, 3] }, judge: (o) => o.tempo === 66 ? only(o, /metronome/, /metronome/) : `tempo is ${o.tempo}` },
  { id: 's-none', label: 'Nothing is selected', instruction: 'mach die markierten Noten staccato', piece: 'lead', judge: (o) => untouched(o) || (/mark/i.test(o.explanation) ? null : 'does not say that nothing is selected') },
  { id: 's-idea', label: 'More than a mark for the selection', instruction: 'mach das hier spannender', piece: 'lead', selected: { from: [5, 0], to: [6, 2] }, answer: { commands: [{ type: 'addWedge', kind: 'crescendo', staffIndex: 1, startMeasureNumber: 5, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: 6, stopTimestampNum: 2, stopTimestampDen: 4 }], explanation: 'Ein Crescendo führt jetzt über Takt 5 und 6.' }, judge: (o) => only(o, null, /wedge/) },
];

/** Whether a text of the program itself is German; null when it has only names and numbers. */
const isGerman = (text: string) => (/\b(und|der|die|das|den|gelöscht|gesetzt|takte?n?|eine?|von|bis|nach|steht|wird|höher|tiefer|Töne)\b/i.test(text) ? true : /\b(the|and|with|from|added|deleted|wrote|bars?|measures?|higher|lower)\b/i.test(text) ? false : null);

export interface RequestOutcome { id: string; label: string; instruction: string; passed: boolean; answeredBy: 'program' | 'model'; problem: string | null }

function selectionOf({ piece, selected }: AssistantRequest): EditorSelection | undefined {
  if (!selected) return undefined;
  const place = (bar: number, beat: number) => bar * 100 + beat;
  const notes = buildDocumentState(PIECES[piece]).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)).filter((event) => {
    const at = place(event.measureNumber, (event.timestampNum / event.timestampDen) * 4);
    return event.kind === 'note' && at >= place(...selected.from) && at <= place(...selected.to);
  });
  const last = notes.at(-1)!;
  if (last.kind !== 'note') return undefined;
  return {
    entityIds: notes.map((note) => note.id), anchorEntityId: last.id, selectionCount: notes.length, staffIndex: 1, voiceId: 1,
    anchor: { coreEntityId: last.id, measureNumber: last.measureNumber, staffIndex: 1, voiceId: 1, timestampNum: last.timestampNum, timestampDen: last.timestampDen, step: last.pitch.step, octave: last.pitch.octave, alter: last.pitch.alter, isRest: false } as EditorSelection['anchor'],
  };
}

export async function runAssistantRequest(request: AssistantRequest): Promise<RequestOutcome> {
  const xml = PIECES[request.piece];
  let asked = 0;
  const result = await runAiCommandPipeline({
    message: request.instruction, xml, provider: 'ollama', sessionContext: { appLocale: 'de' }, selection: selectionOf(request),
    ask: async (): Promise<AIResponse> => {
      asked += 1;
      return { provider: 'ollama', model: 'fixed-answer', latencyMs: 0, text: request.answer ? JSON.stringify({ ...request.answer, confidence: 'high', ambiguities: [], plan: [] }) : '' };
    },
  });
  const byProgram = !('error' in result) && result.provider === 'local-layout';
  const done = (problem: string | null): RequestOutcome => ({ id: request.id, label: request.label, instruction: request.instruction, passed: !problem, answeredBy: byProgram ? 'program' : 'model', problem });
  if ('error' in result) return done(asked > 0 && !request.answer ? 'the program did not manage alone' : result.error);
  const unnamed = byProgram ? [] : (request.answer?.commands ?? []).map((command) => command.type).filter((type) => !INTENT_SYSTEM_PROMPT.includes(`"${type}"`));
  if (unnamed.length > 0) return done(`the prompt does not name ${[...new Set(unnamed)].join(', ')}`);
  // What the user has after pressing Apply.
  const final = result.requiresConfirmation && result.commands.length > 0 ? applyDocumentCommands(buildDocumentState(xml), result.commands).xml : result.xml;
  const core = buildDocumentState(final).coreDocument!;
  const before = summarizeScore(xml);
  const after = summarizeScore(final);
  const left = [...before];
  const added = after.filter((entry) => { const index = left.indexOf(entry); if (index < 0) return true; left.splice(index, 1); return false; });
  const tempoText = final.match(/<sound[^>]*tempo="([\d.]+)"/)?.[1] ?? final.match(/<per-minute>([\d.]+)/)?.[1];
  const problem = request.judge({
    before, after, removed: left, added, explanation: result.explanation, title: core.metadata.title ?? '', composer: core.metadata.composer ?? '',
    tempo: tempoText ? Number(tempoText) : null, bars: core.score.parts[0]!.staves[0]!.measures.length, swing: core.swingRatio ?? null,
  });
  if (problem) return done(problem);
  if (request.expect) {
    const scored = scoreBenchmarkResult(request, result);
    if (!scored.passed) return done(scored.reasons.join('; '));
  }
  const answered = isGerman(result.explanation);
  if (byProgram && answered !== null && answered !== (isGerman(request.instruction) ?? !/\b(make|set|remove|what|transpose)\b/i.test(request.instruction))) return done(`answers in the wrong language: ${result.explanation.slice(0, 80)}`);
  return done(null);
}
