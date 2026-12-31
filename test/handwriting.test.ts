import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { addInkPoint, groupTouchingStrokes, planGesture, waitAfterStrokes, type DrawnRect } from '../src/score-input/handwriting/gesture.ts';
import { isChord, SPELLINGS } from '../src/score-input/handwriting/recognizer.ts';
import { parseChordSuffix } from '../src/musicxml-adapter/chord-symbol.ts';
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

/** Writes gesture after gesture as the app does: the bar is drawn anew in between, and the end of the last writing is passed on. */
async function session(xml: string, gestures: Array<(x: number[]) => InkStroke[]>) {
  const recognizer = await loadHandwritingRecognizer();
  let state = buildDocumentState(xml);
  let resume: HandwritingEnd | null = null;
  const problems: Array<string | null> = [];
  const read = () => state.coreDocument!.score.parts[0]!.staves[0]!.measures.map((bar) => bar.voices[0]!.events
    .map((event) => (event.kind === 'rest' ? 'r' : `${event.isChord ? '+' : ''}${event.pitch.step}${event.pitch.octave}`) + `:${event.durationType}${event.isDotted ? '.' : ''}${event.kind === 'note' && event.tieStart ? '~' : ''}`).join(' '));
  for (const draw of gestures) {
    const part = state.coreDocument!.score.parts[0]!;
    const places = part.staves[0]!.measures.map((measure, index) => {
      const events = measure.voices[0]!.events;
      return {
        bar: {
          corePartId: part.id, staffIndex: 1, measureId: measure.id, measureNumber: index + 1, voiceId: 1, width: 30,
          eventX: new Map(events.map((event) => [event.id, events.length === 1 && event.kind === 'rest' ? 15 : 3 + (event.timestampNum / event.timestampDen) * 26])),
        },
        left: index * 30, top: 0, space: 1,
      };
    });
    const plan = planGesture(state.coreDocument!, draw([...places[0]!.bar.eventX.values()]), 1, (box) => places[Math.min(places.length - 1, Math.floor((box.x + box.right) / 60))]!, recognizer, resume);
    if (plan.commands.length > 0) state = buildDocumentState(applyDocumentCommands(state, plan.commands).xml);
    resume = plan.end;
    problems.push(plan.problem);
  }
  return { bars: read(), problems };
}
const ring = (x: number, y: number): InkStroke => Array.from({ length: 25 }, (_, index) => [x + 0.65 * Math.cos((index / 24) * 6.3), y + 0.45 * Math.sin((index / 24) * 6.3)]);
const spiral = (x: number, y: number): InkStroke => Array.from({ length: 40 }, (_, index) => [x + (0.55 - index * 0.009) * Math.cos(index * 0.28), y + (0.4 - index * 0.0065) * Math.sin(index * 0.28)]);
const dash = (x: number, y: number): InkStroke => line([x - 0.45, y + 0.28], [x + 0.45, y - 0.28], 8);
const eighthRest = (x: number): InkStroke => [...line([x - 0.5, 1.15], [x - 0.25, 1.45], 4), ...line([x - 0.25, 1.45], [x + 0.55, 1.1], 6).slice(1), ...line([x + 0.55, 1.1], [x - 0.05, 3.1], 12).slice(1)];
const quarterRest = (x: number): InkStroke => [[-0.35, 0.55], [0.4, 1.4], [-0.35, 2.05], [0.45, 2.85], [-0.3, 2.75], [-0.35, 3.2], [0.1, 3.55]].flatMap(([dx, y], index, all) => (
  index === 0 ? [[x + dx!, y!] as [number, number]] : line([x + all[index - 1]![0]!, all[index - 1]![1]!], [x + dx!, y!], 6).slice(1)
));

test('a rest between notes that are written in one go', async () => {
  const { bars, problems } = await session(score([rest]), [() => [head(5, 3), stemUp(5, 3), quarterRest(10), head(15, 2.5), stemUp(15, 2.5), head(21, 3), stemUp(21, 3)]]);
  assert.deepEqual([bars, problems], [['G4:quarter r:quarter A4:quarter G4:quarter'], [null]]);
});

test('heads first, then stems, then a beam', async () => {
  for (const shape of [head, spiral, dash]) {
    const { bars, problems } = await session(score([rest]), [
      () => [5, 9, 13, 17].map((x) => shape(x, 3)),
      (x) => x.slice(0, 2).map((at) => stemUp(at, 3)),
      (x) => x.slice(2, 4).map((at) => stemUp(at, 3)),
      (x) => [line([x[2]! + 0.5, -0.4], [x[3]! + 0.6, -0.5])],
    ]);
    assert.deepEqual([bars, problems], [['G4:quarter G4:quarter G4:eighth G4:eighth r:quarter'], [null, null, null, null]], shape.name);
  }
});

test('a ring in an empty bar is a whole note, and a half note once it has a stem', async () => {
  assert.deepEqual((await session(score([rest]), [() => [ring(6, 3)]])).bars, ['G4:whole']);
  const { bars, problems } = await session(score([rest]), [() => [ring(6, 3)], (x) => [stemUp(x[0]!, 3)]]);
  assert.deepEqual([bars, problems], [['G4:half r:half'], [null, null]]);
});

test('a flag drawn to a printed note, alone or with a stem, makes it an eighth', async () => {
  const flag = (x: number, y: number): InkStroke => [...line([x, y], [x + 0.55, y + 0.5], 5), ...line([x + 0.55, y + 0.5], [x + 0.95, y + 1.3], 6).slice(1)];
  for (const strokes of [(x: number) => [flag(x + 0.55, -0.4)], (x: number) => [stemUp(x, 3), flag(x + 0.6, -0.4)]]) {
    assert.deepEqual((await session(score([FOUR]), [(x) => strokes(x[0]!)])).bars, ['G4:eighth r:eighth A4:quarter B4:quarter D5:quarter']);
  }
});

test('a rest at the start stays when the bar is written on, although the score joins it with the empty rest', async () => {
  const { bars, problems } = await session(score([rest]), [() => [quarterRest(5)], () => [head(12, 3), stemUp(12, 3), head(17, 2.5), stemUp(17, 2.5)]]);
  assert.deepEqual([bars, problems], [['r:quarter G4:quarter A4:quarter r:quarter'], [null, null]]);
});

test('several signs behind the last note are read together', async () => {
  const { bars, problems } = await session(score([rest]), [
    () => [head(4, 3), stemUp(4, 3)],
    (x) => [eighthRest(x[0]! + 3), head(x[0]! + 6, 3), stemUp(x[0]! + 6, 3), line([x[0]! + 6.6, -0.4], [x[0]! + 7.6, 0.9], 8), head(x[0]! + 10, 2.5), stemUp(x[0]! + 10, 2.5), dot(x[0]! + 11.4, 2.3)],
  ]);
  assert.deepEqual([bars, problems], [['G4:quarter r:eighth G4:eighth A4:quarter. r:eighth'], [null, null]]);
});

test('more music than the bar holds is not written over the next bar', async () => {
  const { bars, problems } = await session(score([rest, FOUR]), [() => [3, 8, 13, 18, 23, 28].flatMap((x) => [head(x, 3), stemUp(x, 3)])]);
  assert.equal(bars[1], 'G4:quarter A4:quarter B4:quarter D5:quarter');
  assert.deepEqual(problems, ['no-room']);
});

test('a filled spiral moves a note and is no half note', async () => {
  assert.deepEqual((await session(score([EIGHTHS]), [(x) => [spiral(x[1]!, 0.5)]])).bars, ['G4:eighth E5:eighth B4:eighth A4:eighth C5:eighth B4:eighth A4:eighth G4:eighth']);
});

/** What the recognizer makes of the strokes of one bar: value, dot, heads in half spaces below the top line, accidentals. */
async function readInk(strokes: InkStroke[], options = {}) {
  const { events } = (await loadHandwritingRecognizer()).readBar(strokes, options) as unknown as { events: Array<{ type: string; base: number; dots: number; heads?: Array<{ pos: number; accidental?: string }> }> };
  return events.map((event) => `${event.type === 'note' ? '' : event.type}${event.base}${event.dots ? '.' : ''}${event.heads ? `@${event.heads.map((one) => `${one.pos}${one.accidental ?? ''}`).sort((a, b) => parseInt(a) - parseInt(b)).join()}` : ''}`).join(' ');
}
/** A head as a quick dash, there and back. */
const flatHead = (x: number, y: number): InkStroke => [...line([x - 0.45, y + 0.3], [x + 0.45, y - 0.3], 8), ...line([x + 0.45, y - 0.3], [x - 0.4, y + 0.3], 8).slice(1)];
const openHead = (x: number, y: number): InkStroke => Array.from({ length: 26 }, (_, index) => [x + 0.68 * Math.cos(index * 0.26), y + 0.42 * Math.sin(index * 0.26) - 0.12 * Math.cos(index * 0.26)]);
const flagDown = (x: number, y: number): InkStroke => Array.from({ length: 12 }, (_, index) => [x + 0.9 * Math.sin(index * 0.155), y + index * 0.135]);
const ledgerLine = (x: number, y: number) => line([x - 1, y], [x + 1.05, y]);
const sharpSign = (x: number, y: number) => [line([x - 0.25, y - 1.2], [x - 0.3, y + 1.2]), line([x + 0.25, y - 1.3], [x + 0.2, y + 1.1]), line([x - 0.7, y - 0.25], [x + 0.7, y - 0.5]), line([x - 0.7, y + 0.5], [x + 0.7, y + 0.25])];
/** Heads with stems up to one height; `loose` is the gap between a head and its stem. */
const upTo = (top: number, heads: Array<[number, number]>, draw = head, loose = 0) => heads.flatMap(([x, y]) => [draw(x, y), line([x + 0.6, y - loose], [x + 0.62, top])]);

test('a head that stands off its stem belongs to it', async () => {
  for (const loose of [0.5, 0.8, 1]) {
    assert.equal(await readInk([flatHead(3, 3), line([3.5, 3 - loose], [3.6, -0.4]), flatHead(8, 1), line([7.5, 1 + loose], [7.4, 4.4])]), '16@6 16@2', `gap ${loose}`);
    assert.equal(await readInk([openHead(3, 3), line([3.65, 3 - loose], [3.7, -0.6])]), '32@6', `gap ${loose}`);
  }
});

test('a flat that touches a head standing off its stem is still read', async () => {
  const flat = line([11.9, -0.9], [11.3, 0.2], 10).concat([[11.6, 0.1], [11.9, 0], [12, 0.1], [11.9, 0.4], [11.6, 0.8]]);
  assert.equal(await readInk([flatHead(12.85, 0.45), flat, line([11.5, 1.5], [11.2, 4.4])]), '16@1flat');
});

test('two and three heads on one stem are a chord, also with a flag or a beam', async () => {
  for (const draw of [head, flatHead]) {
    assert.equal(await readInk([draw(5, 3.5), draw(5, 2.5), line([5.58, 3.5], [5.62, -0.7])]), '16@5,7');
    assert.equal(await readInk([draw(5, 4), draw(5, 3), draw(5, 2), line([5.58, 4], [5.62, -1.2]), flagDown(5.62, -1.2)]), '8@4,6,8');
    assert.equal(await readInk([draw(3, 4), draw(3, 3), line([3.58, 4], [3.62, 0]), draw(6, 4), draw(6, 3), line([6.58, 4], [6.62, 0]), line([3.6, 0], [6.65, 0])]), '8@6,8 8@6,8');
  }
  assert.equal(await readInk([openHead(4, 5), openHead(4.1, 4.1), openHead(4.2, 3.2), ledgerLine(4, 5)]), '64@6,8,10');
});

test('a short beam belongs to one note: dotted eighth and sixteenth, sixteenths around an eighth', async () => {
  for (const draw of [head, flatHead]) for (const loose of [0, 0.6]) {
    const pair = upTo(-1, [[2, 3], [5, 2]], draw, loose);
    assert.equal(await readInk([...pair, dot(3.1, 2.75), line([2.6, -1], [5.65, -1]), line([4.4, -0.35], [5.6, -0.35])]), '8.@6 4@4');
    assert.equal(await readInk([...upTo(-0.4, [[2, 3], [4.6, 2.5], [7.2, 3]], draw, loose), line([2.6, -0.4], [7.85, -0.4]), line([2.6, 0.25], [3.6, 0.25]), line([6.8, 0.25], [7.8, 0.25])]), '4@6 8@5 4@6');
  }
});

test('sixteenths written tightly keep their two beams', async () => {
  const places: Array<[number, number]> = [[2, 3], [3.35, 2.5], [4.7, 2], [6.05, 2.5]];
  for (const draw of [head, flatHead]) assert.equal(await readInk([...upTo(-0.9, places, draw), line([2.6, -0.9], [6.7, -0.9]), line([2.6, -0.25], [6.7, -0.25])]), '4@6 4@5 4@4 4@5');
});

test('a second beam may miss the stems, and a bent line under two beams is a slur', async () => {
  const heads = [[2, 3], [4, 2.5], [6, 2], [8, 1.5]] as const;
  const notes = heads.flatMap(([x, y]) => [flatHead(x, y), line([x - 0.5, y + 0.6], [x - 0.6, 5.4 - x * 0.1])]);
  const beam = line([1.3, 5.25], [7.5, 4.65], 24);
  assert.equal(await readInk([...notes, beam, line([1.2, 6.5], [7.4, 5.9], 24)]), '4@6 4@5 4@4 4@3');
  const slur: InkStroke = Array.from({ length: 25 }, (_, index) => [1.5 + index * 0.25, 5.9 - index * 0.025 + 0.9 * Math.sin((Math.PI * index) / 24)]);
  assert.equal(await readInk([...notes, beam, line([1.3, 4.6], [7.5, 4], 24), slur]), '4@6 4@5 4@4 4@3');
});

test('a sharp close to a beamed note keeps its bars, also outside the staff', async () => {
  assert.equal(await readInk([...upTo(-0.5, [[2, 3], [5.2, 2.5]]), line([2.6, -0.5], [5.85, -0.5]), ...sharpSign(3.9, 2.5)]), '8@6 8@5sharp');
  assert.equal(await readInk([...sharpSign(3.3, 5), ledgerLine(5, 5), head(5, 5), line([5.58, 5], [5.62, 1.6])]), '16@10sharp');
});

test('ledger lines count for the height, and a flag above the staff is not one', async () => {
  assert.equal(await readInk([head(5, 6), line([5.58, 6], [5.62, 2.6]), ledgerLine(5, 5), ledgerLine(5, 6)]), '16@12');
  assert.equal(await readInk([head(5, -1.5), line([4.42, -1.5], [4.38, 2]), ledgerLine(5, -1)]), '16@-3');
  assert.equal(await readInk([head(5, 1.5), line([5.58, 1.5], [5.62, -2]), line([5.62, -2], [6.6, -1.6]), line([5.65, -1.05], [6.55, -1])]), '4@3');
});

test('every stroke at the stem is one flag', async () => {
  // Both flags bend back over the stem, which looks like more flags than there are.
  const bent = (x: number, y: number): InkStroke => [[0.35, -0.5], [0, -0.25], [-0.25, 0.1], [-0.2, 0.45], [0.2, 0.65], [0.7, 0.75], [1.05, 1.1], [0.9, 1.5], [0.45, 1.6]].flatMap(([dx, dy], index, all) => (index === 0 ? [[x + dx!, y + dy!] as [number, number]] : line([x + all[index - 1]![0]!, y + all[index - 1]![1]!], [x + dx!, y + dy!], 3).slice(1)));
  const stem = line([5.55, 3.2], [5.5, -0.6]);
  assert.equal(await readInk([head(5, 3.5), stem, bent(5.5, -0.5)]), '8@7');
  assert.equal(await readInk([head(5, 3.5), stem, bent(5.5, -0.5), bent(5.5, 0.8)]), '4@7');
});

test('a steep beam between the ends of two stems is a beam', async () => {
  assert.equal(await readInk([head(3, 1), line([2.45, 1], [2.4, 4.6]), head(5.2, -0.5), line([4.65, -0.5], [4.6, 2.7]), line([2.4, 4.6], [4.6, 2.7])]), '8@2 8@-1');
});

test('signs are known in the ways people write them', async () => {
  const recognizer = await loadHandwritingRecognizer();
  /** A rounded pen line through a few points (Catmull-Rom). */
  const curve = (...points: Array<[number, number]>): InkStroke => points.slice(1).flatMap((to, index) => {
    const from = points[index]!; const before = points[index - 1] ?? from; const after = points[index + 2] ?? to;
    return Array.from({ length: 9 }, (_, step) => { const t = (step + (index ? 1 : 0)) / 9; return [0, 1].map((axis) => 0.5 * (2 * from[axis]! + (to[axis]! - before[axis]!) * t
      + (2 * before[axis]! - 5 * from[axis]! + 4 * to[axis]! - after[axis]!) * t * t + (3 * from[axis]! - before[axis]! - 3 * to[axis]! + after[axis]!) * t ** 3)) as [number, number]; });
  });
  const written: Array<[string, number, InkStroke[]]> = [
    ['quarter rest like a 3', 7, [curve([0, 0.3], [1, 0], [1.6, 0.6], [0.8, 1.5], [1.9, 2.2], [1.2, 3.2], [-0.2, 3])]],
    ['quarter rest like a mirrored 3', 7, [curve([1.2, 0.2], [0.5, 0], [0, 0.7], [0.9, 1.5], [0, 2.2], [0.5, 3], [1.4, 2.9])]],
    ['quarter rest of many waves', 7, [curve([0.3, 0], [1, 0.6], [0, 1.1], [1.1, 1.7], [0.1, 2.2], [1.2, 2.8], [0.2, 3.3])]],
    ['natural as a flash with a dash', 13, [[...line([0.7, 0], [0, 1.4]), ...line([0, 1.4], [0.8, 1.3]), ...line([0.8, 1.3], [0.4, 3.1])], line([-0.2, 2], [0.8, 1.9])]],
    ['sharp whose dashes run out to the right', 11, [line([0, 0], [-0.1, 3]), line([0.6, -0.1], [0.5, 2.9]), line([-0.2, 1.1], [2, 0.6]), line([-0.4, 2], [1.8, 1.5])]],
    ['eighth whose flag starts left of the stem', 4, [head(0, 0), stemUp(0, 0), curve([0.7, -3.5], [0.35, -3], [1.2, -2.4], [1.6, -1.8], [1.2, -1.3])]],
    ['eighth rest with a deep bowl', 8, [curve([0, 0.1], [0.2, 0.9], [0.9, 0.7], [1.5, 0]).concat(line([1.5, 0], [0.7, 2.6]).slice(1))]],
    ['half note in one stroke', 2, [curve([0, 0.1], [0.5, -0.4], [1.2, -0.3], [1.1, 0.3], [0.4, 0.5], [0, 0.1]).concat(line([0, 0.1], [-0.1, 3.3]).slice(1))]],
    ['flat with a short slanted stem and a small bowl that curls back', 12, [line([0.6, 0], [0, 1.3]).concat(curve([0, 1.3], [0.5, 1.15], [0.85, 1.4], [0.7, 1.85], [0.1, 2.15]).slice(1))]],
    ['the same flat, smaller', 12, [line([0.5, 0], [0, 1.05]).concat(curve([0, 1.05], [0.4, 0.9], [0.65, 1.1], [0.5, 1.5], [0.05, 1.7]).slice(1))]],
    ['quarter rest whose foot is a stroke of its own', 7, [line([0.7, 0], [0, 1.5]).concat(line([0, 1.5], [0.9, 1.45]).slice(1), line([0.9, 1.45], [0, 2.9]).slice(1)), line([0.9, 1.5], [1.8, 2.8])]],
    ['quarter rest: small waves above a wide c', 7, [curve([0.5, 0], [1.1, 0.5], [0.5, 0.8], [1.1, 1.2], [0.1, 1.7], [0, 2.6], [0.8, 3.1], [2, 2.8])]],
    ['half note beside its stem, begun inside the ring', 2, [curve([0, 0], [-0.4, -0.35], [-0.6, 0.2], [0, 0.55], [0.6, 0.1], [0.3, -0.4], [-0.3, -0.35]), line([0.95, 0.2], [1.1, -3])]],
    ['eighth whose flag turns up sharply from the stem', 4, [line([0.2, 0.1], [0.9, -0.45]).concat(line([0.9, -0.45], [0.1, 0.25]).slice(1)), line([0, 0.6], [0, 3.4]).concat(line([0, 3.4], [1.4, 1.5]).slice(1))]],
  ];
  for (const [name, sign, strokes] of written) {
    const rates = Array.from(recognizer.classify(strokes) as ArrayLike<number>);
    assert.equal(rates.indexOf(Math.max(...rates)), sign, name);
  }
});

/** Letters as a pencil draws them: points in a box one high, y down, strokes apart. */
const curve = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps = 14): InkStroke => Array.from({ length: steps + 1 }, (_, index) => {
  const angle = ((from + ((to - from) * index) / steps) * Math.PI) / 180;
  return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
});
const LETTERS: Record<string, { size: number; strokes: InkStroke[] }> = {
  C: { size: 2.2, strokes: [curve(0.4, 0.5, 0.4, 0.5, -45, -315)] },
  D: { size: 2.2, strokes: [[...line([0, 0], [0, 1])], [...line([0, 0], [0.25, 0]), ...curve(0.25, 0.5, 0.45, 0.5, -90, 90), ...line([0.25, 1], [0, 1])]] },
  '7': { size: 1.4, strokes: [[...line([0, 0], [0.6, 0]), ...line([0.6, 0], [0.2, 1])]] },
  '4': { size: 1.4, strokes: [[...line([0.4, 0], [0, 0.65]), ...line([0, 0.65], [0.75, 0.65])], line([0.5, 0.3], [0.48, 1])] },
  '5': { size: 1.4, strokes: [[...line([0.05, 0], [0, 0.45]), ...curve(0.2, 0.7, 0.32, 0.3, -120, 130)], line([0.05, 0], [0.55, 0])] },
  '9': { size: 1.4, strokes: [[...curve(0.3, 0.3, 0.3, 0.3, -20, -350), ...line([0.6, 0.3], [0.5, 1])]] },
  '1': { size: 1.4, strokes: [line([0.05, 0], [0, 1])] },
  '-': { size: 0.5, strokes: [line([0, -1.2], [1.4, -1.2])] },
  s: { size: 1, strokes: [[...curve(0.3, 0.25, 0.27, 0.25, -30, -270), ...curve(0.3, 0.75, 0.27, 0.25, -90, 150)]] },
  u: { size: 0.9, strokes: [[...line([0, 0], [0, 0.6]), ...curve(0.35, 0.6, 0.35, 0.4, 180, 0), ...line([0.7, 0.6], [0.7, 0]), ...line([0.7, 0], [0.72, 1])]] },
  m: { size: 0.9, strokes: [[...line([0, 0], [0, 1]), ...curve(0.3, 0.45, 0.3, 0.45, 180, 360), ...line([0.6, 0.45], [0.6, 1]), ...curve(0.9, 0.45, 0.3, 0.45, 180, 360), ...line([1.2, 0.45], [1.2, 1])]] },
  b: { size: 1.4, strokes: [[...line([0, 0], [0, 1]), ...curve(0.27, 0.72, 0.27, 0.28, 180, 540)]] },
  '#': { size: 1.4, strokes: [line([0.25, 0], [0.18, 1]), line([0.6, 0], [0.53, 1]), line([0, 0.38], [0.8, 0.3]), line([0, 0.72], [0.8, 0.64])] },
  '(': { size: 1.8, strokes: [curve(0.4, 0.5, 0.35, 0.55, 250, 110)] },
  ')': { size: 1.8, strokes: [curve(-0.1, 0.5, 0.35, 0.55, -70, 70)] },
};
/** Writes a chord symbol with its foot at `foot`; what stands behind the root is `small` times its size and `up` higher. */
function writeChord(text: string, x: number, foot = -1.2, { small = 1, up = 0, tilt = 0 } = {}): InkStroke[] {
  const start = x;
  return [...text].flatMap((letter, index) => {
    const { size, strokes } = LETTERS[letter]!, scale = size * (index ? small : 1), base = foot - (index ? up : 0);
    const drawn = strokes.map((stroke) => stroke.map(([px, py]): [number, number] => [x + px! * scale, base + (py! - 1) * scale + tilt * (x - start)]));
    x = Math.max(...drawn.flat().map(([px]) => px)) + 0.25;
    return drawn;
  });
}
const chordsOf = async (...strokes: InkStroke[][]) => (await write(score([FOUR]), 1, () => strokes.flat())).bars[0]!.chords.replace(/@\S+/g, '');

test('chord symbols are read along the ways to spell one', async () => {
  assert.equal(await chordsOf(writeChord('Csus4', 5)), 'Csus4');
  assert.equal(await chordsOf(writeChord('C7(#11)', 5)), 'C7(#11)');
  assert.equal(await chordsOf(writeChord('Cm7b5', 5)), 'Cm7b5');
});

test('small raised figures and a sloping line do not change a chord symbol', async () => {
  assert.equal(await chordsOf(writeChord('C7b9', 5, -1.2, { small: 0.65, up: 0.9 })), 'C7b9');
  assert.equal(await chordsOf(writeChord('Dm7', 5, -1.4, { tilt: -0.15 })), 'Dm7');
});

test('a chord symbol that stands low, right above the staff, is still read', async () => {
  assert.equal(await chordsOf(writeChord('C7', 5, -0.4)), 'C7');
  assert.equal(await chordsOf(writeChord('D-7', 5, -0.45)), 'Dm7');
});

test('several chord symbols in one bar stay apart', async () => {
  assert.equal(await chordsOf(writeChord('Dm7', 3), writeChord('C7', 16)), 'Dm7 C7');
  // so close that they look like one word
  assert.equal(await chordsOf(writeChord('Dm7', 3), writeChord('C7', 7.9)), 'Dm7 C7');
});

test('every spelling the pencil knows is a chord the score understands', () => {
  for (const [suffix] of SPELLINGS) assert.notEqual(parseChordSuffix(chordTextFromInk(`C${suffix}`).slice(1)).kind, 'other', suffix);
  for (const text of ['Cmaj7', 'CM7', 'Cj7', 'CT7', 'CT', 'Cm7', 'C-7', 'Cmi7', 'CH7', 'Co7', 'C7b9', 'C7(b9)', 'C7#11', 'C7(#11)', 'C7alt', 'Csus4', 'C6/9', 'C6/9/G', 'C9', 'C13', 'Cadd9', 'C+', 'Bb', 'Bb7', 'Bb5', 'F#m7b5', 'D/F#', 'Bb/D']) assert.ok(isChord(text), text);
  for (const text of ['', 'm7', 'C(', 'C7(b9', 'Cs', 'C/', 'C//G', 'CC', 'C7b9)']) assert.ok(!isChord(text), text);
  assert.deepEqual(['Cj7', 'CT9', 'C-T7', 'CmT', 'CH', 'Cmi9', 'C7+', 'CT7#11'].map(chordTextFromInk), ['Cmaj7', 'Cmaj9', 'Cm(maj7)', 'Cm(maj7)', 'Cm7b5', 'Cm9', 'Caug7', 'Cmaj7#11']);
});

test('the letters of a word may hang together', async () => {
  const [root, ...rest] = writeChord('Csus4', 5), [first, second, third, ...four] = rest;
  assert.equal(await chordsOf([root!, [...first!, ...second!, ...third!], ...four]), 'Csus4');
});

test('three heads drawn as single dashes on one stem are a chord', async () => {
  assert.equal(await readInk([dash(5, 3), dash(5, 4), dash(5, 2), line([5.45, 4], [5.5, -1.2])]), '16@4,6,8');
  assert.equal(await readInk([dash(5, 1), dash(5, 2), dash(5, 3.5), line([4.55, 1], [4.5, 6.3])]), '16@2,4,7');
});

test('a ring that begins with a hook inside is a whole note', async () => {
  const hooked = (x: number, y: number): InkStroke => [...line([x + 0.02, y - 0.12], [x + 0.05, y - 0.45], 4), ...ring(x, y).map(([a, b]): [number, number] => [a, b]).slice(19), ...ring(x, y).slice(0, 20)];
  assert.equal(await readInk([hooked(6, 1.5)]), '64@3');
  assert.equal(await readInk([ring(6, 3), ring(6, 2)]), '64@4,6');
});

test('a level block behind notes with stems is a half rest', async () => {
  const block: InkStroke = [[-0.6, 0], [0.6, 0.42], [0.6, 0], [-0.6, 0.42], [-0.6, 0], [0.6, 0.4]].flatMap(([dx, dy], index, all) => (index ? line([9 + all[index - 1]![0]!, 1.5 + all[index - 1]![1]!], [9 + dx!, 1.5 + dy!], 6) : []));
  assert.equal(await readInk([...upTo(-0.4, [[3, 3]]), ...upTo(-0.9, [[6, 2.5]]), block]), '16@6 16@5 rest32');
});

test('dashes far from their stems go to the stems in order, and a second beam may end too early', async () => {
  const places: Array<[number, number]> = [[2, 3], [4.6, 2.5], [7.2, 2], [9.8, 1.5]];
  const ink = places.flatMap(([x, y]) => [dash(x, y), line([x - 0.6, y + 1.3], [x - 0.9, 6.4])]);
  assert.equal(await readInk([...ink, line([1.1, 6.4], [8.9, 6.4]), line([2, 5.8], [8.9, 5.8])]), '4@6 4@5 4@4 4@3');
});

test('flags are counted, not the strokes a stem is made of', async () => {
  // a stem drawn twice, or in two pieces
  assert.equal(await readInk([head(5, 3.5), line([5.55, 3.4], [5.6, 0.1]), line([5.65, 0.1], [5.6, 2.6])]), '16@7');
  assert.equal(await readInk([head(5, 0.5), line([4.45, 0.6], [4.4, 2.4]), line([4.42, 2.2], [4.35, 4.2])]), '16@1');
  // head, stem and the long outer flag without lifting the pen, the short inner flags one by one
  const outer = (x: number, y: number) => [...head(x, y), ...line([x + 0.55, y], [x + 0.65, y - 3.8]).slice(1), ...line([x + 0.65, y - 3.8], [x + 2.4, y - 2.4]).slice(1)] as InkStroke;
  const inner = (x: number, y: number) => line([x, y], [x + 0.8, y + 0.6], 8);
  assert.equal(await readInk([outer(5, 3.5), inner(5.6, 0.8)]), '4@7');
  assert.equal(await readInk([outer(5, 3.5), inner(5.6, 0.6), inner(5.6, 1.4)]), '2@7');
});

test('a small m stands lower than the figure behind it, a capital begins level with it', async () => {
  const { readChords } = await loadHandwritingRecognizer();
  const root: InkStroke = [[1.5, -2.9], [1.1, -3.15], [0.5, -2.9], [0.1, -2.3], [0.2, -1.7], [0.8, -1.5], [1.6, -1.8]];
  const m = (y: number): InkStroke => [[1.9, y + 0.8], [2, y], [2.05, y + 0.7], [2.2, y + 0.1], [2.45, y], [2.5, y + 0.75], [2.65, y + 0.1], [2.9, y], [3, y + 0.8]];
  const seven: InkStroke = [[3.4, -3.3], [4.3, -3.35], [3.8, -2.7]];
  assert.deepEqual(readChords([root, m(-2.5), seven], []).map((chord: { text: string }) => chord.text), ['Cm7']);
});
