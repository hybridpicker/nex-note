import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

/* Own keys on top of a preset (SW7 in docs/first-class-editor-ledger.md, K9 in docs/note-entry-mastery-ledger.md). */

const quarters = (steps: string) => steps.split('').map((step) => (
  `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`
)).join('');
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': quarters('CDEF') } }] });

const list = (page: Page) => page.getByRole('dialog');
async function openKeys(page: Page, search: string) {
  await page.keyboard.press('F1');
  await list(page).getByRole('textbox').fill(search);
}

test('a command without a key gets one, does its work with it, and keeps it after a reload', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await openKeys(page, 'Breath mark');
  await page.getByTestId('own-key-note-mark-breath-mark').click();
  await page.keyboard.press('Alt+B');
  await expect(page.getByTestId('own-key-note-mark-breath-mark')).toHaveText(/⌥B|Alt\+B/);
  await page.keyboard.press('Escape');
  await session.clickNotehead(1);
  await session.keys('Alt+B');
  await session.settle();
  expect(await session.xml()).toContain('<breath-mark');
  expect(await page.evaluate(() => localStorage.getItem('nex-note.ownKeys'))).toBe('{"note-mark-breath-mark":"Alt+B"}');
  // Held down, the key works once: every repeat would take the mark away and set it again.
  await session.clickNotehead(2);
  await page.keyboard.down('Alt');
  for (let press = 0; press < 4; press += 1) await page.keyboard.down('b');
  await page.keyboard.up('b');
  await page.keyboard.up('Alt');
  await session.settle();
  expect((await session.xml()).match(/<breath-mark/g)).toHaveLength(2);
});

test('a key in use is named first; taken all the same, it leaves its old command', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await openKeys(page, 'Double dot');
  await page.getByTestId('own-key-note-doubleDot').click();
  await page.keyboard.press('t');
  await expect(page.getByTestId('own-key-question')).toContainText('Toggle tie');
  await page.keyboard.press('Meta+q');
  await expect(page.getByTestId('own-key-question')).toContainText('belongs to the system');
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Use anyway' }).click();
  await expect(page.getByTestId('own-key-note-doubleDot')).toHaveText('T');
  await list(page).getByRole('textbox').fill('Tie');
  await expect(page.getByTestId('own-key-toggle-tie')).toHaveText('Add key');
  await page.keyboard.press('Escape');

  await session.clickNotehead(0);
  await session.keys('t');
  await session.settle();
  const xml = await session.xml();
  expect(xml.match(/<dot\/>/g)).toHaveLength(2);
  expect(xml).not.toContain('<tie');

  // The usual key comes back with a click.
  await openKeys(page, 'Double dot');
  await page.getByRole('button', { name: 'Double dot: Back to the usual key' }).click();
  await list(page).getByRole('textbox').fill('Tie');
  await expect(page.getByTestId('own-key-toggle-tie')).toHaveText('T');
});

test('the keys are saved as a file and loaded again', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: TUNE });
  await openKeys(page, 'Quarter note');
  await page.getByTestId('own-key-key-duration-4').click();
  await page.keyboard.press('F6');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as file' }).click()]);
  expect(download.suggestedFilename()).toBe('nex-note-keys.json');
  const file = await readFile((await download.path())!);
  await page.getByRole('button', { name: 'Reset all' }).click();
  await expect(page.getByTestId('own-key-key-duration-4')).toHaveText('5');
  await page.getByTestId('own-keys-file').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(list(page)).toContainText('holds no Nex Note keys');
  await page.getByTestId('own-keys-file').setInputFiles({ name: 'nex-note-keys.json', mimeType: 'application/json', buffer: file });
  await expect(page.getByTestId('own-key-key-duration-4')).toHaveText('F6');
});

test('a key that stands for an entry key works in note input, and text fields keep their letters', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await page.evaluate(() => localStorage.setItem('nex-note.ownKeys', JSON.stringify({ 'key-duration-8': 'K', 'key-flat': 'F7' })));
  await page.reload();
  const again = await EntrySession.boot(page, testInfo, { xml: TUNE });
  void session;
  await again.clickNotehead(0);
  await again.keys('N K F7 E');
  await again.settle();
  expect((await again.voice())[0]).toBe('m1@0 Eb5 eighth');
  await page.keyboard.press('F1');
  await list(page).getByRole('textbox').pressSequentially('kk');
  await expect(list(page).getByRole('textbox')).toHaveValue('kk');
});
