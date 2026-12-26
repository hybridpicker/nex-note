import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { executeCoreCommands } from '../src/score-core/commands/core-command-executor';
import { summarizeScore } from './support/score-summary';

const read = (name: string) => readFileSync(`test/fixtures/page-corpus/${name}.musicxml`, 'utf8');
const run = (document: ReturnType<typeof importMusicXmlToCore>, command: Record<string, unknown>) => executeCoreCommands(document, [command] as never);
const xmlOf = (document: ReturnType<typeof importMusicXmlToCore>, source: string) => exportCoreToMusicXml(source, document);
const lines = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line));
const ids = (document: ReturnType<typeof importMusicXmlToCore>) => document.score.parts.map((part) => part.sourcePartId);

/** The closed choir score with an empty staff below each of its two. */
function openedChoir() {
  const closed = importMusicXmlToCore(read('j3-two-staves'));
  const [upper, lower] = ids(closed);
  const { coreDocument, diagnostics } = run(closed, { type: 'arrangeParts', parts: [{ partId: upper }, { instrumentId: 'alto' }, { partId: lower }, { instrumentId: 'bass' }] });
  assert.deepEqual(diagnostics.filter((entry) => entry.level !== 'info'), []);
  return coreDocument;
}

test('two voices of a staff go to two staves, with the dynamics and the words of the upper voice', () => {
  let document = openedChoir();
  const [soprano, , men] = ids(document);
  for (const partId of [soprano, men]) {
    const result = run(document, { type: 'spreadStaff', partId, staffIndex: 1, startMeasureNumber: 1, stopMeasureNumber: 8 });
    assert.deepEqual(result.diagnostics, []);
    document = result.coreDocument;
  }
  const open = read('j3-four-staves');
  const xml = xmlOf(document, read('j3-two-staves'));
  assert.deepEqual(lines(xml, / v\d @/), lines(open, / v\d @/));
  assert.deepEqual(lines(xml, /P[12] .*dynamics/), lines(open, /P[12] .*dynamics/));
  assert.deepEqual(lines(xml, /metronome/), lines(open, /metronome/), 'the tempo stands once');
  assert.deepEqual(lines(xml, /^lyric .*@P[12] /).sort(), lines(open, /^lyric .*@P[12] /).sort());
});

test('four staves become two again: each staff a voice, words that are the same once', () => {
  const open = importMusicXmlToCore(read('j3-four-staves'));
  const [soprano, alto, tenor, bass] = ids(open);
  let document = run(open, { type: 'joinStaves', staves: [soprano, alto].map((partId) => ({ partId, staffIndex: 1 })), startMeasureNumber: 1, stopMeasureNumber: 8, as: 'voices' }).coreDocument;
  document = run(document, { type: 'joinStaves', staves: [tenor, bass].map((partId) => ({ partId, staffIndex: 1 })), startMeasureNumber: 1, stopMeasureNumber: 8, as: 'voices' }).coreDocument;
  const closed = read('j3-two-staves');
  const xml = xmlOf(document, read('j3-four-staves'));
  assert.deepEqual(lines(xml, /^P1 .* v\d @/), lines(closed, /^P1 .* v\d @/));
  assert.deepEqual(lines(xml, /^P3 .* v\d @/).map((line) => line.replace('P3', 'P2')), lines(closed, /^P2 .* v\d @/));
  assert.deepEqual(lines(xml, /^lyric .*@P1 /), lines(closed, /^lyric .*@P1 /));
  assert.deepEqual(lines(xml, /^P2 .* v\d @/), lines(read('j3-four-staves'), /^P2 .* v\d @/), 'the staff below keeps its music');
});

test('the same rhythm becomes chords, and chords go apart again from the top down', () => {
  const chord = (notes: string[], type: string, duration: number) => notes.map((name, index) => `<note>${index ? '<chord/>' : ''}<pitch><step>${name[0]}</step><octave>${name[1]}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`).join('');
  const part = (id: string, music: string, divisions = 1) => `<part id="${id}"><measure number="1"><attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${music}</measure></part>`;
  const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list>${['P1', 'P2', 'P3'].map((id) => `<score-part id="${id}"><part-name>${id}</part-name></score-part>`).join('')}</part-list>${
    part('P1', chord(['C4', 'E4', 'G4'], 'half', 2) + chord(['D4', 'A4'], 'half', 2))}${part('P2', '<note><rest measure="yes"/><duration>24</duration><voice>1</voice></note>', 6)}${part('P3', '<note><rest measure="yes"/><duration>4</duration><voice>1</voice></note>')}</score-partwise>`;
  const document = importMusicXmlToCore(xml);
  const partIds = ids(document);
  const spread = run(document, { type: 'spreadStaff', partId: partIds[0], staffIndex: 1, startMeasureNumber: 1, stopMeasureNumber: 1 });
  assert.deepEqual(spread.diagnostics, []);
  assert.deepEqual(lines(xmlOf(spread.coreDocument, xml), / v1 @/), [
    'P1 m1 v1 @0 G4 half', 'P1 m1 v1 @2 A4 half', 'P2 m1 v1 @0 E4 half', 'P2 m1 v1 @2 D4 half', 'P3 m1 v1 @0 C4 half', 'P3 m1 v1 @2 D4 half',
  ], 'a chord with fewer notes gives its lowest to the staves left');
  const joined = run(spread.coreDocument, { type: 'joinStaves', staves: partIds.map((partId) => ({ partId, staffIndex: 1 })), startMeasureNumber: 1, stopMeasureNumber: 1, as: 'chords' });
  assert.deepEqual(joined.diagnostics, []);
  assert.deepEqual(lines(xmlOf(joined.coreDocument, xml), /^P1 .* v1 @/).sort(), ['P1 m1 v1 @0 +C4 half', 'P1 m1 v1 @0 +E4 half', 'P1 m1 v1 @0 G4 half', 'P1 m1 v1 @2 +D4 half', 'P1 m1 v1 @2 A4 half']);

  const two = run(document, { type: 'spreadStaff', partId: partIds[2], staffIndex: 1, startMeasureNumber: 1, stopMeasureNumber: 1 });
  assert.match(two.diagnostics[0]!.message, /neither several voices nor chords/);
  assert.equal(xmlOf(two.coreDocument, xml), xmlOf(document, xml));
});

test('two voices of a staff change places in the chosen bars, and back again', () => {
  const closed = importMusicXmlToCore(read('j3-two-staves'));
  const source = read('j3-two-staves');
  const [upper] = ids(closed);
  const exchange = (document: typeof closed, voices: number[], startMeasureNumber: number, stopMeasureNumber: number) => run(document, { type: 'exchangeVoices', partId: upper, staffIndex: 1, voices, startMeasureNumber, stopMeasureNumber });
  const before = lines(source, /^P1 m[23] v\d @/);
  const other = (line: string) => line.replace(/ v([12]) /, (_, voice) => ` v${3 - Number(voice)} `);
  const once = exchange(closed, [1, 2], 2, 3);
  assert.deepEqual(once.diagnostics, []);
  const xml = xmlOf(once.coreDocument, source);
  assert.ok(before.length > 4);
  assert.deepEqual(lines(xml, /^P1 m[23] v\d @/).sort(), before.map(other).sort());
  assert.deepEqual(lines(xml, /^P1 m[145678] v\d @/), lines(source, /^P1 m[145678] v\d @/), 'the other bars stay');
  const twice = exchange(once.coreDocument, [2, 1], 2, 3);
  assert.deepEqual(lines(xmlOf(twice.coreDocument, source), /^P1 m[23] v\d @/), before);

  // The first voice goes to an empty third one: voice 1 rests.
  const third = exchange(closed, [1, 3], 1, 1).coreDocument;
  const moved = xmlOf(third, source);
  assert.deepEqual(third.score.parts[0]!.staves[0]!.measures[0]!.voices.map((voice) => [voice.voiceId, voice.events.every((event) => event.kind === 'rest')]), [[1, true], [2, false], [3, false]]);
  assert.deepEqual(lines(moved, /^P1 m1 v3 @/), lines(source, /^P1 m1 v1 @/).map((line) => line.replace(' v1 ', ' v3 ')));
  assert.match(exchange(closed, [3, 4], 1, 8).diagnostics[0]!.message, /Neither/);
});
