import test from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react-test-renderer';

import { buildGhostNoteSpatialIndex } from '../components/ScoreEditor.tsx';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { acceptLongPointerValue } from '../src/score-input/long-values.ts';
import { inspectResolvedEditTarget } from '../src/score-input/note-entry-validator.ts';
import { clickFirstEvent, documentIssues, mountEditor, selectableNotes, voiceSummary } from './support/entry-harness.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

/*
 * A whole note after sixteenths that were deleted, on the iPad (FB24 in
 * docs/first-class-editor-ledger.md): a tap on the first rest put the cursor on another beat, and the
 * keys rejected a value longer than the rest of the bar with "insertMidiChord: overflow-rejected".
 */

const D5 = { midi: 74, step: 'D', octave: 5, alter: 0 };
const F5 = { midi: 77, step: 'F', octave: 5, alter: 0 };

const event = (kind: string, duration: number, type: string) => (
  `<note>${kind === 'r' ? '<rest/>' : `<pitch><step>${kind}</step><octave>5</octave></pitch>`}<duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`
);
const bar = (content: string, measures = 2) => scoreXml({ beats: 4, beatType: 4, measures, parts: [{ ...TREBLE, content: { '1:1': content } }] });
const SIX_RESTS = `${event('r', 1, '16th').repeat(6)}${event('r', 2, 'eighth')}${event('r', 8, 'half')}`;

/** Joins what is drawn with the score as the page does, the events of bar 1 standing from left to right. */
function drawnOnsets(xml: string, shown = (_index: number) => true) {
  const core = importMusicXmlToCore(xml);
  const part = core.score.parts[0]!;
  const measure = part.staves[0]!.measures[0]!;
  const events = measure.voices[0]!.events;
  const rendered = events.map((entry, index) => ({
    id: entry.id,
    coreEntityId: entry.id,
    note: {
      coreEntityId: entry.id, coreVoiceId: measure.voices[0]!.id, coreMeasureId: measure.id, corePartId: part.id,
      measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: entry.timestampNum, timestampDen: entry.timestampDen,
      step: entry.kind === 'note' ? entry.pitch.step : 'C', octave: 5, alter: 0, isRest: entry.kind === 'rest', graphicalNote: null,
    },
    svgCenter: { x: 100 + index * 24, y: 80 },
    domCenter: { x: 100 + index * 24, y: 80 },
    domRect: { x: 94 + index * 24, y: 74, width: 12, height: 12 },
    svgElement: null,
    tintElement: null,
  })).filter((_, index) => shown(index)) as Parameters<typeof buildGhostNoteSpatialIndex>[0];
  const overlays = [{ measureId: measure.id, measureNumber: 1, systemIndex: 0, pageIndex: 0, domRect: { x: 80, y: 40, width: 400, height: 80 }, widthWeight: 1 }] as Parameters<typeof buildGhostNoteSpatialIndex>[2];
  buildGhostNoteSpatialIndex(rendered, core, overlays);
  return rendered.map((entry) => (entry.note.timestampNum / entry.note.timestampDen) * 4);
}

test('every rest of a bar of rests stands for its own beat', () => {
  assert.deepEqual(drawnOnsets(bar(SIX_RESTS)), [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]);
});

test('several rests after the last note, and before the first, stand for their own beats', () => {
  assert.deepEqual(drawnOnsets(bar(`${event('C', 4, 'quarter')}${event('r', 4, 'quarter')}${event('r', 8, 'half')}`)), [0, 1, 2]);
  assert.deepEqual(drawnOnsets(bar(`${event('r', 2, 'eighth')}${event('r', 2, 'eighth')}${event('r', 4, 'quarter')}${event('C', 8, 'half')}`)), [0, 0.5, 1, 2]);
});

function touch(xml: string, script: string, pitches = [D5]) {
  const harness = mountEditor(xml);
  clickFirstEvent(harness, {});
  harness.press(script);
  const before = harness.batches.length;
  act(() => { harness.current.insertMidiChord(pitches, { anchorOnEntered: true }); });
  harness.rerender();
  const cursor = harness.current.selectedNote;
  const result = {
    voice: voiceSummary(harness.xml, {}),
    batches: harness.batches.length - before,
    error: harness.current.editorError,
    issues: documentIssues(harness.xml),
    cursor: cursor && `m${cursor.measureNumber}@${(cursor.timestampNum / cursor.timestampDen) * 4}`,
  };
  harness.unmount();
  return result;
}

test('a whole note on the first of several short rests fills the bar', () => {
  const result = touch(bar(SIX_RESTS), 'N 7');
  assert.deepEqual(result.voice, ['m1@0 D5 whole', 'm2@0 r whole']);
  assert.equal(result.error, null);
  assert.equal(result.cursor, 'm2@0');
});

test('a key with a value longer than the rest of the bar goes on in the next bar, as a letter does', () => {
  const xml = bar(`${event('C', 8, 'half')}${event('r', 8, 'half')}`);
  const key = touch(xml, 'N ArrowRight 7');
  assert.deepEqual(key.voice, ['m1@0 C5 half', 'm1@2 D5 half~', 'm2@0 D5 half', 'm2@2 r half']);
  assert.equal(key.batches, 1);
  assert.equal(key.error, null);
  assert.deepEqual(key.issues, []);
  assert.equal(key.cursor, 'm2@2');

  const letter = mountEditor(xml);
  clickFirstEvent(letter, {});
  letter.press('N ArrowRight 7 d');
  assert.deepEqual(voiceSummary(letter.xml, {}), key.voice);
  letter.unmount();
});

test('a chord goes over the barline with every tone tied', () => {
  const result = touch(bar(`${event('C', 8, 'half')}${event('r', 8, 'half')}`), 'N ArrowRight 7', [D5, F5]);
  assert.deepEqual(result.voice, [
    'm1@0 C5 half', 'm1@2 D5 half~', 'm1@2 F5(chord) half~', 'm2@0 D5 half', 'm2@0 F5(chord) half', 'm2@2 r half',
  ]);
  assert.deepEqual(result.issues, []);
});

test('from beat 2.25 a whole note is written with several tied notes', () => {
  const result = touch(bar(SIX_RESTS), 'N ArrowRight ArrowRight ArrowRight ArrowRight ArrowRight 7');
  assert.equal(result.error, null);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.voice, [
    'm1@0 r quarter', 'm1@1 r 16th', 'm1@1.25 D5 eighth.~', 'm1@2 D5 half~',
    'm2@0 D5 quarter~', 'm2@1 D5 16th', 'm2@1.25 r eighth.', 'm2@2 r half',
  ]);
});

test('a longer value overwrites the notes that follow the cursor, as a letter does', () => {
  const quarters = ['C', 'D', 'E', 'F'].map((step) => event(step, 4, 'quarter')).join('');
  const result = touch(bar(quarters), 'N 7');
  assert.deepEqual(result.voice, ['m1@0 D5 whole', 'm2@0 r whole']);
  assert.equal(result.batches, 1);
});

test('in the last bar a longer value goes on in a new bar, in one step; one too long for both is refused with a sentence', () => {
  const last = bar(`${event('C', 8, 'half')}${event('r', 8, 'half')}`, 1);
  const result = touch(last, 'N ArrowRight 7');
  assert.deepEqual(result.voice, ['m1@0 C5 half', 'm1@2 D5 half~', 'm2@0 D5 half', 'm2@2 r half']);
  assert.equal(result.batches, 1);
  const refused = touch(last, 'N ArrowRight 8');
  assert.equal(refused.batches, 0);
  assert.equal(refused.error, 'This note value is longer than the rest of the bar.');
});

test('a click with a longer value writes over the notes that follow, exactly as a letter does', () => {
  const quarters = ['C', 'D', 'E', 'F'].map((step) => event(step, 4, 'quarter')).join('');
  const click = mountEditor(bar(quarters));
  clickFirstEvent(click, {});
  click.press('N 6');
  const second = selectableNotes(click.xml).find((note) => note.measureNumber === 1 && note.timestampNum * 4 === note.timestampDen)!;
  const target = {
    source: 'pointer' as const, mode: 'replace' as const, measureId: second.coreMeasureId ?? null, corePartId: second.corePartId ?? null,
    measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: second.timestampNum, timestampDen: second.timestampDen, ratio: 0.25, domX: 0,
    step: 'F' as const, octave: 5, alter: 0, diagnostics: [] as string[],
  };
  const core = importMusicXmlToCore(click.xml);
  const inspected = inspectResolvedEditTarget({ coreDocument: core, target, durationType: 'half', isDotted: false });
  assert.match(String(inspected.rejectionReason), /^blocking-event:/);
  const accepted = acceptLongPointerValue(core, target, inspected.rejectionReason, 'half', false);
  assert.ok(accepted, 'the preview accepts the place');
  act(() => { click.current.placeNoteAt(accepted); });
  click.rerender();
  const letter = mountEditor(bar(quarters));
  clickFirstEvent(letter, {});
  letter.press('N ArrowRight 6 f');
  assert.deepEqual(voiceSummary(click.xml, {}), voiceSummary(letter.xml, {}));
  assert.deepEqual(documentIssues(click.xml), []);
  click.unmount();
  letter.unmount();
});

test('K11: a click with another value on a triplet note writes it in the triplet, as a letter does', () => {
  const quarters = ['C', 'D', 'E', 'F'].map((step) => event(step, 4, 'quarter')).join('');
  const typed = (keys: string) => {
    const editor = mountEditor(bar(quarters));
    clickFirstEvent(editor, {});
    editor.press(keys);
    return editor;
  };
  // A triplet of eighths on beat 1; the pointer is on its second unit with an armed quarter.
  const click = typed('N 5 Cmd+3 c 5');
  const core = importMusicXmlToCore(click.xml);
  const second = core.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[1]!;
  const target = {
    source: 'pointer' as const, mode: 'replace' as const, measureId: core.score.parts[0]!.staves[0]!.measures[0]!.id, corePartId: core.score.parts[0]!.id,
    measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: second.timestampNum, timestampDen: second.timestampDen, ratio: 0.1, domX: 0,
    step: 'F' as const, octave: 5, alter: 0, diagnostics: [] as string[],
  };
  const inspected = inspectResolvedEditTarget({ coreDocument: core, target, durationType: 'quarter', isDotted: false });
  const accepted = inspected.target ?? acceptLongPointerValue(core, target, inspected.rejectionReason, 'quarter', false);
  assert.ok(accepted, `the preview accepts the place (${inspected.rejectionReason})`);
  act(() => { click.current.placeNoteAt(accepted); });
  click.rerender();
  const letter = typed('N 5 Cmd+3 c 5 f');
  assert.deepEqual(voiceSummary(click.xml, {}), voiceSummary(letter.xml, {}));
  assert.match(voiceSummary(click.xml, {}).join(), /m1@0\.333 F5 quarter/);
  assert.deepEqual(documentIssues(click.xml), []);
  click.unmount();
  letter.unmount();
});

test('a click that joins a chord takes the length of the chord, also at the end of a bar', () => {
  const xml = bar(['C', 'D', 'E', 'C'].map((step) => event(step, 4, 'quarter')).join(''));
  const core = importMusicXmlToCore(xml);
  const measure = core.score.parts[0]!.staves[0]!.measures[0]!;
  const last = measure.voices[0]!.events[3]!;
  const target = {
    mode: 'chord' as const, existingEventKind: 'note' as const, existingEventStartsAtTarget: true, corePartId: core.score.parts[0]!.id, measureId: measure.id,
    measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: last.timestampNum, timestampDen: last.timestampDen, ratio: 0.75, domX: 0,
    step: 'E' as const, octave: 5, alter: 0, diagnostics: [] as string[],
  };
  const inspected = inspectResolvedEditTarget({ coreDocument: core, target, durationType: 'half', isDotted: false });
  assert.equal(inspected.target?.mode, 'chord');
  assert.equal(inspected.rejectionReason, null);
});
