import { expect, test, type Page } from '@playwright/test';

import { syntheticScore } from '../scripts/benchmark-note-entry';
import { EntrySession } from './support/entry-session';

/* Gate 4 of docs/first-class-editor-prompt.md at 4,096 notes: nothing that is typed gets lost, and an edit is seen before the maps are built. */

const LARGE = syntheticScore(128, 4);

/** Sends the keys at their time, whether or not the app is through with the one before. */
async function typeAtRate(page: Page, letters: string[], perSecond: number) {
  const cdp = await page.context().newCDPSession(page);
  const start = Date.now();
  const sent: Array<Promise<unknown>> = [];
  for (const [index, letter] of letters.entries()) {
    await new Promise((resolve) => { setTimeout(resolve, Math.max(0, start + index * 1000 / perSecond - Date.now())); });
    const key = { key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0) };
    sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text: letter, ...key }), cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key }));
  }
  const took = Date.now() - start;
  await Promise.all(sent);
  return took;
}

for (const view of ['continuous-vertical', 'page'] as const) {
  test(`SP1: ten keys a second for five seconds at 4,096 notes give the typed music, ${view}`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const canvas = page.getByTestId('score-canvas');
    const session = await EntrySession.boot(page, testInfo, { xml: LARGE, screenshots: false, settleTimeout: 30_000 });
    if (view === 'page') {
      await page.getByLabel('Score view mode').selectOption('page');
      await session.waitForScore();
    }
    const before = (await session.voice()).slice();
    const others = (await session.core()).score.parts.slice(1);
    await session.clickNotehead(0);
    await page.keyboard.press('n');
    await page.keyboard.press('4');
    await session.settle();
    // Up and down in steps, so that every octave is the nearest one.
    const run = [...'cdefgabcdefgfedcbagfedc'].map((letter, index) => [letter, index < 7 ? 4 : index < 16 ? 5 : 4] as const);
    const typed = Array.from({ length: 50 }, (_, index) => run[index % 22]!);

    const took = await typeAtRate(page, typed.map(([letter]) => letter), 10);
    // An overloaded machine sends them later; the music has to be right all the same.
    testInfo.annotations.push({ type: 'keys', description: `${typed.length} in ${took} ms` });
    console.log(`${typed.length} keys in ${took} ms, ${view}`);
    await expect(page.getByTestId('pending-note')).toHaveCount(0, { timeout: 60_000 });
    await expect(canvas).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 });
    await session.settle();

    const after = await session.voice();
    expect(after.slice(0, 50)).toEqual(typed.map(([letter, octave], index) => `m${Math.floor(index / 8) + 1}@${(index % 8) / 2} ${letter.toUpperCase()}${octave} eighth`));
    expect(after.slice(50)).toEqual(before.slice(50));
    expect((await session.core()).score.parts.slice(1)).toEqual(others);
    expect(await canvas.locator('.vf-notehead').count()).toBe(4096);
  });
}

test('SP1: an edit is on the page, in the colour of the selection, before the maps are ready, and a key in between counts', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const session = await EntrySession.boot(page, testInfo, { xml: LARGE, screenshots: false, settleTimeout: 30_000 });
  await session.clickNotehead(3);
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLElement>('[data-testid="score-canvas"]')!;
    const store = window as typeof window & { __first?: Array<{ shown: string; maps: string; coloured: number }> };
    const coloured = () => [...canvas.querySelectorAll<SVGElement>('svg .vf-notehead, svg .vf-notehead path')].filter((element) => element.style.fill).length;
    store.__first = [];
    new MutationObserver(() => {
      store.__first!.push({ shown: canvas.dataset.shownRevision ?? '', maps: canvas.dataset.renderedRevision ?? '', coloured: coloured() });
      // One more key while the maps are still open.
      if (store.__first!.length === 1) setTimeout(() => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp', bubbles: true, cancelable: true })), 0);
    }).observe(canvas, { attributeFilter: ['data-shown-revision'] });
  });
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __first?: unknown[] }).__first!.length)).toBe(2);
  await session.settle();
  const first = await page.evaluate(() => (window as typeof window & { __first?: Array<{ shown: string; maps: string; coloured: number }> }).__first!);
  // The maps are still those of the first drawing, for both edits: the key went before them.
  expect(first).toEqual([{ shown: '2', maps: '1', coloured: 1 }, { shown: '3', maps: '1', coloured: 1 }]);
  expect((await session.voice())[3]).toBe('m1@1.5 G4 eighth');
  await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-rendered-revision', '3');
});
