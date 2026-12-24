import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml, sanitizeXmlForMidiExport } from '../lib/midi-export.ts';
import { extractPartMusicXml } from '../lib/part-extraction.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { partViewOf } from '../src/score-core/part-view.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { summarizeScore } from './support/score-summary.ts';

const corpus = new URL('./fixtures/page-corpus/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, corpus), 'utf8');
const J4 = buildDocumentState(read('j4.musicxml')).xml;

const run = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands(buildDocumentState(xml), commands).xml;
const concert = (xml: string, enabled = true) => run(xml, { type: 'setConcertPitch', enabled });
const sound = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(sanitizeXmlForMidiExport(xml).xml).data).tracks
  .flatMap((track) => track.notes.map((note) => `${note.ticks}:${note.midi}`)).sort();
const music = (xml: string) => summarizeScore(xml);
const part = (xml: string, id: string) => importMusicXmlToCore(xml).score.parts.find((entry) => entry.sourcePartId === id)!;
const firstNote = (xml: string, id: string) => {
  const event = part(xml, id).staves[0]!.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)).find((entry) => entry.kind === 'note');
  assert.ok(event?.kind === 'note');
  return `${event.pitch.step}${event.pitch.alter}${event.pitch.octave}`;
};
const keyOf = (xml: string, id: string) => part(xml, id).staves[0]!.measures[0]!.attributes[0]!.keyFifths;

test('concert pitch writes clarinet and horn as they sound, in the key of the others', () => {
  assert.deepEqual([keyOf(J4, 'P2'), keyOf(J4, 'P3')], [2, 1]);
  const xml = concert(J4);
  assert.deepEqual(['P1', 'P2', 'P3', 'P4'].map((id) => keyOf(xml, id)), [0, 0, 0, 0]);
  assert.match(xml, /<concert-score\/>/);
  assert.match(xml, /<for-part><part-transpose><diatonic>-1<\/diatonic><chromatic>-2<\/chromatic><\/part-transpose><\/for-part>/);
  assert.doesNotMatch(xml, /<transpose>/);
  assert.deepEqual(sound(xml), sound(J4), 'the sound is the same');
  assert.equal(firstNote(J4, 'P2'), 'F15');
  assert.equal(firstNote(xml, 'P2'), 'E05');
});

test('the way back gives the same score, over the whole corpus', () => {
  for (const name of readdirSync(corpus).filter((entry) => entry.endsWith('.musicxml') && !entry.includes('.musescore.'))) {
    const xml = read(name);
    const back = concert(concert(xml), false);
    assert.deepEqual(music(back), music(xml), name);
    assert.doesNotMatch(back, /concert-score|for-part/, name);
  }
});

test('chord symbols keep their letters there and back', () => {
  const xml = run(J4, ...['Db7', 'F#m7/C#', 'Bb6/9', 'Ebmaj7/G'].map((text, index) => (
    { type: 'setHarmonyAt', value: text, measureNumber: index + 1, staffIndex: 1, timestampNum: 0, timestampDen: 1, corePartId: 'part:P2' } as ScoreCommand
  )));
  const chords = (source: string) => importMusicXmlToCore(source).score.parts.flatMap((entry) => entry.staves[0]!.measures.flatMap((measure) => measure.directions.filter((direction) => direction.kind === 'harmony').map((direction) => direction.value)));
  assert.ok(chords(xml).length >= 4);
  assert.deepEqual(chords(concert(concert(xml), false)), chords(xml));
});

test('on paper and in a file a part stays what its player reads', () => {
  const xml = concert(J4);
  const document = importMusicXmlToCore(xml);
  const printed = partViewOf(document, xml, 'P2', { collectRests: false, forPlayer: true })!;
  assert.equal(firstNote(printed.xml, 'P2'), 'F15');
  assert.equal(keyOf(printed.xml, 'P2'), 2);
  assert.equal(firstNote(partViewOf(document, xml, 'P2', { collectRests: false })!.xml, 'P2'), 'E05', 'on the screen it is the score that is edited');
  const extracted = extractPartMusicXml(xml, 'P2');
  assert.equal(firstNote(extracted, 'P2'), 'F15');
  assert.match(extracted, /<transpose>/);
});

test('instruments added, handed over or set in concert pitch follow it', () => {
  const xml = run(concert(J4), { type: 'arrangeParts', parts: [{ partId: 'P1', instrumentId: 'clarinet-bb' }, { partId: 'P2' }, { partId: 'P3' }, { partId: 'P4' }, { instrumentId: 'sax-alto-eb' }] });
  const document = importMusicXmlToCore(xml);
  assert.ok(document.score.parts.every((entry) => !entry.chromaticTranspose));
  assert.equal(firstNote(xml, 'P1'), firstNote(J4, 'P1'), 'the flute sounds as it is written');
  assert.deepEqual(document.score.parts.map((entry) => entry.playerPart?.chromatic), [-2, -2, -7, undefined, -9]);
  const written = concert(xml, false);
  assert.deepEqual(['P1', 'P5'].map((id) => keyOf(written, id)), [2, 3]);
  const horn = run(concert(J4), { type: 'setPartTranspose', partId: 'P3', chromatic: -2, diatonic: -1 });
  assert.equal(firstNote(horn, 'P3'), firstNote(concert(J4), 'P3'), 'the sounding notes stay');
  assert.equal(keyOf(concert(horn, false), 'P3'), 2);
});

test('a baritone saxophone stands in the bass clef as it sounds, and in the treble clef for its player', () => {
  const xml = J4.replace(/<transpose>(?:(?!<\/transpose>).)*<chromatic>-2<\/chromatic><\/transpose>/, '<transpose><diatonic>-5</diatonic><chromatic>-9</chromatic><octave-change>-1</octave-change></transpose>');
  assert.notEqual(xml, J4);
  const there = concert(xml);
  assert.equal(part(there, 'P2').staves[0]!.measures[0]!.attributes[0]!.clefs[0]!.sign, 'F');
  assert.deepEqual(sound(there), sound(xml));
  assert.deepEqual(music(concert(there, false)), music(xml));
});

test('the page of a score in concert pitch keeps the order of its defaults', () => {
  const setup = { width: 216, height: 279, margins: { top: 12, bottom: 12, left: 12, right: 12 }, staffSize: 6 };
  const xml = run(concert(J4), { type: 'setPageSetup', setup } as unknown as ScoreCommand);
  assert.match(xml, /<scaling>.*<\/scaling>\s*<concert-score\/>\s*<page-layout>/s);
  assert.ok(exportCoreToMusicXml(xml, importMusicXmlToCore(xml)).includes('<concert-score/>'));
});
