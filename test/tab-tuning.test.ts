import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { applyDocumentCommands } from '../src/score-core/commands/apply-document-commands.ts';
import { tuningForPart, tuningOfPart } from '../src/score-core/tab-tuning.ts';
import { deriveInverseCommands } from '../src/score-core/history/derive-inverse-commands.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import type { ScoreCommand } from '../lib/score-commands.ts';
import { Midi } from '@tonejs/midi';

const newScore = (instrument: string) => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: [instrument], measureCount: 2 });
const insert = (step: string, octave: number, more: object = {}): ScoreCommand => ({
  type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step, octave, alter: 0, durationType: 'quarter', isDotted: false, ...more,
} as ScoreCommand);
const edit = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands({ xml, coreDocument: importMusicXmlToCore(xml) }, commands);
const notes = (xml: string) => importMusicXmlToCore(xml).score.parts[0]!.staves.map((staff) => staff.measures[0]!.voices.flatMap((voice) => voice.events).flatMap((event) => (
  event.kind === 'note' ? [`${event.pitch.step}${event.pitch.octave}${event.guitar ? ` ${event.guitar.string}/${event.guitar.fret}` : ''}`] : []
)));

test('a bass, a five-string bass and a ukulele count frets by their own strings', () => {
  for (const [instrument, step, octave, tab] of [
    ['electric-bass-tab', 'E', 1, 'E1 4/0'], ['electric-bass-tab', 'A', 2, 'A2 1/2'], ['five-string-electric-bass-tab', 'C', 1, 'C1 5/1'],
    ['ukulele-tab', 'C', 4, 'C4 3/0'], ['guitar-tab', 'E', 2, 'E2 6/0'],
  ] as const) {
    const next = edit(newScore(instrument), insert(step, octave));
    assert.deepEqual(notes(next.xml), [[`${step}${octave}`], [tab]], instrument);
  }
});

test('a bass with tablature sounds in its octave on both staves', () => {
  const { xml } = edit(newScore('electric-bass-tab'), insert('E', 1));
  const midi = new Midi(buildFallbackMidiFromMusicXml(xml).data);
  assert.deepEqual(midi.tracks.map((track) => track.notes.map((note) => note.midi)), [[28], [28]]);
});

test('the tuning of the score is known by its guitar name or by its strings', () => {
  const part = (instrument: string) => importMusicXmlToCore(newScore(instrument)).score.parts[0]!;
  assert.equal(tuningOfPart(part('guitar-tab'))?.id, 'standard');
  assert.equal(tuningOfPart(part('electric-bass-tab'))?.label, 'E1 A1 D2 G2');
  assert.equal(tuningOfPart(part('piano')), null);
  // A guitar tuning does not fit four strings; six strings may be counted by another guitar tuning.
  assert.equal(tuningForPart(part('electric-bass-tab'), 'drop-d').id, 'score');
  assert.equal(tuningForPart(part('guitar-tab'), 'drop-d').id, 'drop-d');
});

test('another tuning keeps the pitches, moves the frets, and is written to the file', () => {
  const { xml } = edit(newScore('guitar-tab'), insert('E', 2), insert('G', 3, { timestampNum: 1 }));
  assert.deepEqual(notes(xml)[1], ['E2 6/0', 'G3 3/0']);
  const command: ScoreCommand = { type: 'setTabTuning', partId: 'P1', strings: [38, 45, 50, 55, 59, 64] };
  const dropD = edit(xml, command);
  assert.deepEqual(notes(dropD.xml), [['E2', 'G3'], ['E2 6/2', 'G3 3/0']]);
  assert.equal(tuningOfPart(importMusicXmlToCore(dropD.xml).score.parts[0])?.id, 'drop-d');
  assert.match(dropD.xml, /<staff-tuning line="1">\s*<tuning-step>D<\/tuning-step>\s*<tuning-octave>2<\/tuning-octave>/);
  assert.equal((dropD.xml.match(/<staff-tuning /g) ?? []).length, 6);
  const back = edit(dropD.xml, ...deriveInverseCommands(importMusicXmlToCore(xml), [command]).inverseCommands);
  assert.deepEqual(notes(back.xml), notes(xml));
});

test('a tuning that cannot play a note is refused as a whole', () => {
  const { xml } = edit(newScore('guitar-tab'), insert('E', 2));
  const next = edit(xml, { type: 'setTabTuning', partId: 'P1', strings: [45, 50, 55, 59, 64, 69] });
  assert.equal(next.xml, xml);
  assert.match(next.diagnostics.map((entry) => entry.message).join(), /Bar 1 holds a note this tuning cannot play/);
  const piano = edit(newScore('piano'), { type: 'setTabTuning', partId: 'P1', strings: [28, 33, 38, 43] });
  assert.match(piano.diagnostics.map((entry) => entry.message).join(), /no tablature/);
});

test('strings a file states with alterations come back as they were', () => {
  const xml = newScore('guitar-tab').replace('<tuning-step>E</tuning-step><tuning-octave>2', '<tuning-step>E</tuning-step><tuning-alter>-1</tuning-alter><tuning-octave>2');
  const core = importMusicXmlToCore(xml);
  assert.deepEqual(core.score.parts[0]!.tabTunings, [{ staffIndex: 2, strings: [39, 45, 50, 55, 59, 64] }]);
  assert.match(exportCoreToMusicXml(xml, core), /<tuning-step>E<\/tuning-step>\s*<tuning-alter>-1<\/tuning-alter>/);
});
