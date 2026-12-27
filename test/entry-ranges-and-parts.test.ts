import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react-test-renderer';

import { firstOfEachStaff } from '../hooks/useNoteEditor.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { parseInlineEntry } from '../src/score-input/inline-entry.ts';
import { scoreXml } from './support/entry-fixtures.ts';
import { mountEditor, type EntryHarness } from './support/entry-harness.ts';

/* WF38 to WF41 of docs/first-class-editor-ledger.md: what a copyist found in ranges, letters and parts. */
const quarter = (step: string, octave: number, more = '') => (
  `<note>${more}<pitch><step>${step}</step>${more.includes('sharp') ? '<alter>1</alter>' : ''}<octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`
);
const rest = '<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note>';
const QUARTET = scoreXml({
  beats: 4, beatType: 4, measures: 2, parts: ['P1', 'P2', 'P3'].map((id, index) => ({
    id, name: ['Flute', 'Horn', 'Bassoon'][index]!, clefs: [{ sign: 'G' as const, line: 2 }],
    content: { '1:1': `${quarter('G', 4)}${quarter('A', 4)}${quarter('B', 4)}${rest}` },
  })),
});
const bars = (editor: EntryHarness, part: number) => importMusicXmlToCore(editor.xml).score.parts[part]!.staves[0]!.measures;
const pitches = (editor: EntryHarness, part: number, bar = 0) => bars(editor, part)[bar]!.voices[0]!.events
  .map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter === 1 ? '#' : event.pitch.alter === -1 ? 'b' : ''}${event.pitch.octave}` : 'rest')).join(' ');
const partsOf = (editor: EntryHarness) => [...new Set(editor.current.selectedNotes.map((note) => note.corePartId))];

test('WF38: in the view of a part the keys never reach another part', () => {
  const editor = mountEditor(QUARTET, { viewedPartId: 'P2' });
  editor.press('Cmd+Home');
  assert.deepEqual(partsOf(editor), ['part:P2']);
  editor.press('Alt+ArrowDown Alt+ArrowDown');
  assert.deepEqual(partsOf(editor), ['part:P2'], 'down');
  editor.press('Alt+ArrowUp Cmd+End');
  assert.deepEqual(partsOf(editor), ['part:P2'], 'up and to the end');
  act(() => editor.current.extendSelection('down'));
  editor.rerender();
  assert.deepEqual(partsOf(editor), ['part:P2'], 'the range');
});

test('WF38: note input without a selection begins in the part that is shown, in the score at the top', () => {
  for (const [viewedPartId, at] of [['P2', 1], ['P3', 2], [undefined, 0]] as const) {
    const editor = mountEditor(QUARTET, { viewedPartId });
    editor.press('N 5 e e e e');
    [0, 1, 2].forEach((part) => assert.equal(pitches(editor, part).startsWith('E'), part === at, `${viewedPartId}: part ${part} is ${pitches(editor, part)}`));
  }
});

test('WF39: a letter on a selected note takes the accidental of the key', () => {
  const inKey = (fifths: number, notes: string) => QUARTET.replace(/<attributes>/, `<attributes>`).replace(/<fifths>0<\/fifths>/g, `<fifths>${fifths}</fifths>`).replace(quarter('G', 4), notes);
  const sharp = (step: string) => `<note><pitch><step>${step}</step><alter>1</alter><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
  for (const [fifths, from, letter, to] of [[1, sharp('F'), 'g', 'G4'], [1, quarter('G', 4), 'f', 'F#4'], [2, sharp('C'), 'd', 'D4'], [2, quarter('D', 4), 'c', 'C#4']] as const) {
    const editor = mountEditor(inKey(fifths, from));
    assert.match(editor.xml, new RegExp(`<fifths>${fifths}</fifths>`));
    editor.press(`Cmd+Home ${letter}`);
    assert.equal(pitches(editor, 0).split(' ')[0], to, `${letter} with ${fifths} sharps`);
  }
});

test('WF40: Shift and an arrow go from chord to chord and take whole chords', () => {
  const chord = `${quarter('G', 4)}${quarter('B', 4, '<chord/>')}${quarter('D', 5, '<chord/>')}`;
  const editor = mountEditor(QUARTET.replace(quarter('G', 4), chord).replace(quarter('A', 4), `${quarter('A', 4)}${quarter('C', 5, '<chord/>')}`));
  editor.press('Cmd+Home Shift+ArrowRight');
  const names = () => editor.current.selectedNotes.map((note) => `${note.step}${note.octave}`).sort().join(' ');
  assert.equal(names(), 'A4 B4 C5 D5 G4');
  editor.press('Shift+ArrowRight');
  assert.equal(editor.current.selectedNotes.length, 6);
  editor.press('Shift+ArrowLeft');
  assert.equal(names(), 'A4 B4 C5 D5 G4');
});

test('WF40: a range made with the arrows stays in its voice', () => {
  const low = `<backup><duration>16</duration></backup>${['C', 'D', 'E', 'F'].map((step) => quarter(step, 4).replace('<voice>1</voice>', '<voice>2</voice>')).join('')}`;
  const first = QUARTET.indexOf('</measure>');
  const editor = mountEditor(QUARTET.slice(0, first) + low + QUARTET.slice(first));
  editor.press('Cmd+Home');
  const top = editor.current.selectedNote!;
  editor.press('Alt+ArrowDown');
  // Both voices are selected, as after a click on the bar.
  act(() => editor.current.handleNoteClick(top, { additive: true }));
  assert.equal(new Set(editor.current.selectedNotes.map((note) => note.voiceId)).size, 2);
  editor.press('Shift+ArrowRight Shift+ArrowRight');
  assert.equal(editor.current.selectedNotes.length, 3);
  assert.equal(new Set(editor.current.selectedNotes.map((note) => note.voiceId)).size, 1);
});

test('WF40: a range that ends with a rest is transposed', () => {
  for (const [key, want] of [['Cmd+ArrowUp', 'G5 A5 B5 rest'], ['ArrowUp', 'G#4 A#4 C5 rest'], ['Alt+Shift+ArrowUp', 'A4 B4 C5 rest']] as const) {
    const editor = mountEditor(QUARTET);
    editor.press(`Cmd+Home Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight ${key}`);
    assert.equal(pitches(editor, 0), want, key);
  }
});

const marks = (editor: EntryHarness, part: number, kind: string) => bars(editor, part).flatMap((bar) => bar.directions).filter((direction) => direction.kind === kind).length;

test('WF41: a dynamic for a range stands once in every staff, a hairpin too', () => {
  const editor = mountEditor(QUARTET);
  editor.press('Cmd+Home Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight');
  act(() => editor.current.extendSelection('down'));
  editor.rerender();
  act(() => editor.current.addDynamic('ff'));
  editor.rerender();
  assert.deepEqual([0, 1, 2].map((part) => marks(editor, part, 'dynamics')), [1, 1, 0]);
  act(() => editor.current.addHairpin('crescendo'));
  editor.rerender();
  assert.deepEqual([0, 1, 2].map((part) => marks(editor, part, 'wedge')), [2, 2, 0], 'a start and a stop each');

  const [first, second] = firstOfEachStaff(editor.current.selectedNotes).map((note) => ({ ...note, coreMeasureId: null, corePartId: note.corePartId ?? null, coreEntityId: null }));
  const typed = parseInlineEntry('dynamic', 'mf', { anchor: first!, otherStaves: [second!] });
  assert.ok(typed.ok);
  assert.equal(typed.commands.length, 2);
});

test('WF41: notes picked one by one get a dynamic each', () => {
  const editor = mountEditor(QUARTET);
  editor.press('Cmd+Home');
  const first = editor.current.selectedNote!;
  editor.press('ArrowRight ArrowRight');
  const third = editor.current.selectedNote!;
  act(() => editor.current.handleNoteClick(first));
  act(() => editor.current.handleNoteClick(third, { additive: true }));
  editor.rerender();
  assert.equal(editor.current.selectedNotes.length, 2);
  act(() => editor.current.addDynamic('p'));
  assert.equal(marks(editor, 0, 'dynamics'), 2);
});

test('WF41: an accent over a range leaves its rests alone, a fermata does not', () => {
  const editor = mountEditor(QUARTET);
  editor.press('Cmd+Home Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight Shift+v');
  assert.deepEqual(bars(editor, 0)[0]!.voices[0]!.events.map((event) => (event.articulations ?? []).length), [1, 1, 1, 0]);
  act(() => editor.current.toggleArticulation('fermata'));
  assert.equal(importMusicXmlToCore(editor.xml).fermataEventIds.size, 4);
});
