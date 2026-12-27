import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { startScores } from './support/start-scores';

/* PG70 of docs/first-class-editor-ledger.md: the card of a score on the start screen is a small picture of its page. */
const CARDS = ['j1', 'j2', 'pg7-chord-symbols', 'pg1-tempo', 'pg9-crowded'];

/** Texts and signs of the first line, in spaces of its staff from the left end and above or below its middle line. */
const firstLine = (root: Element) => {
  const line = root.querySelector('.osmd-staffline')!;
  const stave = line.querySelector('.vf-stave')!.getBoundingClientRect();
  const space = stave.height / 4;
  const bars = line.querySelectorAll('.vf-measure').length;
  const boxes = (selector: string) => [...root.querySelectorAll(selector)].map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.bottom > stave.top - 14 * space && box.top < stave.bottom + 3 * space);
  const texts = boxes('text').map(({ element, box }) => ({ text: element.textContent!.trim(), left: box.left, right: box.right, top: box.top, bottom: box.bottom, slack: 0.2 * box.height })).filter(({ text }) => text);
  // A word over a word cannot be read: what "tempo in the segno" was.
  const clashes = texts.flatMap((a, index) => texts.slice(index + 1).filter((b) => (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.2 * space
    && Math.min(a.bottom - a.slack, b.bottom - b.slack) - Math.max(a.top + a.slack, b.top + b.slack) > 0.2 * space
  )).map((b) => `${a.text} on ${b.text}`));
  return { bars, texts: texts.map(({ text }) => text), clashes };
};

test('PG70: the cards show chord names, words and signs as the page does', async ({ page }) => {
  await page.route('**/api/chat', (route) => route.fulfill({ json: {} }));
  const now = Date.now();
  const scores = startScores(CARDS.length).map((score, index) => {
    const xml = readFileSync(`test/fixtures/page-corpus/${CARDS[index]}.musicxml`, 'utf8');
    return { ...score, name: `${CARDS[index]}.musicxml`, xml, sizeBytes: xml.length, lastOpenedAt: now - index * 1000 };
  });
  await page.addInitScript((library) => { localStorage.setItem('nex-note:score-library', JSON.stringify(library)); }, scores);
  for (const name of CARDS) {
    await page.goto('/nex-note-app?locale=en');
    await page.getByRole('button', { name: 'All scores', exact: true }).click();
    const card = page.getByRole('article').filter({ has: page.getByRole('button', { name: `Open · ${name}.musicxml`, exact: true }) });
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator('.start-notation .vf-notehead').first()).toBeAttached({ timeout: 20_000 });
    const small = await card.locator('.start-notation').evaluate(firstLine);
    expect(small.clashes, `${name}: words on words`).toEqual([]);

    await page.getByRole('button', { name: `Open · ${name}.musicxml`, exact: true }).click();
    const canvas = page.getByTestId('score-canvas');
    await expect(canvas.locator('.vf-notehead').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('export-menu')).toBeVisible();
    await page.waitForTimeout(500);
    const large = await canvas.evaluate((root) => [...root.querySelectorAll('text')].map((text) => text.textContent!.trim()));
    expect(small.texts.length, name).toBeGreaterThan(2);
    // The card breaks its lines elsewhere and has no name of the part; whatever it says stands on the page in the same words.
    expect(small.texts.filter((text) => !large.includes(text)), `${name}: other words than the page`).toEqual([]);
  }
});
