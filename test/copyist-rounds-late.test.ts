import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { buildDocumentState, applyDocumentCommands } from '../src/score-core/commands/apply-document-commands.ts';
import { describeSelectionStatus } from '../components/NotationToolbar.tsx';
import { mountEditor } from './support/entry-harness.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

/* WF190 to WF194 of docs/first-class-editor-ledger.md: what the copyists of rounds 23 and 24 found. */
const blank = (instrumentId: string) => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: [instrumentId], measureCount: 4 });

test('WF190: nothing is pasted into the middle of a tuplet, and its first note takes a paste', () => {
  const editor = mountEditor(blank('violin'));
  editor.press('N 6 c Escape Escape Cmd+Home Cmd+c');
  editor.press('ArrowRight N 5 Cmd+3 e f g Escape Escape');
  const before = editor.xml;
  editor.press('Cmd+Home ArrowRight ArrowRight');
  assert.equal(editor.current.selectedNote?.step, 'F');
  editor.press('Cmd+v');
  assert.equal(editor.xml, before);
  editor.press('ArrowLeft Cmd+v');
  assert.notEqual(editor.xml, before);
  assert.equal(buildDocumentState(editor.xml).coreDocument!.tuplets.length, 0, 'the tuplet that is reached goes as a whole');
  editor.unmount();
});

test('WF191: the ends of a chord that was typed a moment ago are found', () => {
  const editor = mountEditor(blank('violin'));
  editor.press('N 5 c Shift+e Shift+g d Escape Cmd+Home Cmd+Alt+ArrowUp');
  assert.equal(editor.current.selectedNote?.step, 'G');
  editor.press('Cmd+Alt+ArrowDown');
  assert.equal(editor.current.selectedNote?.step, 'C');
  editor.unmount();
});

test('WF192: a line that crosses the staves of a piano gets one slur', () => {
  const editor = mountEditor(blank('piano'));
  editor.press('N 4 c b a g f e d c Escape Cmd+Home ArrowRight ArrowRight ArrowRight ArrowRight Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight Cmd+Shift+ArrowDown');
  editor.press('Cmd+Home Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight S');
  const { slurs } = buildDocumentState(editor.xml).coreDocument!;
  assert.equal(slurs.length, 1);
  editor.unmount();
});

test('WF194: after a new meter the status line names the new length of an empty bar', () => {
  const state = buildDocumentState(blank('violin'));
  const measure = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!;
  const rest = measure.voices[0]!.events[0]!;
  const selected = {
    step: 'C', alter: 0, octave: 4, isRest: true, corePartId: state.coreDocument!.score.parts[0]!.id, coreMeasureId: measure.id, coreEntityId: 'event:gone',
    measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: rest.timestampDen, durationType: 'whole', isDotted: false,
  } as unknown as Parameters<typeof describeSelectionStatus>[1];
  const next = applyDocumentCommands(state, [{ type: 'setTimeSignature', measureNumber: 1, beats: 3, beatType: 4 } as never]);
  const status = describeSelectionStatus(next.coreDocument, selected, ((key: string) => key) as never, (() => '') as never);
  assert.deepEqual([status!.value, status!.dotted], ['half', true]);
});
