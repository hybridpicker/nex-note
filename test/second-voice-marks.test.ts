import assert from 'node:assert/strict';
import test from 'node:test';

import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { summarizeScore } from './support/score-summary.ts';

/* A mark belongs to its place in the music. Writing or deleting a second voice moves no music, and no mark. */
const PIANO = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['piano'], measureCount: 6 });
const run = (xml: string, commands: unknown[]) => applyDocumentCommands(buildDocumentState(xml), commands as ScoreCommand[]).xml;
const note = (measureNumber: number, voiceId: number, timestampNum: number, step: string, durationType = 'quarter') => (
  { type: 'insertNoteAt', measureNumber, staffIndex: 2, voiceId, timestampNum, timestampDen: 4, step, octave: 3, alter: 0, durationType, isDotted: false });
const marks = (xml: string) => summarizeScore(xml).filter((line) => /pedal|wedge|dynamics/.test(line));
const base = run(PIANO, [
  ...[1, 2, 3].flatMap((bar) => [0, 1, 2, 3].map((beat) => note(bar, 5, beat, 'GABC'[beat]!))),
  { type: 'addPedalSpan', startMeasureNumber: 1, stopMeasureNumber: 1, staffIndex: 2, startTimestampNum: 0, startTimestampDen: 4, stopTimestampNum: 4, stopTimestampDen: 4 },
  { type: 'addPedalSpan', startMeasureNumber: 3, stopMeasureNumber: 3, staffIndex: 2, startTimestampNum: 0, startTimestampDen: 4, stopTimestampNum: 4, stopTimestampDen: 4 },
]);

test('typing a second voice leaves pedal lines where they are', () => {
  assert.equal(marks(base).length, 4);
  let xml = base;
  for (const [bar, beat] of [[1, 0], [1, 2], [2, 0], [2, 2], [3, 0]] as const) xml = run(xml, [note(bar, 6, beat, 'C', 'half')]);
  assert.equal(summarizeScore(xml).filter((line) => / v2 @/.test(line) && !/rest/.test(line)).length, 5);
  assert.deepEqual(marks(xml), marks(base));
});

test('marks still move with the first voice when a note is put in before them', () => {
  const xml = run(base, [note(2, 5, 0, 'D', 'whole')]);
  assert.deepEqual(marks(xml).filter((line) => /start/.test(line)), ['s2 m1 @0 pedal start', 's2 m4 @0 pedal start']);
});
