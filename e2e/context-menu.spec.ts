import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/* WF7 (M1): the menu at the pointer. */
const quarters = (steps: string) => steps.split('').map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: { '1:1': quarters('CDEF'), '2:1': quarters('GFED') } }] });

test('a right click selects the note and offers what can be done with it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const menu = page.getByTestId('score-context-menu');
  const second = await session.noteheadCenter(1);
  await page.mouse.click(second.x, second.y, { button: 'right' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: /staccato/i }).click();
  await expect(menu).toHaveCount(0);
  await expect.poll(async () => (await session.xml()).match(/<step>(\w)<\/step>(?:(?!<\/note>)[\s\S])*<staccato/)?.[1]).toBe('D');

  // By keys: a letter goes to the entry, Enter runs it, and no key reaches the score.
  const before = await session.xml();
  await page.keyboard.press('Shift+F10');
  await expect(menu).toBeVisible();
  await page.keyboard.press('g');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  expect(await session.xml()).toBe(before);
});

test('a right click inside a selection keeps all of it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await session.clickNotehead(0);
  await session.keys('Shift+ArrowRight Shift+ArrowRight');
  const second = await session.noteheadCenter(1);
  await page.mouse.click(second.x, second.y, { button: 'right' });
  await page.getByTestId('score-context-menu').getByRole('menuitem', { name: /^Delete selected/ }).click();
  await expect.poll(async () => summarizeScore(await session.xml()).filter((line) => /^m1 v1/.test(line)).join(' | ')).toBe('m1 v1 @0 rest quarter | m1 v1 @1 rest quarter | m1 v1 @2 rest quarter | m1 v1 @3 F5 quarter');
});

test('Shift and a drag over the paper select the notes in the rectangle', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const first = await session.noteheadCenter(1);
  const last = await session.noteheadCenter(4);
  await page.keyboard.down('Shift');
  await page.mouse.move(first.x - 14, Math.min(first.y, last.y) - 24);
  await page.mouse.down();
  await page.mouse.move(last.x + 14, Math.max(first.y, last.y) + 40, { steps: 6 });
  await expect(page.getByTestId('selection-rectangle')).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('selection-rectangle')).toHaveCount(0);
  await session.keys('Shift+s');
  await expect.poll(async () => [...(await session.xml()).matchAll(/<step>(\w)<\/step>(?:(?!<\/note>)[\s\S])*<staccato/g)].map((match) => match[1]).join('')).toBe('DEFG');
});
