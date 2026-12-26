import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

const J4 = readFileSync(path.join(process.cwd(), 'test/fixtures/page-corpus/j4.musicxml'), 'utf8');

/* SW1: default keys of MuseScore 4.6 that Nex Note lacked. */
test('Enter breaks the line after the selected bar and takes the break back, Cmd+Enter breaks the page', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const breaks = async () => (await session.xml()).match(/<part id="P1">[\s\S]*?<\/part>/)![0].match(/<measure number="\d+"[^>]*>\s*<print[^>]*>/g)?.map((line) => line.replace(/<measure number="(\d+)"[^>]*>\s*<print ([^>]*)\/?>/, '$1 $2').replace(/\/$/, '').trim()) ?? [];
  expect(await breaks()).toEqual([]);
  await session.clickNotehead(0);
  await session.keys('Enter');
  await expect.poll(breaks).toEqual(['2 new-system="yes"']);
  await session.keys('Enter');
  await expect.poll(async () => (await breaks()).filter((line) => line.includes('yes'))).toEqual([]);
  await session.keys('Cmd+Enter');
  await expect.poll(async () => (await breaks()).join()).toContain('new-page="yes"');
});

test('Shift+K and Shift+T open the key and the meter, Cmd+Shift+End selects to the end', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  await session.clickNotehead(0);
  for (const [key, text, line] of [['Shift+k', 'F', 'P1 m1 key -1'], ['Shift+t', '2/4', 'P1 m1 time 2/4']] as const) {
    await session.keys(key);
    await expect(page.getByTestId('inline-entry-popover'), key).toBeVisible();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await expect.poll(async () => summarizeScore(await session.xml()), key).toContain(line);
  }
  await session.clickNotehead(0);
  await session.keys('Cmd+Shift+End');
  expect((await session.state()).selectionCount).toBeGreaterThan(20);
});

test('the preset MuseScore 4 gives I, Cmd+D, F10 and Shift+Arrow their meaning there', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('nex-note.keyboardPreset', 'musescore'));
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  await session.clickNotehead(0);
  await session.keys('Shift+ArrowRight');
  const before = (await session.state()).selectionCount;
  await session.keys('Shift+ArrowDown');
  expect((await session.state()).selectionCount, 'the staff below belongs to the range').toBeGreaterThan(before);
  await session.keys('Shift+ArrowUp');
  expect((await session.state()).selectionCount).toBe(before);

  await session.clickNotehead(0);
  const marks = async () => (await session.xml()).match(/<sfz\s*\/>/g)?.length ?? 0;
  const written = await marks();
  await session.keys('Cmd+d');
  await expect(page.getByTestId('inline-entry-popover')).toBeVisible();
  await page.keyboard.type('sfz');
  await page.keyboard.press('Enter');
  await expect.poll(marks).toBe(written + 1);

  await session.keys('F10');
  await expect(page.getByTestId('playback-panel')).toBeVisible();
  await session.keys('F10');
  await expect(page.getByTestId('playback-panel')).toHaveCount(0);
  await session.keys('I');
  await expect(page.getByTestId('instruments-dialog')).toBeVisible();
});

test('Shift+End and Shift+Home select to the ends of the row', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  await session.clickNotehead(0);
  await session.keys('ArrowRight Shift+End');
  const row = await session.state();
  expect(row.selectionCount).toBeGreaterThan(2);
  await session.keys('Shift+End');
  expect((await session.state()).selectionCount, 'the row has one end').toBe(row.selectionCount);
  // The next note after the end stands lower on the page: the row was selected, neither less nor more.
  await session.keys('ArrowRight');
  const next = (await session.state()).selectedNote!;
  expect(next.measureNumber).toBeGreaterThan(row.selectedNote!.measureNumber);
  const [last, first] = [await session.measureBox(row.selectedNote!.measureNumber), await session.measureBox(next.measureNumber)];
  expect(first.y).toBeGreaterThan(last.y + 20);
  await session.keys('Shift+Home');
  const back = await session.state();
  expect(back.selectedNote!.measureNumber).toBe(next.measureNumber);
});
