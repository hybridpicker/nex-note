import assert from 'node:assert/strict';
import test from 'node:test';

import { mountApp } from './support/app-harness.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { selectableNotes } from './support/entry-harness.ts';

/* Ledger WF35: the arrow keys walked through the tones of a chord. MuseScore goes to the next chord (`Score::move`, 4.6.0). */
const chord = (steps: string) => [...steps].map((step, index) => `<note>${index ? '<chord/>' : ''}<pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const SCORE = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': `${chord('CEG')}${chord('DFA')}${chord('E')}${chord('FA')}` } }] });

test('WF35: left and right go from chord to chord and take the top note, Alt with up and down goes through its tones', () => {
  const app = mountApp(SCORE);
  app.click(selectableNotes(app.xml)[0]!);
  const at = () => `${app.editor.selectedNote?.step}${(app.editor.selectedNote?.timestampNum ?? 0) / (app.editor.selectedNote?.timestampDen || 1) * 4}`;
  const path = 'ArrowRight Alt+ArrowDown Alt+ArrowDown ArrowRight ArrowRight ArrowLeft ArrowLeft ArrowLeft'.split(' ').map((key) => { app.press(key); return at(); });
  assert.deepEqual(path, ['A1', 'F1', 'D1', 'E2', 'A3', 'E2', 'A1', 'G0']);
  app.unmount();
});
