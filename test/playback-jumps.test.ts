import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml, sanitizeXmlForMidiExport } from '../lib/midi-export.ts';
import { buildScorePlaybackOrder } from '../lib/playback-measure-order.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { applyCoreCommands } from '../src/score-core/commands/core-command-executor.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';

const LEFT = (inner: string) => `<barline location="left">${inner}</barline>`;
const RIGHT = (inner: string) => `<barline location="right">${inner}</barline>`;
const mark = (inner: string) => `<direction placement="above"><direction-type>${inner}</direction-type></direction>`;
const words = (text: string) => mark(`<words>${text}</words>`);
const tempo = (bpm: number) => `<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
const FORWARD = LEFT('<repeat direction="forward"/>');
const BACKWARD = RIGHT('<repeat direction="backward"/>');

/** One whole note per bar, C4 rising a semitone each bar, so that a pitch names its bar. */
function score(bars: number, before: Record<number, string>, after: Record<number, string> = {}) {
  const pitches = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A'];
  const measures = Array.from({ length: bars }, (_, index) => {
    const name = pitches[index]!;
    return `<measure number="${index + 1}">${index === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${before[index + 1] ?? ''}<note><pitch><step>${name[0]}</step>${name[1] ? '<alter>1</alter>' : ''}<octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>${after[index + 1] ?? ''}</measure>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`;
}

const bars = (xml: string) => buildScorePlaybackOrder(importMusicXmlToCore(xml).score.parts)?.map((index) => index + 1) ?? null;
const notes = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(xml).data).tracks
  .flatMap((track) => track.notes).sort((a, b) => a.ticks - b.ticks);

const CASES: [string, string, number[]][] = [
  ['D.C.', score(3, {}, { 3: words('D.C.') }), [1, 2, 3, 1, 2, 3]],
  ['Da Capo al Fine', score(4, {}, { 2: words('Fine'), 4: words('Da Capo al Fine') }), [1, 2, 3, 4, 1, 2]],
  ['D.S. al Fine', score(5, { 2: mark('<segno/>') }, { 3: words('Fine'), 5: words('D.S. al Fine') }), [1, 2, 3, 4, 5, 2, 3]],
  ['D.S. al Coda', score(6, { 2: mark('<segno/>'), 5: mark('<coda/>') }, { 3: words('To Coda'), 4: words('D.S. al Coda') }), [1, 2, 3, 4, 2, 3, 5, 6]],
  ['two coda signs without "To Coda"', score(6, { 5: mark('<coda/>') }, { 3: mark('<coda/>'), 4: words('D.C. al Coda') }), [1, 2, 3, 4, 1, 2, 3, 5, 6]],
  ['repeats are not taken again', score(4, { 1: FORWARD, 3: FORWARD }, { 2: BACKWARD, 3: words('Fine') + BACKWARD, 4: words('D.C. al Fine') }), [1, 2, 1, 2, 3, 3, 4, 1, 2, 3]],
  ['only the last ending after the jump', score(6, {
    1: FORWARD, 2: LEFT('<ending number="1" type="start"/>'), 3: LEFT('<ending number="2" type="start"/>'),
  }, {
    2: RIGHT('<ending number="1" type="stop"/><repeat direction="backward"/>'), 3: RIGHT('<ending number="2" type="stop"/>') + words('Fine'), 6: words('D.C. al Fine'),
  }), [1, 2, 1, 3, 4, 5, 6, 1, 3]],
];

test('D.C., D.S., To Coda and Fine: the playhead order', () => {
  for (const [name, xml, expected] of CASES) assert.deepEqual(bars(xml), expected, name);
  assert.deepEqual(bars(score(3, {}, { 3: words('D.S.') })), [1, 2, 3], 'a D.S. without a segno goes nowhere');
  assert.equal(bars(score(3, { 1: words('Fine and mellow') })), null, 'nothing jumps, so nothing changes');
});

test('the XML for the renderers is written out in the same order, without marks to obey twice', () => {
  for (const [name, xml, expected] of CASES) {
    const written = sanitizeXmlForMidiExport(xml);
    assert.equal(written.wroteOutJumps, true, name);
    assert.doesNotMatch(written.xml, /<segno|<coda|<repeat|<ending|D\.C\.|D\.S\.|To Coda/, name);
    assert.equal(bars(written.xml), null, name);
    assert.deepEqual(notes(written.xml).map((note) => note.midi - 59), expected, name);
    assert.deepEqual(notes(xml).map((note) => note.midi - 59), expected, `${name}, rendered directly`);
  }
  assert.equal(sanitizeXmlForMidiExport(score(2, { 1: FORWARD }, { 2: BACKWARD })).wroteOutJumps, false, 'plain repeats stay with the renderer');
});

test('after a jump the tempo of the place played is in force again', () => {
  const named = sanitizeXmlForMidiExport(score(4, { 1: tempo(60), 2: mark('<segno/>'), 3: tempo(240) }, { 4: words('D.S.') })).xml;
  assert.deepEqual(notes(named).map((note) => Math.round(note.duration * 10) / 10), [4, 4, 1, 1, 4, 1, 1]);
  const unnamed = sanitizeXmlForMidiExport(score(3, { 3: tempo(240) }, { 3: words('D.C.') })).xml;
  assert.deepEqual(notes(unnamed).map((note) => Math.round(note.duration * 10) / 10), [2, 2, 1, 2, 2, 1]);
});

test('the lead sheet j1 of the page corpus plays its form', () => {
  const xml = readFileSync(new URL('./fixtures/page-corpus/j1.musicxml', import.meta.url), 'utf8');
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  assert.deepEqual(bars(xml), [...range(1, 10), ...range(1, 8), ...range(11, 16), ...range(1, 8), ...range(17, 20)]);
});

test('jumps set in the app are exported with the attribute other programs obey', () => {
  const source = score(6, {});
  const coreDocument = applyCoreCommands(importMusicXmlToCore(source), [
    { type: 'addSegno', measureNumber: 2 }, { type: 'addToCoda', measureNumber: 3 },
    { type: 'addDalsegno', measureNumber: 4, al: 'coda' }, { type: 'addCoda', measureNumber: 5 },
  ]);
  const xml = exportCoreToMusicXml(source, coreDocument);
  for (const sound of ['segno="segno"', 'tocoda="coda"', 'dalsegno="segno"', 'coda="coda"']) assert.ok(xml.includes(`<sound ${sound}/>`), sound);
  assert.deepEqual(bars(xml), [1, 2, 3, 4, 2, 3, 5, 6]);
});
