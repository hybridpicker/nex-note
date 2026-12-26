import assert from 'node:assert/strict';
import test from 'node:test';

import { barsBetween } from '../components/ScoreEditor.tsx';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { PIANO, TREBLE, scoreXml } from './support/entry-fixtures.ts';

test('Shift from one bar to another takes the bars between them on their staves, and no others', () => {
  const document = buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [TREBLE, { ...PIANO, id: 'P2' }] })).coreDocument!;
  const staves = document.score.parts.flatMap((part) => part.staves);
  const id = (staff: number, bar: number) => staves[staff]!.measures[bar - 1]!.id;
  assert.deepEqual(barsBetween(document, id(0, 1), id(0, 3)), [id(0, 1), id(0, 2), id(0, 3)]);
  assert.deepEqual(barsBetween(document, id(1, 3), id(0, 2)), [id(0, 2), id(0, 3), id(1, 2), id(1, 3)]);
  assert.deepEqual(barsBetween(document, id(2, 4), id(2, 4)), [id(2, 4)]);
  assert.deepEqual(barsBetween(document, 'gone', id(0, 1)), []);
});

test('slashes in several bars of 6/8 have the beat of the time signature in each of them', () => {
  const state = buildDocumentState(scoreXml({ beats: 6, beatType: 8, measures: 3, parts: [TREBLE] }));
  const filled = applyDocumentCommands(state, [1, 2, 3].map((measureNumber): ScoreCommand => ({ type: 'fillSlashMeasure', measureNumber, staffIndex: 1, voiceId: 1, stem: 'none' })));
  assert.deepEqual(filled.coreDocument!.score.parts[0]!.staves[0]!.measures.map((measure) => measure.voices[0]!.events.map((event) => event.durationType).join()), Array(3).fill(Array(6).fill('eighth').join()));
});
