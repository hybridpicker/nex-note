import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { engravedXml } from '../src/render-bridge/osmd/engraved-xml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { parseInlineEntry, parseTempoText } from '../src/score-input/inline-entry.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

const whole = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>';
const SONG = scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [{ ...TREBLE, content: Object.fromEntries([1, 2, 3, 4].map((bar) => [`${bar}:1`, whole])) }] });

function type(xml: string, text: string, measureNumber: number) {
  const entry = parseInlineEntry('tempo', text, { anchor: { measureNumber, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 1 } } as never);
  assert.ok(entry.ok);
  return applyDocumentCommands(buildDocumentState(xml), entry.commands).xml;
}
const tempos = async (xml: string) => new Midi((await buildFallbackMidiFromMusicXml(xml)).data).header.tempos.map((tempo) => Math.round(tempo.bpm));

test('two note values are read as a modulation, with the words before them', () => {
  assert.deepEqual(parseTempoText('q=e.'), { text: '♩ = ♪.', equals: [{ unit: 'quarter', dots: 0 }, { unit: 'eighth', dots: 1 }] });
  assert.equal(parseTempoText("L'istesso tempo q = h")!.text, "L'istesso tempo ♩ = 𝅗𝅥");
  assert.equal(parseTempoText('q=96')!.equals, undefined);
});

test('the tempo follows from the one before it, also after another modulation', async () => {
  const slow = type(type(SONG, 'q=120', 1), 'q=e.', 2);
  assert.deepEqual(await tempos(slow), [120, 90]);
  const twice = type(slow, 'Doppio q=h', 3);
  assert.deepEqual(await tempos(twice), [120, 90, 180]);
  assert.match(twice, /<beat-unit>quarter<\/beat-unit><beat-unit>eighth<\/beat-unit><beat-unit-dot\/>/);
  assert.match(twice, /<words[^>]*>Doppio<\/words>/);
  assert.deepEqual(await tempos(type(twice, 'q=100', 2)), [120, 100, 180]);
  assert.deepEqual(await tempos(applyDocumentCommands(buildDocumentState(twice), [{ type: 'setTitle', title: 'Edited' }]).xml), [120, 90, 180]);
});

test('the page shows both note values, after the words', () => {
  const page = engravedXml(type(type(SONG, 'q=e.', 2), 'Doppio q=h', 3));
  assert.match(page, />\u2060?♩ = ♪\.\u2060*<\/words>/);
  assert.match(page, />\u2060?Doppio ♩ = 𝅗𝅥\u2060*<\/words>/);
  assert.doesNotMatch(page, /<metronome/);
});
