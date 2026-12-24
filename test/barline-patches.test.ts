import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveMusicXmlMetadataDrawOptions } from '../lib/musicxml-metadata-display.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { barlineRects, connectorRects, partsWithJoinedBarlines } from '../src/render-bridge/osmd/barline-patches.ts';
import { fillsLastSystem } from '../src/render-bridge/osmd/engraver-patches.ts';

const part = (id: string) => ({ name: 'score-part', attribute: (name: string) => (name === 'id' ? { value: id } : null), element: () => null });
const group = (type: string, number = '1', barline?: string) => ({
  name: 'part-group',
  attribute: (name: string) => (name === 'type' ? { value: type } : name === 'number' ? { value: number } : null),
  element: (name: string) => (name === 'group-barline' && barline ? { ...part(''), value: barline } : null),
});

test('barlines go on inside a group unless the file says no', () => {
  const joined = (...entries: Parameters<typeof partsWithJoinedBarlines>[0]) => [...partsWithJoinedBarlines(entries)];
  assert.deepEqual(joined(group('start', '1', 'yes'), part('A'), part('B'), part('C'), group('stop'), part('D')), ['A', 'B']);
  assert.deepEqual(joined(group('start'), part('A'), part('B'), group('stop')), ['A'], 'as MuseScore reads a file without the element');
  assert.deepEqual(joined(group('start', '1', 'no'), part('A'), part('B'), group('stop')), [], 'a choir');
  assert.deepEqual(joined(group('start', '1', 'no'), part('A'), group('start', '2', 'yes'), part('B'), part('C'), group('stop', '2'), part('D'), group('stop')), ['B']);
  assert.deepEqual(joined(part('A'), part('B')), []);
});

test('the pattern of a dashed or dotted barline fills the staff from line to line', () => {
  for (const style of ['dashed', 'dotted'] as const) {
    const rects = barlineRects(style, 100, 40, 81);
    assert.ok(rects.length > 4, style);
    assert.equal(rects[0]!.y, 40);
    assert.ok(Math.abs(rects.at(-1)!.y + rects.at(-1)!.height - 81) < 1e-6, style);
    const between = connectorRects(style, 100, { top: 40, bottom: 81 }, { top: 120, bottom: 161 });
    assert.ok(between.every((rect) => rect.y >= 81 && rect.y + rect.height <= 120 + 1e-6), `${style} is not drawn twice over a staff`);
  }
  assert.deepEqual(barlineRects('short', 100, 40, 80), [{ x: 100, y: 50, width: 1, height: 20 }]);
  assert.equal(barlineRects('heavy-light', 100, 40, 80).length, 2);
});

test('the last system goes to the margin when it is more than 30 % full', () => {
  assert.equal(fillsLastSystem(10, 40, 2), true);
  assert.equal(fillsLastSystem(10, 10, 9), false);
});

test('the author of the words is shown when the file names one', () => {
  const score = (creators: string) => `<score-partwise version="4.0"><identification>${creators}</identification><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1"><measure number="1"><note><rest/><duration>1</duration></note></measure></part></score-partwise>`;
  const drawn = (xml: string) => resolveMusicXmlMetadataDrawOptions(xml, importMusicXmlToCore(xml)).drawLyricist;
  assert.equal(drawn(score('<creator type="lyricist">B. Poet</creator>')), true);
  assert.equal(drawn(score('<creator type="lyricist">Lyricist</creator>')), false, 'a placeholder');
  assert.equal(drawn(score('<creator type="composer">A. Composer</creator>')), false);
});
