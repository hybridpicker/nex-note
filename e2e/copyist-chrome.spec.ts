import { expect, test } from '@playwright/test';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { EntrySession } from './support/entry-session';

/* WF48 to WF50 of docs/first-class-editor-ledger.md: what a copyist found in the window around the score. */
const blank = (instrumentIds: string[]) => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds, measureCount: 4 });
/** Fills the first bar, a whole rest, with four quarters. */
const withNotes = (xml: string, pitches: Array<[string, number]>) => {
  const divisions = Number(/<divisions>(\d+)</.exec(xml)![1]);
  const notes = pitches.map(([step, octave]) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${divisions}</duration><voice>1</voice><type>quarter</type></note>`).join('');
  return xml.replace(/<note>[\s\S]*?<\/note>/, notes);
};

test('WF48: a note the instrument cannot play is red, a hard one olive, on screen only', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: withNotes(blank(['bassoon']), [['G', 1], ['C', 3], ['C', 5], ['G', 5]]) });
  const heads = page.locator('[data-testid="score-canvas"] .vf-notehead');
  const fills = () => heads.evaluateAll((paths) => paths.slice(0, 4).map((path) => getComputedStyle(path).fill));
  const black = (await fills())[1]!;
  await expect.poll(fills).toEqual(['rgb(255, 0, 0)', black, 'rgb(128, 128, 0)', 'rgb(255, 0, 0)']);
  await expect(page.locator('.nex-bottom-bar').getByTestId('selection-status')).toBeVisible();

  // The selection keeps its own colour, says what is wrong, and gives the warning back afterwards.
  await session.clickNotehead(0);
  await expect(page.locator('.nex-bottom-bar').getByTestId('selection-status')).toContainText('too low');
  expect((await fills())[0]).not.toBe('rgb(255, 0, 0)');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await fills())[0]).toBe('rgb(255, 0, 0)');

  // An octave up it can be played, and the undone step colours it again.
  await session.clickNotehead(0);
  await page.keyboard.press('ControlOrMeta+ArrowUp');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await fills())[0]).toBe(black);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await fills())[0]).toBe('rgb(255, 0, 0)');

  // The setting takes the colours away and brings them back.
  await page.getByTestId('app-header').getByRole('button', { name: 'Settings' }).click();
  await page.getByTestId('settings-dialog').getByRole('button', { name: 'Note input' }).click();
  await page.getByRole('switch', { name: 'Color notes out of range' }).click();
  await page.keyboard.press('Escape');
  await expect.poll(fills).toEqual([black, black, black, black]);
  await page.reload();
  await expect(heads.first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  expect(await fills()).toEqual([black, black, black, black]);
});

test('WF48: print view and PDF stay black', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: withNotes(blank(['bassoon']), [['G', 1], ['C', 3], ['C', 5], ['G', 5]]) });
  await expect(page.locator('[data-testid="score-canvas"] [data-pitch-range]')).toHaveCount(3);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /print view/i }).click();
  const heads = page.locator('.nex-print-preview .vf-notehead');
  await expect(heads.first()).toBeVisible({ timeout: 20_000 });
  expect(new Set(await heads.evaluateAll((paths) => paths.map((path) => getComputedStyle(path).fill))).size).toBe(1);
  await expect(page.locator('.nex-print-preview [data-pitch-range]')).toHaveCount(0);
});

test('WF49: the button for note input looks off while it is off', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank(['flute']) });
  const button = page.locator('.nex-note-input-toggle');
  const look = () => button.evaluate((element) => { const { backgroundColor, backgroundImage } = getComputedStyle(element); return `${backgroundColor} ${backgroundImage}`; });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  // The plain field beside it, which nothing has switched on.
  const plain = await page.locator('[data-panel-button="rhythm"]').evaluate((element) => `${getComputedStyle(element).backgroundColor} none`);
  expect(await look()).toBe(plain);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect(await look()).not.toBe(plain);
});

for (const locale of ['en', 'de', 'fr', 'es', 'zh']) {
  test(`WF50: with both panels open the whole toolbar is in view at 1440 px, and in reach at 1120 px (${locale})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await EntrySession.boot(page, testInfo, { xml: blank(['flute']), url: `/nex-note-app/?locale=${locale}` });
    const row = page.locator('.nex-toolbar-row');
    const hidden = () => row.evaluate((element) => element.scrollWidth - element.clientWidth);
    await expect(page.getByTestId('left-notation-sidebar')).toBeVisible();
    await expect(page.getByTestId('score-inspector')).toBeVisible();
    await expect.poll(hidden).toBeLessThanOrEqual(0);
    await page.locator('.nex-note-input-toggle').click();
    await expect(page.getByTestId('note-input-bar')).toBeVisible();
    await expect.poll(hidden, 'with note input on').toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 1120, height: 900 });
    const last = page.locator('.nex-toolbar-row [data-armed-field="mode"] button');
    await page.getByTestId('toolbar-scroll-end').click();
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('toolbar-scroll-start')).toBeVisible();
  });
}
