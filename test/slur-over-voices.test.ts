import assert from 'node:assert/strict';
import test from 'node:test';

import { act } from 'react-test-renderer';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { mountApp } from './support/app-harness.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { selectableNotes } from './support/entry-harness.ts';

/*
 * Ledger MO9: a slur over a range ended at the last note of the range, whichever voice it had. MuseScore 4.6.0 writes one
 * slur for every voice (`NotationInteraction::doAddSlur`).
 */
const note = (step: string, voice: number, duration: number) => `<note><pitch><step>${step}</step><octave>${voice === 1 ? 5 : 4}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>${duration === 8 ? 'half' : 'quarter'}</type></note>`;
const SCORE = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': `${note('C', 1, 8)}${note('D', 1, 8)}<backup><duration>16</duration></backup>${[...'EFGA'].map((step) => note(step, 2, 4)).join('')}` } }] });
const slurs = (xml: string) => {
  const core = importMusicXmlToCore(xml);
  const names = new Map(core.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.voices.flatMap((voice) => voice.events.map((event) => [event.id, event.kind === 'note' ? event.pitch.step : 'rest'] as const))));
  return core.slurs.map((slur) => `${names.get(slur.startEventId)}-${names.get(slur.stopEventId)}`).sort();
};

test('MO9: a slur over a range with two voices is one slur for each voice', () => {
  const app = mountApp(SCORE);
  const notes = selectableNotes(app.xml);
  const of = (step: string) => notes.find((entry) => entry.step === step)!;
  const slur = () => { act(() => { app.editor.toggleSlur(); }); app.rerender(); };
  app.click(of('C'));
  app.click(of('A'), { range: true });
  slur();
  assert.deepEqual(slurs(app.xml), ['C-D', 'E-A']);
  slur();
  assert.deepEqual(slurs(app.xml), [], 'and away again');
  app.click(of('E'));
  app.click(of('F'), { additive: true });
  slur();
  assert.deepEqual(slurs(app.xml), ['E-F'], 'notes of one voice');
  app.unmount();
});
