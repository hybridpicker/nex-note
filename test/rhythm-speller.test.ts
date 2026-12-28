import test from 'node:test';
import assert from 'node:assert/strict';

import { applyRhythmSpellingToDocument, buildRhythmSpellingProjection } from '../src/layout/rhythm-speller.ts';
import { executeCoreCommands } from '../src/score-core/commands/core-command-executor.ts';
import type { ScoreDocumentModel } from '../src/score-core/model/types.ts';

function buildDottedHalfOnBeatTwoDocument(input: { tieStart?: boolean } = {}): ScoreDocumentModel {
  return {
    score: {
      id: 'score:test',
      parts: [{
        id: 'P1',
        sourcePartId: 'P1',
        name: 'Piano',
        staves: [{
          id: 'P1:S1',
          staffIndex: 1,
          measures: [{
            id: 'P1:S1:M1',
            measureNumber: 1,
            voices: [{
              id: 'P1:S1:M1:V1',
              voiceId: 1,
              events: [{
                id: 'event:dotted-half-on-beat-two',
                kind: 'note',
                measureNumber: 1,
                staffIndex: 1,
                voiceId: 1,
                timestampNum: 1,
                timestampDen: 4,
                durationDivisions: 3,
                durationType: 'half',
                isDotted: true,
                isChord: false,
                tieStart: input.tieStart,
                pitch: {
                  step: 'D',
                  alter: 0,
                  octave: 4,
                },
              }],
            }],
            directions: [],
            attributes: [{
              id: 'attr:m1',
              divisions: 1,
              time: {
                beats: 4,
                beatType: 4,
              },
              clefs: [{
                staffIndex: 1,
                sign: 'G',
                line: 2,
              }],
            }],
          }],
        }],
      }],
    },
    metadata: {},
    index: {
      measureIds: { 1: ['P1:S1:M1'] },
      voiceIds: { 'P1:S1:M1:1': 'P1:S1:M1:V1' },
      eventIds: { 'event:dotted-half-on-beat-two': 'event:dotted-half-on-beat-two' },
    },
    slurs: [],
    beams: [],
    tuplets: [],
    chordGroups: [],
    graceNotes: [],
    lyricLines: [],
    layoutHints: [],
    tremolos: [],
    glissandos: [],
    arpeggios: [],
    fermataEventIds: new Set(),
    revision: 1,
  };
}

test('rhythm speller splits a dotted half note crossing the 4/4 half-bar', () => {
  const projection = buildRhythmSpellingProjection(buildDottedHalfOnBeatTwoDocument());
  const voice = projection.voices[0];

  assert.equal(projection.diagnostics.length, 0);
  assert.equal(voice?.fragments.length, 2);
  assert.deepEqual(voice?.fragments.map((fragment) => ({
    sourceEventId: fragment.sourceEventId,
    startDivisions: fragment.startDivisions,
    durationDivisions: fragment.durationDivisions,
    durationType: fragment.durationType,
    tieStart: Boolean(fragment.tieStart),
    tieStop: Boolean(fragment.tieStop),
  })), [
    {
      sourceEventId: 'event:dotted-half-on-beat-two',
      startDivisions: 1,
      durationDivisions: 1,
      durationType: 'quarter',
      tieStart: true,
      tieStop: false,
    },
    {
      sourceEventId: 'event:dotted-half-on-beat-two',
      startDivisions: 2,
      durationDivisions: 2,
      durationType: 'half',
      tieStart: false,
      tieStop: true,
    },
  ]);
});

test('rhythm speller preserves a full-measure whole note as one glyph event', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const event = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  event.timestampNum = 0;
  event.timestampDen = 4;
  event.durationDivisions = 4;
  event.durationType = 'whole';

  const projection = buildRhythmSpellingProjection(document);
  const fragments = projection.voices[0]?.fragments ?? [];

  assert.equal(fragments.length, 1);
  assert.deepEqual(fragments.map((fragment) => ({
    start: fragment.startDivisions,
    duration: fragment.durationDivisions,
    type: fragment.durationType,
    tieStart: Boolean(fragment.tieStart),
    tieStop: Boolean(fragment.tieStop),
  })), [{
    start: 0,
    duration: 4,
    type: 'whole',
    tieStart: false,
    tieStop: false,
  }]);
});

test('rhythm speller preserves a core tie start on the final projected fragment', () => {
  const projection = buildRhythmSpellingProjection(buildDottedHalfOnBeatTwoDocument({ tieStart: true }));
  const voice = projection.voices[0];

  assert.equal(projection.diagnostics.length, 0);
  assert.equal(voice?.fragments.length, 2);
  assert.deepEqual(voice?.fragments.map((fragment) => ({
    sourceEventId: fragment.sourceEventId,
    startDivisions: fragment.startDivisions,
    durationDivisions: fragment.durationDivisions,
    durationType: fragment.durationType,
    tieStart: Boolean(fragment.tieStart),
    tieStop: Boolean(fragment.tieStop),
  })), [
    {
      sourceEventId: 'event:dotted-half-on-beat-two',
      startDivisions: 1,
      durationDivisions: 1,
      durationType: 'quarter',
      tieStart: true,
      tieStop: false,
    },
    {
      sourceEventId: 'event:dotted-half-on-beat-two',
      startDivisions: 2,
      durationDivisions: 2,
      durationType: 'half',
      tieStart: true,
      tieStop: true,
    },
  ]);
});

test('rhythm speller exposes the dotted-beat boundary in compound 6/8', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const measure = document.score.parts[0]!.staves[0]!.measures[0]!;
  measure.attributes[0]!.divisions = 2;
  measure.attributes[0]!.time = { beats: 6, beatType: 8 };
  const event = measure.voices[0]!.events[0]!;
  event.timestampNum = 1;
  event.timestampDen = 8;
  event.durationDivisions = 4;
  event.durationType = 'half';

  const projection = buildRhythmSpellingProjection(document);
  assert.deepEqual(projection.voices[0]?.fragments.map((fragment) => ({
    start: fragment.startDivisions,
    duration: fragment.durationDivisions,
    type: fragment.durationType,
  })), [
    { start: 1, duration: 2, type: 'quarter' },
    { start: 3, duration: 2, type: 'quarter' },
  ]);
});

test('rhythm speller exposes a crossed beat in simple 3/4 without splitting an on-beat value', () => {
  const offbeatDocument = buildDottedHalfOnBeatTwoDocument();
  const offbeatMeasure = offbeatDocument.score.parts[0]!.staves[0]!.measures[0]!;
  offbeatMeasure.attributes[0]!.divisions = 2;
  offbeatMeasure.attributes[0]!.time = { beats: 3, beatType: 4 };
  const offbeatEvent = offbeatMeasure.voices[0]!.events[0]!;
  offbeatEvent.timestampNum = 1;
  offbeatEvent.timestampDen = 8;
  offbeatEvent.durationDivisions = 2;
  offbeatEvent.durationType = 'quarter';

  const offbeatProjection = buildRhythmSpellingProjection(offbeatDocument);
  assert.deepEqual(offbeatProjection.voices[0]?.fragments.map((fragment) => ({
    start: fragment.startDivisions,
    duration: fragment.durationDivisions,
    type: fragment.durationType,
  })), [
    { start: 1, duration: 1, type: 'eighth' },
    { start: 2, duration: 1, type: 'eighth' },
  ]);

  const onBeatDocument = structuredClone(offbeatDocument);
  const onBeatEvent = onBeatDocument.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  onBeatEvent.timestampNum = 1;
  onBeatEvent.timestampDen = 4;
  onBeatEvent.durationDivisions = 4;
  onBeatEvent.durationType = 'half';
  assert.equal(buildRhythmSpellingProjection(onBeatDocument).voices[0]?.fragments.length, 1);
});

test('rhythm speller honors explicit additive grouping in 3+2/8', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const measure = document.score.parts[0]!.staves[0]!.measures[0]!;
  measure.attributes[0]!.divisions = 2;
  measure.attributes[0]!.time = { beats: 5, beatType: 8, beatGroups: [3, 2] };
  const event = measure.voices[0]!.events[0]!;
  event.timestampNum = 1;
  event.timestampDen = 8;
  event.durationDivisions = 4;
  event.durationType = 'half';

  const projection = buildRhythmSpellingProjection(document);
  assert.deepEqual(projection.voices[0]?.fragments.map((fragment) => ({
    start: fragment.startDivisions,
    duration: fragment.durationDivisions,
    type: fragment.durationType,
  })), [
    { start: 1, duration: 2, type: 'quarter' },
    { start: 3, duration: 2, type: 'quarter' },
  ]);
});

test('materialized rhythm spelling creates real tied score events for rendering and export', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const result = applyRhythmSpellingToDocument(document, [{
    partId: 'P1',
    staffIndex: 1,
    measureNumber: 1,
    voiceId: 1,
    timestampNum: 1,
    timestampDen: 4,
  }]);
  const events = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;

  assert.deepEqual(result, { splitEventCount: 1, createdFragmentCount: 1 });
  assert.deepEqual(events.map((event) => ({
    id: event.id,
    timestamp: `${event.timestampNum}/${event.timestampDen}`,
    duration: event.durationDivisions,
    type: event.durationType,
    tieStart: Boolean(event.tieStart),
  })), [
    {
      id: 'event:dotted-half-on-beat-two',
      timestamp: '1/4',
      duration: 1,
      type: 'quarter',
      tieStart: true,
    },
    {
      id: 'event:dotted-half-on-beat-two:spell:0:1',
      timestamp: '2/4',
      duration: 2,
      type: 'half',
      tieStart: false,
    },
  ]);
});

test('materialized rhythm spelling repairs stop endpoints and keeps first-fragment marks anchored', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const event = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  event.articulations = ['accent'];
  event.lyrics = [{ verseNumber: 1, text: 'hold' }];
  document.slurs = [{ id: 'slur:1', number: 1, startEventId: 'source:start', stopEventId: event.id }];
  document.glissandos = [{ id: 'gliss:1', number: 1, startEventId: 'source:start', stopEventId: event.id }];
  document.tremolos = [{ id: 'tremolo:1', eventId: event.id, lines: 2, type: 'stop' }];
  document.arpeggios = [{ id: 'arpeggio:1', eventId: event.id, direction: 'up' }];
  document.fermataEventIds.add(event.id);

  applyRhythmSpellingToDocument(document, [{
    partId: 'P1',
    staffIndex: 1,
    measureNumber: 1,
    voiceId: 1,
    timestampNum: 1,
    timestampDen: 4,
  }]);

  const events = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
  const first = events[0]!;
  const last = events[events.length - 1]!;
  assert.equal(document.slurs[0]?.stopEventId, last.id);
  assert.equal(document.glissandos[0]?.stopEventId, last.id);
  assert.equal(document.tremolos[0]?.eventId, last.id);
  assert.equal(document.arpeggios[0]?.eventId, first.id);
  assert.equal(document.fermataEventIds.has(first.id), true);
  assert.deepEqual(first.articulations, ['accent']);
  assert.deepEqual(last.articulations, []);
  assert.equal(first.lyrics[0]?.text, 'hold');
  assert.deepEqual(last.lyrics, []);
});

test('a note entry command keeps the value it names, also over the half-bar', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const execution = executeCoreCommands(document, [{
    type: 'changeNotePitch',
    coreEntityId: 'event:dotted-half-on-beat-two',
    coreMeasureId: 'P1:S1:M1',
    corePartId: 'P1',
    measureNumber: 1,
    staffIndex: 1,
    voiceId: 1,
    timestampNum: 1,
    timestampDen: 4,
    step: 'D',
    octave: 4,
    alter: 0,
  }, {
    type: 'changeNoteDuration',
    coreEntityId: 'event:dotted-half-on-beat-two',
    coreMeasureId: 'P1:S1:M1',
    corePartId: 'P1',
    measureNumber: 1,
    staffIndex: 1,
    voiceId: 1,
    timestampNum: 1,
    timestampDen: 4,
    durationType: 'half',
    isDotted: true,
  }]);
  const events = execution.coreDocument.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events
    .filter((event) => event.kind === 'note');

  assert.equal(events.length, 1);
  assert.deepEqual([events[0]?.durationType, events[0]?.isDotted, events[0]?.durationDivisions], ['half', true, 3]);
  assert.ok(!events[0]?.tieStart);
});

test('WF58: a half note on beat 2 of 4/4 is one value: quarter, half, quarter', () => {
  const document = buildDottedHalfOnBeatTwoDocument();
  const event = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  event.durationDivisions = 2;
  event.isDotted = false;
  const shape = () => buildRhythmSpellingProjection(document).voices[0]!.fragments.map((entry) => [entry.startDivisions, entry.durationDivisions, entry.durationType]);
  assert.deepEqual(shape(), [[1, 2, 'half']]);
  // A rest there still shows beat 3.
  (event as { kind: string }).kind = 'rest';
  assert.deepEqual(shape(), [[1, 1, 'quarter'], [2, 1, 'quarter']]);
});
