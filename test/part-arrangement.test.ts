import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Midi } from '@tonejs/midi';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { familyGroups } from '../src/score-core/part-arrangement.ts';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { createDefaultNewScoreDraft, createNewScoreXml, INSTRUMENT_DEFINITIONS } from '../lib/new-score.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const corpus = (name: string) => buildDocumentState(readFileSync(new URL(`./fixtures/page-corpus/${name}.musicxml`, import.meta.url), 'utf8')).xml;
const J4 = corpus('j4');
const arrange = (xml: string, parts: object[], groups?: object[]) => applyDocumentCommands(buildDocumentState(xml), [{ type: 'arrangeParts', parts, ...(groups ? { groups } : {}) } as ScoreCommand]);
const names = (xml: string) => importMusicXmlToCore(xml).score.parts.map((part) => part.name);
const partXml = (xml: string, id: string) => new RegExp(`<part id="${id}">[\\s\\S]*?</part>`).exec(xml)?.[0] ?? '';
const all = [{ partId: 'P1' }, { partId: 'P2' }, { partId: 'P3' }, { partId: 'P4' }];
const sounding = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(xml).data).tracks.map((track) => track.notes.map((note) => note.midi).join(' '));
/** Bars of a part: number, sounding key and meter where stated, clef, notes and barline. */
const outline = (xml: string, name: string) => {
  const part = importMusicXmlToCore(xml).score.parts.find((entry) => entry.name === name)!;
  return part.staves.map((staff) => staff.measures.map((measure) => [
    measure.measureNumber, measure.attributes.map((entry) => [entry.keyFifths, entry.time && `${entry.time.beats}/${entry.time.beatType}`, entry.clefs.map((clef) => `${clef.sign}${clef.line}`).join()].filter((value) => value !== undefined && value !== '').join(' ')).join(),
    measure.voices.flatMap((voice) => voice.events).map((event) => (event.kind === 'rest' ? `r${event.durationDivisions}` : event.pitch.step)).join(''), measure.rightBarline ?? '',
  ].join('|')));
};

test('the list as it is changes nothing in the file', () => {
  assert.equal(arrange(J4, all).xml, J4);
});

test('parts change places with their music, and tempo and rehearsal marks stay on top', () => {
  const next = arrange(J4, [{ partId: 'P4' }, { partId: 'P1' }, { partId: 'P3' }, { partId: 'P2' }]).xml;
  assert.deepEqual(names(next), ['Cello', 'Flute', 'Horn in F', 'Clarinet in Bb']);
  assert.deepEqual([...next.matchAll(/<part id="(\w+)"/g)].map((match) => match[1]), ['P4', 'P1', 'P3', 'P2']);
  assert.match(partXml(next, 'P4'), /<per-minute>104</);
  assert.match(partXml(next, 'P4'), /<rehearsal/);
  assert.doesNotMatch(partXml(next, 'P1'), /<per-minute>|<rehearsal/);
  const before = sounding(J4);
  assert.deepEqual(sounding(next), [before[3], before[0], before[2], before[1]]);
  // And back: nothing is lost on the way.
  assert.deepEqual(sounding(arrange(next, all).xml), before);
});

test('a removed part leaves with its slurs and hints, the others stay as they were', () => {
  const next = arrange(J4, all.slice(1)).xml;
  assert.deepEqual(names(next), ['Clarinet in Bb', 'Horn in F', 'Cello']);
  assert.match(partXml(next, 'P2'), /<per-minute>104</, 'the tempo moves to the new top part');
  assert.deepEqual(sounding(next), sounding(J4).slice(1));
  assert.equal(partXml(next, 'P4'), partXml(J4, 'P4'));
});

test('a new part has the bars, meters, sounding keys and barlines of the score', () => {
  const next = arrange(J4, [...all, { instrumentId: 'sax-alto-eb' }, { instrumentId: 'piano' }]).xml;
  assert.deepEqual(names(next).slice(4), ['Alto Saxophone in Eb', 'Piano']);
  assert.deepEqual(outline(next, 'Alto Saxophone in Eb')[0]!.filter((bar) => /\|.+\|r/.test(bar)), ['1|3 4/4 G2|r192|', '9|5|r192|']);
  assert.equal(outline(next, 'Piano').length, 2);
  assert.match(outline(next, 'Piano')[1]![0]!, /^1\|0 4\/4 G2,F4\|r192/);
  assert.match(partXml(next, 'P6'), /<staves>2<\/staves>/);
  assert.match(partXml(next, 'P5'), /<chromatic>-9<\/chromatic>/);
  assert.match(outline(next, 'Piano')[0]!.at(-1)!, /\|final$/);
  assert.match(next, /<score-part id="P5">[\s\S]*?<midi-program>66<\/midi-program>/);
  assert.equal(partXml(next, 'P1'), partXml(J4, 'P1'));
  // It can be written into, and is still there after the next edit.
  const note = applyDocumentCommands(buildDocumentState(next), [{ type: 'insertNoteAt', corePartId: importMusicXmlToCore(next).score.parts[5]!.id, measureNumber: 1, staffIndex: 2, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'C', octave: 3, alter: 0, durationType: 'quarter', isDotted: false } as ScoreCommand]).xml;
  assert.match(outline(note, 'Piano')[1]![0]!, /\|Cr/);
});

test('odd meters and a pickup are taken over too', () => {
  const next = arrange(corpus('mu13-bar-rests'), [{ partId: 'P1' }, { instrumentId: 'flute' }]).xml;
  const [old] = outline(next, importMusicXmlToCore(next).score.parts[0]!.name);
  const [flute] = outline(next, 'Flute');
  assert.equal(flute!.length, old!.length);
  assert.ok(flute!.every((bar) => (bar.match(/r\d+/g) ?? []).length === 1), flute!.join('  '));
});

test('another instrument takes a part over and it sounds as before', () => {
  const next = arrange(J4, [{ partId: 'P1' }, { partId: 'P2', instrumentId: 'oboe' }, { partId: 'P3' }, { partId: 'P4', instrumentId: 'viola' }]).xml;
  assert.deepEqual(names(next), ['Flute', 'Oboe', 'Horn in F', 'Viola']);
  assert.deepEqual(sounding(next), sounding(J4));
  assert.doesNotMatch(partXml(next, 'P2'), /<transpose>/);
  assert.match(outline(next, 'Viola')[0]![0]!, /C3/);
  const back = arrange(next, [{ partId: 'P1' }, { partId: 'P2', instrumentId: 'clarinet-bb' }, { partId: 'P3' }, { partId: 'P4' }]).xml;
  assert.deepEqual(outline(back, 'Clarinet in Bb'), outline(J4, 'Clarinet in Bb'));
});

test('what would lose music or make no sense is refused as a whole', () => {
  const j2 = corpus('j2');
  for (const [xml, parts, message] of [
    [j2, [{ partId: 'P1', instrumentId: 'flute' }], /Flute has one staff, and there is music on the others/],
    [corpus('j5'), [{ partId: 'P1', instrumentId: 'violin' }], /tablature cannot change its instrument/],
    [J4, [{ partId: 'P9' }], /not in the score/],
    [J4, [{ partId: 'P1' }, { partId: 'P1' }], /named twice/],
    [J4, [{ instrumentId: 'theremin' }], /not known/],
  ] as const) {
    const result = arrange(xml, [...parts]);
    assert.equal(result.xml, xml);
    assert.match(result.diagnostics.map((entry) => entry.message).join(), message);
  }
});

test('brackets are written, read back, and hold while their parts stand together', () => {
  const next = arrange(J4, all, [{ from: 0, to: 2, symbol: 'bracket', barlines: true }, { from: 0, to: 1, symbol: 'square', barlines: false }]).xml;
  assert.deepEqual(importMusicXmlToCore(next).score.partGroups, [
    { startPartId: 'P1', endPartId: 'P3', symbol: 'bracket', barlines: true }, { startPartId: 'P1', endPartId: 'P2', symbol: 'square', barlines: false },
  ]);
  const without = arrange(next, [{ partId: 'P1' }, { partId: 'P3' }, { partId: 'P4' }]).xml;
  assert.deepEqual(importMusicXmlToCore(without).score.partGroups?.map((group) => [group.startPartId, group.endPartId]), [['P1', 'P3'], ['P1', 'P1']]);
  assert.equal(importMusicXmlToCore(arrange(next, all, []).xml).score.partGroups, undefined);
  // A bracketed score is edited like any other.
  const tempo = applyDocumentCommands(buildDocumentState(next), [{ type: 'addTempoText', text: 'q = 60', bpm: 60, measureNumber: 3, timestampNum: 0, timestampDen: 4 } as ScoreCommand]);
  assert.match(tempo.xml, /<per-minute>60</);
  assert.deepEqual(importMusicXmlToCore(tempo.xml).score.partGroups?.length, 2);
});

test('neighbours of one family get a bracket, single instruments and keyboards none', () => {
  assert.deepEqual(familyGroups(['Woodwinds', 'Woodwinds', 'Brass', 'Voices', 'Voices', 'Keyboards', 'Strings', 'Strings']), [
    { from: 0, to: 1, symbol: 'bracket', barlines: true }, { from: 3, to: 4, symbol: 'bracket', barlines: false }, { from: 6, to: 7, symbol: 'bracket', barlines: true },
  ]);
});

test('every instrument of the list can be added', () => {
  for (const { id, name, staves } of INSTRUMENT_DEFINITIONS) {
    const next = arrange(corpus('pg1-tempo'), [{ partId: 'P1' }, { instrumentId: id }]);
    const part = importMusicXmlToCore(next.xml).score.parts[1]!;
    assert.deepEqual([part.name, part.staves.length], [name, staves], next.diagnostics.map((entry) => entry.message).join());
  }
});

test('a new instrument with two staves states the clefs of both, in the file and in every staff', () => {
  const clefsOf = (xml: string) => [...xml.matchAll(/<clef number="(\d)">\s*<sign>(\w+)<\/sign>/g)].map((match) => `${match[1]}${match[2]}`);
  const flute = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute'], title: 'Invented' });
  const added = applyDocumentCommands(buildDocumentState(flute), [{ type: 'arrangeParts', parts: [{ partId: 'P1' }, { instrumentId: 'piano' }] } as never]);
  assert.deepEqual(clefsOf(added.xml), ['1G', '1G', '2F']);
  for (const staff of added.coreDocument!.score.parts[1]!.staves) assert.deepEqual(staff.measures[0]!.attributes[0]!.clefs.map((clef) => `${clef.staffIndex}${clef.sign}`), ['1G', '2F']);

  // The same when another instrument takes over the two staves.
  const piano = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['piano'], title: 'Invented' }).replace(/(<clef number="1">\s*<sign>)G(<\/sign>\s*<line>)2/, '$1F$24');
  assert.deepEqual(clefsOf(piano).slice(0, 2), ['1F', '2F']);
  const harp = applyDocumentCommands(buildDocumentState(piano), [{ type: 'arrangeParts', parts: [{ partId: 'P1', instrumentId: 'harp' }] } as never]);
  assert.deepEqual(clefsOf(harp.xml), ['1G', '2F']);
});
