import assert from 'node:assert/strict';
import test from 'node:test';

import { keyName, keySignatureName } from '../lib/key-names';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { intervalBetweenKeys } from '../src/score-core/transpose-interval';
import { scoreXml, TREBLE } from './support/entry-fixtures';

const note = (name: string) => {
  const [, step, sign, octave] = name.match(/^([A-G])([#b]?)(\d)$/)!;
  return `<note><pitch><step>${step}</step>${sign ? `<alter>${sign === '#' ? 1 : -1}</alter>` : ''}<octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
};
const tune = (names: string, fifths = 0) => buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': names.split(' ').map(note).join('') } }] })
  .replace(/<fifths>-?\d+<\/fifths>/, `<fifths>${fifths}</fifths>`));
const written = (xml: string) => [...xml.matchAll(/<step>(\w)<\/step>(?:<alter>(-?\d)<\/alter>)?<octave>(\d)</g)].map(([, step, alter, octave]) => `${step}${{ '-2': 'bb', '-1': 'b', 1: '#', 2: '##' }[alter ?? ''] ?? ''}${octave}`).join(' ');
const keyOf = (xml: string) => Number(xml.match(/<fifths>(-?\d+)</)?.[1]);
const move = (state: ReturnType<typeof tune>, change: object) => applyDocumentCommands(state, [{ type: 'transposeByInterval', ...change } as never]);

test('the letters move with the interval', () => {
  assert.equal(written(move(tune('E4 A4 B4 C5'), { diatonic: 2, chromatic: 4 }).xml), 'G#4 C#5 D#5 E5');
  assert.equal(written(move(tune('C5 F#4 Bb4 E5'), { diatonic: -2, chromatic: -3 }).xml), 'A4 D#4 G4 C#5');
  assert.equal(written(move(tune('C4 E4 G4 B4'), { diatonic: 7, chromatic: 12 }).xml), 'C5 E5 G5 B5');
});

test('the way between two keys, the closest one or up or down', () => {
  assert.deepEqual(intervalBetweenKeys(0, 1, 'closest'), { chromatic: -5, diatonic: -3 });
  assert.deepEqual(intervalBetweenKeys(0, 1, 'up'), { chromatic: 7, diatonic: 4 });
  assert.deepEqual(intervalBetweenKeys(0, -3, 'closest'), { chromatic: 3, diatonic: 2 });
  assert.deepEqual(intervalBetweenKeys(0, -7, 'closest'), { chromatic: -1, diatonic: 0 });
  assert.deepEqual(intervalBetweenKeys(2, -4, 'up'), { chromatic: 6, diatonic: 4 });
  for (let from = -7; from <= 7; from += 1) {
    for (let to = -7; to <= 7; to += 1) {
      for (const direction of ['closest', 'up', 'down'] as const) {
        const { chromatic, diatonic } = intervalBetweenKeys(from, to, direction);
        assert.ok(Number.isInteger(diatonic), `${from} to ${to}`);
        assert.equal(7 * chromatic - 12 * diatonic, to - from);
      }
    }
  }
});

test('keys move along, and a key past seven accidentals takes its other name with its notes', () => {
  const flat = move(tune('D4 F#4 A4 C#5', 2), { diatonic: 1, chromatic: 1, keys: true });
  assert.deepEqual([keyOf(flat.xml), written(flat.xml)], [-3, 'Eb4 G4 Bb4 D5']);
  const renamed = move(tune('B4 D#5 F#4 E4', 5), { diatonic: 1, chromatic: 2, keys: true });
  assert.deepEqual([keyOf(renamed.xml), written(renamed.xml)], [7, 'C#5 E#5 G#4 F#4']);
  const past = move(tune('F#4 A#4 C#5 E#5', 6), { diatonic: 1, chromatic: 2, keys: true });
  assert.deepEqual([keyOf(past.xml), written(past.xml)], [-4, 'Ab4 C5 Eb5 G5']);
});

test('within the key the notes move by letters', () => {
  assert.equal(written(move(tune('C4 D4 E4 F#4', 1), { diatonic: 1 }).xml), 'D4 E4 F#4 G4');
  assert.equal(written(move(tune('E4 F4 G#4 A4'), { diatonic: -2 }).xml), 'C4 D4 E#4 F4');
});

test('only the chosen notes move; the key stays, and chord symbols move with the passage', () => {
  const chords = applyDocumentCommands(tune('C4 D4 E4 F4'), [
    { type: 'setHarmonyAt', measureNumber: 1, staffIndex: 1, timestampNum: 0, timestampDen: 16, value: 'C' },
    { type: 'setHarmonyAt', measureNumber: 1, staffIndex: 1, timestampNum: 8, timestampDen: 16, value: 'Am7/G' },
  ] as never);
  const events = chords.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
  const moved = move(chords, { diatonic: 1, chromatic: 2, keys: true, chordSymbols: true, eventIds: events.slice(2).map((event) => event.id) });
  assert.deepEqual([keyOf(moved.xml), written(moved.xml)], [0, 'C4 D4 F#4 G4']);
  const symbols = moved.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions.filter((direction) => direction.kind === 'harmony').map((direction) => direction.value);
  assert.deepEqual(symbols, ['C', 'Bm7/A']);
});

test('keys have the names musicians use in each language', () => {
  assert.deepEqual([2, -2, 6].map((fifths) => keySignatureName(fifths, 'de')), ['D-Dur / h-Moll', 'B-Dur / g-Moll', 'Fis-Dur / dis-Moll']);
  assert.deepEqual([-3, -7].map((fifths) => keySignatureName(fifths, 'de')), ['Es-Dur / c-Moll', 'Ces-Dur / as-Moll']);
  assert.equal(keySignatureName(-3, 'en'), 'E♭ major / C minor');
  assert.equal(keySignatureName(3, 'fr'), 'La majeur / Fa dièse mineur');
  assert.equal(keySignatureName(-1, 'es'), 'Fa mayor / Re menor');
  assert.equal(keySignatureName(-2, 'zh'), 'B♭ 大调 / G 小调');
  // One key of the list in the New Score dialog, with signs that can be typed (DS15).
  assert.deepEqual(['en', 'de', 'fr', 'es', 'zh'].map((locale) => keyName(-2, 'major', locale)), ['Bb major', 'B-Dur', 'Si bémol majeur', 'Si bemol mayor', 'Bb 大调']);
  assert.deepEqual(['en', 'de', 'fr', 'es', 'zh'].map((locale) => keyName(3, 'minor', locale)), ['F# minor', 'fis-Moll', 'Fa dièse mineur', 'Fa sostenido menor', 'F# 小调']);
});

test('a file without a key signature gets one when the keys move along', () => {
  const state = buildDocumentState(tune('C4 E4').xml.replace(/<key>[\s\S]*?<\/key>/, ''));
  assert.equal(keyOf(move(state, { diatonic: 1, chromatic: 2, keys: true }).xml), 2);
  assert.doesNotMatch(move(state, { diatonic: 1, chromatic: 2 }).xml, /<fifths>/);
});

test('a selected guitar chord keeps one note on each string, and is refused off the neck', () => {
  const head = '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>TAB</sign><line>5</line></clef></attributes>';
  // Notation an octave above the sound, as the app writes a guitar.
  const strings: Array<[string, number, number, number, number]> = [['E', 0, 2, 6, 0], ['B', 0, 2, 5, 2], ['E', 0, 3, 4, 2], ['G', 1, 3, 3, 1], ['B', 0, 3, 2, 0], ['E', 0, 4, 1, 0]];
  const chord = (staff: number, up: number) => strings.map(([step, alter, octave, string, fret], index) => `<note>${index ? '<chord/>' : ''}<pitch><step>${step}</step>${alter ? '<alter>1</alter>' : ''}<octave>${octave + up}</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><staff>${staff}</staff>${staff === 2 ? `<notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations>` : ''}</note>`).join('');
  const state = buildDocumentState(`${head}${chord(1, 1)}<backup><duration>4</duration></backup>${chord(2, 0)}</measure></part></score-partwise>`);
  const [notation] = state.coreDocument!.score.parts[0]!.staves;
  const eventIds = notation!.measures[0]!.voices[0]!.events.map((event) => event.id);
  const frets = (result: typeof state) => result.coreDocument!.score.parts[0]!.staves[1]!.measures[0]!.voices.flatMap((voice) => voice.events)
    .flatMap((event) => (event.kind === 'note' && event.guitar ? [`${event.guitar.string}-${event.guitar.fret}`] : [])).join(' ');
  assert.equal(frets(state), '6-0 5-2 4-2 3-1 2-0 1-0');
  assert.equal(frets(move(state, { diatonic: 3, chromatic: 5, eventIds })), '6-5 5-7 4-7 3-6 2-5 1-5');
  const low = move(state, { diatonic: -1, chromatic: -2, eventIds });
  assert.match(low.diagnostics.map((entry) => entry.message).join(), /the tablature cannot play/);
  assert.equal(written(low.xml), written(state.xml));
});
