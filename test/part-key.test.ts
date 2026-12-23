import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { createDefaultNewScoreDraft, createNewScoreXml, INSTRUMENT_DEFINITIONS } from '../lib/new-score.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { deriveInverseCommands } from '../src/score-core/history/derive-inverse-commands.ts';
import type { ScoreDocumentModel } from '../src/score-core/model/types.ts';
import { concertKey, writtenKey } from '../src/score-core/part-key.ts';
import { resolveClefAtMeasure, resolveStaffStepPitch } from '../src/score-input/staff-pitch.ts';
import { partTransposition } from '../src/score-core/query/clipboard.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

const CLARINET = { chromaticTranspose: -2, diatonicTranspose: -1 };
const HORN = { chromaticTranspose: -7, diatonicTranspose: -4 };
const ALTO = { chromaticTranspose: -9, diatonicTranspose: -5 };
const GUITAR = { transposeOctaveChange: -1 };

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const part = (id: string, name: string, transpose: string, fifths: number, step = 'C') => ({
  list: `<score-part id="${id}"><part-name>${name}</part-name></score-part>`,
  body: `<part id="${id}">${[1, 2, 3].map((bar) => `<measure number="${bar}">${bar === 1 ? `<attributes><divisions>1</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>${transpose}</attributes>` : ''}<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note></measure>`).join('')}</part>`,
});
const move = (diatonic: number, chromatic: number) => `<transpose><diatonic>${diatonic}</diatonic><chromatic>${chromatic}</chromatic></transpose>`;
const score = (...parts: ReturnType<typeof part>[]) => `<score-partwise version="4.0"><part-list>${parts.map((entry) => entry.list).join('')}</part-list>${parts.map((entry) => entry.body).join('')}</score-partwise>`;
const keys = (document: ScoreDocumentModel, bar: number) => document.score.parts.map((entry) => entry.staves[0]!.measures[bar - 1]!.attributes.find((attribute) => attribute.keyFifths != null)?.keyFifths);
const sounding = (document: ScoreDocumentModel, index = 0) => document.score.parts[index]!.staves[0]!.measures.flatMap((measure) => measure.voices[0]!.events)
  .map((event) => (event.kind === 'note' ? event.pitch.octave * 12 + SEMITONES[event.pitch.step]! + event.pitch.alter + partTransposition(document.score.parts[index]!).chromatic : null));

test('a concert key is written in the key of the part, and back', () => {
  assert.deepEqual([CLARINET, HORN, ALTO, GUITAR].map((entry) => writtenKey(0, entry)), [2, 1, 3, 0]);
  assert.equal(writtenKey(-3, CLARINET), -1);
  // Concert B major: a clarinet reads D flat, not C sharp; an alto reads A flat, not G sharp.
  assert.equal(writtenKey(6, CLARINET), -4);
  assert.equal(writtenKey(5, ALTO), -4);
  for (const entry of [CLARINET, HORN, ALTO, GUITAR]) for (let fifths = -4; fifths <= 4; fifths += 1) assert.equal(concertKey(writtenKey(fifths, entry), entry), fifths);
});

const ensemble = () => score(part('P1', 'Flute', '', -2), part('P2', 'Clarinet in Bb', move(-1, -2), 0), part('P3', 'Horn in F', move(-4, -7), -1));

test('a key change gives every part its own key signature', () => {
  const state = buildDocumentState(ensemble());
  const changed = applyDocumentCommands(state, [{ type: 'setKey', fifths: 0, measureNumber: 2 }]);
  assert.deepEqual(keys(changed.coreDocument!, 1), [-2, 0, -1]);
  assert.deepEqual(keys(changed.coreDocument!, 2), [0, 2, 1]);
  assert.deepEqual(keys(importMusicXmlToCore(changed.xml), 2), [0, 2, 1]);
});

test('an instrument of a new score sounds where it should and reads its own key', () => {
  const expected: Record<string, [number, number]> = { 'clarinet-bb': [-2, 2], 'trumpet-bb': [-2, 2], 'horn-f': [-7, 1], 'sax-alto-eb': [-9, 3] };
  for (const [id, [chromatic, fifths]] of Object.entries(expected)) {
    const document = importMusicXmlToCore(createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: [id], keySignatureId: 'c-major' }));
    assert.equal(partTransposition(document.score.parts[0]!).chromatic, chromatic, id);
    assert.deepEqual(keys(document, 1), [fifths], id);
  }
  // No instrument of the list sounds above its notes.
  assert.deepEqual(INSTRUMENT_DEFINITIONS.filter((entry) => (entry.chromaticTranspose ?? 0) > 0).map((entry) => entry.id), []);
});

test('files of older versions with an instrument upside down open right, others are left alone', () => {
  const chromatic = (name: string, transpose: string) => importMusicXmlToCore(score(part('P1', name, transpose, 0))).score.parts[0]!.chromaticTranspose;
  assert.equal(chromatic('Clarinet in Bb', move(1, 2)), -2);
  assert.equal(chromatic('Horn in F', move(4, 7)), -7);
  assert.equal(chromatic('Alto Saxophone in Eb', move(6, 9)), -9);
  assert.equal(chromatic('Clarinet in Bb', move(-1, -2)), -2);
  assert.equal(chromatic('Trumpet in D', move(1, 2)), 2);
});

test('a part given to a transposing instrument keeps its sound', () => {
  const state = buildDocumentState(score(part('P1', 'Violin', '', 0)));
  const fitted = applyDocumentCommands(state, [{ type: 'fitPartToInstrument', partId: 'P1', instrument: 'clarinet-bb' }]);
  assert.deepEqual(sounding(fitted.coreDocument!), sounding(state.coreDocument!));
  assert.deepEqual(keys(fitted.coreDocument!, 1), [2]);
  assert.match(fitted.xml, /<step>D<\/step>\s*<octave>5<\/octave>/);
  const back = applyDocumentCommands(fitted, [{ type: 'fitPartToInstrument', partId: 'P1', instrument: 'violin' }]);
  assert.deepEqual(sounding(back.coreDocument!), sounding(state.coreDocument!));
  assert.deepEqual(keys(back.coreDocument!, 1), [0]);
});

test('the inverse of a key change names the concert key of the same bar', () => {
  const state = buildDocumentState(ensemble());
  assert.deepEqual(deriveInverseCommands(state.coreDocument!, [{ type: 'setKey', fifths: 3 }]).inverseCommands, [{ type: 'setKey', fifths: -2 }]);
  // Bar 2 had no key of its own, so there is none to name.
  assert.deepEqual(deriveInverseCommands(state.coreDocument!, [{ type: 'setKey', fifths: 3, measureNumber: 2 }]).inverseCommands, []);
});

test('a note on the middle line of a new score sounds where the instrument plays it', () => {
  // As the instruments of MuseScore Studio 4 (instruments.xml: G8vb for guitar and tenor, -12 for the basses).
  const middleLine: Record<string, string> = {
    flute: 'B4', tenor: 'B3', guitar: 'B3', 'acoustic-guitar': 'B3', 'classical-guitar': 'B3', 'electric-guitar': 'B3', 'guitar-tab': 'B3',
    'double-bass': 'D2', 'electric-bass': 'D2', 'five-string-electric-bass': 'D2', bass: 'D3', cello: 'D3', ukulele: 'B4', mandolin: 'B4',
  };
  for (const [id, expected] of Object.entries(middleLine)) {
    const document = buildDocumentState(createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: [id] })).coreDocument!;
    const { step, octave } = resolveStaffStepPitch(4, resolveClefAtMeasure(document, 1, 1));
    const { chromatic } = partTransposition(document.score.parts[0]!);
    assert.ok(chromatic % 12 === 0);
    assert.equal(`${step}${octave + chromatic / 12}`, expected, id);
  }
});

test('stems and slashes of a guitar follow the drawn place, not the sounding octave', () => {
  let state = buildDocumentState(createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'guitar'], measureCount: 2 }));
  const guitar = state.coreDocument!.score.parts[1]!;
  const place = { corePartId: guitar.id, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 };
  state = applyDocumentCommands(state, [
    { type: 'insertNoteAt', ...place, measureNumber: 1, step: 'E', octave: 4, alter: 0, durationType: 'quarter', isDotted: false },
    { type: 'toggleStemDirection', ...place, measureNumber: 1 },
    { type: 'fillSlashMeasure', ...place, measureNumber: 2 },
  ] as never);
  const bars = state.coreDocument!.score.parts[1]!.staves[0]!.measures;
  // Drawn in the top space the stem is down, so the toggle turns it up.
  assert.equal(bars[0]!.voices[0]!.events[0]!.stem, 'up');
  const slash = bars[1]!.voices[0]!.events[0]!;
  assert.equal(slash.kind === 'note' && `${slash.pitch.step}${slash.pitch.octave}`, 'B3');
});
