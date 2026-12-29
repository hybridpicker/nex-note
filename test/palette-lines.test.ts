import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react-test-renderer';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { extractPartMusicXml } from '../lib/part-extraction.ts';
import { PALETTE_LINES } from '../lib/palette-lines.ts';
import { mountApp } from './support/app-harness.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { summarizeScore } from './support/score-summary.ts';

const EMPTY = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE }] });

test('the palette sets a pedal line and octave lines over the selected notes, each as one Undo step', () => {
  for (const kind of PALETTE_LINES) {
    const app = mountApp(EMPTY);
    app.press('N 5 c d e f Shift+ArrowLeft Shift+ArrowLeft');
    const before = app.xml;
    act(() => app.editor.addLine(kind));
    const lines = summarizeScore(app.xml).filter((line) => /pedal|octave-shift/.test(line));
    assert.equal(lines.length, 2, `${kind}: a start and an end, ${lines.join(' / ')}`);
    assert.match(lines[0]!, /@1 /, kind);
    assert.match(lines[1]!, /@4 /, kind);
    app.undo();
    assert.deepEqual(summarizeScore(app.xml), summarizeScore(before), kind);
    app.unmount();
  }
});

test('the MIDI of one part has only its notes, with the tempo and the repeats that stand over the first part', () => {
  const note = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
  const attributes = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
  const tempo = '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>90</per-minute></metronome></direction-type><sound tempo="90"/></direction>';
  const repeat = '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Violin</part-name></score-part></part-list>
<part id="P1"><measure number="1">${attributes}${tempo}${note('C')}</measure><measure number="2">${note('D')}${repeat}</measure></part>
<part id="P2"><measure number="1">${attributes}${note('G')}</measure><measure number="2">${note('A')}${repeat}</measure></part></score-partwise>`;
  const midi = new Midi(buildFallbackMidiFromMusicXml(extractPartMusicXml(xml, 'P2')).data);
  assert.deepEqual(midi.tracks.flatMap((track) => track.notes.map((entry) => entry.name)), ['G4', 'A4', 'G4', 'A4']);
  assert.equal(Math.round(midi.header.tempos[0]!.bpm), 90);
});
