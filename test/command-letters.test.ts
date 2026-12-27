import assert from 'node:assert/strict';
import test from 'node:test';

import { mountApp } from './support/app-harness.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { selectableNotes } from './support/entry-harness.ts';
import { summarizeScore } from './support/score-summary.ts';

/* Ledger KB3: Cmd+F opened the search and made the selected note an F as well. A letter with Cmd or Alt is a command, not a pitch. */
const NOTES = [...'CEGB'].map((step) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const SCORE = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': NOTES } }] });

for (const mode of ['a selected note', 'note input']) {
  test(`KB3: a letter with Cmd or Alt leaves the pitch alone (${mode})`, () => {
    const app = mountApp(SCORE);
    app.click(selectableNotes(app.xml)[1]!);
    if (mode === 'note input') app.press('n');
    const before = summarizeScore(app.xml);
    for (const key of ['Cmd+f', 'Cmd+e', 'Cmd+g', 'Alt+a', 'Alt+f']) app.press(key);
    assert.deepEqual(summarizeScore(app.xml), before);
    // Without them it is a pitch as ever.
    app.press('f');
    assert.notDeepEqual(summarizeScore(app.xml), before);
    app.unmount();
  });
}
