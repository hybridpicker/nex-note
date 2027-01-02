import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { firstEmptyBar, padBarsOf, padCommands, padStaffAt, printedChordsAt, readPadBar, readPrintedBar, rubOut, type PadBar, type PadBox, type PadChordCorrection, type PadCorrection, type PadMode } from '../src/score-input/handwriting/pad.ts';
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
    bar.voices[0]!.events.map((event) => `${event.kind === 'rest' ? 'r' : event.notehead === 'slash' ? 'slash' : `${event.pitch.step}${{ 1: '#', [-1]: 'b' }[event.pitch.alter] ?? ''}${event.pitch.octave}`}:${event.durationType}${event.isDotted ? '.' : ''}`).join(' ')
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

const flag = (x: number, y: number) => line([x + 0.6, y - 3.4], [x + 1.6, y - 1.9], 8);
const eighth = (x: number, y: number) => [...quarter(x, y), flag(x, y)];
const dot = (x: number, y: number): InkStroke => [[x, y], [x + 0.05, y + 0.06], [x + 0.1, y + 0.02]];

test('a dot written behind a sign that was read lengthens it, near or far, whatever the sign is', async () => {
  const slash8 = (x: number) => [line([x - 1, 3], [x + 1, 1.1]), line([x - 1, 3], [x - 1, 6]), line([x - 1, 6], [x, 5], 8)];
  const slash8InTwo = (x: number) => [line([x - 1, 3], [x + 1, 1.1]), [...line([x - 1, 3], [x - 1, 6]), ...line([x - 1, 6], [x, 5], 8)]];
  for (const away of [1, 1.5, 2.2, 2.8]) {
    assert.equal(say(await read([...eighth(3, 2.5), dot(3 + away, 2.4)])), '8.@5', `eighth ${away}`);
    assert.equal(say(await read([...quarter(3, 3), ...eighth(9, 2.5), dot(9 + away, 2.4)])), '16@6 8.@5', `second eighth ${away}`);
    assert.equal(say(await read([slash(3), dot(3 + away, 2.4)])), 'slash16.', `slash ${away}`);
    assert.equal(say(await read([...slash8(3), dot(3 + away, 2.4)])), 'slash8.', `eighth slash ${away}`);
    assert.equal(say(await read([...slash8InTwo(3), dot(3 + away, 2.4)])), 'slash8.', `eighth slash in two strokes ${away}`);
  }
});

test('a single slash is shown where it was written', async () => {
  assert.ok(Math.abs((await read([slash(3)])).events[0]!.x - 3) < 0.2);
});

/** The bar of the score in the window, 24 spaces wide. */
async function printed(xml: string, ink: (x: number[]) => InkStroke[], fixes: (bar: PadBar) => PadCorrection[] = () => [], chords: PadChordCorrection[] = []) {
  const state = buildDocumentState(xml);
  const target = { corePartId: state.coreDocument!.score.parts[0]!.id, staffIndex: 1, voiceId: 1, measureNumber: 1 };
  const recognizer = await loadHandwritingRecognizer();
  const before = readPrintedBar(state.coreDocument!, target, 24, [], recognizer)!;
  const bar = readPrintedBar(state.coreDocument!, target, 24, ink(before.events.map((event) => event.x)), recognizer, 'auto', fixes(before), chords)!;
  return { before, bar, after: insert(xml, 1, [bar])[0] };
}
const short = (step: string) => note(step, 4).replace('<duration>4', '<duration>2').replace('quarter', 'eighth');

test('a bar with music is shown as it is, and nothing is written without a change', async () => {
  const { before, bar } = await printed(score([FOUR]), () => []);
  assert.equal(say(before), '16@6 16@5 16@4 16@6');
  assert.deepEqual(before.events.map((event) => event.x), [...before.events.map((event) => event.x)].sort((a, b) => a - b));
  assert.deepEqual(padCommands(buildDocumentState(score([FOUR])).coreDocument!, { corePartId: 'P1', staffIndex: 1, voiceId: 1, measureNumber: 1 }, [bar]), []);
});

test('ink changes the music that is there: a dot, a line through a note, a note in its place', async () => {
  const music = score([[short('G'), short('A'), note('B', 4), note('G', 4), note('A', 4)].join('')]);
  const dotted = await printed(music, (x) => [dot(x[0]! + 1.1, 3)]);
  assert.equal(say(dotted.bar), '8.@6 4@5 16@4 16@6 16@5');
  assert.equal(dotted.after, 'G4:eighth. A4:16th B4:quarter G4:quarter A4:quarter');
  const struck = await printed(score([FOUR]), (x) => [line([x[1]! - 1.2, 3.3], [x[1]! + 1.2, 1.7])]);
  assert.equal(struck.after, 'G4:quarter r:quarter B4:quarter G4:quarter');
  const replaced = await printed(score([FOUR]), (x) => quarter(x[2]!, 0));
  assert.equal(replaced.after, 'G4:quarter A4:quarter F5:quarter G4:quarter');
  // What is there does not move while somebody writes.
  assert.deepEqual(dotted.bar.events.map((event) => event.x), dotted.before.events.map((event) => event.x));
});

test('music goes on in the rests behind it', async () => {
  const { after } = await printed(score([`${note('G', 4)}${note('A', 4)}<note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>`]), (x) => [slash(x[2]! + 0.5), slash(x[2]! + 5)]);
  assert.equal(after, 'G4:quarter A4:quarter slash:quarter slash:quarter');
});

test('a tap changes the music that is there: pitch, value, dot, kind', async () => {
  const change = (at: number, next: Partial<PadBar['events'][number]> | null) => (bar: PadBar): PadCorrection[] => {
    const { x, ...event } = bar.events[at]!;
    return [{ x, event: next && { ...event, ...next } }];
  };
  const fixed = async (at: number, next: Partial<PadBar['events'][number]> | null) => (await printed(score([FOUR]), () => [], change(at, next))).after;
  assert.equal(await fixed(1, { heads: [{ pos: 4, accidental: 'flat' }] }), 'G4:quarter Bb4:quarter B4:quarter G4:quarter');
  assert.equal(await fixed(1, { dots: 1 }), 'G4:quarter A4:quarter. B4:eighth G4:quarter');
  assert.equal(await fixed(1, { base: 8 }), 'G4:quarter A4:eighth r:eighth B4:quarter G4:quarter');
  assert.equal(await fixed(1, { base: 32 }), 'G4:quarter A4:half G4:quarter');
  assert.equal(await fixed(1, { type: 'slash', heads: [{ pos: 4 }] }), 'G4:quarter slash:quarter B4:quarter G4:quarter');
  assert.equal(await fixed(1, null), 'G4:quarter r:quarter B4:quarter G4:quarter');
});

test('chord symbols of the score are shown, changed and taken away', () => {
  const harmony = '<harmony><root><root-step>C</root-step></root><kind text="">major</kind></harmony>';
  const state = buildDocumentState(score([`${harmony}${rest}`]));
  const target = { corePartId: state.coreDocument!.score.parts[0]!.id, staffIndex: 1, voiceId: 1, measureNumber: 1 };
  const shown = printedChordsAt(state.coreDocument!, target, 24);
  assert.deepEqual(shown.chords.map((chord) => chord.text), ['C']);
  const names = (chords: PadChordCorrection[]) => {
    const empty = { events: [], unread: [], total: 0, capacity: 64, ...printedChordsAt(state.coreDocument!, target, 24, chords) };
    const result = applyDocumentCommands(state, padCommands(state.coreDocument!, target, [empty]));
    return printedChordsAt(buildDocumentState(result.xml).coreDocument!, target, 24).chords.map((chord) => chord.text);
  };
  assert.deepEqual(names([]), ['C']);
  assert.deepEqual(names([{ x: shown.chords[0]!.x, text: 'Am7' }]), ['Am7']);
  assert.deepEqual(names([{ x: shown.chords[0]!.x, text: null }]), []);
});
