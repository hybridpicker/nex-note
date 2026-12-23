import test from 'node:test';
import assert from 'node:assert/strict';

import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreDocumentModel } from '../src/score-core/model/types.ts';
import type { ValidatedScoreCommand } from '../src/shared/schemas/score-command.ts';
import { PIANO, TREBLE, scoreXml } from './support/entry-fixtures.ts';
import { assertRandomEditsKeepMusic, assertRoundTripKeepsMusic, quarterSummary } from './support/round-trip.ts';

// The <divisions> (and <time>) an export writes must agree with the grid each bar's durations are
// written in, so saving and reopening never changes note lengths. Synthetic fixtures only.

type Measure = ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number];

function rescaleMeasure(measure: Measure, factor: number) {
  for (const voice of measure.voices) {
    for (const event of voice.events) {
      event.timestampNum *= factor;
      event.timestampDen *= factor;
      event.durationDivisions *= factor;
    }
  }
}

const note = (step: string, duration: number, type: string) => (
  `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`
);
const rest = (duration: number, type: string) => `<note><rest/><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`;

test('export: a bar that inherits divisions does not keep a stale <divisions> from the source file (seeds 48/115)', () => {
  // The source file states <divisions>4</divisions> in bar 2. In the model bar 2 no longer states
  // divisions and inherits 8 from bar 1, with its durations on that grid.
  const source = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
<part id="P1">
<measure number="1"><attributes><divisions>8</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${note('C', 32, 'whole')}</measure>
<measure number="2"><attributes><divisions>4</divisions></attributes>${rest(4, 'quarter')}${note('B', 4, 'quarter')}${rest(8, 'half')}</measure>
</part></score-partwise>`;
  const document = importMusicXmlToCore(source);
  const bar2 = document.score.parts[0]!.staves[0]!.measures[1]!;
  bar2.attributes = bar2.attributes.map((attribute) => ({ ...attribute, divisions: undefined }));
  rescaleMeasure(bar2, 2);

  const xml = exportCoreToMusicXml(source, document);
  const bar2Xml = xml.match(/<measure number="2"[\s\S]*?<\/measure>/)![0];
  assert.doesNotMatch(bar2Xml, /<divisions>4<\/divisions>/);
  assertRoundTripKeepsMusic(xml, document, 'stale divisions', { restsToo: true });
  const reopened = quarterSummary(importMusicXmlToCore(xml)).filter((line) => line.includes('/m2/'));
  // A quarter rest, the quarter B and a half rest: not a half rest, a half B and a whole rest.
  assert.deepEqual(reopened, ['P1/1/m2/v1/B05@1.0000:1.0000', 'P1/1/m2/v1/r@0.0000:1.0000', 'P1/1/m2/v1/r@2.0000:2.0000']);
});

test('export: a bar that states its own divisions in the model writes them though the source file has none', () => {
  const source = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: {
    '1:1': note('C', 16, 'whole'),
    '2:1': rest(4, 'quarter') + note('D', 4, 'quarter') + rest(8, 'half'),
  } }] });
  const document = importMusicXmlToCore(source);
  const [bar1, bar2] = document.score.parts[0]!.staves[0]!.measures;
  const base = bar1!.attributes[0]!.divisions!;
  bar2!.attributes = [{ id: `${bar2!.id}:attr`, divisions: base * 2, clefs: [] }];
  rescaleMeasure(bar2!, 2);
  const xml = exportCoreToMusicXml(source, document);
  assert.match(xml.match(/<measure number="2"[\s\S]*?<\/measure>/)![0], new RegExp(`<divisions>${base * 2}</divisions>`));
  assertRoundTripKeepsMusic(xml, document, 'own divisions', { restsToo: true });
});

test('export: a kept <time> that is not the bar\'s meter is corrected', () => {
  const source = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: {
    '1:1': note('C', 16, 'whole'),
    '2:1': `<attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${note('D', 16, 'whole')}`,
  } }] });
  const document = importMusicXmlToCore(source);
  // In the model the whole piece is in 3/4 now, and bar 2 says nothing about its meter.
  const [bar1, bar2] = document.score.parts[0]!.staves[0]!.measures;
  bar1!.attributes[0]!.time = { beats: 3, beatType: 4 };
  bar2!.attributes = bar2!.attributes.map((attribute) => ({ ...attribute, time: undefined }));
  for (const measure of [bar1!, bar2!]) {
    const event = measure.voices[0]!.events[0]!;
    event.durationDivisions = (event.durationDivisions * 3) / 4;
    event.durationType = 'half';
    event.isDotted = true;
  }
  const xml = exportCoreToMusicXml(source, document);
  assert.doesNotMatch(xml.match(/<measure number="2"[\s\S]*?<\/measure>/)![0], /<beats>4<\/beats>/);
  assertRoundTripKeepsMusic(xml, document, 'stale time', { restsToo: true });
});

for (const commands of [
  [{ type: 'insertMeasureBefore', measureNumber: 2 }],
  [{ type: 'insertMeasureAfter', measureNumber: 2 }],
  [{ type: 'deleteMeasure', measureNumber: 1 }],
  [{ type: 'deleteMeasure', measureNumber: 2 }],
]) {
  test(`export: divisions stay in step after ${commands[0]!.type} ${commands[0]!.measureNumber} around a change of divisions`, () => {
    // Bar 2 switches to a finer grid (8) that bar 3 inherits.
    const source = scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: {
      '1:1': note('C', 16, 'whole'),
      '2:1': `<attributes><divisions>8</divisions></attributes>${note('D', 3, '16th').replace('<type>16th</type>', '<type>16th</type><dot/>')}${rest(1, '32nd')}${rest(4, 'eighth')}${rest(24, 'half').replace('<type>half</type>', '<type>half</type><dot/>')}`,
      '3:1': note('E', 8, 'quarter') + rest(24, 'half').replace('<type>half</type>', '<type>half</type><dot/>'),
    } }] });
    const state = buildDocumentState(source);
    const next = applyDocumentCommands(state, commands as ValidatedScoreCommand[]);
    assertRoundTripKeepsMusic(next.xml, next.coreDocument!, commands[0]!.type, { restsToo: true });
  });
}

// --- Property: random command sequences ------------------------------------------------------------
// The fixture files have their own test files (edits-keep-*.test.ts), so that they run side by side.

test('property: save and reopen keeps every note length after random edits of new scores', () => {
  assertRandomEditsKeepMusic([
    { name: 'treble 4/4', seed: 1, xml: scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [TREBLE] }) },
    { name: 'piano 3/4', seed: 2, xml: scoreXml({ beats: 3, beatType: 4, measures: 4, parts: [PIANO] }) },
    { name: 'treble 6/8', seed: 3, xml: scoreXml({ beats: 6, beatType: 8, measures: 3, fifths: -2, parts: [TREBLE] }) },
  ]);
});
