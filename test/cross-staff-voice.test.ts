import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { validateScoreDocument } from '../src/score-core/validation/validate-score-document';
import { summarizeScore } from './support/score-summary';

const note = (pitch: string, duration: number, type: string, staff: number, voice = 1, beam = '') => `<note><pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>${type}</type><staff>${staff}</staff>${beam ? `<beam number="1">${beam}</beam>` : ''}</note>`;
const piano = (content: string, implicit = false) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"${implicit ? ' implicit="yes"' : ''}><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>${content}</measure></part></score-partwise>`;
const RUN = [note('C3', 1, 'eighth', 2, 1, 'begin'), note('G3', 1, 'eighth', 2, 1, 'continue'), note('E4', 1, 'eighth', 1, 1, 'continue'), note('C5', 1, 'eighth', 1, 1, 'end'), note('E5', 4, 'half', 1)].join('');
const sounds = (xml: string) => summarizeScore(xml).filter((line) => / @/.test(line) && !/rest/.test(line)).map((line) => line.split(' ').slice(0, 5).join(' '));

test('a run through both hands keeps its times', () => {
  const state = buildDocumentState(piano(RUN));
  assert.deepEqual(sounds(state.xml).sort(), ['s1 m1 v1 @1 E4', 's1 m1 v1 @1.5 C5', 's1 m1 v1 @2 E5', 's2 m1 v1 @0 C3', 's2 m1 v1 @0.5 G3']);
  assert.deepEqual(validateScoreDocument(state.coreDocument!).filter((issue) => issue.level === 'error'), []);
  const edited = applyDocumentCommands(state, [{ type: 'setTitle', title: 'Run' }] as never);
  assert.deepEqual(sounds(edited.xml), sounds(state.xml));
});

test('a second voice that begins inside the bar after a short backup begins there', () => {
  const upper = ['C5', 'D5', 'E5', 'F5'].map((pitch) => note(pitch, 2, 'quarter', 1)).join('');
  const state = buildDocumentState(piano(`${upper}<backup><duration>4</duration></backup>${note('G4', 4, 'half', 1, 2)}`));
  assert.ok(sounds(state.xml).includes('m1 v2 @2 G4 half'));
});

test('a missing backup still leaves a voice at the start of the bar', () => {
  const upper = ['C5', 'D5', 'E5', 'F5'].map((pitch) => note(pitch, 2, 'quarter', 1)).join('');
  const state = buildDocumentState(piano(`${upper}${note('G4', 8, 'whole', 1, 2)}`));
  assert.ok(sounds(state.xml).includes('m1 v2 @0 G4 whole'));
});

test('a pickup has the same rule, and stays as long as its music', () => {
  const state = buildDocumentState(piano(`${note('C5', 2, 'quarter', 1)}${note('D5', 2, 'quarter', 1)}<backup><duration>2</duration></backup>${note('G4', 2, 'quarter', 1, 2)}`, true));
  assert.ok(sounds(state.xml).includes('m1 v2 @1 G4 quarter'));
  const ends = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices.map((voice) => voice.events.reduce((end, event) => Math.max(end, event.timestampNum + event.durationDivisions), 0));
  assert.deepEqual(ends, [4, 4]);
});
