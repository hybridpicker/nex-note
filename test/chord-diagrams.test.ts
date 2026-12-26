import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { surveyMusic } from '../scripts/music-survives.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { chordDiagramShapes, readChordDiagram } from '../src/render-bridge/osmd/chord-diagrams.ts';
import { harmonicHeight } from '../src/render-bridge/osmd/note-mark-patches.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });
const xml = readFileSync(new URL('../e2e/fixtures/guitar-diagrams.musicxml', import.meta.url), 'utf8');
const all = (source: string, tag: string) => source.replace(/>\s+</g, '><').match(new RegExp(`<${tag}[ >].*?</${tag}>`, 'g')) ?? [];

type Node = Parameters<typeof readChordDiagram>[0];
/** The engraver's view of an XML element. */
const view = (element: Element): Node => {
  const children = (name?: string) => (Array.from(element.childNodes) as Element[]).filter((child) => child.nodeType === 1 && (!name || child.tagName === name)).map(view);
  return {
    value: element.textContent ?? '',
    elements: children,
    element: (name) => children(name)[0],
    attribute: (name) => (element.hasAttribute(name) ? { value: element.getAttribute(name)! } : undefined),
  };
};
const read = (frame: string) => readChordDiagram(view(new DOMParser().parseFromString(`<harmony>${frame}</harmony>`, 'application/xml').documentElement as unknown as Element));
const note = (string: number, fret: number, more = '') => `<frame-note><string>${string}</string><fret>${fret}</fret>${more}</frame-note>`;

test('a diagram has its open, muted and stopped strings, from the lowest string on', () => {
  assert.deepEqual(read(`<frame><frame-strings>6</frame-strings><frame-frets>4</frame-frets>${note(5, 3)}${note(4, 2)}${note(3, 0)}${note(2, 1)}${note(1, 0)}</frame>`), {
    strings: 6, frets: 4, first: 1, barres: [], open: [3, 5], muted: [0],
    dots: [{ string: 1, row: 2 }, { string: 2, row: 1 }, { string: 4, row: 0 }],
  });
  assert.equal(read('<kind>major</kind>'), null);
});

test('a diagram higher up the neck has the number of its first fret and no nut; a barre joins its strings', () => {
  const barre = read(`<frame><frame-strings>6</frame-strings><frame-frets>4</frame-frets><first-fret>7</first-fret>${note(6, 7, '<barre type="start"/>')}${note(5, 9)}${note(1, 7, '<barre type="stop"/>')}</frame>`)!;
  assert.deepEqual(barre.barres, [{ row: 0, from: 0, to: 5 }]);
  const nut = (shapes: ReturnType<typeof chordDiagramShapes>) => shapes.some(([, attributes]) => attributes['stroke-width'] === 3);
  assert.deepEqual(chordDiagramShapes(barre, 'black').filter(([tag]) => tag === 'text').map(([, , text]) => text), ['7']);
  assert.equal(nut(chordDiagramShapes(barre, 'black')), false);
  assert.equal(nut(chordDiagramShapes({ ...barre, first: 1 }, 'black')), true);
});

test('dots below the last row make the diagram longer; a file with nonsense draws none of it', () => {
  assert.equal(read(`<frame><frame-strings>6</frame-strings><frame-frets>3</frame-frets>${note(1, 5)}</frame>`)!.frets, 5);
  assert.deepEqual(read(`<frame><frame-strings>6</frame-strings><frame-frets>4</frame-frets>${note(9, 1)}${note(1, 99)}</frame>`)!.dots, []);
  assert.equal(read('<frame><frame-strings>0</frame-strings></frame>'), null);
});

test('the circle of a harmonic stands above the staff, and higher above a number on its first line', () => {
  assert.equal(harmonicHeight(100, 130), 91.9);
  assert.equal(harmonicHeight(100, 100), 85.2);
});

test('opening, saving and changing one note keep diagrams and harmonics as the file has them', () => {
  const saved = exportCoreToMusicXml(xml, importMusicXmlToCore(xml) as never);
  assert.equal(all(xml, 'frame').length, 25);
  assert.deepEqual(all(saved, 'frame'), all(xml, 'frame'));
  // An artificial harmonic in tablature came out as a natural one.
  assert.equal(all(xml, 'harmonic').filter((entry) => entry.includes('artificial')).length, 1);
  assert.deepEqual(all(saved, 'harmonic'), all(xml, 'harmonic'));
  assert.deepEqual(surveyMusic(xml), { lost: [], added: [], strangers: [] });
});

test('a chord that is transposed loses its diagram, which shows the old one', () => {
  const { xml: higher } = applyDocumentCommands(buildDocumentState(xml), [{ type: 'transposeDocumentChromatic', semitones: 2 }]);
  assert.match(all(higher, 'harmony')[0]!, /<root-step>A</);
  assert.deepEqual(all(higher, 'frame'), []);
});
