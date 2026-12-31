import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { addInkPoint, groupTouchingStrokes, planGesture, waitAfterStrokes, type DrawnRect } from '../src/score-input/handwriting/gesture.ts';
import { chordTextFromInk, loadHandwritingRecognizer, planHandwriting, type HandwritingEnd, type InkStroke } from '../src/score-input/handwriting/read-handwriting.ts';

const note = (step: string, octave: number, type = 'quarter', duration = 4, extra = '') => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${extra}</note>`;
const rest = '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>';
const attributes = (fifths: number) => `<attributes><divisions>4</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
const score = (bars: string[], fifths = 0) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => `<measure number="${index + 1}">${index === 0 ? attributes(fifths) : ''}${bar}</measure>`).join('')}</part></score-partwise>`;
const FOUR = [note('G', 4), note('A', 4), note('B', 4), note('D', 5)].join('');
const EIGHTHS = [['G', 4], ['A', 4], ['B', 4], ['A', 4], ['C', 5], ['B', 4], ['A', 4], ['G', 4]].map(([step, octave]) => note(step as string, octave as number, 'eighth', 2)).join('');

const line = (from: [number, number], to: [number, number], steps = 16): InkStroke => Array.from({ length: steps + 1 }, (_, index) => [
  from[0] + ((to[0] - from[0]) * index) / steps, from[1] + ((to[1] - from[1]) * index) / steps,
]);
/** A filled head, drawn to and fro. */
const head = (x: number, y: number): InkStroke => [[-0.5, 0.3], [0.5, -0.3], [-0.45, 0.4], [0.55, -0.2], [-0.35, 0.45], [0.5, 0]].flatMap(([dx, dy], index, all) => (
  index === 0 ? [[x + dx!, y + dy!] as [number, number]] : line([x + all[index - 1]![0]!, y + all[index - 1]![1]!], [x + dx!, y + dy!], 6).slice(1)
));
const stemUp = (x: number, y: number) => line([x + 0.55, y], [x + 0.6, y - 3.4]);
const stemDown = (x: number, y: number) => line([x - 0.5, y], [x - 0.55, y + 3.4]);
const dot = (x: number, y: number): InkStroke => [[x, y], [x + 0.12, y + 0.1], [x + 0.02, y + 0.16], [x - 0.04, y + 0.04]];
const slash = (x: number) => line([x - 1.2, 3], [x + 1.2, 1.1]);

/** Writes in one bar and returns what the whole part then holds, bar by bar. */
async function write(xml: string, measureNumber: number, draw: (x: number[]) => InkStroke[]) {
  const recognizer = await loadHandwritingRecognizer();
  const state = buildDocumentState(xml);
  const part = state.coreDocument!.score.parts[0]!;
  const measure = part.staves[0]!.measures[measureNumber - 1]!;
  const events = measure.voices[0]!.events;
  const width = 30;
  const at = (event: { timestampNum: number; timestampDen: number }) => 3 + (event.timestampNum / event.timestampDen) * 26;
  const eventX = new Map(events.map((event) => [event.id, events.length === 1 ? width / 2 : at(event)]));
  const plan = planHandwriting(state.coreDocument!, { corePartId: part.id, staffIndex: 1, measureId: measure.id, measureNumber, voiceId: 1, width, eventX }, draw([...eventX.values()]), recognizer);
  const result = applyDocumentCommands(state, plan.commands);
  assert.deepEqual(result.diagnostics.filter((diagnostic) => diagnostic.code.endsWith('_rejected')), []);
  const bars = buildDocumentState(result.xml).coreDocument!.score.parts[0]!.staves[0]!.measures.map((bar) => ({
    music: bar.voices[0]!.events.map((event) => (event.kind === 'rest' ? 'r' : `${event.isChord ? '+' : ''}${event.notehead === 'slash' ? 'slash' : `${event.pitch.step}${{ 1: '#', [-1]: 'b', 0: '' }[event.pitch.alter] ?? '?'}${event.pitch.octave}`}`)
      + `:${event.durationType}${event.isDotted ? '.' : ''}${event.tieStart ? '~' : ''}`).join(' '),
    chords: bar.directions.filter((direction) => direction.kind === 'harmony').map((direction) => `${direction.value}@${(direction.timestampNum ?? 0) / (direction.timestampDen ?? 1)}`).join(' '),
  }));
  return { plan, bars, xml: result.xml };
}

test('a line through a note makes it a rest and leaves the others alone', async () => {
  const { bars, plan } = await write(score([FOUR]), 1, (x) => [line([x[1]! - 1.1, 3], [x[1]! + 1.1, 2])]);
  assert.equal(bars[0]!.music, 'G4:quarter r:quarter B4:quarter D5:quarter');
  assert.deepEqual(plan.commands.map((command) => command.type), ['deleteNote']);
});

test('a head at another height moves the note and takes the key signature into account', async () => {
  const { bars, plan } = await write(score([FOUR], 1), 1, (x) => [head(x[2]!, 0)]);
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter F#5:quarter D5:quarter');
  assert.deepEqual(plan.commands.map((command) => command.type), ['changeNotePitch']);
});

test('a dot takes its time from the next note, which stays', async () => {
  const { bars } = await write(score([FOUR]), 1, (x) => [dot(x[1]! + 1.5, 2.4)]);
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter. B4:eighth D5:quarter');
});

test('a dot tapped three times is one dot', async () => {
  const { bars } = await write(score([FOUR]), 1, (x) => [dot(x[1]! + 1.5, 2.4), dot(x[1]! + 1.6, 2.45), dot(x[1]! + 1.45, 2.5)]);
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter. B4:eighth D5:quarter');
});

test('a dot on the last beat goes on over the bar line, and the next value follows it', async () => {
  const flag: InkStroke = line([25.05 + 2.75, -0.9], [25.05 + 4, 0.4], 8);
  const { bars } = await write(score([FOUR, EIGHTHS]), 1, (x) => [dot(x[3]! + 1.5, 0.9), head(x[3]! + 4.7, 2.5), stemUp(x[3]! + 4.7, 2.5), flag]);
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter B4:quarter D5:quarter~');
  assert.equal(bars[1]!.music, 'D5:eighth A4:eighth B4:eighth A4:eighth C5:eighth B4:eighth A4:eighth G4:eighth');
});

test('two beamed eighths take the place of a quarter', async () => {
  const { bars } = await write(score([FOUR]), 1, (x) => {
    const [a, b] = [x[2]! - 0.8, x[2]! + 2.4];
    return [head(a, 2.5), head(b, 3), stemUp(a, 2.5), stemUp(b, 2.8), line([a + 0.6, -0.9], [b + 0.6, -0.6])];
  });
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter A4:eighth G4:eighth D5:quarter');
});

test('an empty bar is written in one go, and the rest of it stays empty', async () => {
  const { bars } = await write(score([FOUR, rest]), 2, () => [head(3, 3), stemUp(3, 3), head(9, 1.5), stemDown(9, 1.5), head(15, 2), stemDown(15, 2)]);
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter B4:quarter D5:quarter');
  assert.equal(bars[1]!.music, 'G4:quarter C5:quarter B4:quarter r:quarter');
});

test('rhythm slashes, also with stems and a beam', async () => {
  const { bars } = await write(score([rest]), 1, () => [slash(3), slash(9), slash(15), slash(19), slash(25),
    line([13.9, 3.1], [13.8, 6]), line([17.9, 3.1], [17.8, 6]), line([13.7, 6], [17.9, 6])]);
  assert.equal(bars[0]!.music, 'slash:quarter slash:quarter slash:eighth slash:eighth slash:quarter');
});

test('music in a tuplet is not written over', async () => {
  const three = ['G', 'A', 'B'].map((step, index) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${index === 0 ? '<notations><tuplet type="start" number="1"/></notations>' : index === 2 ? '<notations><tuplet type="stop" number="1"/></notations>' : ''}</note>`).join('');
  const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1">${attributes(0).replace('<divisions>4', '<divisions>12')}${three}${note('D', 5, 'quarter', 12)}${note('D', 5, 'half', 24)}</measure></part></score-partwise>`;
  const { plan } = await write(xml, 1, (x) => [head(x[1]!, 1), stemDown(x[1]!, 1)]);
  assert.deepEqual([plan.commands.length, plan.problem], [0, 'tuplet']);
});

test('chord symbols of the pencil are written as the score spells them', () => {
  assert.deepEqual(['CT7', 'BbT', 'F#H7', 'Co7(#11)', 'D-7', 'G+', 'Am7', 'Bb7(#11)'].map(chordTextFromInk), ['Cmaj7', 'Bbmaj7', 'F#m7b5', 'Cdim7(#11)', 'Dm7', 'Gaug', 'Am7', 'Bb7(#11)']);
});

test('strokes that touch are one sign, and a lone stem waits for its head', () => {
  const stem = stemUp(3, 3); const far = head(12, 2);
  assert.deepEqual(groupTouchingStrokes([head(3, 3), far, stem], 0.6).map((group) => group.length).sort(), [1, 2]);
  assert.ok(waitAfterStrokes([stem], 1) > waitAfterStrokes([head(3, 3), stem], 1));
});

test('a dot before the bar line and an eighth behind it are one rhythm', async () => {
  const recognizer = await loadHandwritingRecognizer();
  const state = buildDocumentState(score([FOUR, EIGHTHS]));
  const part = state.coreDocument!.score.parts[0]!;
  const width = 30;
  const places = part.staves[0]!.measures.map((measure, index) => ({
    bar: {
      corePartId: part.id, staffIndex: 1, measureId: measure.id, measureNumber: index + 1, voiceId: 1, width,
      eventX: new Map(measure.voices[0]!.events.map((event) => [event.id, 3 + (event.timestampNum / event.timestampDen) * 26])),
    },
    left: index * width, top: 0, space: 1,
  }));
  const placeOf = (box: DrawnRect) => places[(box.x + box.right) / 2 < width ? 0 : 1]!;
  // The last quarter stands at 22.5, the bar line at 30.
  const flag = line([31.6, -0.9], [32.8, 0.4], 8);
  const { commands, problem } = planGesture(state.coreDocument!, [dot(24, 0.9), head(31, 2.5), stemUp(31, 2.5), flag], 1, placeOf, recognizer);
  assert.equal(problem, null);
  const bars = buildDocumentState(applyDocumentCommands(state, commands).xml).coreDocument!.score.parts[0]!.staves[0]!.measures;
  const values = bars.map((bar) => bar.voices[0]!.events.map((event) => `${event.kind === 'note' ? event.pitch.step : 'r'}:${event.durationType}`).join(' '));
  assert.deepEqual(values, ['G:quarter A:quarter B:quarter D:quarter', 'D:eighth A:eighth B:eighth A:eighth C:eighth B:eighth A:eighth G:eighth']);
});

test('a rest written by hand stays when the next note follows it', async () => {
  const recognizer = await loadHandwritingRecognizer();
  const place = (state: ReturnType<typeof buildDocumentState>, resume: HandwritingEnd | null) => {
    const part = state.coreDocument!.score.parts[0]!;
    const measure = part.staves[0]!.measures[0]!;
    const eventX = new Map(measure.voices[0]!.events.map((event) => [event.id, 3 + (event.timestampNum / event.timestampDen) * 26]));
    return { corePartId: part.id, staffIndex: 1, measureId: measure.id, measureNumber: 1, voiceId: 1, width: 30, eventX, resume };
  };
  // A quarter and a quarter rest were written; the half rest behind them only fills the bar.
  const state = buildDocumentState(score([`${note('G', 4)}<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note><note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>`]));
  const strokes = [head(13, 2.5), stemUp(13, 2.5)];
  const rhythm = async (resume: HandwritingEnd | null) => {
    const plan = planHandwriting(state.coreDocument!, place(state, resume), strokes, recognizer);
    return buildDocumentState(applyDocumentCommands(state, plan.commands).xml).coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events.map((event) => `${event.kind}:${event.durationType}`).join(' ');
  };
  const measureId = place(state, null).measureId;
  assert.equal(await rhythm({ measureId, tick: 32, rhythm: 'note16 rest16' }), 'note:quarter rest:quarter note:quarter rest:quarter');
  assert.equal(await rhythm(null), 'note:quarter note:quarter rest:half');
  assert.equal(await rhythm({ measureId, tick: 32, rhythm: 'note16 note16' }), 'note:quarter note:quarter rest:half');
});

test('one note at the start of an empty bar is written, far from the rest in its middle', async () => {
  for (const x of [2, 5, 12, 22]) {
    const { bars } = await write(score([FOUR, rest]), 2, () => [head(x, 3), stemUp(x, 3)]);
    assert.equal(bars[1]!.music, 'G4:quarter r:quarter r:half', `at ${x}`);
  }
});

test('a note close behind the last one follows it instead of replacing it', async () => {
  const open = `${note('G', 4)}<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note><note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>`;
  const { bars } = await write(score([open]), 1, (x) => [head(x[0]! + 2.6, 2.5), stemUp(x[0]! + 2.6, 2.5)]);
  assert.equal(bars[0]!.music, 'G4:quarter A4:quarter r:half');
});

test('a triangle that hangs down to the staff keeps its chord symbol together', async () => {
  // C, a triangle in two strokes and a seven with a bar, written with a pencil.
  const strokes: InkStroke[] = [[[5.53,-3.14],[5.53,-3.41],[5.53,-3.49],[5.53,-3.49],[5.53,-3.56],[5.53,-3.56],[5.41,-3.56],[5.37,-3.56],[5.37,-3.56],[5.07,-3.49],[4.95,-3.45],[4.88,-3.41],[4.23,-2.99],[4.08,-2.88],[3.62,-2.34],[3.58,-2.3],[3.58,-2.23],[3.66,-2.04],[3.73,-2.0],[3.77,-1.96],[4.23,-1.81],[4.34,-1.73],[4.99,-1.46],[4.99,-1.46]],[[5.87,-0.85],[5.79,-0.81],[5.76,-0.81],[5.76,-0.81],[5.76,-0.81],[5.95,-1.04],[6.06,-1.12],[6.52,-1.69],[6.67,-1.84],[6.75,-1.96],[7.13,-2.46],[7.17,-2.46],[7.21,-2.46],[7.21,-2.42],[7.17,-2.34],[7.09,-1.77],[7.09,-1.62],[7.09,-1.5],[7.09,-0.85],[7.09,-0.78],[7.13,-0.74],[7.17,-0.66],[7.17,-0.7],[7.13,-0.7],[7.13,-0.7]],[[6.25,-0.66],[6.14,-0.66],[6.14,-0.66],[6.14,-0.7],[6.18,-0.7],[6.21,-0.74],[6.44,-0.81],[6.48,-0.81],[6.79,-0.85],[6.86,-0.85],[6.98,-0.89]],[[8.08,-2.84],[8.2,-3.22],[8.24,-3.3],[8.28,-3.33],[8.39,-3.49],[8.43,-3.49],[8.47,-3.49],[8.77,-3.52],[8.81,-3.52],[9.04,-3.41],[9.04,-3.33],[9.08,-3.26],[9.0,-2.65],[8.92,-2.53],[8.89,-2.42],[8.62,-1.88],[8.54,-1.81],[8.35,-1.62],[8.31,-1.62],[8.28,-1.62],[8.05,-1.81],[8.01,-1.84],[7.97,-1.92],[7.93,-2.11],[8.01,-2.15],[8.39,-2.3],[8.47,-2.3],[8.58,-2.3],[9.08,-2.34],[9.15,-2.34],[9.15,-2.34]]];
  const { bars, plan } = await write(score([FOUR]), 1, () => strokes);
  assert.deepEqual([bars[0]!.music, bars[0]!.chords, plan.problem], ['G4:quarter A4:quarter B4:quarter D5:quarter', 'Cmaj7@0', null]);
});

test('beamed eighths with dashes for heads that stand off their stems take the place of a quarter', async () => {
  // Written with a pencil; the bar has quarters, so the values come from the beam alone.
  const strokes: InkStroke[] = [[[7.11,2.7],[7.08,2.77],[7.08,2.77],[7.08,2.81],[7.08,2.81],[7.04,2.81],[7.04,2.81],[7.04,2.81],[7.04,2.81],[7.08,2.77],[7.08,2.77],[7.15,2.74],[7.15,2.74],[7.3,2.62],[7.3,2.62],[7.5,2.47],[7.5,2.47],[7.72,2.32],[7.72,2.32],[7.88,2.2],[7.88,2.2],[7.95,2.13],[7.95,2.13],[7.95,2.13],[7.76,2.2],[7.76,2.2],[7.5,2.47],[7.5,2.47],[7.27,2.66],[7.27,2.66],[7.15,2.85],[7.15,2.85],[7.23,2.89],[7.23,2.89],[7.23,2.89]],[[10.63,1.78],[10.63,1.78],[10.66,1.74],[10.66,1.74],[10.7,1.67],[10.7,1.67],[10.74,1.63],[10.74,1.63],[10.78,1.59],[10.78,1.59],[10.86,1.51],[10.86,1.51],[11.05,1.4],[11.05,1.4],[11.24,1.29],[11.24,1.29],[11.35,1.21],[11.35,1.21],[11.39,1.21],[11.31,1.21],[11.31,1.21],[11.08,1.4],[11.08,1.4],[10.82,1.63],[10.82,1.63],[10.63,1.78],[10.63,1.78],[10.51,1.9],[10.51,1.9],[10.47,1.93],[10.47,1.93],[10.59,1.86],[10.59,1.86],[10.86,1.67],[10.86,1.67],[11.08,1.48],[11.08,1.48],[11.2,1.36],[11.2,1.36],[11.24,1.32],[11.24,1.32],[11.12,1.4],[11.12,1.4],[10.93,1.55],[10.93,1.55],[10.74,1.71],[10.74,1.71],[10.63,1.86],[10.63,1.86]],[[7.04,3.73],[7.0,3.65],[7.0,3.65],[6.96,3.58],[6.96,3.58],[6.96,3.54],[6.96,3.54],[6.96,3.5],[6.96,3.5],[6.96,3.5],[6.96,3.65],[6.96,3.65],[7.0,4.07],[7.0,4.07],[7.04,4.76],[7.04,4.76],[7.11,5.56],[7.11,5.56],[7.15,6.02],[7.15,6.02],[7.19,6.25],[7.19,6.25],[7.34,6.33],[7.34,6.33],[7.38,6.36]],[[10.24,2.43],[10.17,2.39],[10.17,2.39],[10.13,2.39],[10.13,2.39],[10.09,2.47],[10.09,2.47],[10.05,2.85],[10.05,2.85],[10.05,3.54],[10.05,3.54],[10.05,4.26],[10.05,4.26],[10.05,4.76],[10.05,4.76],[10.09,5.03],[10.09,5.03],[10.21,5.14],[10.21,5.14],[10.24,5.18],[10.24,5.18]],[[7.15,6.48],[7.15,6.29],[7.15,6.29],[7.42,6.1],[7.42,6.1],[8.03,5.87],[8.03,5.87],[8.76,5.68],[8.76,5.68],[9.48,5.41],[9.48,5.41],[10.21,5.1],[10.36,5.03],[10.55,4.95]]];
  const { bars, plan } = await write(score([FOUR]), 1, (x) => strokes.map((stroke) => stroke.map(([px, py]): [number, number] => [px + x[1]! - 7.5, py])));
  assert.deepEqual([bars[0]!.music, plan.problem], ['G4:quarter A4:eighth C5:eighth B4:quarter D5:quarter', null]);
});

test('points that the iPad reports twice are drawn once', () => {
  const stroke: Array<[number, number]> = [[0, 0]];
  const batches: Array<Array<[number, number]>> = [[[0, 1], [0, 2], [0, 3]], [[0, 1], [0, 2], [0, 3]], [[0, 4], [0, 5]], [[0, 4], [0, 5]]];
  batches.flat().forEach((point) => addInkPoint(stroke, point));
  assert.deepEqual(stroke, [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5]]);
});
