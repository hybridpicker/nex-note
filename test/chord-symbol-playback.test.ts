import test from 'node:test';
import assert from 'node:assert/strict';
import { Midi } from '@tonejs/midi';
import { chordSymbolMidiKeys } from '../lib/chord-symbol-playback.ts';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';

/** What the MuseScore 4.7.3 CLI wrote for each symbol: the bass, then every chord tone once. */
const MUSESCORE: Record<string, string> = {
  'D': '38 62 66 69',
  'Dm': '38 62 65 69',
  'Daug': '38 62 66 70',
  'Ddim': '38 62 65 68',
  'D7': '38 60 62 66 69',
  'Dm7': '38 60 62 65 69',
  'Dmaj7': '38 61 62 66 69',
  'Ddim7': '38 62 65 68 71',
  'Daug7': '38 60 62 66 70',
  'Dm7b5': '38 60 62 65 68',
  'Dm(maj7)': '38 61 62 65 69',
  'D6': '38 62 66 69 71',
  'Dm6': '38 62 65 69 71',
  'D6/9': '38 62 64 66 69 71',
  'D9': '38 60 62 64 66 69',
  'Dmaj9': '38 61 62 64 66 69',
  'Dm9': '38 60 62 64 65 69',
  'D11': '38 60 62 64 66 67 69',
  'Dmaj11': '38 61 62 64 66 67 69',
  'Dm11': '38 60 62 64 65 67 69',
  'D13': '38 60 62 64 66 67 69 71',
  'Dmaj13': '38 61 62 64 66 67 69 71',
  'Dm13': '38 60 62 64 65 67 69 71',
  'Dsus2': '38 62 64 69',
  'Dsus4': '38 62 67 69',
  'D7sus4': '38 60 62 67 69',
  'D9sus4': '38 60 62 64 67 69',
  'D5': '38 62 69',
  'Dadd9': '38 62 64 66 69',
  'Dmadd9': '38 62 64 65 69',
  'D7b9': '38 60 62 63 66 69',
  'D7#9': '38 60 62 65 66 69',
  'D7#11': '38 60 62 66 68 69',
  'D7b5': '38 60 62 66 68',
  'D7#5': '38 60 62 66 70',
  'D7b13': '38 60 62 66 69 70',
  'D7b9#11': '38 60 62 63 66 68 69',
  'D9#11': '38 60 62 64 66 68 69',
  'D9b5': '38 60 62 64 66 68',
  'Dmaj7#11': '38 61 62 66 68 69',
  'D13b9': '38 60 62 63 66 67 69 71',
  'D13#11': '38 60 62 64 66 68 69 71',
  'D7alt': '38 60 62 66 69',
  'Dno3': '38 62 69',
  'Dm7b5b9': '38 60 62 63 65 68',
  'Bb/D': '38 62 65 70',
  'C7/G': '43 60 64 67 70',
  'F#m7/E': '40 61 64 66 69',
  'Ebmaj7': '39 62 63 67 70',
};

test('chord symbols sound with the keys MuseScore plays for them', () => {
  for (const [symbol, keys] of Object.entries(MUSESCORE)) assert.equal(chordSymbolMidiKeys(symbol)?.join(' '), keys, symbol);
});

test('text that names no chord stays silent, and a transposing part sounds its written chord', () => {
  assert.equal(chordSymbolMidiKeys('N.C.'), null);
  assert.equal(chordSymbolMidiKeys('tacet'), null);
  assert.deepEqual(chordSymbolMidiKeys('D', -2), chordSymbolMidiKeys('C'));
  assert.deepEqual(chordSymbolMidiKeys('B♭7'), chordSymbolMidiKeys('Bb7'));
});

const harmony = (step: string, kind: string) => `<harmony><root><root-step>${step}</root-step></root><kind>${kind}</kind></harmony>`;
const rest = '<note><rest/><duration>2</duration><voice>1</voice><type>half</type></note>';
const xml = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>${harmony('G', 'dominant')}${rest}<barline location="right"><repeat direction="backward"/></barline></measure>
<measure number="2">${harmony('C', 'major')}${rest}${rest}</measure></part></score-partwise>`;

test('the app plays chord symbols itself, each until the next one, in every pass of a repeat', () => {
  const midi = new Midi(buildFallbackMidiFromMusicXml(xml).data);
  assert.equal(midi.tracks.length, 2);
  const chords = new Map<number, { keys: number[]; beats: number }>();
  for (const note of midi.tracks[1]!.notes) {
    const beat = note.ticks / midi.header.ppq;
    const chord = chords.get(beat) ?? { keys: [], beats: note.durationTicks / midi.header.ppq };
    chord.keys.push(note.midi);
    chords.set(beat, chord);
  }
  assert.deepEqual([...chords].map(([beat, { keys, beats }]) => [beat, keys[0], beats]), [[2, 43, 4], [6, 43, 2], [8, 36, 4]]);
});
