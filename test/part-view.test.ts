import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { DEFAULT_PAGE_SETUP } from '../src/layout/page-setup.ts';
import { partViewOf } from '../src/score-core/part-view.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const state = (name = 'j4') => buildDocumentState(readFileSync(new URL(`./fixtures/page-corpus/${name}.musicxml`, import.meta.url), 'utf8'));
const view = (from: { coreDocument: ReturnType<typeof state>['coreDocument']; xml: string }, id: string, collectRests = true) => partViewOf(from.coreDocument!, from.xml, id, { collectRests })!;
const bars = (xml: string) => importMusicXmlToCore(xml).score.parts[0]!.staves[0]!.measures;

test('a part shows its own music with the same ids, in its key, with tempo and rehearsal marks', () => {
  const score = state();
  const { document, xml } = view(score, 'P3');
  assert.deepEqual(document.score.parts.map((part) => part.name), ['Horn in F']);
  const ids = (part: { staves: { measures: { voices: { events: { id: string }[] }[] }[] }[] }) => part.staves.flatMap((staff) => staff.measures.flatMap((bar) => bar.voices.flatMap((voice) => voice.events.map((event) => event.id))));
  assert.deepEqual(ids(document.score.parts[0]!), ids(score.coreDocument!.score.parts[2]!));
  assert.equal((xml.match(/<part id=/g) ?? []).length, 1);
  assert.match(xml, /<per-minute>104</);
  assert.match(xml, /<rehearsal/);
  assert.match(xml, /<creator type="lyricist">Horn in F</);
  assert.equal(bars(xml)[0]!.attributes[0]!.keyFifths, 1);
  assert.equal(score.xml, state().xml, 'the score is not touched');
});

test('long rests are collected up to the next mark, and only when asked', () => {
  const horn = view(state(), 'P3');
  assert.deepEqual(bars(horn.xml).map((bar) => bar.multiMeasureRest).slice(0, 9), [8, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  assert.doesNotMatch(view(state(), 'P3', false).xml, /<multiple-rest>/);
  const flute = view(state(), 'P1');
  assert.deepEqual(bars(flute.xml).flatMap((bar) => (bar.multiMeasureRest ? [[bar.measureNumber, bar.multiMeasureRest]] : [])), [[5, 4]]);
});

test('a note corrected in the score is corrected in the part, a note corrected in the part in the score', () => {
  const score = state();
  const { document } = view(score, 'P2');
  const note = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  // A command made in the view names the part and its own position, and is applied to the score.
  const command = { type: 'transposeChromatic', corePartId: document.score.parts[0]!.id, measureNumber: 1, staffIndex: 1, voiceId: note.voiceId, timestampNum: note.timestampNum, timestampDen: note.timestampDen, semitones: 2 } as ScoreCommand;
  const next = applyDocumentCommands(score, [command]);
  const pitch = (from: { xml: string }) => { const [event] = bars(view({ ...next, xml: from.xml }, 'P2').xml)[0]!.voices[0]!.events; return event!.kind === 'note' && event!.pitch.step; };
  assert.equal(next.coreDocument!.score.parts.length, 4);
  assert.equal(pitch(next), 'G');
  assert.equal(note.kind === 'note' && note.pitch.step, 'F');
});

test('a part has a page and breaks of its own; the score keeps its own, and the file keeps both', () => {
  const layout = { pageSetup: { ...DEFAULT_PAGE_SETUP, staffSize: 8 }, systemBreaks: [5], pageBreaks: [9] };
  const broken = applyDocumentCommands(state(), [{ type: 'setSystemBreak', measureNumber: 3 } as ScoreCommand, { type: 'setPartLayout', partId: 'P2', layout } as ScoreCommand]);
  const reopened = buildDocumentState(broken.xml);
  assert.deepEqual(reopened.coreDocument!.partLayouts, { P2: layout });
  const clarinet = view(reopened, 'P2').xml;
  assert.deepEqual(bars(clarinet).filter((bar) => bar.print?.newSystem).map((bar) => bar.measureNumber), [5]);
  assert.deepEqual(bars(clarinet).filter((bar) => bar.print?.newPage).map((bar) => bar.measureNumber), [9]);
  assert.match(clarinet, /<millimeters>8</);
  assert.doesNotMatch(clarinet, /part-layouts/);
  assert.equal(bars(view(reopened, 'P1').xml).some((bar) => bar.print?.newSystem), false, 'the breaks of the score are not those of a part');
  assert.deepEqual(bars(reopened.xml).filter((bar) => bar.print?.newSystem).map((bar) => bar.measureNumber), [3]);
  const cleared = applyDocumentCommands(reopened, [{ type: 'setPartLayout', partId: 'P2', layout: {} } as ScoreCommand]);
  assert.doesNotMatch(cleared.xml, /part-layouts/);
});

test('a piano part keeps both staves, and collects bars only where both are empty', () => {
  const next = applyDocumentCommands(state(), [{ type: 'arrangeParts', parts: [{ partId: 'P1' }, { instrumentId: 'piano' }] } as ScoreCommand]);
  const id = next.coreDocument!.score.parts[1]!.sourcePartId;
  const piano = view(next, id);
  assert.equal(piano.document.score.parts[0]!.staves.length, 2);
  assert.deepEqual(bars(piano.xml).flatMap((bar) => (bar.multiMeasureRest ? [[bar.measureNumber, bar.multiMeasureRest]] : [])), [[1, 8], [9, 4]]);
  assert.equal(partViewOf(next.coreDocument!, next.xml, 'P9', { collectRests: true }), null);
});
