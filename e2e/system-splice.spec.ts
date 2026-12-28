import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

import { syntheticScore } from '../scripts/benchmark-note-entry';
import { EntrySession } from './support/entry-session';

/*
 * After an edit only the systems it touches are drawn again (SP1 in docs/first-class-editor-ledger.md).
 * The page then has to be the page a drawing of the whole score gives: every shape and every word in
 * its place, and the maps the pointer works with.
 */

const corpus = (name: string) => fs.readFileSync(path.join(process.cwd(), 'test/fixtures/page-corpus', `${name}.musicxml`), 'utf8');
/** As another program writes its own lines into the file. Five bars are a little more than fit, so the lines are squeezed (PG62). */
const withBreaks = (xml: string) => xml.replace(/<measure number="(\d+)"[^>]*>/g, (bar, number) => (number !== '1' && Number(number) % 5 === 1 ? `${bar}<print new-system="yes"/>` : bar));
const SCORES: Array<[string, string]> = [
  ['a break every five bars', withBreaks(syntheticScore(40))],
  ['a break every five bars, four parts', withBreaks(syntheticScore(24, 4))],
  ['one staff', syntheticScore(40)],
  ['four parts', syntheticScore(24, 4)],
  ...['j1', 'j2', 'j3-two-staves', 'j3-four-staves', 'j4', 'j5', 'pg4-lines-to-barline', 'pg6-bar-numbers'].map((name): [string, string] => [name, corpus(name)]),
  ['piano', fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/readme-piano-etude.musicxml'), 'utf8')],
  ['tablature', fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/readme-guitar-tab.musicxml'), 'utf8')],
  ['chord diagrams', fs.readFileSync(path.join(process.cwd(), 'e2e/fixtures/guitar-diagrams.musicxml'), 'utf8')],
];
/** The known notes are published in debug mode only. */
test.beforeEach(({ page }) => page.addInitScript(() => { localStorage.setItem('nex-note:debug', 'true'); }));

const EDITS = ['ArrowUp', 'Shift+ArrowUp ArrowUp ArrowUp ArrowUp', '3', 'Delete', '6', 'Shift+ArrowDown Shift+ArrowDown'];

/** Every drawn shape and word with its place on the canvas, and the bars and notes the app knows. */
const drawing = (page: Page) => page.evaluate(() => {
  const canvas = document.querySelector('[data-testid="score-canvas"]')!;
  const box = canvas.getBoundingClientRect();
  const at = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return [rect.left - box.left, rect.top - box.top, rect.width, rect.height].map((value) => Math.round(value * 2) / 2).join(' ');
  };
  const shapes = [...canvas.querySelectorAll('svg path:not([d=""]), svg rect, svg text, svg line, svg circle')].map((element) => `${element.tagName} ${element.tagName === 'text' ? element.textContent : ''} ${at(element)}`);
  const pages = [...canvas.querySelectorAll('svg')].map((svg) => `page ${at(svg)}`);
  const bars = [...document.querySelectorAll('[data-measure-number]')].map((element) => `bar ${element.getAttribute('data-measure-number')} ${at(element)}`);
  // What the pointer and the colour of a selection work with, in its order.
  const known = (window as typeof window & { __NEX_NOTE_RENDERED_NOTES__?: Array<{ x: number; y: number; title: string }> }).__NEX_NOTE_RENDERED_NOTES__ ?? [];
  const notes = known.map(({ x, y, title }, index) => `note ${index} ${title.replace(/ \| (?:selectionConfidence|dom)=.*/, '')} ${x} ${y} 0 0`);
  return [...shapes, ...pages, ...bars, ...notes].sort();
});

/** What `left` has and `right` has not, to half a pixel. */
const difference = (left: string[], right: string[]) => {
  const parse = (entry: string) => {
    const words = entry.split(' ');
    return { name: words.slice(0, -4).join(' '), box: words.slice(-4).map(Number) };
  };
  const rest = new Map<string, number[][]>();
  for (const entry of right) {
    const { name, box } = parse(entry);
    rest.set(name, [...rest.get(name) ?? [], box]);
  }
  return left.filter((entry) => {
    const { name, box } = parse(entry);
    const boxes = rest.get(name) ?? [];
    const found = boxes.findIndex((other) => other.every((value, index) => Math.abs(value - box[index]!) <= 0.5));
    if (found >= 0) boxes.splice(found, 1);
    return found < 0;
  });
};

async function wholeDrawing(session: EntrySession, page: Page) {
  await page.evaluate(() => { (window as typeof window & { __NEX_NOTE_WHOLE_DRAWINGS__?: boolean }).__NEX_NOTE_WHOLE_DRAWINGS__ = true; });
  for (const percent of ['110', '100']) {
    const zoom = page.getByRole('spinbutton').first();
    await zoom.fill(percent);
    await zoom.press('Enter');
    await session.settle();
  }
  await page.getByTestId('score-viewport').focus();
  await page.evaluate(() => { (window as typeof window & { __NEX_NOTE_WHOLE_DRAWINGS__?: boolean }).__NEX_NOTE_WHOLE_DRAWINGS__ = false; });
  await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-drawing', 'whole');
}

for (const view of ['continuous-vertical', 'page'] as const) {
  for (const [name, xml] of SCORES) {
    test(`SP1: ${name}, ${view}: single systems come out as in a drawing of the whole score`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      const session = await EntrySession.boot(page, testInfo, { xml, screenshots: false });
      if (view === 'page') {
        await page.getByLabel('Score view mode').selectOption('page');
        await session.waitForScore();
      }
      await session.settle();
      const count = await page.locator('[data-testid="score-canvas"] .vf-notehead').count();
      const drawn: string[] = [];
      for (const [index, keys] of EDITS.entries()) {
        await page.keyboard.press('Escape');
        const note = Math.min(count - 1, Math.floor((count * (index + 0.5)) / EDITS.length));
        // A note outside the view takes no click (MU25).
        await page.getByTestId('score-canvas').locator('.vf-notehead').nth(note).scrollIntoViewIfNeeded();
        const { x, y } = await session.noteheadCenter(note);
        await session.click(x, y);
        await session.keys(keys);
        await session.settle();
        const how = await page.getByTestId('score-canvas').getAttribute('data-drawing');
        drawn.push(how === 'systems' ? how : `whole (${await page.getByTestId('score-canvas').getAttribute('data-drawing-reason')})`);
        if (how !== 'systems') continue;
        const single = await drawing(page);
        expect(single.filter((entry) => entry.startsWith('note ')).length, 'known notes').toBeGreaterThan(0);
        await wholeDrawing(session, page);
        const whole = await drawing(page);
        expect({ missing: difference(whole, single).slice(0, 12), extra: difference(single, whole).slice(0, 12) }, `${keys} on note ${note}`).toEqual({ missing: [], extra: [] });
      }
      testInfo.annotations.push({ type: 'drawn', description: drawn.join(', ') });
      console.log(`drawn ${name} ${view}: ${drawn.join(', ')}`);
    });
  }
}

for (const [view, parts] of [['continuous-vertical', 1], ['page', 1], ['page', 4]] as const) {
  test(`SP1: ${view}, parts ${parts}: where the lines break elsewhere, they are drawn up to the bar where they meet again`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const session = await EntrySession.boot(page, testInfo, { xml: view === 'page' ? syntheticScore(parts === 1 ? 90 : 48, parts) : corpus('pg6-bar-numbers'), screenshots: false });
    if (view === 'page') {
      await page.getByLabel('Score view mode').selectOption('page');
      await session.waitForScore();
    }
    await session.settle();
    const canvas = page.getByTestId('score-canvas');
    const said: string[] = [];
    let moved = 0;
    for (let index = 0; index < 24 && moved < 3; index += 1) {
      const count = await canvas.locator('.vf-notehead').count();
      await page.keyboard.press('Escape');
      // Where three other parts hold the bars at their width, one bar has to take several edits.
      const head = parts === 1 ? Math.floor(count * (((index + 1) * 0.381966) % 1)) : Math.floor(count * 0.4) + 2 * index;
      // A note outside the view takes no click (MU25).
      await canvas.locator('.vf-notehead').nth(head).scrollIntoViewIfNeeded();
      const { x, y } = await session.noteheadCenter(head);
      await session.click(x, y);
      await session.keys(parts > 1 || index % 2 ? '2' : '6');
      await session.settle();
      const [how, reason] = [await canvas.getAttribute('data-drawing'), await canvas.getAttribute('data-drawing-reason')];
      said.push(`${how} ${reason}`);
      if (how !== 'systems' || reason !== 'the lines break elsewhere') continue;
      moved += 1;
      const single = await drawing(page);
      await wholeDrawing(session, page);
      const whole = await drawing(page);
      expect({ missing: difference(whole, single).slice(0, 12), extra: difference(single, whole).slice(0, 12) }, `edit ${index}`).toEqual({ missing: [], extra: [] });
    }
    console.log(`moved ${view} ${parts}: ${said.join(', ')}`);
    expect(moved, said.join(', ')).toBeGreaterThan(0);
  });
}

test('SP1: when a system grows, the pointer finds the notes of the systems below where they are now', async ({ page }, testInfo) => {
  // High enough that the last system stays in the view after it has moved.
  await page.setViewportSize({ width: 1280, height: 900 });
  const session = await EntrySession.boot(page, testInfo, { xml: syntheticScore(40), screenshots: false });
  const canvas = page.getByTestId('score-canvas');
  const last = await canvas.locator('.vf-notehead').count() - 3;
  const target = await session.noteheadCenter(last);
  await session.clickNotehead(5);
  await session.keys('Control+ArrowUp Control+ArrowUp Control+ArrowUp');
  await session.settle();
  await expect(canvas).toHaveAttribute('data-drawing', 'systems');
  const moved = await session.noteheadCenter(last);
  expect(Math.abs(moved.y - target.y)).toBeGreaterThan(3);
  await page.keyboard.press('Escape');
  await session.click(moved.x, moved.y);
  const { selectedNote } = await session.state();
  expect(selectedNote).toMatchObject({ measureNumber: 40, staffIndex: 1 });
  await page.keyboard.press('ArrowUp');
  await session.settle();
  await expect(canvas).toHaveAttribute('data-drawing', 'systems');
});

for (const view of ['continuous-vertical', 'page'] as const) {
  test(`SP1: ${view}: an edit puts in the systems it draws and leaves the others in the page`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: syntheticScore(48), screenshots: false });
    if (view === 'page') {
      await page.getByLabel('Score view mode').selectOption('page');
      await session.waitForScore();
    }
    await session.settle();
    const heads = page.locator('[data-testid="score-canvas"] .vf-notehead');
    const late = Math.floor(await heads.count() * 0.8);
    await heads.nth(late).scrollIntoViewIfNeeded();
    const { x, y } = await session.noteheadCenter(late);
    await session.click(x, y);
    await session.settle();
    const lines = await page.evaluate(() => {
      const store = window as typeof window & { __putIn?: Element[] };
      const putIn = store.__putIn = [] as Element[];
      const canvas = document.querySelector('[data-testid="score-canvas"]')!;
      new MutationObserver((records) => records.forEach(({ addedNodes }) => addedNodes.forEach((node) => {
        if (node instanceof Element && node.matches('.osmd-staffline')) putIn.push(node);
      }))).observe(canvas, { childList: true, subtree: true });
      return canvas.querySelectorAll('.osmd-staffline').length;
    });
    expect(lines).toBeGreaterThan(6);
    await page.keyboard.press('ArrowUp');
    await session.settle();
    await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-drawing', 'systems');
    const putIn = await page.evaluate(() => (window as typeof window & { __putIn: Element[] }).__putIn.length);
    // The line of the note, and the one above it if the note stands in its first bar.
    expect(putIn).toBeGreaterThan(0);
    expect(putIn).toBeLessThanOrEqual(2);
  });
}
