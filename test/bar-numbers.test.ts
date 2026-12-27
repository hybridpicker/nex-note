import assert from 'node:assert/strict';
import test from 'node:test';

import { buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { barFromShown, renameBars, shownBar, withBarNumbersOfFile, withOrderlyBarNumbers } from '../src/score-core/bar-numbers.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { mountEditor } from './support/entry-harness.ts';

/* MU29 and WF42 of docs/first-class-editor-ledger.md: bars that are not counted. */
const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const TIME = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>';
/** "A" is a bar of one quarter that does not count, "AAA" one of three; "CDEC" is a full bar. */
const score = (bars: Array<[number: string, notes: string]>) => (
  `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">${
    bars.map(([number, notes], index) => `<measure number="${number}"${notes.length < 4 ? ' implicit="yes"' : ''}>${index ? '' : TIME}${[...notes].map(quarter).join('')}</measure>`).join('')
  }</part></score-partwise>`
);
const music = (xml: string) => importMusicXmlToCore(xml).score.parts[0]!.staves[0]!.measures
  .map((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => (event.kind === 'note' ? event.pitch.step : '-'))).join('')).join(' ');

test('MU29: a file whose bars are named "X1" or "2a" keeps every bar, and an edit goes into its own bar', () => {
  for (const numbers of [['1', '2', 'X1', '3', '4'], ['1', '2', '2a', '3', '4'], ['1', '1', '1', '1', '1'], ['0', '1', 'X1', '2', '3']]) {
    const xml = score(numbers.map((number, index) => [number, index === 2 ? 'A' : ['CDEC', 'DDEF', '', 'EEFG', 'FFGA'][index]!]));
    const state = buildDocumentState(xml);
    assert.equal(music(state.xml), 'CDEC DDEF A EEFG FFGA', numbers.join(' '));
    const editor = mountEditor(xml);
    editor.press('Cmd+End b');
    assert.equal(music(editor.xml), 'CDEC DDEF A EEFG FFGB', numbers.join(' '));
  }
});

test('MU29: a file that counts its bars is left as it is', () => {
  for (const numbers of [['1', '2', '3'], ['0', '1', '2'], ['17', '18', '21']]) {
    const xml = score(numbers.map((number, index) => [number, index || number !== '0' ? 'CDEC' : 'A']));
    assert.equal(withOrderlyBarNumbers(xml), xml);
  }
});

const shownOf = (xml: string) => {
  const document = buildDocumentState(xml).coreDocument!;
  return document.score.parts[0]!.staves[0]!.measures.map((measure) => shownBar(document, measure.measureNumber)).join(' ');
};

test('WF42: a pickup is not counted, a divided bar counts once, a short bar alone does not count', () => {
  assert.equal(shownOf(score([['1', 'A'], ['2', 'CDEC'], ['3', 'CDEC']])), '0 1 2');
  assert.equal(shownOf(score([['0', 'A'], ['1', 'CDEC'], ['2', 'CDEC']])), '0 1 2');
  assert.equal(shownOf(score([['1', 'CDEC'], ['2', 'AAA'], ['3', 'A'], ['4', 'CDEC']])), '1 2 2 3');
  assert.equal(shownOf(score([['1', 'A'], ['2', 'AA'], ['3', 'AA'], ['4', 'A'], ['5', 'AAA'], ['6', 'CDEC']])), '0 1 1 2 2 3');
  assert.equal(shownOf(score([['1', 'CDEC'], ['2', 'A'], ['3', 'CDEC']])), '1 1 2');
  assert.equal(shownOf(score([['1', 'CDEC'], ['2', 'CDEC']])), '1 2');
});

test('WF42: a file for others has the pickup as bar 0 and comes back the same', () => {
  const state = buildDocumentState(score([['1', 'A'], ['2', 'CDEC'], ['3', 'DDEF']]));
  const file = withBarNumbersOfFile(state.xml);
  assert.deepEqual([...file.matchAll(/<measure[^>]*number="(\d+)"/g)].map(([, number]) => number), ['0', '1', '2']);
  const again = buildDocumentState(file);
  assert.equal(music(again.xml), 'A CDEC DDEF');
  assert.equal(withBarNumbersOfFile(again.xml), file);
});

test('WF42: the assistant and the user mean the same bar', () => {
  const document = buildDocumentState(score([['1', 'A'], ['2', 'CDEC'], ['3', 'DDEF'], ['4', 'DDEF']])).coreDocument!;
  const there = (text: string) => renameBars(text, (bar) => barFromShown(document, bar));
  const back = (text: string) => renameBars(text, (bar) => shownBar(document, bar));
  for (const [said, meant] of [
    ['Setze in Takt 2 einen Akzent auf Schlag 3', 'Setze in Takt 3 einen Akzent auf Schlag 3'],
    ['transpose bars 1-2 up 3 semitones', 'transpose bars 2-3 up 3 semitones'],
    ['Takte 1, 2 und 3 löschen', 'Takte 2, 3 und 4 löschen'],
    ['de la mesure 1 à 2', 'de la mesure 2 à 3'], ['compases 1 y 2', 'compases 2 y 3'], ['删除第2小节', '删除第3小节'],
    ['add 4 bars in 3/4', 'add 4 bars in 3/4'], ['8 bars of blues', '8 bars of blues'],
  ]) {
    assert.equal(there(said!), meant);
    assert.equal(back(meant!), said);
  }
});
