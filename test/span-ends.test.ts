import test from 'node:test';
import assert from 'node:assert/strict';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { nextSpanPlace, spanPlaces, type SpanEnd } from '../src/score-core/span-ends.ts';

/* WF7 in docs/first-class-editor-ledger.md: the ends of hairpins and slurs can be moved. */

const wedge = (type: string) => `<direction placement="below"><direction-type><wedge type="${type}" number="1"/></direction-type></direction>`;
const quarter = (step: string, notations = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>quarter</type>${notations && `<notations>${notations}</notations>`}</note>`;
const slur = (type: string) => `<slur type="${type}" number="1"/>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${wedge('crescendo')}${quarter('C', slur('start'))}${quarter('D')}${wedge('stop')}${wedge('diminuendo')}${quarter('E', slur('stop'))}${quarter('F')}${wedge('stop')}</measure>
<measure number="2">${quarter('G')}${quarter('A')}<note><rest/><duration>4</duration><voice>1</voice><type>half</type></note></measure></part></score-partwise>`;

const core = (xml: string) => importMusicXmlToCore(xml);
const at = (place: { measureNumber: number; timestampNum?: number; timestampDen?: number }) => `m${place.measureNumber}@${((place.timestampNum ?? 0) / (place.timestampDen ?? 1)) * 4}`;
const hairpins = (xml: string) => core(xml).score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.directions.filter((entry) => entry.kind === 'wedge').map((entry) => `${entry.value} ${at(entry)}`));
function slurs(xml: string) {
  const document = core(xml);
  const events = new Map(document.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)).map((event) => [event.id, event]));
  return document.slurs.map((entry) => `${at(events.get(entry.startEventId!)!)}-${at(events.get(entry.stopEventId!)!)}`);
}

function step(xml: string, kind: 'wedge' | 'slur', end: SpanEnd, direction: -1 | 1, times = 1, value = 'crescendo') {
  let state = buildDocumentState(xml);
  const spanId = () => (kind === 'slur'
    ? state.coreDocument!.slurs[0]!.id
    : state.coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.directions).find((entry) => entry.value === value)!.id);
  const first = spanId();
  for (let index = 0; index < times; index += 1) {
    const to = nextSpanPlace(spanPlaces(state.coreDocument!, kind, spanId(), end)!, direction);
    if (!to) return { xml: state.xml, blocked: index, sameId: spanId() === first };
    state = applyDocumentCommands(state, [{ type: 'moveSpanEnd', kind, spanId: spanId(), end, measureNumber: to.measureNumber, timestampNum: to.timestampNum, timestampDen: to.timestampDen }]);
  }
  return { xml: state.xml, blocked: null, sameId: spanId() === first };
}

test('the end of a hairpin moves from note to note and over the barline', () => {
  const longer = step(XML, 'wedge', 'stop', 1, 3, 'diminuendo');
  assert.deepEqual(hairpins(longer.xml), ['crescendo m1@0', 'stop m1@2', 'diminuendo m1@2', 'stop m2@4']);
  assert.equal(longer.sameId, true, 'the hairpin stays the selected one');
  const shorter = step(XML, 'wedge', 'stop', -1);
  assert.deepEqual(hairpins(shorter.xml), ['crescendo m1@0', 'stop m1@1', 'diminuendo m1@2', 'stop m1@4']);
});

test('the start of a hairpin moves too, and never past its end', () => {
  const later = step(XML, 'wedge', 'start', 1, 5);
  assert.deepEqual(hairpins(later.xml), ['crescendo m1@1', 'stop m1@2', 'diminuendo m1@2', 'stop m1@4']);
  assert.equal(later.blocked, 1);
});

test('a slur moves from note to note, over the barline, and not to a rest', () => {
  const moved = step(XML, 'slur', 'stop', 1, 9);
  assert.deepEqual(slurs(moved.xml), ['m1@0-m2@1']);
  assert.equal(moved.sameId, true);
  assert.deepEqual(slurs(step(XML, 'slur', 'start', 1).xml), ['m1@1-m1@2']);
});

test('a slur is removed as the mark that was clicked', () => {
  const state = buildDocumentState(XML);
  const next = applyDocumentCommands(state, [{ type: 'removeDirection', kind: 'slur', text: 'slur', directionId: state.coreDocument!.slurs[0]!.id, measureNumber: 1 }]);
  assert.deepEqual(slurs(next.xml), []);
  assert.equal(hairpins(next.xml).length, 4);
});
