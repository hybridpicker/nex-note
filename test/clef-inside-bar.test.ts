import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { resolveClefAtMeasure } from '../src/score-input/staff-pitch.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const note = (step: string, octave: number, duration: number, type: string, extra = '') => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration>${extra || '<voice>1</voice>'}<type>${type}</type></note>`;
const bass = (number = '') => `<attributes><clef${number}><sign>F</sign><line>4</line></clef></attributes>`;
const score = (first: string, second = note('C', 3, 8, 'whole')) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Cello</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${first}</measure><measure number="2">${second}</measure></part></score-partwise>`;
const HALVES = note('C', 5, 4, 'half') + note('C', 3, 4, 'half');
const INSIDE = score(note('C', 5, 4, 'half') + bass() + note('C', 3, 4, 'half'));

const run = (xml: string, ...commands: ScoreCommand[]) => {
  const state = applyDocumentCommands(buildDocumentState(xml), commands);
  assert.deepEqual(state.diagnostics.filter((entry) => entry.level !== 'info'), []);
  return state;
};
/** The first bar as a row of tags: C5, F-clef, C3. */
const row = (xml: string, bar = 1) => [...xml.match(new RegExp(`<measure number="${bar}".*?</measure>`, 's'))![0].matchAll(/<sign>(.*?)<\/sign>|<step>(.*?)<\/step>\s*(?:<alter>.*?<\/alter>\s*)?<octave>(.*?)<\/octave>/g)]
  .map(([, sign, step, octave]) => (sign ? `${sign}-clef` : `${step}${octave}`));
const words: ScoreCommand = { type: 'addWords', text: 'dolce', measureNumber: 2, staffIndex: 1 };
const clefAt = (state: ReturnType<typeof run>, bar: number, timestampNum = 0) => resolveClefAtMeasure(state.coreDocument, bar, 1, { timestampNum, timestampDen: 4 }).sign;

test('a clef inside a bar stays before its note when the score is edited', () => {
  const state = run(INSIDE, words);
  assert.deepEqual(row(state.xml), ['G-clef', 'C5', 'F-clef', 'C3']);
  assert.deepEqual(row(run(state.xml, words).xml), ['G-clef', 'C5', 'F-clef', 'C3']);
  assert.deepEqual([clefAt(state, 1, 0), clefAt(state, 1, 1), clefAt(state, 1, 2), clefAt(state, 2)], ['G', 'G', 'F', 'F']);
});

test('a clef set on a note inside a bar begins there, and the clef of before takes it away again', () => {
  const set = (sign: 'F' | 'G', line: 2 | 4): ScoreCommand => ({ type: 'setClef', sign, line, measureNumber: 1, staffIndex: 1, timestampNum: 2, timestampDen: 4 });
  const state = run(score(HALVES), set('F', 4));
  assert.deepEqual(row(state.xml), ['G-clef', 'C5', 'F-clef', 'C3']);
  assert.deepEqual(row(run(state.xml, set('G', 2)).xml), ['G-clef', 'C5', 'C3']);
  assert.deepEqual(row(run(state.xml, { type: 'removeClefChange', measureNumber: 1, staffIndex: 1 }).xml), ['C5', 'C3']);
});

test('a clef after the last note belongs to the next bar', () => {
  const state = run(score(HALVES + bass()), words);
  assert.deepEqual(row(state.xml), ['G-clef', 'C5', 'C3']);
  assert.deepEqual(row(state.xml, 2), ['F-clef', 'C3']);
});

test('the clef keeps its place when no note begins there, and follows the music when its bar is deleted', () => {
  const longer = run(INSIDE, { type: 'changeNoteDuration', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, durationType: 'whole', isDotted: false });
  assert.equal(clefAt(run(longer.xml, words), 1, 2), 'F');
  assert.equal(clefAt(run(longer.xml, words), 1, 0), 'G');
  assert.deepEqual(row(run(INSIDE, { type: 'deleteMeasure', measureNumber: 1 }).xml), ['F-clef', 'C3']);
});

test('on the second staff of a piano, in its own voice', () => {
  const upper = note('C', 5, 8, 'whole', '<voice>1</voice>').replace('</note>', '<staff>1</staff></note>');
  const lower = [note('C', 3, 4, 'half', '<voice>5</voice>'), note('C', 5, 4, 'half', '<voice>5</voice>')].map((text) => text.replace('</note>', '<staff>2</staff></note>'));
  const treble = '<attributes><clef number="2"><sign>G</sign><line>2</line></clef></attributes>';
  const piano = score(`${upper}<backup><duration>8</duration></backup>${lower[0]}${treble}${lower[1]}`)
    .replace('<clef><sign>G</sign><line>2</line></clef>', '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>');
  assert.deepEqual(row(run(piano, words).xml), ['G-clef', 'F-clef', 'C5', 'C3', 'G-clef', 'C5']);
});

test('the clefs go with the music when the bars change their length or a note is inserted before them', () => {
  const quarter = (step: string, octave: number) => note(step, octave, 2, 'quarter');
  const music = score(note('C', 5, 4, 'half') + bass() + quarter('C', 3) + quarter('D', 3), quarter('E', 3) + bass().replace('F</sign><line>4', 'G</sign><line>2') + quarter('C', 5) + note('C', 5, 4, 'half'));
  const bars = (state: ReturnType<typeof run>) => state.coreDocument!.score.parts[0]!.staves[0]!.measures.map((measure) => row(state.xml, measure.measureNumber).join(' '));
  assert.deepEqual(bars(run(music, { type: 'setTimeSignature', beats: 2, beatType: 4 })), ['G-clef C5', 'F-clef C3 D3', 'E3 G-clef C5', 'C5']);
  assert.deepEqual(bars(run(music, { type: 'setTimeSignature', beats: 6, beatType: 4 })), ['G-clef C5 F-clef C3 D3 E3 G-clef C5', 'C5']);
  const back = run(run(music, { type: 'setTimeSignature', beats: 2, beatType: 4 }).xml, { type: 'setTimeSignature', beats: 4, beatType: 4 });
  assert.deepEqual(bars(back), ['G-clef C5 F-clef C3 D3', 'E3 G-clef C5 C5']);
  const place = { measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 8 };
  assert.deepEqual(bars(run(music, { type: 'insertNoteAt', ...place, step: 'A', octave: 4, alter: 0, durationType: 'quarter' }))[0], 'G-clef A4 C5 F-clef C3');
});

test('each staff of a piano keeps the clef it was given', () => {
  const bar = (step: string, octave: number, staff: number) => note(step, octave, 8, 'whole', `<voice>${staff}</voice>`).replace('</note>', `<staff>${staff}</staff></note>`);
  const both = `${bar('C', 5, 1)}<backup><duration>8</duration></backup>${bar('C', 3, 2)}`;
  const piano = score(both, both).replace('<clef><sign>G</sign><line>2</line></clef>', '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>');
  const clefs = (xml: string) => [1, 2].map((number) => [...xml.match(new RegExp(`<measure number="${number}".*?</measure>`, 's'))![0].matchAll(/<clef number="(\d)">\s*<sign>(\w)/g)].map((clef) => clef[1]! + clef[2]!).join(' '));
  const set = (staffIndex: number, measureNumber: number): ScoreCommand => ({ type: 'setClef', sign: 'C', line: 3, measureNumber, staffIndex });
  assert.deepEqual(clefs(run(piano, set(1, 1)).xml), ['1C 2F', '']);
  const second = run(piano, set(1, 2), set(2, 2));
  assert.deepEqual(clefs(second.xml), ['1G 2F', '1C 2C']);
  assert.deepEqual(clefs(run(second.xml, { type: 'removeClefChange', measureNumber: 2, staffIndex: 1 }).xml), ['1G 2F', '2C']);
});
