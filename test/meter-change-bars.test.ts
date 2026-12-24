import assert from 'node:assert/strict';
import test from 'node:test';

import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const DUO = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'piano'], measureCount: 24 });
const run = (xml: string, ...commands: unknown[]) => applyDocumentCommands(buildDocumentState(xml), commands as ScoreCommand[]).xml;
const bars = (xml: string) => importMusicXmlToCore(xml).score.parts.flatMap((part) => part.staves.map((staff) => staff.measures.length));
const meter = (beats: number, beatType: number, measureNumber: number) => ({ type: 'setTimeSignature', beats, beatType, measureNumber });

test('a change of meter and back keeps the length of the score', () => {
  const fiveEight = run(DUO, meter(5, 8, 9));
  assert.deepEqual(bars(fiveEight), [34, 34, 34], '16 bars of 4/4 are 26 of 5/8');
  assert.deepEqual(bars(run(fiveEight, meter(4, 4, 13))), [26, 26, 26]);
  assert.deepEqual(bars(run(DUO, meter(2, 4, 1), meter(4, 4, 1))), [24, 24, 24]);
});

test('music at the end and the last barline stay', () => {
  const xml = run(DUO, { type: 'setBarline', measureNumber: 24, barline: 'final' }, meter(2, 4, 1));
  const last = run(xml, { type: 'insertNoteAt', measureNumber: 48, staffIndex: 1, voiceId: 1, timestampNum: 1, timestampDen: 4, step: 'C', octave: 5, alter: 0, durationType: 'quarter', isDotted: false }, meter(4, 4, 1));
  assert.deepEqual(bars(last), [24, 24, 24]);
  const document = importMusicXmlToCore(last);
  assert.ok(document.score.parts[0]!.staves[0]!.measures.at(-1)!.voices[0]!.events.some((event) => event.kind === 'note'));
});
