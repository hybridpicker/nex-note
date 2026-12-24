import assert from 'node:assert/strict';
import test from 'node:test';

import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { extractPartMusicXml } from '../lib/part-extraction.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

/* Tempo and rehearsal marks count for everyone and stand once: another program shows what every part holds. */
const TRIO = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'piano', 'cello'], measureCount: 8 });
const run = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands(buildDocumentState(xml), commands).xml;
const count = (xml: string, pattern: RegExp) => (xml.match(pattern) ?? []).length;
const partOf = (xml: string, id: string) => new RegExp(`<part id="${id}">[\\s\\S]*?</part>`).exec(xml)![0];

test('a new score has one tempo', () => {
  assert.equal(count(TRIO, /<sound tempo=/g), 1);
});

test('a typed tempo takes the place of the silent one, in every part of an older file', () => {
  const older = TRIO.replace(/(<part id="P[23]">[\s\S]*?<\/attributes>)/g, '$1<direction placement="above"><sound tempo="120"/><staff>1</staff></direction>');
  assert.equal(count(older, /<sound tempo=/g), 3);
  for (const command of [{ type: 'addTempoText', text: 'Allegretto', bpm: 104, measureNumber: 1 }, { type: 'setTempo', bpm: 104 }] as ScoreCommand[]) {
    const xml = run(older, command);
    assert.deepEqual(xml.match(/<sound tempo="[\d.]+"/g), ['<sound tempo="104"'], command.type);
    assert.equal(count(xml, /<metronome/g), 1, command.type);
  }
});

test('rehearsal marks stand over the top staff, and a part taken out has them with the tempo', () => {
  const xml = run(TRIO, { type: 'setTempo', bpm: 90 }, { type: 'addRehearsalMark', text: 'A', measureNumber: 5 } as ScoreCommand);
  assert.equal(count(xml, /<rehearsal/g), 1);
  assert.equal(count(partOf(xml, 'P1'), /<rehearsal/g), 1);
  const every = run(xml, { type: 'addRehearsalMarksEvery', interval: 4, style: 'letters' } as ScoreCommand);
  assert.equal(count(every, /<rehearsal/g), 2);
  for (const id of ['P1', 'P2', 'P3']) {
    const part = extractPartMusicXml(every, id);
    assert.deepEqual([count(part, /<rehearsal/g), count(part, /<metronome/g), count(part, /<part id=/g)], [2, 1, 1], id);
  }
});
