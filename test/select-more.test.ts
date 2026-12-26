import assert from 'node:assert/strict';
import test from 'node:test';

import { buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { buildSemanticSelectionEntries } from '../src/score-core/query/note-editor';
import { selectMore, type SelectMoreCriteria } from '../src/score-core/query/select-more';
import { scoreXml, TREBLE } from './support/entry-fixtures';

const note = (step: string, octave: number, options: { voice?: number; chord?: boolean; type?: string; duration?: number; alter?: number } = {}) => (
  `<note>${options.chord ? '<chord/>' : ''}<pitch><step>${step}</step>${options.alter ? `<alter>${options.alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>${options.duration ?? 4}</duration><voice>${options.voice ?? 1}</voice><type>${options.type ?? 'quarter'}</type></note>`
);
const DOCUMENT = buildDocumentState(scoreXml({
  beats: 4, beatType: 4, measures: 2,
  parts: [{
    ...TREBLE,
    content: {
      '1:1': `${note('C', 5)}${note('E', 5, { chord: true })}${note('C', 4)}${note('C', 5, { type: 'half', duration: 8 })}`,
      '2:1': `${note('C', 5, { alter: 1 })}<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note>${note('G', 5, { type: 'half', duration: 8 })}`,
    },
  }],
})).coreDocument!;
const NONE: SelectMoreCriteria = { pitch: false, noteName: false, value: false, beat: false, voice: false, staff: false, tones: 'all' };
const ENTRIES = buildSemanticSelectionEntries(DOCUMENT);
const FIRST = ENTRIES.find((entry) => entry.step === 'C' && entry.octave === 5 && !entry.isRest)!;
const names = (criteria: Partial<SelectMoreCriteria>, reference = FIRST, within?: ReadonlySet<string>) => (
  selectMore(DOCUMENT, reference, { ...NONE, ...criteria }, within)
    .map((entry) => (entry.isRest ? 'rest' : `${entry.step}${entry.alter ? '#' : ''}${entry.octave}`)).join(' ')
);

test('notes are chosen by pitch, by name, by value and by beat', () => {
  assert.equal(names({ pitch: true }), 'C5 C5');
  assert.equal(names({ noteName: true }), 'C5 C4 C5 C#5');
  assert.equal(names({ noteName: true, value: true }), 'C5 C4 C#5');
  assert.equal(names({ beat: true }), 'C5 E5 C#5');
});

test('only the highest or lowest note of each chord is taken, also within a selection', () => {
  assert.equal(names({ tones: 'top' }), 'E5 C4 C5 C#5 G5');
  assert.equal(names({ tones: 'bottom' }), 'C5 C4 C5 C#5 G5');
  const firstBar = new Set(ENTRIES.filter((entry) => entry.measureNumber === 1).map((entry) => entry.coreEntityId));
  assert.equal(names({ tones: 'top' }, FIRST, firstBar), 'E5 C4 C5');
});

test('a selected rest finds rests, never notes', () => {
  const rest = ENTRIES.find((entry) => entry.isRest)!;
  assert.equal(names({ value: true, pitch: true, tones: 'top' }, rest), 'rest');
});
