import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { EntrySession } from './support/entry-session';

/** The top of every bar on the page, as rows: a new row begins where a system begins. */
async function firstBarsOfSystems(session: EntrySession) {
  return session.page.evaluate(() => {
    const bars = new Map<number, DOMRect>();
    document.querySelectorAll('[data-measure-number][data-measure-staff="1"]').forEach((element) => {
      const number = Number(element.getAttribute('data-measure-number'));
      if (!bars.has(number)) bars.set(number, element.getBoundingClientRect());
    });
    const ordered = [...bars.entries()].sort((left, right) => left[0] - right[0]);
    return ordered.filter(([, box], index) => index === 0 || box.x < ordered[index - 1]![1].x).map(([number]) => number);
  });
}

// Ledger PG18: a break the user sets was stored and exported, but never drawn.
test('system and page breaks of the user are drawn, and an endless line has none', async ({ page }, testInfo) => {
  const plain = buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 6, parts: [{ ...TREBLE }] }));
  const broken = applyDocumentCommands(plain, [{ type: 'setSystemBreak', measureNumber: 3 }, { type: 'setPageBreak', measureNumber: 5 }]);
  const session = await EntrySession.boot(page, testInfo, { xml: broken.xml, screenshots: false });
  const view = page.getByLabel('Score view mode');

  await view.selectOption('continuous-vertical');
  await session.waitForScore();
  await expect.poll(() => firstBarsOfSystems(session)).toEqual([1, 3, 5]);

  await view.selectOption('page');
  await session.waitForScore();
  await expect.poll(() => firstBarsOfSystems(session)).toEqual([1, 3, 5]);

  await view.selectOption('continuous-horizontal');
  await session.waitForScore();
  await expect.poll(() => firstBarsOfSystems(session)).toEqual([1]);
});

test('a coda begins a system only where the file says so', async ({ page }, testInfo) => {
  const xml = readFileSync('test/fixtures/page-corpus/pg9-crowded.musicxml', 'utf8');
  const session = await EntrySession.boot(page, testInfo, { xml, screenshots: false });
  await page.getByLabel('Score view mode').selectOption('page');
  await session.waitForScore();
  await expect.poll(() => firstBarsOfSystems(session)).toEqual([1, 4]);
});
