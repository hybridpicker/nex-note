import assert from 'node:assert/strict';
import test from 'node:test';

import { XMLSerializer } from '@xmldom/xmldom';

import { syntheticScore } from '../scripts/benchmark-note-entry';
import { exportCoreToMusicXml, withFreshMusicXmlExport } from '../src/musicxml-adapter/export/export-core-to-musicxml';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { executeHybridCommands } from '../src/score-core/commands/hybrid-command-executor';
import type { ScoreDocumentModel } from '../src/score-core/model/types';
import { normalizeScoreCommands } from '../src/shared/schemas/score-command';

/*
 * An edit writes only the bars it changed into the file (SP2 in docs/first-class-editor-ledger.md).
 * Longer random sequences with undo: test/entry-fuzz.test.ts and test/perf-normalize-in-place.test.ts.
 */

interface State { xml: string; coreDocument: ScoreDocumentModel }

/** What `work` returns, and how many characters of MusicXML were written for it. */
function written<T>(work: () => T): { result: T; characters: number } {
  const prototype = XMLSerializer.prototype as { serializeToString: (...args: unknown[]) => string };
  const original = prototype.serializeToString;
  let characters = 0;
  prototype.serializeToString = function count(...args) {
    const text = original.apply(this, args);
    characters += text.length;
    return text;
  };
  try {
    return { result: work(), characters };
  } finally {
    prototype.serializeToString = original;
  }
}

function open(source: string): State {
  const coreDocument = importMusicXmlToCore(source)!;
  return { coreDocument, xml: exportCoreToMusicXml(source, coreDocument) };
}

function notesOf({ coreDocument }: State) {
  return coreDocument.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events
    .filter((event) => event.kind === 'note' && !event.isChord)
    .map((event) => ({
      coreEntityId: event.id, corePartId: part.id, measureNumber: measure.measureNumber, staffIndex: staff.staffIndex, voiceId: voice.voiceId,
      timestampNum: event.timestampNum, timestampDen: event.timestampDen, isRest: false as const,
      ...(event.kind === 'note' ? { step: event.pitch.step, octave: event.pitch.octave, alter: event.pitch.alter } : {}),
    }))))));
}

function edit({ xml, coreDocument }: State, command: Record<string, unknown>) {
  const run = () => executeHybridCommands(xml, coreDocument, normalizeScoreCommands([command]));
  const fresh = withFreshMusicXmlExport(run);
  const { result, characters } = written(run);
  assert.deepEqual(result.fallbackCommands, []);
  assert.equal(result.xml, fresh.xml, `${String(command.type)}: the same file as an export of everything`);
  return { state: { xml: result.xml, coreDocument: result.coreDocument! }, characters };
}

test('an edit of one note writes its bar and no other', () => {
  const before = open(syntheticScore(32, 2));
  const note = notesOf(before)[70]!;
  const after = edit(before, { type: 'transposeChromatic', ...note, semitones: 1 });
  assert.notEqual(after.state.xml, before.xml);
  assert.ok(after.characters > 0 && after.characters * 20 < before.xml.length, `${after.characters} of ${before.xml.length} characters written`);
});

test('a document that is exported again after an undo writes only the bar that differs', () => {
  const before = open(syntheticScore(32, 2));
  const { state } = edit(before, { type: 'deleteNote', ...notesOf(before)[70]! });
  const undone = written(() => exportCoreToMusicXml(state.xml, before.coreDocument));
  assert.equal(undone.result, before.xml);
  assert.ok(undone.characters * 20 < before.xml.length, `${undone.characters} characters written`);
});

test('a document changed in place after its export is written with the change', () => {
  const { xml, coreDocument } = open(syntheticScore(8, 1));
  const event = coreDocument.score.parts[0]!.staves[0]!.measures[3]!.voices[0]!.events.find((entry) => entry.kind === 'note')!;
  assert.ok(event.kind === 'note');
  event.pitch.octave += 1;
  const again = exportCoreToMusicXml(xml, coreDocument);
  assert.notEqual(again, xml);
  assert.equal(again, withFreshMusicXmlExport(() => exportCoreToMusicXml(xml, coreDocument)));
});

test('a tie, a meter and a new bar reach every bar they touch', () => {
  let state = open(syntheticScore(16, 2));
  const at = (index: number) => notesOf(state)[index]!;
  const bars = notesOf(state).filter((note) => note.corePartId === at(0).corePartId);
  const last = bars.filter((note) => note.measureNumber === 5).at(-1)!;
  const first = bars.find((note) => note.measureNumber === 6)!;
  // The same pitch on both sides of the barline, so that the tie holds.
  ({ state } = edit(state, { type: 'changeNotePitch', ...first, step: last.step, octave: last.octave, alter: last.alter }));
  ({ state } = edit(state, { type: 'toggleTie', ...last }));
  ({ state } = edit(state, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 9 }));
  ({ state } = edit(state, { type: 'insertMeasureAfter', measureNumber: 3 }));
  ({ state } = edit(state, { type: 'transposeChromatic', ...at(40), semitones: 2 }));
  ({ state } = edit(state, { type: 'setTitle', title: 'Another title' }));
  edit(state, { type: 'deleteNote', ...at(10) });
});
