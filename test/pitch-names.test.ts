import assert from 'node:assert/strict';
import test from 'node:test';

import { pitchLabel, pitchName } from '../lib/pitch-names';

/* DS13 of docs/first-class-editor-ledger.md. The names are those of MuseScore 4.6.0, share/locale/musescore_*.ts, context "global". */
const names = (locale: Parameters<typeof pitchName>[0], alter: number) => [...'CDEFGAB'].map((step) => pitchName(locale, { step, alter })).join(' ');

test('DS13: pitches have the names of the language', () => {
  assert.equal(names('de', -2), 'Ceses Deses Eses Feses Geses Ases Heses');
  assert.equal(names('de', -1), 'Ces Des Es Fes Ges As B');
  assert.equal(names('de', 0), 'C D E F G A H');
  assert.equal(names('de', 1), 'Cis Dis Eis Fis Gis Ais His');
  assert.equal(names('de', 2), 'Cisis Disis Eisis Fisis Gisis Aisis Hisis');
  assert.equal(names('fr', 0), 'Do Ré Mi Fa Sol La Si');
  assert.equal(names('es', 0), 'Do Re Mi Fa Sol La Si');
  assert.equal(names('fr', 1), 'Do♯ Ré♯ Mi♯ Fa♯ Sol♯ La♯ Si♯');
  assert.equal(names('es', -1), 'Do♭ Re♭ Mi♭ Fa♭ Sol♭ La♭ Si♭');
  for (const locale of ['en', 'zh'] as const) assert.equal(names(locale, -1), 'C♭ D♭ E♭ F♭ G♭ A♭ B♭');
});

test('DS13: the octave follows the name, and a natural that will be written is shown', () => {
  assert.equal(pitchLabel('de', { step: 'B', alter: 0, octave: 4 }), 'H4');
  assert.equal(pitchLabel('fr', { step: 'F', alter: 1, octave: 5 }), 'Fa♯5');
  assert.equal(pitchLabel('en', { step: 'F', alter: -2, octave: 4 }), 'F𝄫4');
  assert.equal(pitchLabel('en', { step: 'F', alter: 2, octave: 4 }), 'F𝄪4');
  assert.equal(pitchLabel('en', { step: 'F', alter: 0, octave: 4 }), 'F4');
  assert.equal(pitchLabel('en', { step: 'F', alter: 0, octave: 4 }, { showNatural: true }), 'F♮4');
});
