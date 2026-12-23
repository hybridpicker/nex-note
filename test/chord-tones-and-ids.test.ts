import test from 'node:test';
import assert from 'node:assert/strict';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ValidatedScoreCommand } from '../src/shared/schemas/score-command.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const triplet = (step: string, place: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${place ? `<notations><tuplet type="${place}"/></notations>` : ''}</note>`;
const source = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: {
  '1:1': `${triplet('E', 'start')}${triplet('F', '')}${triplet('G', 'stop')}<note><rest/><duration>36</duration><voice>1</voice><type>half</type><dot/></note>`,
} }] }).replace('<divisions>4<', '<divisions>12<');
const command = (value: object) => value as unknown as ValidatedScoreCommand;
const place = { measureNumber: 1, staffIndex: 1, voiceId: 1 };

test('a chord tone added to a tuplet note gets its length and joins the tuplet, whatever value is asked for', () => {
  const state = buildDocumentState(source);
  const root = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[1]!;
  const next = applyDocumentCommands(state, [command({
    type: 'insertNoteAt', ...place, timestampNum: root.timestampNum, timestampDen: root.timestampDen, step: 'A', octave: 4, alter: 0, durationType: 'whole', isDotted: true, asChord: true,
  })]);
  const tones = next.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events.filter((event) => event.timestampNum === root.timestampNum);
  assert.deepEqual(tones.map((event) => [event.durationDivisions, event.durationType, Boolean(event.isDotted)]), [[4, 'eighth', false], [4, 'eighth', false]]);
  assert.ok(tones.every((event) => next.coreDocument!.tuplets[0]!.eventIds.includes(event.id)));
  assert.equal(buildDocumentState(next.xml).xml, next.xml);
});

test('a meter that would put a tuplet across a barline is rejected, and nothing changes', () => {
  const shifted = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: {
    '1:1': `<note><rest/><duration>30</duration><voice>1</voice><type>half</type></note>${triplet('E', 'start')}${triplet('F', '')}${triplet('G', 'stop')}<note><rest/><duration>6</duration><voice>1</voice><type>eighth</type></note>`,
  } }] }).replace('<divisions>4<', '<divisions>12<');
  const state = buildDocumentState(shifted);
  const next = applyDocumentCommands(state, [command({ type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 })]);
  assert.ok(next.diagnostics.some((entry) => entry.code === 'tuplet_command_rejected'));
  assert.equal(next.xml, state.xml);
});

test('a note entered where an earlier one was entered and moved on has its own id', () => {
  let state = buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [TREBLE] }));
  for (const step of ['C', 'D', 'E', 'F']) {
    state = applyDocumentCommands(state, [command({
      type: 'insertNoteAt', ...place, timestampNum: 0, timestampDen: 4, step, octave: 5, alter: 0, durationType: 'half', isDotted: false,
    })]);
  }
  const ids = state.coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => event.id)));
  assert.equal(new Set(ids).size, ids.length);
});
