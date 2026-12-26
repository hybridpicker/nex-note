import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';

const note = (step: string, { attributes = '', type = 'quarter', duration = 4, after = '', notations = '', alter = '' } = {}) => `<note${attributes}><pitch><step>${step}</step>${alter && `<alter>${alter}</alter>`}<octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${after}${notations && `<notations>${notations}</notations>`}</note>`;
const score = (first: string) => buildDocumentState(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${first}${note('D')}${note('E')}${note('F')}</measure></part></score-partwise>`);
type State = ReturnType<typeof score>;
const notes = (state: State) => state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
const pitch = (state: State, index: number, step: string, octave = 5) => {
  const event = notes(state)[index]!;
  return applyDocumentCommands(state, [{ type: 'changeNotePitch', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: event.timestampNum, timestampDen: event.timestampDen, step, octave, alter: 0 }]);
};
const eighths = (fan: string) => `${note('C', { type: 'eighth', duration: 2, after: `<beam number="1"${fan}>begin</beam>` })}${note('C', { type: 'eighth', duration: 2, after: '<beam number="1">end</beam>' })}`;

for (const [name, first, kept] of [
  ['the loudness of a note', note('C', { attributes: ' dynamics="120" end-dynamics="80" attack="-4"' }), /<note [^>]*dynamics="120"[^>]*end-dynamics="80"[^>]*attack="-4"/],
  ['a colour with an alpha', note('C', { attributes: ' color="#FF2E7D32"' }), /color="#2E7D32"/],
  ['a quarter tone', note('C', { alter: '-1.5', after: '<accidental>three-quarters-flat</accidental>' }), /<alter>-1\.5<[\s\S]*three-quarters-flat/],
  ['an angled fermata below', note('C', { notations: '<fermata type="inverted" placement="below">angled</fermata>' }), /<fermata(?=[^>]*type="inverted")(?=[^>]*placement="below")[^>]*>angled/],
  ['a marcato that points down', note('C', { notations: '<articulations><strong-accent type="down"/></articulations>' }), /<strong-accent type="down"/],
  ['a tie into nothing', note('C', { notations: '<tied type="let-ring"/>' }), /<tied type="let-ring"/],
  ['a feathered beam', eighths(' fan="accel"'), /fan="accel">begin/],
] as const) {
  test(`${name} survives an edit beside it`, () => {
    const state = score(first);
    const edited = pitch(state, notes(state).length - 1, 'G');
    assert.match(edited.xml, /<step>G</);
    assert.match(edited.xml, kept);
    assert.match(buildDocumentState(edited.xml).xml, kept);
  });
}

test('a dashed slur stays dashed', () => {
  const state = score(note('C', { notations: '<slur type="start" number="1" line-type="dashed"/>' }).concat(''));
  const closed = buildDocumentState(state.xml.replace(/(<step>D<[\s\S]*?<\/type>)/, '$1<notations><slur type="stop" number="1"/></notations>'));
  assert.match(pitch(closed, 3, 'G').xml, /<slur(?=[^>]*type="start")[^>]*line-type="dashed"/);
});

test('a quarter tone goes with its sign when the note gets another pitch', () => {
  const state = score(note('C', { alter: '0.5', after: '<accidental>quarter-sharp</accidental>' }));
  const edited = pitch(state, 0, 'A', 4);
  assert.doesNotMatch(edited.xml, /<alter>|quarter-sharp/);
});

test('notes are coloured and made black again', () => {
  const state = score(note('C', { after: '<notehead color="#FF0000">x</notehead>' }));
  assert.equal(notes(state)[0]!.color, '#FF0000');
  const ids = notes(state).slice(0, 2).map((event) => event.id);
  const blue = applyDocumentCommands(state, [{ type: 'setNoteColor', eventIds: ids, color: '#1565c0' }]);
  assert.deepEqual(notes(buildDocumentState(blue.xml)).map((event) => event.color), ['#1565C0', '#1565C0', undefined, undefined]);
  const black = applyDocumentCommands(blue, [{ type: 'setNoteColor', eventIds: ids, color: null }]);
  assert.doesNotMatch(black.xml, /color=/);
  assert.match(black.xml, /<notehead>x</);
});
