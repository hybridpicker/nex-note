import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { mountEditor } from './support/entry-harness.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

/* WF188: a rest can stand higher or lower than the engraver would put it. */
const at = (timestampNum: number, voiceId = 1, measureNumber = 1) => ({ measureNumber, staffIndex: 1, voiceId, timestampNum, timestampDen: 4 });
const empty = () => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute'], measureCount: 2 });
const typed = (keys: string) => { const editor = mountEditor(empty()); editor.press(`Cmd+Home N 5 ${keys} Escape`); const { xml } = editor; editor.unmount(); return buildDocumentState(xml); };
type State = ReturnType<typeof typed>;
const run = (state: State, ...commands: object[]) => applyDocumentCommands(state, commands as Parameters<typeof applyDocumentCommands>[1]);
/** The heights the file names for its rests; a rest without one is left out. */
const heights = (xml: string) => [...xml.replace(/>\s+</g, '><').matchAll(/<rest[^>]*><display-step>(\w)<\/display-step><display-octave>(\d)/g)].map(([, step, octave]) => `${step}${octave}`);

test('a rest is moved, keeps its place in the file and goes back', () => {
  const moved = run(typed('c'), { type: 'setRestPlace', place: 6, ...at(1) });
  assert.deepEqual(heights(moved.xml), ['A5']);
  const opened = buildDocumentState(moved.xml);
  assert.deepEqual(heights(run(opened, { type: 'setRestPlace', place: 4, ...at(1) }).xml), ['F5']);
  assert.deepEqual(heights(run(opened, { type: 'setRestPlace', place: null, ...at(1) }).xml), []);
});

test('the place belongs to the staff: another clef names another height', () => {
  const moved = run(typed('c'), { type: 'setRestPlace', place: -4, ...at(1) });
  assert.deepEqual(heights(moved.xml), ['E4']);
  assert.deepEqual(heights(run(moved, { type: 'setClef', sign: 'F', line: 4, measureNumber: 1, staffIndex: 1 }).xml), ['G2']);
});

test('what is written elsewhere in the bar leaves the rest where it is', () => {
  const moved = run(typed('c d'), { type: 'setRestPlace', place: 6, ...at(2) });
  const editor = mountEditor(moved.xml);
  editor.press('Cmd+Home N 5 e Escape');
  assert.deepEqual(heights(editor.xml), ['A5']);
  editor.unmount();
});

test('a note is not moved by it', () => {
  const start = typed('c');
  const result = run(start, { type: 'setRestPlace', place: 6, ...at(0) });
  assert.deepEqual(heights(result.xml), []);
  assert.ok(result.diagnostics.some((entry) => entry.code === 'rest_place_rejected'));
});

test('the arrow keys move a selected rest by a space, and one step back undoes each', () => {
  const editor = mountEditor(typed('c 0 d').xml);
  editor.press('Cmd+Home ArrowRight');
  assert.equal(editor.current.selectedNote?.isRest, true);
  editor.press('ArrowUp');
  editor.press('ArrowUp');
  assert.deepEqual(heights(editor.xml), ['F5']);
  editor.press('ArrowDown');
  assert.deepEqual(heights(editor.xml), ['D5']);
  assert.equal(editor.current.selectedNote?.isRest, true, 'the rest stays selected');
  editor.unmount();
});

test('with notes in the selection the arrow keys change the notes only', () => {
  const editor = mountEditor(typed('c 0 d').xml);
  editor.press('Cmd+a ArrowUp');
  assert.deepEqual(heights(editor.xml), []);
  assert.match(editor.xml, /<alter>1<\/alter>/);
  editor.unmount();
});
