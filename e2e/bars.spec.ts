import { expect, test, type Page } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

const quarters = (steps: string) => steps.split('').map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: { '1:1': quarters('CDEF'), '2:1': quarters('GFED'), '3:1': quarters('CCCC') } }] });
const barCount = async (session: EntrySession) => (await session.xml()).match(/<measure /g)?.length;
const run = async (page: Page, query: string, title: RegExp) => {
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill(query);
  await page.getByRole('button', { name: title }).first().click();
};

test('a bar is split before the selected note; notes after it can still be hit and changed; then it is joined', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await session.clickNotehead(6);
  await run(page, 'split the bar', /^Split the bar/);
  await expect.poll(() => barCount(session)).toBe(4);
  expect((await session.xml()).match(/<measure [^>]*implicit="yes"/g)).toHaveLength(2);

  // The last bar has moved by one and is still where the mouse finds it.
  await session.clickNotehead(9);
  await session.keys('ArrowUp');
  const bar = async (number: number) => summarizeScore(await session.xml()).filter((line) => line.startsWith(`m${number} v1 @`)).map((line) => line.split(' ')[3]).join(' ');
  await expect.poll(() => bar(4)).toBe('C5 C#5 C5 C5');
  // A longer value in the short bar goes over its end, tied.
  await session.clickNotehead(6);
  await session.keys('ArrowUp');
  await expect.poll(() => bar(3)).toBe('F5 D5');
  await session.keys('Cmd+z Cmd+z');

  await session.clickNotehead(4);
  await run(page, 'join the bar', /^Join the bar/);
  await expect.poll(() => barCount(session)).toBe(3);
  expect(await bar(2)).toBe('G5 F5 E5 D5');
});

test('several bars are inserted at once', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const dialog = page.getByTestId('insert-bars-dialog');
  await session.clickNotehead(4);
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Insert bars…' }).click();
  await dialog.getByLabel('How many bars').fill('8');
  await expect(dialog.getByRole('button', { name: 'After bar 2' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect.poll(() => barCount(session)).toBe(11);
  const lines = summarizeScore(await session.xml());
  expect(lines.some((line) => /^m11 v1 @0 C5/.test(line))).toBe(true);
  await session.keys('Cmd+z');
  await expect.poll(() => barCount(session)).toBe(3);
});
