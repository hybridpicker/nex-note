import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react-test-renderer';

import { scoreXml } from './support/entry-fixtures.ts';
import { mountEditor, type EntryHarness } from './support/entry-harness.ts';

/* SW1: MuseScore `select-staff-above` / `select-staff-below` and `top-chord` / `bottom-chord`. */
const note = (step: string, octave: number, staff: number, chord = false) => (
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>${staff * 4 - 3}</voice><type>quarter</type><staff>${staff}</staff></note>`
);
const TRIO = scoreXml({
  beats: 4, beatType: 4, measures: 2, parts: [
    {
      id: 'P1', name: 'Piano', clefs: [{ sign: 'G', line: 2 }, { sign: 'F', line: 4 }], content: {
        '1:1': `${note('C', 5, 1)}${note('E', 5, 1, true)}${note('G', 5, 1, true)}${note('D', 5, 1)}${note('E', 5, 1)}${note('F', 5, 1)}`,
        '1:2': ['C', 'D', 'E', 'F'].map((step) => note(step, 3, 2)).join(''),
      },
    },
    { id: 'P2', name: 'Cello', clefs: [{ sign: 'F', line: 4 }] },
  ],
});
const shown = (editor: EntryHarness) => editor.current.selectedNotes.map((entry) => `${entry.corePartId!.replace('part:', '')}/${entry.staffIndex} ${entry.isRest ? 'rest' : `${entry.step}${entry.octave}`}`);
const extend = (editor: EntryHarness, direction: 'up' | 'down') => { act(() => editor.current.extendSelection(direction)); editor.rerender(); };
function onSecondBeat() {
  const editor = mountEditor(TRIO);
  editor.press('Cmd+Home');
  for (let step = 0; step < 4 && shown(editor)[0] !== 'P1/1 D5'; step += 1) editor.press('ArrowRight');
  assert.deepEqual(shown(editor), ['P1/1 D5']);
  return editor;
}

test('the range grows to the staff below over the same time, and shrinks back', () => {
  const editor = onSecondBeat();
  editor.press('Shift+ArrowRight');
  assert.deepEqual(shown(editor), ['P1/1 D5', 'P1/1 E5']);
  extend(editor, 'down');
  assert.deepEqual(shown(editor).sort(), ['P1/1 D5', 'P1/1 E5', 'P1/2 D3', 'P1/2 E3']);
  extend(editor, 'down');
  assert.equal(shown(editor).length, 5, 'the whole-bar rest of the cello belongs to it');
  assert.ok(shown(editor).includes('P2/1 rest'));
  extend(editor, 'down');
  assert.equal(shown(editor).length, 5, 'there is no staff below');
  extend(editor, 'up');
  extend(editor, 'up');
  assert.deepEqual(shown(editor), ['P1/1 D5', 'P1/1 E5']);
  editor.unmount();
});

test('a range over two staves goes on to the side over both', () => {
  const editor = onSecondBeat();
  extend(editor, 'down');
  editor.press('Shift+ArrowRight');
  assert.deepEqual(shown(editor).sort(), ['P1/1 D5', 'P1/1 E5', 'P1/2 D3', 'P1/2 E3']);
  editor.press('Delete');
  assert.equal((editor.xml.match(/<step>[DE]<\/step>/g) ?? []).length, 1, 'both beats of both staves go, the E of the chord stays');
  editor.unmount();
});

test('Cmd+Alt+Up and Down go to the ends of the chord', () => {
  const editor = mountEditor(TRIO);
  editor.press('Cmd+Home');
  editor.press('Cmd+Alt+ArrowUp');
  assert.deepEqual(shown(editor), ['P1/1 G5']);
  editor.press('Cmd+Alt+ArrowDown');
  assert.deepEqual(shown(editor), ['P1/1 C5']);
  editor.unmount();
});
