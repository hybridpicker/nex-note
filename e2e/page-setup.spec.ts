import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/* WF4 of docs/first-class-editor-ledger.md: paper, orientation, margins and staff size, on screen and in the PDF. */
const J2 = readFileSync('test/fixtures/page-corpus/j2.musicxml', 'utf8');

const TWELVE_BARS = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${Array.from({ length: 12 }, (_, bar) => `<measure number="${bar + 1}">${bar ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${'CDEF'.split('').map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`).join('')}</measure>`).join('')}</part></score-partwise>`;

/** The bar numbers of a drawing: its only texts of digits alone. */
const barNumbers = async (drawing: Locator) => (await drawing.locator('svg text').allTextContents()).filter((text) => /^\d+$/.test(text.trim())).map(Number);

/** Page sizes of a PDF in millimetres. */
function pdfPages(pdf: Buffer) {
  return [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((match) => [Number(match[1]), Number(match[2])].map((points) => Math.round((points * 25.4) / 72)));
}

test('a landscape letter page with small staves is the same on screen and in the PDF', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J2 });
  await page.getByLabel('Score view mode').selectOption('page');
  const canvas = page.getByTestId('score-canvas');
  const sheet = () => canvas.locator('svg').first().evaluate((svg) => { const box = svg.getBoundingClientRect(); return Math.round((box.width / box.height) * 1000) / 1000; });
  await expect.poll(sheet).toBeCloseTo(210 / 297, 2);

  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Page Setup/ }).click();
  const dialog = page.getByTestId('page-setup-dialog');
  await expect(dialog.getByLabel('Paper size')).toBeFocused();
  await dialog.getByLabel('Paper size').selectOption('letter');
  await dialog.getByRole('button', { name: 'Landscape' }).click();
  await dialog.getByLabel('Left margin').fill('400');
  await expect(dialog.getByRole('status')).toContainText('too little room');
  await expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled();
  await dialog.getByLabel('Left margin').fill('20');
  await dialog.getByLabel('Staff size').selectOption('5');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);

  await expect.poll(sheet).toBeCloseTo(279.4 / 215.9, 2);
  await expect.poll(() => session.xml()).toMatch(/<millimeters>5<\/millimeters>/);
  const onScreen = await barNumbers(canvas);
  expect(onScreen.length).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /Print View/i }).click();
  await expect(page.locator('.nex-print-page').first()).toBeVisible();
  await expect(page.getByText('Rendering score...')).toHaveCount(0);
  expect(await barNumbers(page.locator('.nex-print-preview')), 'the same bars begin the systems').toEqual(onScreen);
  const pages = pdfPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  expect(pages.length).toBe(await page.locator('.nex-print-page').count());
  for (const size of pages) expect(size).toEqual([279, 216]);
});

test('PG25: the systems of j2 move together and fill one page in the PDF, as in MuseScore', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: J2 });
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /Print View/i }).click();
  await expect(page.locator('.nex-print-page').first()).toBeVisible();
  await expect(page.getByText('Rendering score...')).toHaveCount(0);
  expect(pdfPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toEqual([[210, 297]]);
});

test('bar numbers stand over every bar when the page asks for it, and go again', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TWELVE_BARS });
  const numbers = () => barNumbers(page.getByTestId('score-canvas'));
  const choose = async (choice: string) => {
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Page Setup/ }).click();
    const dialog = page.getByTestId('page-setup-dialog');
    await dialog.getByLabel('Bar numbers').selectOption(choice);
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(dialog).toHaveCount(0);
  };
  const before = await numbers();
  await choose('bar');
  await expect.poll(async () => (await numbers()).length).toBeGreaterThan(before.length + 3);
  const all = await numbers();
  expect(all, 'no bar is left out').toEqual(all.map((_, index) => all[0]! + index));
  await session.shot('bar-numbers');
  await choose('none');
  await expect.poll(async () => (await numbers()).length).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await numbers()).length).toBe(all.length);
});
