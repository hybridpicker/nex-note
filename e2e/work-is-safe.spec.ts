/*
 * Gate 1 of docs/first-class-editor-prompt.md: work is safe.
 *
 * Every case ends by opening the score again the way a musician does and comparing the music with
 * what was on the page before. Scores come in through the file input, the path a user takes.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { pianoScoreOfSize } from '../test/support/safety-fixtures';
import { pinKeyboardLayout } from './support/keyboard-layout';

const APP = '/nex-note-app/?locale=en';
const KB = 1024;

interface PublishedState { xml: string; filename: string; historyDepth: number; saveState?: string }

function state(page: Page) {
  return page.evaluate(() => (
    (window as typeof window & { __NEX_NOTE_E2E_STATE__?: PublishedState }).__NEX_NOTE_E2E_STATE__ ?? null
  )) as Promise<PublishedState | null>;
}

/** Pitches of a score in file order; two equal lists are the same music for these fixtures. */
function pitches(xml: string) {
  return [...xml.matchAll(/<step>(\w)<\/step>\s*(?:<alter>(-?\d+)<\/alter>)?\s*<octave>(\d)<\/octave>/g)]
    .map((match) => `${match[1]}${match[2] ?? ''}${match[3]}`)
    .join(' ');
}

async function openApp(page: Page) {
  await page.goto(APP);
  await expect(page.locator('input[type="file"]').first()).toBeAttached({ timeout: 30_000 });
}

async function openFile(page: Page, name: string, xml: string) {
  await page.locator('input[type="file"]').first().setInputFiles({
    name, mimeType: 'application/vnd.recordare.musicxml+xml', buffer: Buffer.from(xml),
  });
  await waitForScore(page, name);
}

async function waitForScore(page: Page, name: string) {
  await expect.poll(async () => (await state(page))?.filename, { timeout: 60_000 }).toBe(name);
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 90_000 });
}

/** Raise the first note by a semitone: select it once, then one arrow key per edit. */
async function selectFirstNote(page: Page) {
  const head = page.locator('[data-testid="score-canvas"] .vf-notehead').first();
  await expect(async () => {
    await head.click({ force: true, timeout: 5_000 });
    expect(await page.evaluate(() => (
      Boolean((window as typeof window & { __NEX_NOTE_E2E_STATE__?: { selectedNote?: unknown } }).__NEX_NOTE_E2E_STATE__?.selectedNote)
    ))).toBe(true);
  }).toPass({ timeout: 60_000 });
}

async function editOnce(page: Page) {
  const before = pitches((await state(page))!.xml);
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => pitches((await state(page))!.xml), { timeout: 60_000 }).not.toBe(before);
  return pitches((await state(page))!.xml);
}

async function openFromLibrary(page: Page, name: string) {
  const library = page.getByTitle('Library', { exact: true });
  await library.first().click();
  const entry = page.getByRole('button').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: 'Open', exact: true }) }).first();
  await entry.getByRole('button', { name: 'Open', exact: true }).click({ timeout: 15_000 });
  await waitForScore(page, name);
}

async function expectMusic(page: Page, expected: string) {
  await expect.poll(async () => pitches((await state(page))!.xml), { timeout: 60_000 }).toBe(expected);
}

/** Reload as a user does who answers "Leave" when the browser asks. */
async function reload(page: Page) {
  page.once('dialog', (dialog) => { void dialog.accept(); });
  await openApp(page);
}

// The cases share nothing (each has its own browser storage), so `--workers=3` runs them side by side.
test.describe.configure({ mode: 'parallel' });

test.beforeEach(async ({ page }) => {
  await pinKeyboardLayout(page, 'us');
});

for (const [label, bytes] of [['20 KB', 20 * KB], ['100 KB', 100 * KB], ['2 MB', 2048 * KB]] as const) {
  test(`a score of ${label} keeps an edit before and an edit after a save`, async ({ page }) => {
    test.setTimeout(420_000);
    const name = 'safety.musicxml';
    await openApp(page);
    await openFile(page, name, pianoScoreOfSize(bytes));
    await selectFirstNote(page);
    await editOnce(page);
    await page.keyboard.press('Control+s');
    await expect(page.getByText(`Saved ${name} to the library.`)).toBeVisible({ timeout: 30_000 });
    const expected = await editOnce(page);
    await page.waitForTimeout(4_000);
    await reload(page);
    await openFromLibrary(page, name);
    await expectMusic(page, expected);
  });
}

test('an opened score is in the library without a save', async ({ page }) => {
  test.setTimeout(180_000);
  const xml = pianoScoreOfSize(100 * KB);
  await openApp(page);
  await openFile(page, 'opened.musicxml', xml);
  await page.waitForTimeout(4_000);
  await reload(page);
  await openFromLibrary(page, 'opened.musicxml');
  await expectMusic(page, pitches(xml));
});

test('forty scores stay in the library, each with its music', async ({ page }) => {
  test.setTimeout(420_000);
  await openApp(page);
  const scores = Array.from({ length: 40 }, (_, index) => ({
    name: `score-${String(index + 1).padStart(2, '0')}.musicxml`, xml: pianoScoreOfSize(4 * KB, index),
  }));
  for (const score of scores) {
    await page.evaluate(({ xml, name }) => {
      (window as typeof window & { __NEX_NOTE_E2E_LOAD_XML__?: (xml: string, name: string) => void }).__NEX_NOTE_E2E_LOAD_XML__?.(xml, name);
    }, score);
    await expect.poll(async () => (await state(page))?.filename).toBe(score.name);
  }
  await page.waitForTimeout(4_000);
  await reload(page);
  for (const score of [scores[0], scores[9], scores[39]]) {
    await openFromLibrary(page, score.name);
    await expectMusic(page, pitches(score.xml));
  }
});

test('full localStorage loses neither the old scores nor the new one', async ({ page }) => {
  test.setTimeout(240_000);
  const older = pianoScoreOfSize(20 * KB, 1);
  const newer = pianoScoreOfSize(60 * KB, 2);
  await openApp(page);
  await openFile(page, 'older.musicxml', older);
  await page.waitForTimeout(3_000);
  await page.evaluate(() => {
    // Fill what is left, down to the last kilobyte.
    let chunk = 'x'.repeat(1024 * 1024);
    for (let index = 0; chunk.length >= 1024;) {
      try { localStorage.setItem(`filler-${index}`, chunk); index += 1; } catch { chunk = chunk.slice(chunk.length / 2); }
    }
  });
  await openFile(page, 'newer.musicxml', newer);
  await selectFirstNote(page);
  const expected = await editOnce(page);
  await page.waitForTimeout(4_000);
  await reload(page);
  await openFromLibrary(page, 'newer.musicxml');
  await expectMusic(page, expected);
  await openFromLibrary(page, 'older.musicxml');
  await expectMusic(page, pitches(older));
});
