import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml } from '../lib/midi-export';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { parseInlineEntry, parseTimeText } from '../src/score-input/inline-entry';

const bar = (number: number, content: string, style = '', attributes = '') => `<measure number="${number}">${style || attributes ? `<attributes>${attributes}${style && `<measure-style>${style}</measure-style>`}</attributes>` : ''}${content}</measure>`;
const whole = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const rest = '<note><rest measure="yes"/><duration>4</duration><voice>1</voice></note>';
const start = (count: number) => `<measure-repeat type="start">${count}</measure-repeat>`;
const stop = '<measure-repeat type="stop"/>';
const score = (...bars: string[]) => buildDocumentState(`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${bars.join('')}</part></score-partwise>`);
const first = '<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>';
const plain = () => score(bar(1, whole('C'), '', first), bar(2, whole('D')), ...[3, 4, 5, 6].map((number) => bar(number, whole('E'))));
type State = ReturnType<typeof score>;
const signs = (state: State) => state.coreDocument!.score.parts[0]!.staves[0]!.measures.map((measure) => measure.measureRepeat ?? 0);
const heard = (state: State) => new Midi(buildFallbackMidiFromMusicXml(state.xml).data).tracks.flatMap((track) => track.notes.map((note) => note.name)).join(' ');
const written = (state: State) => [...state.xml.matchAll(/<measure number="(\d+)"(?:(?!<\/measure>)[\s\S])*?<measure-repeat([^>]*)>/g)].map((match) => `${match[1]}:${/type="(\w+)"/.exec(match[2]!)![1]}`);

test('a sign of a file goes on until its stop, and sounds like the bar before', () => {
  const state = score(bar(1, whole('C'), '', first), bar(2, rest, start(1)), bar(3, rest), bar(4, whole('G'), stop), bar(5, rest, start(2)), bar(6, rest));
  assert.deepEqual(signs(state), [0, 1, 1, 0, 2, 2]);
  assert.equal(heard(state), 'C5 C5 C5 G5 C5 G5');
  const edited = applyDocumentCommands(state, [{ type: 'setTitle', title: 'Edited' }]);
  assert.deepEqual(written(edited), ['2:start', '4:stop', '5:start']);
  assert.deepEqual(signs(buildDocumentState(edited.xml)), [0, 1, 1, 0, 2, 2]);
});

test('notes a file holds under a sign are played as they stand', () => {
  assert.equal(heard(score(bar(1, whole('C'), '', first), bar(2, whole('A'), start(1)))), 'C5 A5');
});

test('bars are put under a sign, and taken from it', () => {
  const set = applyDocumentCommands(plain(), [{ type: 'setMeasureRepeat', measureNumber: 3, endMeasureNumber: 4, repeatCount: 1 }]);
  assert.deepEqual(signs(set), [0, 0, 1, 1, 0, 0]);
  assert.equal(heard(set), 'C5 D5 D5 D5 E5 E5');
  assert.deepEqual(signs(applyDocumentCommands(set, [{ type: 'setMeasureRepeat', measureNumber: 3, endMeasureNumber: 4, repeatCount: 0 }])), [0, 0, 0, 0, 0, 0]);
  const two = applyDocumentCommands(plain(), [{ type: 'setMeasureRepeat', measureNumber: 3, endMeasureNumber: 6, repeatCount: 2 }]);
  assert.equal(heard(two), 'C5 D5 C5 D5 C5 D5');
  assert.match(two.xml, /<measure-repeat type="start" slashes="2">2</);
});

test('a sign without enough bars before it is refused', () => {
  const state = plain();
  const refused = applyDocumentCommands(state, [{ type: 'setMeasureRepeat', measureNumber: 1, repeatCount: 1 }]);
  assert.equal(refused.xml, state.xml);
  assert.ok(refused.diagnostics.some((entry) => entry.code === 'measure_repeat_rejected'));
});

test('a note written under a sign takes its place, with the other bar of a sign over two', () => {
  const set = applyDocumentCommands(plain(), [{ type: 'setMeasureRepeat', measureNumber: 3, endMeasureNumber: 6, repeatCount: 2 }]);
  const entered = applyDocumentCommands(set, [{ type: 'insertNoteAt', measureNumber: 4, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'A', octave: 4, alter: 0, durationType: 'quarter', isDotted: false }]);
  assert.deepEqual(signs(entered), [0, 0, 0, 0, 2, 2]);
  const inserted = applyDocumentCommands(set, [{ type: 'insertMeasureAfter', measureNumber: 3 }]);
  assert.deepEqual(signs(inserted), [0, 0, 0, 0, 2, 2, 0], 'half a sign is no sign');
});

const context = { anchor: { corePartId: 'P1', measureNumber: 3, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 }, rangeEnd: { measureNumber: 4 } } as unknown as Parameters<typeof parseInlineEntry>[2];

test('the signs are typed as simile, %1, %2 and %4', () => {
  const typed = (text: string) => { const result = parseInlineEntry('repeat', text, context); return result.ok ? result.commands[0] : null; };
  assert.deepEqual(typed('simile'), { type: 'setMeasureRepeat', measureNumber: 3, endMeasureNumber: 4, repeatCount: 1, corePartId: 'P1', staffIndex: 1 });
  assert.equal((typed('%2') as { repeatCount: number }).repeatCount, 2);
  assert.equal(typed('%')!.type, 'addSegno');
});

test('C and cut C are drawn as signs, and 4/4 as numbers', () => {
  const time = (text: string) => ({ type: 'setTimeSignature' as const, ...parseTimeText(text)! });
  const common = applyDocumentCommands(plain(), [time('c')]);
  assert.match(common.xml, /<time symbol="common">/);
  assert.equal(buildDocumentState(common.xml).coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.attributes[0]!.time!.symbol, 'common');
  const cut = applyDocumentCommands(common, [time('c|')]);
  assert.match(cut.xml, /<time symbol="cut">\s*<beats>2<\/beats>/);
  assert.doesNotMatch(applyDocumentCommands(cut, [time('4/4')]).xml, /symbol="c/);
});
