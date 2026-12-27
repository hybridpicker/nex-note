import assert from 'node:assert/strict';
import test from 'node:test';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { runSequence } from './support/entry-fuzz.ts';

/*
 * Ledger MU27 (found by the entry fuzzer): the third tone of a chord at the end of a triplet stood behind the
 * sign that ends the triplet, and came back from the file as a triplet of one note.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const note = (step: string, options: { chord?: boolean; tuplet?: string } = {}) => `<note>${options.chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${options.tuplet ? `<notations><tuplet type="${options.tuplet}" number="1"/></notations>` : ''}</note>`;
/** A half-note triplet C D E and a half rest, the bar in 24 parts. `last` are the notes of its last chord. */
const score = (last: string) => scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': `${note('C', { tuplet: 'start' })}${note('D')}${last}<note><rest/><duration>12</duration><voice>1</voice><type>half</type></note>` } }] }).replace(/<divisions>\d+<\/divisions>/, '<divisions>6</divisions>');
const spans = (xml: string) => importMusicXmlToCore(xml).tuplets.map((tuplet) => tuplet.eventIds.length);

test('MU27: tones added to the last note of a triplet stay in it', () => {
  const tone = (step: string) => ({ type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 8, timestampDen: 24, step, octave: 4, alter: 0, durationType: 'quarter', isDotted: false, asChord: true }) as unknown as ScoreCommand;
  const { xml } = applyDocumentCommands(buildDocumentState(score(note('E', { tuplet: 'stop' }))), [tone('G'), tone('B')]);
  assert.deepEqual(spans(xml), [5]);
  assert.equal(xml.match(/<tuplet [^>]*type="start"/g)?.length, 1);
});

for (const [place, chord] of [
  ['first', `${note('E', { tuplet: 'stop' })}${note('G', { chord: true })}${note('B', { chord: true })}`],
  ['second', `${note('E')}${note('G', { chord: true, tuplet: 'stop' })}${note('B', { chord: true })}`],
  ['last', `${note('E')}${note('G', { chord: true })}${note('B', { chord: true, tuplet: 'stop' })}`],
] as const) {
  test(`MU27: a file that ends the triplet at the ${place} tone of the chord has one triplet`, () => {
    assert.deepEqual(spans(score(chord)), [5]);
  });
}

test('entry fuzzer, kept: a third tone at the end of a triplet leaves the file as it is read again', () => {
  assert.equal(runSequence('tuplets and graces', 371073, ['click:919', '0', 'a', 'e', 'Backspace', 'T', 'Cmd+z', 'Shift+g', 'Shift+e']), null);
});
