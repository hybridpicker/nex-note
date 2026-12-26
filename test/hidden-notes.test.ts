import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml } from '../lib/midi-export';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { scoreXml, TREBLE } from './support/entry-fixtures';

const quarter = (step: string, voice = 1, chord = false) => `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>${voice}</voice><type>quarter</type></note>`;
const score = (bar: string) => buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': bar } }] }));
const at = (beat: number, voiceId = 1) => ({ measureNumber: 1, staffIndex: 1, voiceId, timestampNum: beat * 4, timestampDen: 16 });
const hiddenSteps = (xml: string) => [...xml.matchAll(/<note [^>]*print-object="no"[^>]*>(?:(?!<\/note>)[\s\S])*?<(?:step>(\w)|(rest))/g)].map((match) => match[1] ?? match[2]).join(' ');

test('one note of a chord, or a rest, leaves the paper and comes back', () => {
  const state = score(`${quarter('C')}${quarter('E', 1, true)}${quarter('D')}<note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>`);
  const upper = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[1]!;
  const hidden = applyDocumentCommands(state, [
    { type: 'setNoteHidden', hidden: true, ...at(0), coreEntityId: upper.id },
    { type: 'setNoteHidden', hidden: true, ...at(2) },
  ]);
  assert.equal(hiddenSteps(hidden.xml), 'E rest');
  assert.equal(hiddenSteps(applyDocumentCommands(buildDocumentState(hidden.xml), [{ type: 'setNoteHidden', hidden: false, ...at(2) }]).xml), 'E');
});

test('a hidden note still sounds', () => {
  const hidden = applyDocumentCommands(score(quarter('C').repeat(4)), [{ type: 'setNoteHidden', hidden: true, ...at(1) }]);
  assert.equal(new Midi(buildFallbackMidiFromMusicXml(hidden.xml).data).tracks.flatMap((track) => track.notes).length, 4);
});

test('a gap of the file stays a gap until somebody shows it', () => {
  const state = score(`${quarter('C').repeat(4)}<backup><duration>16</duration></backup><forward><duration>8</duration></forward>${quarter('A', 2)}${quarter('A', 2)}`);
  const saved = applyDocumentCommands(state, [{ type: 'changeNoteDuration', ...at(3), durationType: 'eighth', isDotted: false }]).xml;
  assert.match(saved, /print-object="no" print-spacing="no"/);
  const reopened = buildDocumentState(saved);
  const gap = reopened.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices.find((voice) => voice.voiceId === 2)!.events[0]!;
  assert.deepEqual([gap.kind, gap.hidden, gap.gap], ['rest', true, true]);
  assert.doesNotMatch(applyDocumentCommands(reopened, [{ type: 'setNoteHidden', hidden: false, ...at(0, 2) }]).xml, /print-object="no"/);
});
