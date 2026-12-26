import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { resolveAuditionMidi } from '../hooks/usePlayback.ts';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { buildClipboardPayloadFromSelection } from '../src/score-core/query/clipboard.ts';

const note = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const bar = (number: number, content: string, attributes = '') => `<measure number="${number}">${attributes && `<attributes>${attributes}</attributes>`}${content}</measure>`;
/** A reed player: clarinet in B flat, flute from bar 3, clarinet again from bar 5. */
const REED = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Reed</part-name></score-part></part-list><part id="P1">${[
  bar(1, note('D'), '<divisions>1</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>'),
  bar(2, note('E')),
  bar(3, note('C'), '<key><fifths>0</fifths></key><transpose><diatonic>0</diatonic><chromatic>0</chromatic></transpose>'),
  bar(4, note('D')),
  bar(5, note('D'), '<key><fifths>2</fifths></key><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>'),
].join('')}</part></score-partwise>`;

const sounding = async (xml: string) => new Midi((await buildFallbackMidiFromMusicXml(xml)).data).tracks.flatMap((track) => track.notes.map((entry) => entry.midi));
const transposes = (xml: string) => [...xml.matchAll(/<measure number="(\d+)"(?:(?!<\/measure>)[\s\S])*?<chromatic>(-?\d+)<\/chromatic>/g)].map((match) => `${match[1]}:${match[2]}`);

test('a player who changes the instrument sounds right in every bar, and the file keeps the changes', async () => {
  const state = buildDocumentState(REED);
  const document = state.coreDocument!;
  assert.deepEqual(await sounding(REED), [72, 74, 72, 74, 72]);
  const edited = applyDocumentCommands(state, [{ type: 'setTitle', title: 'Edited' }]);
  assert.deepEqual(transposes(edited.xml), ['1:-2', '3:0', '5:-2']);
  const at = (measureNumber: number) => resolveAuditionMidi({ step: 'D', octave: 5, alter: 0, corePartId: document.score.parts[0]!.id, measureNumber }, document);
  assert.deepEqual([1, 4, 5].map(at), [72, 74, 72]);
});

test('bars that go or come before a change take nothing of it away', async () => {
  const without = applyDocumentCommands(buildDocumentState(REED), [{ type: 'deleteMeasure', measureNumber: 3 }]);
  assert.deepEqual(await sounding(without.xml), [72, 74, 74, 72]);
  assert.deepEqual(transposes(without.xml), ['1:-2', '3:0', '4:-2']);
  const fromTheFlute = applyDocumentCommands(buildDocumentState(REED), [{ type: 'deleteMeasure', measureNumber: 1 }, { type: 'deleteMeasure', measureNumber: 1 }]);
  assert.deepEqual(await sounding(fromTheFlute.xml), [72, 74, 72]);
  const longer = applyDocumentCommands(buildDocumentState(REED), [{ type: 'insertMeasureAfter', measureNumber: 2 }]);
  assert.deepEqual(await sounding(longer.xml), [72, 74, 72, 74, 72]);
});

test('music copied from the clarinet to the flute of the same player keeps its sound', async () => {
  const state = buildDocumentState(REED);
  const document = state.coreDocument!;
  const first = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  const locator = { corePartId: document.score.parts[0]!.id, coreEntityId: first.id, measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 };
  const clipboardData = buildClipboardPayloadFromSelection(document, [locator]);
  assert.ok(clipboardData);
  const pasted = applyDocumentCommands(state, [{ type: 'pasteContent', targetPartId: locator.corePartId, targetStaffIndex: 1, targetOffset: { measureNumber: 4, timestampNum: 0, timestampDen: 1 }, clipboardData, mode: 'overwrite' }]);
  assert.deepEqual(await sounding(pasted.xml), [72, 74, 72, 72, 72]);
});

test('concert pitch leaves such a part as it is written', async () => {
  const concert = applyDocumentCommands(buildDocumentState(REED), [{ type: 'setConcertPitch', enabled: true }]);
  assert.deepEqual(await sounding(concert.xml), [72, 74, 72, 74, 72]);
});

const TRANSPOSE = '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>';
const FLUTE_FIRST = REED.replace(TRANSPOSE, '').replace('<transpose><diatonic>0</diatonic><chromatic>0</chromatic></transpose>', TRANSPOSE).replace(/(<measure number="5">[\s\S]*?)<transpose>[\s\S]*?<\/transpose>/, '$1<transpose><chromatic>-9</chromatic></transpose>');

test('a transposition that first stands in a later bar leaves the bars before it alone, in the sound and in the file', async () => {
  assert.deepEqual(await sounding(FLUTE_FIRST), [74, 76, 70, 72, 65]);
  const edited = applyDocumentCommands(buildDocumentState(FLUTE_FIRST), [{ type: 'setTitle', title: 'Edited' }]).xml;
  assert.deepEqual(transposes(edited), ['3:-2', '5:-9']);
  assert.doesNotMatch(edited, /<diatonic>0</, 'what the file does not say is not made up');
  assert.deepEqual(await sounding(edited), [74, 76, 70, 72, 65]);
});

test('a player who changes the instrument in the rests of a bar plays the new one after them', async () => {
  const half = (content: string) => `<note>${content}<duration>2</duration><voice>1</voice><type>half</type></note>`;
  const inside = REED.replace(note('E'), `${half('<rest/>')}<attributes><transpose><diatonic>0</diatonic><chromatic>0</chromatic></transpose></attributes>${half('<pitch><step>E</step><octave>5</octave></pitch>')}`);
  assert.deepEqual(await sounding(inside), [72, 76, 72, 74, 72]);
  assert.deepEqual(await sounding(applyDocumentCommands(buildDocumentState(inside), [{ type: 'setTitle', title: 'Edited' }]).xml), [72, 76, 72, 74, 72]);
});

test('copies over a change of instrument keep their sound in every bar, at the source and at the target', async () => {
  const state = buildDocumentState(REED);
  const document = state.coreDocument!;
  const part = document.score.parts[0]!;
  const copy = (from: number, to: number) => buildClipboardPayloadFromSelection(document, part.staves[0]!.measures.slice(from - 1, to).map((measure) => {
    const event = measure.voices[0]!.events[0]!;
    return { corePartId: part.id, coreEntityId: event.id, measureNumber: measure.measureNumber, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 };
  }))!;
  const paste = (clipboardData: ReturnType<typeof copy>, measureNumber: number) => applyDocumentCommands(state, [{ type: 'pasteContent', targetPartId: part.id, targetStaffIndex: 1, targetOffset: { measureNumber, timestampNum: 0, timestampDen: 1 }, clipboardData, mode: 'overwrite' }]).xml;
  assert.deepEqual(await sounding(paste(copy(2, 3), 4)), [72, 74, 72, 74, 72]);
  assert.deepEqual(await sounding(paste(copy(1, 2), 2)), [72, 72, 74, 74, 72]);
  assert.deepEqual(await sounding(paste(copy(2, 4), 1)), [74, 72, 74, 74, 72]);
});

test('another instrument for the whole part takes the changes with it', async () => {
  const fitted = applyDocumentCommands(buildDocumentState(REED), [{ type: 'fitPartToInstrument', instrument: 'alto-sax-eb' } as never]).xml;
  assert.deepEqual(await sounding(fitted), [72, 74, 72, 74, 72]);
  assert.equal((fitted.match(/<transpose>/g) ?? []).length, 1);
});

test('a note is heard with the capo of its part', () => {
  const document = buildDocumentState(REED).coreDocument!;
  document.score.parts[0]!.capo = 3;
  assert.equal(resolveAuditionMidi({ step: 'C', octave: 5, alter: 0, corePartId: document.score.parts[0]!.id, measureNumber: 3 }, document), 75);
});

test('a change after the first note of a bar holds from the next bar on, before and after saving', async () => {
  const half = (step: string) => note(step).replace('<duration>4', '<duration>2').replace('whole', 'half');
  const change = '<attributes><transpose><diatonic>-2</diatonic><chromatic>-3</chromatic></transpose></attributes>';
  for (const [name, xml] of [
    ['in the first bar', REED.replace(/(<measure number="1">[\s\S]*?)<note>[\s\S]*?<\/note>/, `$1${half('D')}${change}${half('D')}`)],
    ['behind a change of key', REED.replace(note('E'), `<attributes><key><fifths>1</fifths></key></attributes>${half('E')}${change}${half('E')}`)],
  ] as const) {
    const before = await sounding(xml);
    assert.equal(before.length, 6, name);
    assert.deepEqual(await sounding(applyDocumentCommands(buildDocumentState(xml), [{ type: 'setTitle', title: 'Edited' }]).xml), before, name);
  }
});

test('a transposing part that becomes a flute no longer transposes in the file', async () => {
  const clarinet = REED.replace(/<attributes><transpose><diatonic>0[\s\S]*?<\/attributes>/g, '').replace(/(<measure number="5">[\s\S]*?)<transpose>[\s\S]*?<\/transpose>/, '$1');
  const fitted = applyDocumentCommands(buildDocumentState(clarinet), [{ type: 'fitPartToInstrument', instrument: 'flute' }]).xml;
  assert.deepEqual(await sounding(fitted), await sounding(clarinet));
  assert.doesNotMatch(fitted, /<transpose>/);
});

test('bars are not joined across a change of instrument', () => {
  const state = applyDocumentCommands(buildDocumentState(REED.replace('<key><fifths>0</fifths></key>', '')), [{ type: 'joinMeasures', measureNumber: 2 }]);
  assert.match(state.diagnostics.map((entry) => entry.message).join(), /another instrument/);
});
