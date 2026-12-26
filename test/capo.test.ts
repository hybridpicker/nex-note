import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { capoFret } from '../src/score-core/capo';
import { parseInlineEntry } from '../src/score-input/inline-entry';
import { scoreXml, TREBLE } from './support/entry-fixtures';

test('only a capo is a capo: a barre is a grip of the hand', () => {
  assert.deepEqual(['Capo 2', 'Kapodaster III', 'capo. 0', 'Barré II', 'Barre 5', 'Da capo', 'Capo 14'].map(capoFret), [2, 3, 0, null, null, null, null]);
});

test('the capo goes when its text goes, and "Capo 0" takes it off', () => {
  const state = buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [TREBLE] }));
  const part = (result: typeof state) => result.coreDocument!.score.parts[0]!;
  const type = (from: typeof state, text: string, measureNumber = 1) => {
    const entry = parseInlineEntry('staffText', text, { anchor: { measureNumber, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, corePartId: part(from).id } } as never);
    assert.ok(entry.ok);
    return applyDocumentCommands(from, entry.commands);
  };
  const second = type(state, 'Capo 2');
  assert.equal(part(second).capo, 2);
  assert.equal(part(type(second, 'Capo 0', 2)).capo, undefined);
  assert.equal(part(type(second, 'Barré 5', 2)).capo, 2);
  const text = part(second).staves[0]!.measures[0]!.directions.find((direction) => direction.value === 'Capo 2')!;
  const removed = applyDocumentCommands(second, [{ type: 'removeDirection', text: 'Capo 2', kind: 'words', measureNumber: 1, staffIndex: 1, corePartId: part(second).id, directionId: text.id }]);
  assert.equal(part(removed).capo, undefined);
  assert.doesNotMatch(removed.xml, /<capo>/);
});
