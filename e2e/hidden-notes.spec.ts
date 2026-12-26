import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': `${quarter('C')}${quarter('D')}${quarter('E')}<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note>` } }] });
const GREY = '#A3ABBA';

test('V takes notes and rests off the paper: grey in the editor, gone in print, back with V', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const greyHeads = page.locator(`[data-testid="score-canvas"] path.vf-notehead[fill="${GREY}" i]`);
  const hidden = async () => (await session.xml()).match(/print-object="no"/g)?.length ?? 0;
  await expect(greyHeads).toHaveCount(0);

  await session.clickNotehead(1);
  await session.keys('v');
  await expect.poll(hidden).toBe(1);
  await session.keys('ArrowRight ArrowRight v');
  await expect.poll(hidden).toBe(2);
  await session.keys('Escape');
  await expect(greyHeads).toHaveCount(2);

  // The paper has neither of them.
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill('print preview');
  await page.getByRole('button', { name: /Open print preview/ }).first().click();
  const paper = page.locator('.nex-print-preview');
  await expect(paper.locator('path.vf-notehead').first()).toBeAttached();
  await expect(paper.locator(`path[fill="${GREY}" i]`)).toHaveCount(0);
  const visible = await paper.locator('path.vf-notehead').evaluateAll((paths) => paths.filter((path) => !/^#0{8}$|transparent|rgba\(0, 0, 0, 0\)/.test(path.getAttribute('fill') ?? '')).length);
  expect(visible).toBe(2);
});

test('V on a grey note shows it again, and a long grace note has no slash', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await session.clickNotehead(1);
  await session.keys('v');
  await expect.poll(async () => (await session.xml()).includes('print-object="no"')).toBe(true);
  await session.keys('Escape');
  await session.clickNotehead(1);
  await session.keys('v');
  await expect.poll(async () => (await session.xml()).includes('print-object="no"')).toBe(false);

  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill('appoggiatura');
  await page.getByRole('button', { name: /^Appoggiatura/ }).first().click();
  await expect.poll(async () => /<grace\/>[\s\S]*?<step>D/.test(await session.xml())).toBe(true);
});
