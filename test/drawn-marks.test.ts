import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { isSameMark, scoreMarkOf, type DrawnMark } from '../src/render-bridge/osmd/drawn-marks.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { commandsWithoutSign, signAt } from '../src/score-core/signs.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });
const TWO = scoreXml({ beats: 4, beatType: 4, measures: 6, parts: [{ ...TREBLE }, { ...TREBLE, id: 'P2', name: 'Second' }] });
const run = (xml: string, ...commands: unknown[]) => applyDocumentCommands(buildDocumentState(xml), commands as ScoreCommand[]);

test('WF146: the same mark at the same place of two parts is two marks', () => {
  const { coreDocument } = buildDocumentState(run(TWO, ...['P1', 'P2'].map((part) => ({
    type: 'addDynamic', dynamic: 'mf', placement: 'below', corePartId: `part:${part}`, measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4,
  }))).xml);
  const [first, second] = ['P1', 'P2'].map((partId) => scoreMarkOf(coreDocument, { kind: 'dynamics', partId, staffIndex: 1, measureNumber: 2, onset: 0, text: 'mf', elements: [] } as DrawnMark));
  assert.ok(first && second);
  assert.ok(isSameMark(first, { ...first }));
  assert.ok(!isSameMark(first, second));
});

test('WF151: a sign at the end of a bar is that of the next one, and one that is only repeated says so', () => {
  const xml = run(TWO, { type: 'setClef', sign: 'F', line: 4, measureNumber: 3, staffIndex: 1 }, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 4 }).xml;
  const { coreDocument } = buildDocumentState(xml);
  const [part] = coreDocument!.score.parts;
  assert.deepEqual(signAt(part!, 1, { kind: 'clef', measureNumber: 2, atEnd: true }), { kind: 'clef', measureNumber: 3, text: 'F4' });
  assert.equal(signAt(part!, 1, { kind: 'clef', measureNumber: 5, atEnd: false })?.repeated, true);
  assert.equal(typeof commandsWithoutSign(coreDocument!, part!.id, 1, 'clef', 5), 'string');
  assert.equal(typeof commandsWithoutSign(coreDocument!, part!.id, 1, 'time', 1), 'string');
  const without = applyDocumentCommands(buildDocumentState(xml), commandsWithoutSign(coreDocument!, part!.id, 1, 'time', 4) as ScoreCommand[]);
  assert.doesNotMatch(without.xml, /<beats>3/);
});
