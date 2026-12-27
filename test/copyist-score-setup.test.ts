import assert from 'node:assert/strict';
import test from 'node:test';

import { createDefaultNewScoreDraft, createNewScoreXml, INSTRUMENT_DEFINITIONS } from '../lib/new-score.ts';
import { partTransposition } from '../src/score-core/query/clipboard.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { deriveInverseCommands } from '../src/score-core/history/derive-inverse-commands.ts';
import { partViewOf } from '../src/score-core/part-view.ts';
import { DEFAULT_PAGE_SETUP } from '../src/layout/page-setup.ts';

/* WF43 to WF46 of docs/first-class-editor-ledger.md: what a copyist missed when setting up a score. */
const draft = (more = {}) => ({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'cello'], measureCount: 3, ...more });
const barlines = (xml: string) => importMusicXmlToCore(xml).score.parts.map((part) => part.staves[0]!.measures.map((measure) => (measure.rightBarline === 'final' ? '|]' : '|')).join(' '));

test('WF43: a new score ends with a final barline, which goes with bars added at the end', () => {
  const xml = createNewScoreXml(draft());
  assert.deepEqual(barlines(xml), ['| | |]', '| | |]']);
  assert.deepEqual(barlines(applyDocumentCommands(buildDocumentState(xml), [{ type: 'insertMeasureAfter', measureNumber: 3 }]).xml), ['| | | |]', '| | | |]']);
});

test('WF44: the instruments of a band and an orchestra can be chosen and sound where they should', () => {
  const sounding: Record<string, number> = {
    piccolo: 12, 'english-horn': -7, 'bass-clarinet': -14, contrabassoon: -12, 'sax-soprano': -2, 'sax-tenor': -14, 'sax-baritone': -21,
    flugelhorn: -2, euphonium: 0, glockenspiel: 24, xylophone: 12, vibraphone: 0, timpani: 0, celesta: 12, voice: 0,
  };
  for (const [id, semitones] of Object.entries(sounding)) {
    assert.ok(INSTRUMENT_DEFINITIONS.some((entry) => entry.id === id), id);
    const part = importMusicXmlToCore(createNewScoreXml(draft({ instrumentIds: [id] }))).score.parts[0]!;
    assert.equal(partTransposition(part).chromatic, semitones, id);
  }
});

test('WF45: the copyright line is part of the score, can be changed and undone, and stays in the file', () => {
  const start = buildDocumentState(createNewScoreXml(draft({ copyright: '© 2026 Nobody', composer: 'A. Test' })));
  assert.equal(start.coreDocument!.metadata.copyright, '© 2026 Nobody');
  const changed = applyDocumentCommands(start, [{ type: 'setCopyright', copyright: '© 2027 Nobody' }]);
  assert.match(changed.xml, /<creator type="composer">A\. Test<\/creator><rights>© 2027 Nobody<\/rights>/);
  assert.deepEqual(deriveInverseCommands(start.coreDocument, [{ type: 'setCopyright', copyright: '' }]).inverseCommands, [{ type: 'setCopyright', copyright: '© 2026 Nobody' }]);
  assert.doesNotMatch(applyDocumentCommands(changed, [{ type: 'setCopyright', copyright: '' }]).xml, /rights/);
});

test('WF46: a part is on the paper of the score, with notes of the usual size', () => {
  const page = { ...DEFAULT_PAGE_SETUP, width: 216, height: 279, staffSize: 4.5, systemDistance: 30 };
  const { xml, coreDocument } = applyDocumentCommands(buildDocumentState(createNewScoreXml(draft())), [{ type: 'setPageSetup', setup: page }]);
  const view = partViewOf(coreDocument!, xml, 'P2', { collectRests: false })!.document;
  assert.deepEqual(view.pageSetup, { ...DEFAULT_PAGE_SETUP, width: 216, height: 279 });
});

test('WF47: a pedal line says in the file that it is a line', () => {
  const start = buildDocumentState(createNewScoreXml(draft({ instrumentIds: ['piano'] })));
  const { xml } = applyDocumentCommands(start, [{
    type: 'addPedalSpan', staffIndex: 2, startMeasureNumber: 1, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: 2, stopTimestampNum: 0, stopTimestampDen: 4,
  }]);
  assert.equal((xml.match(/<pedal [^>]*line="yes" sign="no"/g) ?? []).length, 2);
});
