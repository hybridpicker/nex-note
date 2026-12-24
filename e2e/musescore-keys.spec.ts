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
