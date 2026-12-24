import test from 'node:test';
import assert from 'node:assert/strict';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const direction = (body: string) => `<direction><direction-type>${body}</direction-type></direction>`;
const wedge = (type: string) => direction(`<wedge type="${type}" number="1"/>`);
const half = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>`;
const C7 = '<harmony><root><root-step>C</root-step></root><kind>dominant</kind></harmony>';

/** Bar 1: p, p; bar 2: a hairpin into bar 3 and a second one there; every mark at the start of a bar is read without an onset. */
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${C7}${direction('<dynamics><p/></dynamics>')}${half('C')}${direction('<dynamics><p/></dynamics>')}${half('D')}</measure>
<measure number="2">${wedge('crescendo')}${half('E')}${half('F')}</measure>
<measure number="3">${half('G')}${wedge('stop')}${wedge('diminuendo')}${half('A')}${wedge('stop')}</measure></part></score-partwise>`;

function run(command: (core: ReturnType<typeof importMusicXmlToCore>) => ScoreCommand) {
  const state = buildDocumentState(XML);
  const next = applyDocumentCommands(state, [command(state.coreDocument!)]);
  return importMusicXmlToCore(next.xml).score.parts[0]!.staves[0]!.measures.map((measure) => (
    measure.directions.map((entry) => `${entry.kind} ${entry.value} ${(entry.timestampNum ?? 0) / (entry.timestampDen ?? 1)}`)
  ));
}
const directionOf = (core: ReturnType<typeof importMusicXmlToCore>, bar: number, pick: (kind: string, value?: string) => boolean, index = 0) => (
  core.score.parts[0]!.staves[0]!.measures[bar - 1]!.directions.filter((entry) => pick(entry.kind, entry.value))[index]!
);

test('FB11: removeDirection with an id takes away exactly the named one of two equal marks', () => {
  for (const [index, left] of [[0, 0.5], [1, 0]] as const) {
    const bars = run((core) => ({
      type: 'removeDirection', text: 'p', kind: 'dynamics', measureNumber: 1, staffIndex: 1,
      directionId: directionOf(core, 1, (kind) => kind === 'dynamics', index).id,
    }));
    assert.deepEqual(bars[0]!.filter((entry) => entry.startsWith('dynamics')), [`dynamics p ${left}`]);
  }
});

test('FB11: removing a hairpin takes its end along and leaves the next hairpin whole', () => {
  const first = run((core) => ({ type: 'removeDirection', text: 'crescendo', measureNumber: 2, directionId: directionOf(core, 2, (kind) => kind === 'wedge').id }));
  assert.deepEqual(first.slice(1), [[], ['wedge diminuendo 0.5', 'wedge stop 1']]);
  const second = run((core) => ({ type: 'removeDirection', text: 'diminuendo', measureNumber: 3, directionId: directionOf(core, 3, (_, value) => value === 'diminuendo').id }));
  assert.deepEqual(second.slice(1), [['wedge crescendo 0'], ['wedge stop 0.5']]);
});

test('FB14: a chord symbol typed at the start of a bar replaces the one that was read there', () => {
  const bars = run(() => ({ type: 'setHarmonyAt', value: 'F', measureNumber: 1, staffIndex: 1, timestampNum: 0, timestampDen: 1 }));
  assert.deepEqual(bars[0]!.filter((entry) => entry.startsWith('harmony')), ['harmony F 0']);
});
