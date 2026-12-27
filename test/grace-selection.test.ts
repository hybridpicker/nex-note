import assert from 'node:assert/strict';
import test from 'node:test';

import { mountApp } from './support/app-harness.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { selectableNotes } from './support/entry-harness.ts';
import { summarizeScore } from './support/score-summary.ts';

/* Ledger KB6: after `/` the main note stayed selected, and the next key changed that one. MuseScore selects the new grace note (`Score::cmdAddGrace`, 4.6.0). */
const NOTES = [...'CEGB'].map((step) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');

test('KB6: a new grace note is selected, takes the next pitch key, and undo goes back to its note', () => {
  const app = mountApp(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': NOTES } }] }));
  app.click(selectableNotes(app.xml)[1]!);
  const notes = () => summarizeScore(app.xml).filter((line) => line.includes('@1 '));
  app.press('/');
  app.press('Alt+Shift+ArrowDown');
  assert.deepEqual(notes(), ['m1 v1 @1 D4 eighth [grace]', 'm1 v1 @1 E4 quarter']);
  app.press('Cmd+z');
  app.press('Cmd+z');
  assert.deepEqual(notes(), ['m1 v1 @1 E4 quarter']);
  assert.equal(`${app.editor.selectedNote?.step}${app.editor.selectedNote?.octave}`, 'E4');
  app.unmount();
});
