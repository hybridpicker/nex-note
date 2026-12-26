import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_PAGE_SETUP, isLandscape, pageSetupProblem, pageWidthInUnits, paperOf, type PageSetup } from '../src/layout/page-setup.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { deriveInverseCommands } from '../src/score-core/history/derive-inverse-commands.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const corpus = (name: string) => readFileSync(new URL(`./fixtures/page-corpus/${name}.musicxml`, import.meta.url), 'utf8');
const LETTER: PageSetup = { width: 279.4, height: 215.9, margins: { top: 10, right: 12.5, bottom: 20, left: 25 }, staffSize: 6 };
const set = (xml: string, setup: PageSetup) => applyDocumentCommands(buildDocumentState(xml), [{ type: 'setPageSetup', setup } as ScoreCommand]);

test('the default page is the one MuseScore writes', () => {
  assert.deepEqual(importMusicXmlToCore(corpus('j4.musescore')).pageSetup, DEFAULT_PAGE_SETUP);
  assert.equal(Math.round(pageWidthInUnits(DEFAULT_PAGE_SETUP)), 1200);
  assert.equal(importMusicXmlToCore(corpus('j4')).pageSetup, undefined, 'a file without a page states none');
});

test('a page is written into the file, read back, and an edit of the music leaves it alone', () => {
  for (const name of ['j4', 'j4.musescore']) {
    const { xml } = set(corpus(name), LETTER);
    assert.deepEqual(importMusicXmlToCore(xml).pageSetup, LETTER);
    assert.equal((xml.match(/<page-layout>/g) ?? []).length, 1);
    assert.ok(xml.indexOf('<defaults') < xml.indexOf('<part-list') && xml.indexOf('<scaling>') < xml.indexOf('<page-layout>'), name);
    const defaults = /<defaults>[\s\S]*<\/defaults>/.exec(xml)![0];
    const edited = applyDocumentCommands(buildDocumentState(xml), [{ type: 'setTitle', title: 'Other' } as ScoreCommand]).xml;
    assert.equal(/<defaults>[\s\S]*<\/defaults>/.exec(edited)![0], defaults);
  }
  assert.match(set(corpus('j4.musescore'), LETTER).xml, /<appearance>/, 'the rest of the defaults stays');
});

test('the page before comes back with Undo when the score had one', () => {
  const first = set(corpus('j4'), LETTER);
  const { inverseCommands } = deriveInverseCommands(first.coreDocument, [{ type: 'setPageSetup', setup: DEFAULT_PAGE_SETUP } as ScoreCommand]);
  assert.deepEqual(inverseCommands.map((command) => (command as { setup?: PageSetup }).setup), [LETTER]);
});

test('papers are known by size on either side, and pages without room for music are refused', () => {
  assert.equal(paperOf(LETTER)?.id, 'letter');
  assert.equal(isLandscape(LETTER), true);
  assert.equal(paperOf({ ...DEFAULT_PAGE_SETUP, width: 209.9 })?.id, 'a4');
  assert.equal(paperOf({ ...DEFAULT_PAGE_SETUP, width: 230 }), null);
  assert.equal(pageSetupProblem(LETTER), null);
  assert.match(pageSetupProblem({ ...LETTER, margins: { ...LETTER.margins, left: 240 } })!, /too little room/);
  assert.match(pageSetupProblem({ ...LETTER, margins: { ...LETTER.margins, left: Number.NaN } })!, /in millimetres/);
  assert.throws(() => set(corpus('j4'), { ...LETTER, staffSize: 0 }), /Invalid command/);
});

test('bar numbers over every bar or none are written into every part, and the standard takes them away again', () => {
  const setup: PageSetup = { ...DEFAULT_PAGE_SETUP, barNumbers: 'bar' };
  const every = set(corpus('j4.musescore'), setup).xml;
  assert.equal((every.match(/<measure-numbering>measure<\/measure-numbering>/g) ?? []).length, (every.match(/<part /g) ?? []).length);
  assert.deepEqual(importMusicXmlToCore(every).pageSetup, setup);
  const edited = applyDocumentCommands(buildDocumentState(every), [{ type: 'deleteMeasure', measureNumber: 1 } as ScoreCommand]).xml;
  assert.equal(importMusicXmlToCore(edited).pageSetup?.barNumbers, 'bar', 'the first bar is another one now');
  assert.equal(importMusicXmlToCore(set(edited, { ...DEFAULT_PAGE_SETUP, barNumbers: 'none' }).xml).pageSetup?.barNumbers, 'none');
  assert.deepEqual(importMusicXmlToCore(set(edited, DEFAULT_PAGE_SETUP).xml).pageSetup, DEFAULT_PAGE_SETUP);
  assert.match(pageSetupProblem({ ...setup, barNumbers: 'all' as never })!, /Bar numbers/);
});
