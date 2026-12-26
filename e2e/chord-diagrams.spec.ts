import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/** Chord diagrams and the circles of harmonics (PG34 in docs/first-class-editor-ledger.md). */
const XML = fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/guitar-diagrams.musicxml'), 'utf8');
const DIAGRAMS = 25;
/** Four of the second bar of each group; the artificial one of the last bar has none. */
const HARMONICS = 20;

const drawn = (page: Page) => page.evaluate(() => {
  const canvas = document.querySelector('[data-testid="score-canvas"]')!;
  const boxes = (selector: string) => [...canvas.querySelectorAll(selector)].map((element) => element.getBoundingClientRect());
  const heads = boxes('.vf-stavenote .vf-notehead');
  const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const diagrams = boxes('.nex-chord-diagram');
  const names = boxes('.osmd-chord-symbol');
  // The strings are the first path; dots and numbers stand out on either side.
  const grids = boxes('.nex-chord-diagram > path:first-child');
  return {
    diagrams: diagrams.length,
    offCentre: grids.filter((grid) => !heads.some((head) => Math.abs((head.left + head.right) / 2 - (grid.left + grid.right) / 2) < 2.5 && head.top > grid.bottom)).length,
    onNotes: diagrams.filter((diagram) => heads.some((head) => meets(diagram, head))).length,
    onNames: diagrams.filter((diagram) => names.some((name) => meets(diagram, name) && Math.min(diagram.bottom, name.bottom) - Math.max(diagram.top, name.top) > 3)).length,
    onEachOther: diagrams.filter((one, index) => diagrams.some((other, at) => at > index && meets(one, other))).length,
    circles: [...canvas.querySelectorAll('.vf-nex-harmonic')].length,
  };
});

const CLEAN = { diagrams: DIAGRAMS, offCentre: 0, onNotes: 0, onNames: 0, onEachOther: 0, circles: HARMONICS };

for (const view of ['continuous-vertical', 'page'] as const) {
  test(`PG34: diagrams stand over their notes and harmonics have a circle in tablature, ${view}`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: XML, screenshots: false });
    if (view === 'page') {
      await page.getByLabel('Score view mode').selectOption('page');
      await session.waitForScore();
    }
    await session.settle();
    expect(await drawn(page)).toEqual(CLEAN);
    const { x, y } = await session.noteheadCenter(1);
    await session.click(x, y);
    await session.keys('ArrowUp');
    await session.settle();
    expect(await drawn(page), 'after an edit').toEqual(CLEAN);
  });
}
