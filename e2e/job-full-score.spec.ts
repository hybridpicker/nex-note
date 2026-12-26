import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

import { summarizeScore } from '../test/support/score-summary';
import { pinKeyboardLayout } from './support/keyboard-layout';

/*
 * Job J6 of docs/first-class-editor-prompt.md: twelve staves, 120 bars. Open it, go about in it, edit, undo,
 * lose the program in the middle of the work, find the work again, save it and print it.
 */
const APP = '/nex-note-app/?locale=en';
interface State { xml: string; filename: string; historyDepth: number; saveState?: string; selectedNote?: { measureNumber: number; staffIndex: number } | null }
const state = (page: Page) => page.evaluate(() => (window as typeof window & { __NEX_NOTE_E2E_STATE__?: State }).__NEX_NOTE_E2E_STATE__ ?? null) as Promise<State | null>;
const music = (xml: string) => summarizeScore(xml).filter((line) => / v\d @/.test(line));

test('J6: twelve staves and 120 bars are opened, edited, undone, recovered, saved and printed', async ({ page, context }) => {
  test.setTimeout(420_000);
  page.setDefaultTimeout(60_000);
  await pinKeyboardLayout(page, 'us');
  // 700 KB: built for the test instead of kept in the repository.
  const xml = execFileSync('node', ['--input-type=module', '-e', "import { buildCorpusScore } from './scripts/build-page-corpus.mjs'; process.stdout.write(buildCorpusScore('j6'));"], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const times: Record<string, number> = {};
  const timed = async (name: string, run: () => Promise<unknown>) => { const start = Date.now(); await run(); times[name] = Date.now() - start; };
  const drawn = (on: Page) => expect(on.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 90_000 });
  const goTo = async (bar: number) => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+f');
    const field = page.getByPlaceholder('Measure, p2, r1, A');
    await field.waitFor();
    await page.keyboard.type(String(bar));
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page))?.selectedNote?.measureNumber, { timeout: 30_000 }).toBe(bar);
  };

  await page.goto(APP);
  await expect(page.locator('input[type="file"]').first()).toBeAttached({ timeout: 30_000 });
  await timed('open', async () => {
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'full-score.musicxml', mimeType: 'application/vnd.recordare.musicxml+xml', buffer: Buffer.from(xml) });
    await expect.poll(async () => (await state(page))?.filename, { timeout: 60_000 }).toBe('full-score.musicxml');
    await drawn(page);
  });
  const opened = music((await state(page))!.xml);
  expect(opened.length).toBe(music(xml).length);

  await timed('go to bar 118', () => goTo(118));
  await timed('go to bar 60', () => goTo(60));

  // Edits in the middle: each is one step of Undo, and all come back.
  const depth = (await state(page))!.historyDepth;
  for (const [name, key] of [['octave up', 'ControlOrMeta+ArrowUp'], ['staccato', 'Shift+S'], ['half tone', 'ArrowUp']] as const) {
    const before = (await state(page))!.xml;
    await timed(name, async () => { await page.keyboard.press(key); await expect.poll(async () => (await state(page))!.xml !== before, { timeout: 30_000, intervals: [20] }).toBe(true); });
  }
  const edited = (await state(page))!.xml;
  expect((await state(page))!.historyDepth).toBe(depth + 3);
  await timed('three undo steps', async () => {
    for (let step = 0; step < 3; step += 1) await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => music((await state(page))!.xml), { timeout: 30_000 }).toEqual(opened);
  });
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(async () => music((await state(page))!.xml), { timeout: 30_000 }).toEqual(music(edited));

  // The program is gone from one moment to the next: nothing is asked, nothing is saved by hand.
  await page.waitForTimeout(3000);
  const again = await context.newPage();
  again.setDefaultTimeout(60_000);
  await page.close({ runBeforeUnload: false });
  await pinKeyboardLayout(again, 'us');
  await again.goto(APP);
  await timed('open again', async () => {
    if (!await again.locator('[data-testid="score-canvas"] .vf-notehead').first().isVisible().catch(() => false)) {
      await again.getByText('full-score', { exact: false }).first().click();
    }
    await drawn(again);
  });
  expect(music((await state(again))!.xml)).toEqual(music(edited));

  await again.evaluate(() => { window.print = () => {}; });
  console.log('J6', JSON.stringify(times));
  await timed('print view', async () => {
    await again.getByRole('button', { name: 'View', exact: true }).click();
    await again.getByRole('menuitem', { name: /Print View/i }).click();
    await expect(again.locator('.nex-print-page').first()).toBeVisible({ timeout: 120_000 });
    await expect(again.getByText('Rendering score...')).toHaveCount(0, { timeout: 120_000 });
  });
  const pages = await again.locator('.nex-print-page').count();
  const pdf = await again.pdf({ preferCSSPageSize: true, printBackground: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(pages);
  expect(pages).toBeGreaterThan(20);
  console.log('J6', JSON.stringify({ ...times, pages }));
});
