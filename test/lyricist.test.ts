import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { deriveInverseCommands } from '../src/score-core/history/derive-inverse-commands.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const creators = (xml: string) => [...xml.matchAll(/<creator type="(\w+)">([^<]*)</g)].map((match) => `${match[1]}=${match[2]}`).sort();

test('the author of the words and the arranger are set, changed, taken away and stay in the file', () => {
  const start = buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: {} }] }));
  const named = applyDocumentCommands(start, [{ type: 'setLyricist', lyricist: 'B. Poet' }, { type: 'setArranger', arranger: 'A. Ranger' }]);
  assert.deepEqual(creators(named.xml).filter((entry) => !entry.startsWith('composer')), ['arranger=A. Ranger', 'lyricist=B. Poet']);
  const again = buildDocumentState(named.xml);
  assert.deepEqual([again.coreDocument!.metadata.lyricist, again.coreDocument!.metadata.arranger], ['B. Poet', 'A. Ranger']);
  assert.deepEqual(deriveInverseCommands(again.coreDocument, [{ type: 'setLyricist', lyricist: '' }]).inverseCommands, [{ type: 'setLyricist', lyricist: 'B. Poet' }]);
  assert.doesNotMatch(applyDocumentCommands(again, [{ type: 'setLyricist', lyricist: '' }]).xml, /lyricist/);
});

test('an unrelated edit keeps the poet a file names', () => {
  const xml = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: {} }] }).replace('<part-list>', '<identification><creator type="poet">C. Verse</creator></identification><part-list>');
  assert.match(applyDocumentCommands(buildDocumentState(xml), [{ type: 'setSubtitle', subtitle: 'x' }]).xml, /<creator type="poet">C\. Verse</);
});
