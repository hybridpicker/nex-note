import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/* WF4 of docs/first-class-editor-ledger.md: paper, orientation, margins and staff size, on screen and in the PDF. */
const J2 = readFileSync('test/fixtures/page-corpus/j2.musicxml', 'utf8');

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
  await dialog.getByLabel('Orientation').selectOption('landscape');
  await dialog.getByLabel('Left margin').fill('400');
  await expect(dialog.getByRole('status')).toContainText('too little room');
  await expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled();
  await dialog.getByLabel('Left margin').fill('20');
  await dialog.getByLabel('Staff size').selectOption('5');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);

  await expect.poll(sheet).toBeCloseTo(279.4 / 215.9, 2);
  await expect.poll(() => session.xml()).toMatch(/<millimeters>5<\/millimeters>/);
  const bars = () => canvas.locator('.osmd-measure-number, [class*="measure-number"]').allTextContents();
  const onScreen = await bars();

  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /Print View/i }).click();
  await expect(page.locator('.nex-print-page').first()).toBeVisible();
  await expect(page.getByText('Rendering score...')).toHaveCount(0);
  expect(await page.locator('.nex-print-preview').locator('.osmd-measure-number, [class*="measure-number"]').allTextContents(), 'the same bars begin the systems').toEqual(onScreen);
  const pages = pdfPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  expect(pages.length).toBe(await page.locator('.nex-print-page').count());
  for (const size of pages) expect(size).toEqual([279, 216]);
});
