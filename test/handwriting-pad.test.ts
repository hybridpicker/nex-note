import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { firstEmptyBar, padBarsOf, padCommands, padStaffAt, readPadBar, rubOut, type PadBar, type PadBox, type PadCorrection, type PadMode } from '../src/score-input/handwriting/pad.ts';
import { loadHandwritingRecognizer, type InkStroke } from '../src/score-input/handwriting/read-handwriting.ts';

const line = (from: [number, number], to: [number, number], steps = 16): InkStroke => Array.from({ length: steps + 1 }, (_, index) => [
  from[0] + ((to[0] - from[0]) * index) / steps, from[1] + ((to[1] - from[1]) * index) / steps,
]);
const head = (x: number, y: number): InkStroke => [[-0.5, 0.3], [0.5, -0.3], [-0.45, 0.4], [0.55, -0.2], [-0.35, 0.45], [0.5, 0]].flatMap(([dx, dy], index, all) => (
  index === 0 ? [[x + dx!, y + dy!] as [number, number]] : line([x + all[index - 1]![0]!, y + all[index - 1]![1]!], [x + dx!, y + dy!], 6).slice(1)
));
const quarter = (x: number, y: number) => [head(x, y), line([x + 0.55, y], [x + 0.6, y - 3.4])];
const slash = (x: number) => line([x - 1, 3], [x + 1, 1.1]);
const read = async (strokes: InkStroke[], mode: PadMode = 'auto', corrections: PadCorrection[] = []) => readPadBar(strokes, 64, await loadHandwritingRecognizer(), mode, corrections);
const say = (bar: PadBar) => bar.events.map((event) => `${event.type === 'note' ? '' : event.type}${event.base}${event.dots ? '.' : ''}${event.type === 'note' ? `@${event.heads.map((entry) => `${entry.pos}${entry.accidental ?? ''}`).join()}` : ''}`).join(' ');

const rest = '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>';
const note = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
const score = (bars: string[], fifths = 0, clef = '<sign>G</sign><line>2</line>') => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => `<measure number="${index + 1}">${index === 0 ? `<attributes><divisions>4</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef>${clef}</clef></attributes>` : ''}${bar}</measure>`).join('')}</part></score-partwise>`;
const FOUR = ['G', 'A', 'B', 'G'].map((step) => note(step, 4)).join('');
function insert(xml: string, measureNumber: number, bars: PadBar[]) {
  const state = buildDocumentState(xml);
  const target = { corePartId: state.coreDocument!.score.parts[0]!.id, staffIndex: 1, voiceId: 1, measureNumber };
  const result = applyDocumentCommands(state, padCommands(state.coreDocument!, target, bars));
  assert.deepEqual(result.diagnostics.filter((entry) => entry.code.endsWith('_rejected')), []);
  return buildDocumentState(result.xml).coreDocument!.score.parts[0]!.staves[0]!.measures.map((bar) => (
    bar.voices[0]!.events.map((event) => `${event.kind === 'rest' ? 'r' : event.notehead === 'slash' ? 'slash' : `${event.pitch.step}${{ 1: '#', [-1]: 'b' }[event.pitch.alter] ?? ''}${event.pitch.octave}`}:${event.durationType}`).join(' ')
  ));
}

test('slashes and notes are read while the bar is still being written, and no rest is made up', async () => {
  for (let count = 1; count <= 4; count += 1) {
    const places = [3, 8, 13, 18].slice(0, count);
    assert.equal(say(await read(places.map(slash))), places.map(() => 'slash16').join(' '));
    assert.equal(say(await read(places.flatMap((x, index) => quarter(x, 3 - index / 2)))), places.map((_, index) => `16@${6 - index}`).join(' '));
  }
});

test('a slash drawn fat, to and fro or as two lines, is one slash; a filled head stays a note', async () => {
  const fro = (x: number): InkStroke => [...line([x - 0.9, 3.1], [x + 0.9, 0.9]), ...line([x + 0.9, 0.9], [x - 0.7, 3.1])];
  const zigzag = (x: number): InkStroke => [...fro(x), ...line([x - 0.7, 3.1], [x + 1.1, 1])];
  const double = (x: number) => [line([x - 0.9, 3.1], [x + 0.9, 0.9]), line([x - 0.65, 3.15], [x + 1.15, 0.95])];
  const four = 'slash16 slash16 slash16 slash16';
  for (const draw of [(x: number) => [fro(x)], (x: number) => [zigzag(x)], double]) {
    assert.equal(say(await read([3, 8, 13, 18].flatMap(draw))), four);
  }
  assert.equal(say(await read([...quarter(3, 3), fro(9)])), '16@6 slash16');
});

test('slashes of any slant keep their stems and beams', async () => {
  for (const half of [0.5, 0.9, 1.3]) {
    const stemmed = (x: number) => [line([x - half, 3.1], [x + half, 0.9]), line([x - half, 3.1], [x - half, 6])];
    const bar = [...stemmed(3), ...stemmed(8.5), ...stemmed(13), line([8.4 - half, 6], [13 - half, 6]), ...stemmed(19)];
    assert.equal(say(await read(bar)), 'slash16 slash8 slash8 slash16', `slant ${half}`);
  }
});

test('the writer says what is written: slashes are never notes, notes are never slashes', async () => {
  assert.equal(say(await read([...quarter(3, 3), slash(9)], 'slashes')), 'slash16 slash16');
  assert.equal(say(await read([slash(3), slash(9)], 'notes')), '16@4 16@4');
});

test('a correction stays with its sign when more is written, and can take the sign away', async () => {
  const first = await read(quarter(3, 3));
  const { x, ...event } = first.events[0]!;
  const fix: PadCorrection = { x, event: { ...event, heads: [{ pos: 5, accidental: 'sharp' }] } };
  assert.equal(say(await read([...quarter(3, 3), ...quarter(9, 2)], 'auto', [fix])), '16@5sharp 16@4');
  assert.equal(say(await read([...quarter(3, 3), ...quarter(9, 2)], 'auto', [{ x, event: null }])), '16@4');
});

test('inserted bars take the key, are filled with rests, and bars without ink stay', async () => {
  const notes = await read([...quarter(3, 0), ...quarter(9, 1.5)]);
  assert.deepEqual(insert(score([FOUR, FOUR, rest], 1), 1, [notes, await read([]), await read([3, 8, 13, 18].map(slash))]), [
    'F#5:quarter C5:quarter r:half', 'G4:quarter A4:quarter B4:quarter G4:quarter', 'slash:quarter slash:quarter slash:quarter slash:quarter',
  ]);
});

test('bars behind the end of the score are added', async () => {
  const bar = await read([3, 8, 13, 18].map(slash));
  const four = 'slash:quarter slash:quarter slash:quarter slash:quarter';
  assert.deepEqual(insert(score([FOUR]), 1, [bar, bar, bar]), [four, four, four]);
});

test('writing begins at the first empty bar; drum staves are left out', () => {
  assert.equal(firstEmptyBar(buildDocumentState(score([FOUR, rest, rest])).coreDocument!), 2);
  const drums = buildDocumentState(score([FOUR], 0, '<sign>percussion</sign>')).coreDocument!;
  assert.equal(padStaffAt(drums, { corePartId: drums.score.parts[0]!.id, staffIndex: 1, voiceId: 1, measureNumber: 1 }), null);
});

test('strokes that touch stay in one bar, and a zigzag rubs out what it covers', () => {
  const boxes: PadBox[] = [0, 400].map((left) => ({ left, right: left + 400, staffTop: 100, rowTop: 0, rowBottom: 260 }));
  const stroke = (x: number, y: number, dx: number, dy: number): Array<[number, number]> => [[x, y], [x + dx, y + dy]];
  assert.deepEqual(padBarsOf([stroke(385, 150, 10, 0), stroke(390, 90, 0, 60), stroke(500, 120, 20, 20)], boxes, 18), [[0, 1], [2]]);
  const zigzag = Array.from({ length: 60 }, (_, index): [number, number] => [100 + 70 * Math.abs(((index / 10) % 2) - 1), 120 + index / 2]);
  assert.equal(rubOut([stroke(110, 125, 20, 10), stroke(300, 120, 20, 20), zigzag], 18)?.length, 1);
  // A filled head is a small zigzag and stays ink.
  const filled = head(100, 100).map(([x, y]): [number, number] => [(x - 100) * 18 + 110, (y - 100) * 18 + 130]);
  assert.equal(rubOut([stroke(120, 60, 1, 60), filled], 18), null);
});
