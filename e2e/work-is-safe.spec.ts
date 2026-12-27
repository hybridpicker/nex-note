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
  await expect(page.getByTestId('welcome-screen').or(library.first()).first()).toBeVisible();
  if (!await page.getByTestId('welcome-screen').isVisible()) await library.first().click();
  else {
    await page.getByRole('button', { name: 'All scores', exact: true }).click();
    // The start screen lists the newest scores first; an older one is found by its name.
    await page.getByRole('searchbox').fill(name);
    await page.getByRole('button', { name: `Open · ${name}`, exact: true }).click({ timeout: 15_000 });
    await waitForScore(page, name);
    return;
  }
  const entry = page.getByRole('button').filter({ has: page.getByTitle(name, { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Open', exact: true }) }).first();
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

interface LogEntry { at: number; event: string; text?: string }

/**
 * The message was on screen after the last Ctrl+S, for as long as it takes to read it. Read from the
 * log of the app: the message stands 1.2 s, and a look from outside once a second can miss it (WF29).
 */
async function expectSavedMessage(page: Page, text: string) {
  await expect.poll(async () => {
    const log = await page.evaluate(() => (window as typeof window & { __NEX_NOTE_E2E_LOG__?: LogEntry[] }).__NEX_NOTE_E2E_LOG__ ?? []);
    const sinceKey = log.slice(log.findLastIndex((entry) => entry.event === 'save-key'));
    const shown = sinceKey.findIndex((entry) => entry.event === 'status' && entry.text === text);
    const gone = sinceKey.slice(shown + 1).find((entry) => entry.event === 'status');
    if (shown < 0 || !gone) return JSON.stringify(sinceKey);
    const visibleMs = gone.at - sinceKey[shown]!.at;
    return visibleMs >= 1_150 ? 'shown long enough' : `shown for ${Math.round(visibleMs)} ms only: ${JSON.stringify(sinceKey)}`;
  }, { timeout: 30_000 }).toBe('shown long enough');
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
    await expectSavedMessage(page, `Saved ${name} to the library.`);
    const expected = await editOnce(page);
    await page.waitForTimeout(4_000);
    await reload(page);
    await openFromLibrary(page, name);
    await expectMusic(page, expected);
  });
}

test('the message after a save has its whole time when "Drawing the score…" covers it first', async ({ page }) => {
  await openApp(page);
  // Saves as soon as the first note stands. A drawing of more than two seconds, as of a large score or
  // on a slow machine, leaves its full bar on screen for a moment, in the place of "Saved …".
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('[data-testid="score-canvas"] .vf-notehead')) return;
      observer.disconnect();
      const until = performance.now() + 2_200;
      while (performance.now() < until) { /* what drawing a large score does to the page */ }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await openFile(page, 'covered.musicxml', pianoScoreOfSize(100 * KB));
  await expectSavedMessage(page, 'Saved covered.musicxml to the library.');
});

test('the message after a save stays when the drawing of the last edit is finished', async ({ page }) => {
  await openApp(page);
  await openFile(page, 'drawn.musicxml', pianoScoreOfSize(20 * KB));
  await page.evaluate(() => {
    const text = 'Saved drawn.musicxml to the library.';
    const store = window as typeof window & { __messageMs?: number };
    let since = 0;
    new MutationObserver(() => {
      const shown = document.body.innerText.includes(text);
      if (shown && !since) {
        since = performance.now();
        // Draws the score anew while the message is up.
        document.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!.click();
      }
      if (!shown && since) store.__messageMs ??= performance.now() - since;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.keyboard.press('Control+s');
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __messageMs?: number }).__messageMs ?? 0), { timeout: 10_000 }).toBeGreaterThan(1_100);
});

test('the message after a save outlives a page that is busy drawing', async ({ page }) => {
  await openApp(page);
  await openFile(page, 'busy.musicxml', pianoScoreOfSize(20 * KB));
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.body.innerText.includes('Saved busy.musicxml to the library.')) return;
      observer.disconnect();
      const until = performance.now() + 2_000;
      while (performance.now() < until) { /* what drawing a large score does to the page */ }
      requestAnimationFrame(() => setTimeout(() => {
        (window as typeof window & { __seenAfterwards?: boolean }).__seenAfterwards = document.body.innerText.includes('Saved busy.musicxml');
      }, 200));
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.keyboard.press('Control+s');
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __seenAfterwards?: boolean }).__seenAfterwards)).toBe(true);
  await expect(page.getByText('Saved busy.musicxml to the library.')).toBeHidden({ timeout: 10_000 });
});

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

/** From here on the library cannot store anything, as on a full disk. */
async function breakLibrary(page: Page) {
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
}

test('an edit that could not be stored is asked about before the score goes', async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await openFile(page, 'unsaved.musicxml', pianoScoreOfSize(20 * KB));
  await selectFirstNote(page);
  await breakLibrary(page);
  const edited = await editOnce(page);
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-save-state', 'failed');

  const question = page.getByTestId('app-dialog');
  await page.keyboard.press('Control+w');
  await expect(question).toContainText('unsaved.musicxml');
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expectMusic(page, edited);

  // Another file asks as well.
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'other.musicxml', mimeType: 'application/vnd.recordare.musicxml+xml', buffer: Buffer.from(pianoScoreOfSize(8 * KB, 4)),
  });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expectMusic(page, edited);

  await page.keyboard.press('Control+w');
  const download = page.waitForEvent('download');
  await question.getByRole('button', { name: 'Save as file' }).click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  expect(pitches(Buffer.concat(chunks).toString('utf8'))).toBe(edited);
  await expect.poll(async () => (await state(page))?.xml ?? '').toBe('');
});

test('a stored score closes without a question', async ({ page }) => {
  await openApp(page);
  await openFile(page, 'stored.musicxml', pianoScoreOfSize(20 * KB));
  await selectFirstNote(page);
  const edited = await editOnce(page);
  await page.keyboard.press('Control+w');
  await expect.poll(async () => (await state(page))?.xml ?? '').toBe('');
  await expect(page.getByTestId('app-dialog')).toHaveCount(0);
  await openFromLibrary(page, 'stored.musicxml');
  await expectMusic(page, edited);
});

test('a removed score comes back from the trash, and nothing is deleted without a question', async ({ page }) => {
  await openApp(page);
  const xml = pianoScoreOfSize(8 * KB, 5);
  await openFile(page, 'thrown.musicxml', xml);
  await page.getByTitle('Library', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Trash (1)' }).click();
  const trash = page.getByTestId('library-trash');
  await trash.getByRole('button', { name: 'Delete for good' }).click();
  await page.getByTestId('app-dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(trash.getByTitle('thrown.musicxml', { exact: true })).toHaveText('thrown');
  await trash.getByRole('button', { name: 'Restore' }).click();
  await trash.getByRole('button', { name: 'Back to the library' }).click();
  await reload(page);
  await openFromLibrary(page, 'thrown.musicxml');
  await expectMusic(page, pitches(xml));
});
