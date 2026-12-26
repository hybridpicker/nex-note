import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { tupletsOfNotes } from '../src/score-core/query/tuplets-of-notes.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const note = (step: string, tuplet = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${tuplet && `<notations>${tuplet}</notations>`}</note>`;
const triplet = (attributes = '') => note('C', `<tuplet number="1" type="start"${attributes}/>`) + note('D') + note('E', '<tuplet number="1" type="stop"/>');
const score = (content: string) => scoreXml({ beats: 2, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': content } }] }).replace(/<divisions>\d+</, '<divisions>6<');
const starts = (xml: string) => (xml.match(/<tuplet\b[^>]*type="start"[^>]*>/g) ?? []);

test('bracket, number and side of a tuplet stay in the file when something else is edited', () => {
  const state = buildDocumentState(score(triplet(' bracket="no" placement="below"') + triplet(' show-number="both" bracket="yes"')));
  const [first, second] = starts(applyDocumentCommands(state, [{ type: 'setTitle', title: 'x' }, { type: 'setKey', fifths: 1 }]).xml);
  assert.match(first!, /bracket="no"/);
  assert.match(first!, /placement="below"/);
  assert.match(second!, /bracket="yes"/);
  assert.match(second!, /show-number="both"/);
});

test('the style is set for the tuplets of the chosen notes, and the bracket can go back to automatic', () => {
  const state = buildDocumentState(score(triplet() + triplet()));
  const events = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
  assert.equal(tupletsOfNotes(state.coreDocument!, events.map((event) => event.id)).length, 2);
  const styled = applyDocumentCommands(state, [{ type: 'setTupletStyle', eventIds: [events[1]!.id], bracket: false, showNumber: 'both' }]);
  assert.match(starts(styled.xml)[0]!, /bracket="no".*show-number="both"/);
  assert.doesNotMatch(starts(styled.xml)[1]!, /bracket=/);
  const automatic = applyDocumentCommands(styled, [{ type: 'setTupletStyle', eventIds: [events[1]!.id], bracket: null }]);
  assert.doesNotMatch(starts(automatic.xml)[0]!, /bracket=/);
  assert.match(starts(automatic.xml)[0]!, /show-number="both"/);
});
