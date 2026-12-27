import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import { createDefaultNewScoreDraft, createNewScoreXml, INSTRUMENT_DEFINITIONS } from '../lib/new-score.ts';
import { SUPPORTED_LOCALES } from '../lib/locales.ts';
import { pitchRanges } from '../lib/pitch-range.ts';
import { setConcertPitch } from '../src/score-core/concert-pitch.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';

/* WF48 of docs/first-class-editor-ledger.md: which notes an instrument cannot play, by the ranges of MuseScore. */
const score = (ids: string[], locale: (typeof SUPPORTED_LOCALES)[number] = 'en') => importMusicXmlToCore(createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ids, measureCount: 2 }, locale));
/** What is wrong with a written pitch such as "C#4" in a part. */
const fault = (document: ReturnType<typeof score>, written: string, part = 0) => {
  const [, step, sign, octave] = /^([A-G])([#b]?)(-?\d)$/.exec(written)!;
  return pitchRanges(document)(document.score.parts[part]!.id, 1, { step: step!, alter: sign === '#' ? 1 : sign === 'b' ? -1 : 0, octave: Number(octave) });
};

test('a bassoon: playable, hard and out of reach', () => {
  const bassoon = score(['bassoon']);
  assert.deepEqual(['A1', 'Bb1', 'A4', 'Bb4', 'E5', 'F5'].map((pitch) => fault(bassoon, pitch)), ['tooLow', null, null, 'tooHighAmateurs', 'tooHighAmateurs', 'tooHigh']);
});

test('a transposing instrument is measured by what sounds, also in concert pitch', () => {
  const clarinet = score(['clarinet-bb']);
  assert.deepEqual([fault(clarinet, 'E3'), fault(clarinet, 'Eb3')], [null, 'tooLow']);
  setConcertPitch(clarinet, true);
  assert.deepEqual([fault(clarinet, 'D3'), fault(clarinet, 'C#3')], [null, 'tooLow']);
  const bass = score(['double-bass']);
  assert.deepEqual([fault(bass, 'E2'), fault(bass, 'D2'), fault(bass, 'B1')], [null, 'tooLowAmateurs', 'tooLow']);
});

test('every instrument of the app has its range in every language, but organ and drums', () => {
  for (const { id } of INSTRUMENT_DEFINITIONS) {
    for (const locale of SUPPORTED_LOCALES) {
      const low = fault(score([id], locale), 'C-1');
      assert.equal(low, id === 'organ' || id === 'drum-set' ? null : 'tooLow', `${id} ${locale}`);
    }
  }
});

test('the open strings of a tablature are in range, whatever they are tuned to', () => {
  const guitar = score(['guitar-tab']);
  assert.equal(fault(guitar, 'D2'), 'tooLow');
  guitar.score.parts[0]!.tabTunings![0]!.strings[0] = 38;
  assert.equal(fault(guitar, 'D2'), null);
});

test('a part whose instrument is not certain is left alone', () => {
  for (const name of ['Choir', 'Alto Flute', 'Bass Trombone', 'Solo', 'Tubular Bells']) {
    const document = importMusicXmlToCore(createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute'], measureCount: 1 }).replace(/Flute/g, name));
    assert.equal(fault(document, 'C-1'), null, name);
  }
  // A clarinet in A has the name of the one in B flat in some files, and one semitone more below.
  const inA = score(['clarinet-bb']);
  Object.assign(inA.score.parts[0]!, { name: 'Clarinet', instrumentName: 'Clarinet', chromaticTranspose: -3, diatonicTranspose: -2 });
  assert.equal(fault(inA, 'E3'), null);
});

test('the jobs of the page corpus hold no note out of reach', () => {
  const folder = 'test/fixtures/page-corpus';
  for (const file of readdirSync(folder).filter((name) => /^j\d/.test(name))) {
    const document = importMusicXmlToCore(readFileSync(`${folder}/${file}`, 'utf8'));
    const range = pitchRanges(document);
    const wrong = document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((bar) => bar.voices.flatMap((voice) => voice.events.flatMap((event) => (
      event.kind === 'note' && event.pitch && ['tooLow', 'tooHigh'].includes(range(part.id, bar.measureNumber, event.pitch) ?? '') ? [`${file} ${part.name} ${bar.measureNumber} ${event.pitch.step}${event.pitch.octave}`] : []
    ))))));
    assert.deepEqual(wrong, []);
  }
});
