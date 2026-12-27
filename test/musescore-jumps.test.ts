import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';

const words = (text: string, font = '') => `<direction placement="above"><direction-type><words${font}>${text}</words></direction-type></direction>`;
const LELAND = ' font-family="Leland Text"';
const score = (...bars: string[]) => `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => (
  `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'}${bar}<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure>`
)).join('')}</part></score-partwise>`;
const jumps = (xml: string) => importMusicXmlToCore(xml).score.parts[0]!.staves[0]!.measures.map((measure) => measure.directions.map(({ kind, value }) => (value ? `${kind} ${value}` : kind)).join());

test('MuseScore writes segno and coda as text from its music font: they are the signs', () => {
  const xml = score(words('\ue047', LELAND), words('To Coda'), words('D.S. al Coda'), words('\ue048', LELAND));
  assert.deepEqual(jumps(xml), ['segno', 'words To Coda', 'words D.S. al Coda', 'coda']);
  const core = importMusicXmlToCore(xml);
  const out = exportCoreToMusicXml(xml, core);
  assert.match(out, /<segno\s*\/>/);
  assert.match(out, /<coda\s*\/>/);
  assert.doesNotMatch(out, /[\ue000-\uf8ff]/);
  assert.deepEqual(jumps(out), jumps(xml));
});

test('a coda sign inside a text is the word, also over two texts', () => {
  assert.deepEqual(jumps(score(words('To \ue048'), words('D.S. al</words><words>\ue049'))), ['words To Coda', 'words D.S. al Coda']);
});

test('other words and other signs stay', () => {
  assert.deepEqual(jumps(score(words('segno'), words('dolce'))), ['words segno', 'words dolce']);
});

test('J1 as MuseScore exports it has its segno and its coda', () => {
  const found = jumps(readFileSync('test/fixtures/page-corpus/j1.musescore.musicxml', 'utf8')).join('|');
  assert.match(found, /segno/);
  assert.match(found, /\|coda|,coda/);
});
