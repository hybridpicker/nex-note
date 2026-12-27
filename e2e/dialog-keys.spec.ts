import { expect, test } from '@playwright/test';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { BASS, CLARINET_BB, TREBLE, scoreXml } from '../test/support/entry-fixtures';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/* KB1 and KB2 of docs/first-class-editor-ledger.md: both instrument dialogs from the first key to the last without the mouse. */

test('KB1: New Score goes from the instruments to the title with Enter, and Tab stays in the dialog', async ({ page }, testInfo) => {
  const session = await EntrySession.empty(page, testInfo);
  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  // An empty field without an instrument stays where it is.
  await page.keyboard.press('Enter');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  await page.keyboard.type('flute');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Title', { exact: true })).toBeFocused();
  await page.keyboard.type('Study');
  for (let press = 0; press < 40; press += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement)), `Tab ${press + 1}`).toBe(true);
  }
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();
  const score = importMusicXmlToCore(await session.xml()).score;
  expect(score.parts.map((part) => part.name)).toEqual(['Flute']);
});

test('KB2: the instruments of a score are replaced, moved and added by keys', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [TREBLE, CLARINET_BB, { ...BASS, id: 'P3' }] }), screenshots: false });
  const names = async () => importMusicXmlToCore(await session.xml()).score.parts.map((part) => part.name);
  const before = await names();
  await session.keys('Cmd+Shift+k');
  await page.keyboard.type('instruments');
  await page.keyboard.press('Enter');
  const dialog = page.getByTestId('instruments-dialog');
  await expect(dialog.getByRole('option').first()).toBeFocused();
  // Enter on a row replaces it: the search field asks what with, and the row has the focus again.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('violin');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('option', { name: 'Violin' })).toBeFocused();
  await page.keyboard.press('Alt+ArrowUp');
  // A letter typed on a row looks for an instrument to add; Enter adds the first one found.
  await page.keyboard.type('horn');
  await expect(dialog.getByRole('searchbox')).toHaveValue('horn');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('searchbox')).toHaveValue('');
  await expect(dialog.getByRole('option')).toHaveCount(before.length + 1);
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await expect.poll(names).toEqual(['Violin', 'Horn in F', before[0], ...before.slice(2)]);
});

const summary = async (session: EntrySession) => summarizeScore(await session.xml());

test('KB4: the first digit after Cmd+F belongs to the search, not to the selected note', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 12, parts: [TREBLE] }), screenshots: false });
  await session.keys('n c d e f Escape Cmd+Home');
  const before = await summary(session);
  // Both keys in one task of the page: nothing is drawn between them.
  const focused = await page.evaluate(() => {
    const press = (key: string, ctrlKey = false) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code: ctrlKey ? 'KeyF' : 'Digit1', ctrlKey, bubbles: true, cancelable: true }));
    press('f', true);
    const field = (document.activeElement as HTMLInputElement | null)?.placeholder;
    press('1');
    return field;
  });
  expect(focused).toBe('Measure, p2, r1, A');
  await session.settle();
  expect(await summary(session)).toEqual(before);
});

test('KB4: with the focus on a button of a dialog no key reaches the score', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [TREBLE, CLARINET_BB] }), screenshots: false });
  await session.keys('n c d e f Escape Cmd+Home');
  const before = await summary(session);
  for (const command of ['instruments', 'transpose…', 'page setup']) {
    await session.keys('Cmd+Shift+k');
    await page.keyboard.type(command);
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog').filter({ hasNot: page.getByPlaceholder('Search commands, exports, notation tools...') });
    await expect(dialog.getByRole('button').last()).toBeVisible();
    await dialog.getByRole('button').last().focus();
    for (const key of ['ArrowUp', 'Delete', 'g', '3', 'ControlOrMeta+ArrowUp']) await page.keyboard.press(key);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
  expect(await summary(session)).toEqual(before);
});
