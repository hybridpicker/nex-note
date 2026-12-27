import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { act } from 'react-test-renderer';

import { sanitizeXmlForMidiExport } from '../lib/midi-export.ts';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { extractPartMusicXml } from '../lib/part-extraction.ts';
import { engravedXml } from '../src/render-bridge/osmd/engraved-xml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { partViewOf } from '../src/score-core/part-view.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { scoreXml } from './support/entry-fixtures.ts';
import { mountEditor, type EntryHarness } from './support/entry-harness.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

/* WF52 to WF64 and PG71, PG72 of docs/first-class-editor-ledger.md: what two copyists found in rounds 2 and 3. */
const blank = (instrumentIds: string[], more = {}) => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds, measureCount: 8, ...more });
const run = (xml: string, ...commands: unknown[]) => applyDocumentCommands(buildDocumentState(xml), commands as ScoreCommand[]);
const note = (step: string, octave: number, duration: number, type: string, voice = 1, staff = 1) => (
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>${type}</type><staff>${staff}</staff></note>`
);
const run4 = (steps: string, octave: number, voice = 1, staff = 1) => [...steps].map((step) => note(step, octave, 4, 'quarter', voice, staff)).join('');
/** Two bars for the piano: a half and a whole on top, quarters below, and a second voice in the right hand of bar 1. */
const PIANO = scoreXml({
  beats: 4, beatType: 4, measures: 4, parts: [{
    id: 'P1', name: 'Piano', clefs: [{ sign: 'G', line: 2 }, { sign: 'F', line: 4 }],
    content: {
      '1:1': `${note('C', 5, 8, 'half')}${note('D', 5, 8, 'half')}<backup><duration>16</duration></backup>${note('E', 4, 16, 'whole', 2)}`,
      '1:2': run4('CDEF', 3, 5, 2),
    },
  }],
});
const down = (editor: EntryHarness) => { act(() => editor.current.extendSelection('down')); editor.rerender(); };
const names = (editor: EntryHarness) => editor.current.selectedNotes.map((entry) => `${entry.step}${entry.octave}`).sort().join(' ');

test('WF52: a range that goes down a staff reaches to the end of its last note', () => {
  const editor = mountEditor(PIANO);
  editor.press('Cmd+Home Shift+ArrowRight');
  down(editor);
  assert.equal(names(editor), 'C3 C5 D3 D5 E3 E4 F3');
});

test('WF62: bars marked with the keys hold every voice, also when the range goes on', () => {
  const editor = mountEditor(PIANO);
  editor.press('Cmd+Home Cmd+Shift+ArrowRight');
  assert.equal(names(editor), 'C5 D5 E4');
  editor.press('Shift+ArrowLeft');
  assert.equal(names(editor), 'C5 E4');
});

test('WF53: the final barline stands at the end when a new meter needs more bars', () => {
  for (const instruments of [['flute'], ['flute', 'piano']]) {
    const { coreDocument } = run(blank(instruments), { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 5 });
    for (const part of coreDocument!.score.parts) for (const staff of part.staves) {
      assert.ok(staff.measures.length > 8);
      assert.deepEqual(staff.measures.filter((bar) => bar.rightBarline === 'final').map((bar) => bar.measureNumber), [staff.measures.length]);
    }
  }
});

test('WF54: a part taken out has its own breaks, page and collected rests, and no name in the place of the poet', () => {
  const { xml } = run(
    blank(['flute', 'cello'], { lyricist: 'A Poet' }),
    { type: 'setMeasureLayoutHint', measureNumber: 3, hint: 'newSystem', value: true },
    { type: 'setPartLayout', partId: 'P2', layout: { systemBreaks: [5] } },
  );
  const part = extractPartMusicXml(xml, 'P2');
  const bar = (number: number) => new RegExp(`<measure number="${number}"[\\s\\S]*?</measure>`).exec(part)![0];
  assert.match(bar(5), /new-system="yes"/);
  assert.doesNotMatch(bar(3), /new-system="yes"/);
  assert.match(bar(1), /<multiple-rest>4<\/multiple-rest>/);
  assert.match(bar(5), /<multiple-rest>4<\/multiple-rest>/);
  assert.match(part, /<creator type="lyricist">A Poet<\/creator>/);
  // It is a score of its own that can be written into.
  const typed = run(part, { type: 'insertNoteAt', measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 32, step: 'C', octave: 3, alter: 0, durationType: 'quarter', isDotted: false, mode: 'overwrite' });
  assert.match(typed.xml, /<step>C<\/step>/);
  assert.match(typed.xml, /<multiple-rest>1?<\/multiple-rest>|<multiple-rest>4<\/multiple-rest>/);
});

test('WF60: a grace note with a stroke is short in the MIDI file, one without keeps its value', () => {
  const grace = (slash: string) => blank(['flute']).replace(/<note>/, `<note><grace${slash}/><pitch><step>E</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type></note><note>`);
  const typeOf = (xml: string) => /<grace[\s\S]*?<type>(.*?)<\/type>/.exec(sanitizeXmlForMidiExport(xml).xml)![1];
  assert.equal(typeOf(grace(' slash="yes"')), '32nd');
  assert.equal(typeOf(grace('')), 'eighth');
});

test('WF63: a copy of both hands pasted on the left hand leaves out the staff that has no place', () => {
  const editor = mountEditor(PIANO);
  editor.press('Cmd+Home Shift+ArrowRight');
  down(editor);
  editor.press('Cmd+c Escape');
  const { coreDocument } = buildDocumentState(PIANO);
  const target = coreDocument!.score.parts[0]!.staves[1]!.measures[2]!;
  assert.equal(target.voices.length, 1);
  editor.press('Cmd+Home Alt+ArrowDown Alt+ArrowDown Cmd+ArrowRight Cmd+ArrowRight');
  assert.deepEqual([editor.current.selectedNote?.staffIndex, editor.current.selectedNote?.measureNumber], [2, 3]);
  editor.press('Cmd+v');
  const [right, left] = buildDocumentState(editor.xml).coreDocument!.score.parts[0]!.staves;
  const written = (staff: typeof left) => staff!.measures[2]!.voices.map((voice) => voice.events.map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}` : 'rest')).join(' '));
  assert.deepEqual(written(right), ['rest']);
  assert.deepEqual(written(left), ['C5 D5', 'E4']);
  assert.match(editor.current.editorError ?? '', /has no staff here/);
});

test('WF64: a system text stands once in the file and in every part, and goes from there', () => {
  const words = { type: 'addWords', text: 'poco meno mosso', measureNumber: 3, staffIndex: 1, placement: 'above', system: true, timestampNum: 0, timestampDen: 32 };
  const state = run(blank(['flute', 'piano', 'cello']), words);
  assert.equal(state.xml.match(/poco meno mosso/g)?.length, 1);
  assert.match(state.xml, /<direction placement="above" system="only-top">/);
  const again = buildDocumentState(state.xml);
  for (const id of ['P1', 'P2', 'P3']) assert.equal(extractPartMusicXml(again.xml, id).match(/poco meno mosso/g)?.length, 1, id);
  const view = partViewOf(again.coreDocument!, again.xml, 'P3', { collectRests: false })!;
  const shown = view.document.score.parts[0]!.staves[0]!.measures[2]!.directions.find((direction) => direction.kind === 'words')!;
  const gone = applyDocumentCommands(again, [{ type: 'removeDirection', directionId: shown.id, kind: 'words', text: shown.value!, corePartId: view.document.score.parts[0]!.id, measureNumber: 3, staffIndex: 1 }] as ScoreCommand[]);
  assert.doesNotMatch(gone.xml, /poco meno mosso/);
});

test('PG71: a text above the staff looks the same whatever it says; tempo words and jumps keep their style', () => {
  const page = (text: string, look = '') => engravedXml(blank(['flute']).replace(/<note>/, `<direction placement="above"><direction-type><words${look}>${text}</words></direction-type><staff>1</staff></direction><note>`));
  const plain = (text: string, look = '') => page(text, look).includes(`>\u2060${text}<`);
  for (const text of ['a little faster', 'poco meno mosso', 'slower', 'With energy', 'dolce']) assert.ok(plain(text), text);
  for (const text of ['rit.', 'accel.', 'a tempo', 'Allegro', 'Andante con moto', 'D.S. al Coda', 'Fine']) assert.ok(!plain(text), text);
  assert.ok(!plain('faster', ' font-weight="bold"'), 'the file asks for bold');
});

test('PG72: a new score has the brackets of its families and numbers for two of a kind', () => {
  const quartet = blank(['violin', 'violin', 'viola', 'cello']);
  assert.deepEqual([...quartet.matchAll(/<part-abbreviation>(.*?)</g)].map((match) => match[1]).slice(0, 2), ['Vln. 1', 'Vln. 2']);
  assert.deepEqual(buildDocumentState(quartet).coreDocument!.score.partGroups, [{ startPartId: 'P1', endPartId: 'P4', symbol: 'bracket', barlines: true }]);
  assert.equal(buildDocumentState(blank(['flute', 'piano'])).coreDocument!.score.partGroups, undefined);
  assert.deepEqual(buildDocumentState(blank(['soprano', 'alto', 'tenor', 'bass', 'piano'])).coreDocument!.score.partGroups, [{ startPartId: 'P1', endPartId: 'P4', symbol: 'bracket', barlines: false }]);
});
