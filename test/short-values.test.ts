import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { validateScoreDocument } from '../src/score-core/validation/validate-score-document';
import { scoreXml, TREBLE } from './support/entry-fixtures';

const insert = (at: number, step: string, durationType: string, isDotted = false) => ({
  type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: at, timestampDen: 128, step, octave: 5, alter: 0, durationType, isDotted,
});
const values = (state: ReturnType<typeof buildDocumentState>) => {
  const measure = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!;
  return measure.voices[0]!.events.map((event) => `${event.kind === 'note' ? event.pitch.step : 'r'} ${event.durationType}${event.isDotted ? '.' : ''}`);
};
const errors = (state: ReturnType<typeof buildDocumentState>) => validateScoreDocument(state.coreDocument!).filter((issue) => issue.level === 'error');

test('128th notes are written, fill their bar with rests, and come back from the file', () => {
  const state = applyDocumentCommands(buildDocumentState(scoreXml({ beats: 2, beatType: 4, measures: 2, parts: [TREBLE] })), [
    insert(0, 'C', '128th'), insert(1, 'D', '128th'), insert(2, 'E', '64th', true), insert(5, 'F', '128th'),
  ] as never);
  assert.deepEqual(values(state).slice(0, 5), ['C 128th', 'D 128th', 'E 64th.', 'F 128th', 'r eighth.']);
  assert.deepEqual(errors(state), []);
  assert.match(state.xml, /<type>128th<\/type>/);
  assert.deepEqual(values(buildDocumentState(state.xml)), values(state));
});

test('an edit beside them leaves the 128ths of an opened file as they are', () => {
  const short = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>128th</type></note>`;
  const xml = scoreXml({ beats: 1, beatType: 4, measures: 1, divisions: 32, parts: [{ ...TREBLE, content: { '1:1': `${'CDEFGABC'.split('').map(short).join('')}<note><rest/><duration>24</duration><voice>1</voice><type>eighth</type><dot/></note>` } }] });
  const state = applyDocumentCommands(buildDocumentState(xml), [insert(8, 'G', '16th')] as never);
  assert.deepEqual(values(state), [...'CDEFGABC'].map((step) => `${step} 128th`).concat('G 16th', 'r eighth'));
  assert.deepEqual(errors(state), []);
});
