import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { EntrySession } from './support/entry-session';

/* WF2 of docs/first-class-editor-ledger.md: a part is a view of the score with a layout of its own. */
const J4 = readFileSync('test/fixtures/page-corpus/j4.musicxml', 'utf8');
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/MediaBox/g) ?? []).length;

test('a part is shown, corrected and laid out on its own, and the score has the correction', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const parts = async () => importMusicXmlToCore(await session.xml()).score.parts;
  const canvas = page.getByTestId('score-canvas');
  const staves = () => canvas.locator('.osmd-staffline').count();
  const inScore = await staves();
  await page.getByLabel('Score or part').selectOption('P2');
  await expect.poll(staves).toBeLessThan(inScore);
  await expect(canvas).toContainText('Clarinet in B♭');
  await expect(canvas).toContainText('= 104');

  await session.clickNotehead(0);
  await session.keys('ArrowUp');
  await expect.poll(async () => {
    const [first] = (await parts())[1]!.staves[0]!.measures[0]!.voices[0]!.events;
    return first?.kind === 'note' ? `${first.pitch.step}${first.pitch.alter}` : '';
  }).toBe('G0');
  expect((await parts()).length, 'the score is whole').toBe(4);

  const command = async (name: string) => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill(name);
    await page.keyboard.press('Enter');
  };
  await command('Page Setup');
  await page.getByTestId('page-setup-dialog').getByLabel('Staff size').selectOption('8');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => importMusicXmlToCore(await session.xml()).partLayouts?.P2?.pageSetup?.staffSize).toBe(8);
  expect(importMusicXmlToCore(await session.xml()).pageSetup).toBeUndefined();

  await page.getByLabel('Score or part').selectOption('');
  await expect.poll(staves).toBe(inScore);
});

test('long rests of a part are one rest, and open up for note input', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: J4 });
  const canvas = page.getByTestId('score-canvas');
  await page.getByLabel('Score or part').selectOption('P3');
  const bars = () => canvas.locator('.vf-measure').count();
  await expect.poll(bars).toBeLessThan(8);
  const collected = await bars();
  await canvas.locator('.vf-notehead').first().click({ force: true });
  await page.keyboard.press('n');
  await expect.poll(bars).toBeGreaterThan(collected);
});

test('all parts are printed one after another, each on pages of its own', async ({ page }, testInfo) => {
  await page.addInitScript(() => { window.print = () => { (window as typeof window & { __printed?: number }).__printed = ((window as typeof window & { __printed?: number }).__printed ?? 0) + 1; }; });
  await EntrySession.boot(page, testInfo, { xml: J4 });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Print all parts' }).click();
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __printed?: number }).__printed)).toBe(1);
  const heads = page.locator('.nex-print-preview');
  await expect(heads).toHaveCount(4);
  for (const [index, name] of ['Flute', 'Clarinet in B♭', 'Horn in F', 'Cello'].entries()) await expect(heads.nth(index)).toContainText(name);
  expect(pages(await page.pdf({ preferCSSPageSize: true }))).toBe(await page.locator('.nex-print-page').count());
});
