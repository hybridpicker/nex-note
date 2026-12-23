import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { syntheticScore } from '../scripts/benchmark-note-entry';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { buildOsmdLayoutBridge } from '../src/render-bridge/osmd/layout-plan-bridge';
import { projectOsmdLayoutXml } from '../src/render-bridge/osmd/layout-render-xml';
import { barsWithSystemBreak } from '../src/render-bridge/osmd/engraving-rules';
import { projectLayoutToDocument } from '../src/layout/project-layout-to-document';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml';

function controls(xml: string) {
  const parsed = new DOMParser().parseFromString(xml, 'text/xml');
  return Array.from(parsed.getElementsByTagName('measure')).map(measure => {
    const print = measure.getElementsByTagName('print')[0];
    return [print?.getAttribute('new-system') || '', print?.getAttribute('new-page') || '', print?.getElementsByTagName('staff-distance')[0]?.textContent];
  });
}

test('direct layout projection matches the staff spacing of the plan and adds no break of its own', () => {
  const state = buildDocumentState(syntheticScore(32, 4));
  const core = state.coreDocument!;
  const before = JSON.stringify(core);
  const projected = projectOsmdLayoutXml(state.xml, core, buildOsmdLayoutBridge(core));
  const previous = exportCoreToMusicXml(state.xml, projectLayoutToDocument(core));
  assert.deepEqual(controls(projected).map((entry) => entry[2]), controls(previous).map((entry) => entry[2]));
  assert.deepEqual(controls(projected).map((entry) => entry.slice(0, 2)), controls(state.xml).map((entry) => entry.slice(0, 2)));
  assert.equal(JSON.stringify(core), before);
  const notes = (xml: string) => Array.from(new DOMParser().parseFromString(xml, 'text/xml').getElementsByTagName('note')).map(note => new XMLSerializer().serializeToString(note));
  assert.deepEqual(notes(projected), notes(state.xml));
  assert.equal(notes(projected).length, 1024);
});

test('layout-only projection preserves imported print fields and unrelated notation', () => {
  const state = buildDocumentState(syntheticScore(2));
  const source = state.xml.replace('<measure number="1">', '<measure number="1"><print><system-layout><system-margins><left-margin>27</left-margin></system-margins></system-layout></print>')
    .replace('</note>', '<notations><other-notation type="single">Synthetic editorial marker</other-notation></notations></note>');
  const projected = projectOsmdLayoutXml(source, state.coreDocument!, buildOsmdLayoutBridge(state.coreDocument!));
  assert.match(projected, /<left-margin>27<\/left-margin>/);
  assert.match(projected, /Synthetic editorial marker/);
  assert.equal((projected.match(/<note>/g) ?? []).length, 16);
});

test('PG18: only the breaks of the user reach the engraver', () => {
  const state = buildDocumentState(syntheticScore(12));
  const broken = applyDocumentCommands(state, [{ type: 'setSystemBreak', measureNumber: 3 }, { type: 'setPageBreak', measureNumber: 6 }]);
  const core = broken.coreDocument!;
  const breaks = controls(projectOsmdLayoutXml(broken.xml, core, buildOsmdLayoutBridge(core)))
    .flatMap(([system, page], index) => (system || page ? [`${index + 1}:${system ? 'system' : ''}${page ? 'page' : ''}`] : []));
  assert.deepEqual(breaks, ['3:system', '6:page']);
});

test('PG18: the bars with a system break are counted in every part', () => {
  const xml = '<part-list/><part id="P1"><measure number="1"><print new-page="yes"/></measure><measure number="2"><print  new-system="yes"/></measure></part>'
    + '<part id="P2"><measure number="1"/><measure number="2"/><measure number="3"><print new-page="no" new-system="yes"></print></measure></part>';
  assert.deepEqual([...barsWithSystemBreak(xml)], [1, 2]);
});
