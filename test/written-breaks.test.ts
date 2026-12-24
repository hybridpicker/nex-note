import assert from 'node:assert/strict';
import test from 'node:test';
import { removeBreaks, writtenBreaksOf } from '../src/layout/written-breaks.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

test('all breaks of a score go at once, those of every staff and page breaks as well', () => {
  const xml = scoreXml({ beats: 4, beatType: 4, measures: 6, parts: [{ ...TREBLE }, { ...TREBLE, id: 'P2', name: 'Second' }] })
    .replace(/(<measure number="[24]"[^>]*>)/g, '$1<print new-system="yes"/>')
    .replace(/(<measure number="5"[^>]*>)/g, '$1<print new-page="yes"/>');
  const state = buildDocumentState(xml);
  const breaks = writtenBreaksOf(state.coreDocument);
  assert.deepEqual(breaks, [{ measureNumber: 2, kind: 'system' }, { measureNumber: 4, kind: 'system' }, { measureNumber: 5, kind: 'page' }]);
  const cleared = applyDocumentCommands(state, removeBreaks(breaks));
  assert.deepEqual(writtenBreaksOf(cleared.coreDocument), []);
  assert.doesNotMatch(cleared.xml, /new-(?:system|page)="yes"/);
  assert.deepEqual(writtenBreaksOf(buildDocumentState(cleared.xml).coreDocument), []);
});
