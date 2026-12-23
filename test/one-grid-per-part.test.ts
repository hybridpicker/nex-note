import test from 'node:test';
import assert from 'node:assert/strict';

import { applyDocumentCommands, buildDocumentState, type DocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ValidatedScoreCommand } from '../src/shared/schemas/score-command.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';
import { assertRoundTripKeepsMusic, quarterSummary } from './support/round-trip.ts';

const note = (step: string, duration: number, type: string) => (
  `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`
);
const insert = (state: DocumentState, measureNumber: number, beat: number, step: string, durationType: string) => applyDocumentCommands(state, [{
  type: 'insertNoteAt', measureNumber, staffIndex: 1, voiceId: 1, timestampNum: beat, timestampDen: 4, step, octave: 4, alter: 0, durationType, isDotted: false, asChord: false,
} as unknown as ValidatedScoreCommand]);
const notes = (state: DocumentState) => quarterSummary(state.coreDocument!, { notesOnly: true }).map((line) => line.split('/').slice(2).join('/'));
const bars = (second: string) => scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: {
  '1:1': note('C', 4, 'quarter') + note('D', 4, 'quarter') + note('E', 4, 'quarter') + note('F', 4, 'quarter'),
  '2:1': second,
} }] });

/** C D E F | G a | with a quarter put before the C: every note keeps its length and moves one beat. */
const pushed = ['m1/v1/A04@0.0000:1.0000', 'm1/v1/C05@1.0000:1.0000', 'm1/v1/D05@2.0000:1.0000', 'm1/v1/E05@3.0000:1.0000', 'm2/v1/F05@0.0000:1.0000'];

test('notes pushed into a bar of a file with another <divisions> keep their length and place', () => {
  const state = buildDocumentState(bars(`<attributes><divisions>12</divisions></attributes>${note('G', 24, 'half')}${note('A', 24, 'half')}`)
    // The rest of the third bar inherits the finer grid.
    .replace(/(<measure number="3"[\s\S]*?<duration>)16</, '$148<'));
  const next = insert(state, 1, 0, 'A', 'quarter');
  assert.deepEqual([...pushed, 'm2/v1/G05@1.0000:2.0000'].filter((line) => !notes(next).includes(line)), []);
  assertRoundTripKeepsMusic(next.xml, next.coreDocument!, 'pushed', { restsToo: true });
});

test('a short note entered in one bar does not change what an insert before it does', () => {
  // The 128th needs a finer grid than the file has.
  let state = insert(buildDocumentState(bars(note('G', 16, 'whole'))), 3, 0, 'B', '128th');
  const grids = state.coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.attributes.flatMap((entry) => entry.divisions ?? []));
  assert.equal(grids.length, 1);
  state = insert(state, 1, 0, 'A', 'quarter');
  assert.deepEqual([...pushed, 'm2/v1/G05@1.0000:3.0000'].filter((line) => !notes(state).includes(line)), []);
  assertRoundTripKeepsMusic(state.xml, state.coreDocument!, 'after a 128th', { restsToo: true });
});
