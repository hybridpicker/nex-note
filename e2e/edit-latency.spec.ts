import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

import { syntheticScore } from '../scripts/benchmark-note-entry';
import { EntrySession } from './support/entry-session';

/*
 * Gate 4 of docs/first-class-editor-prompt.md: from the key press to the changed page, for every kind
 * of edit, in page and continuous view. Run it on the production build at a load below 4:
 *
 *   NEX_EDIT_LATENCY=1 NEX_E2E_REUSE=1 NEX_E2E_NO_ARTIFACTS=1 npx playwright test e2e/edit-latency.spec.ts
 *
 * NEX_LATENCY_SIZES=512,2048 and NEX_LATENCY_SAMPLES=20 limit a run. NEX_LATENCY_ENFORCE=1 fails a run
 * over budget; without it the numbers are printed. One browser at a time: timings beside other
 * browsers mean nothing.
 */
test.skip(process.env.NEX_EDIT_LATENCY !== '1', 'timings; set NEX_EDIT_LATENCY=1');

const SAMPLES = Number(process.env.NEX_LATENCY_SAMPLES ?? 20);
const WARM_UP = 2;
const SIZES = ([[32, 4, 1], [512, 32, 2], [2048, 64, 4], [4096, 128, 4]] as const)
  .filter(([notes]) => !process.env.NEX_LATENCY_SIZES || process.env.NEX_LATENCY_SIZES.split(',').includes(String(notes)));
const EDIT_BUDGET = (notes: number) => (notes <= 512 ? 100 : 150);

interface Sample { shown: number; drawn: number; how: string }

/** Takes the times inside the page: from the key event to the frame after the change was drawn. */
async function installClock(page: Page) {
  await page.evaluate(() => {
    const store = window as typeof window & { __editClock?: { from: number; shown: number; drawn: number } };
    const canvas = document.querySelector<HTMLElement>('[data-testid="score-canvas"]')!;
    const clock = store.__editClock = { from: 0, shown: 0, drawn: 0 };
    const afterFrame = (done: (at: number) => void) => requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => { channel.port1.close(); done(performance.now()); };
      channel.port2.postMessage(0);
    });
    window.addEventListener('keydown', (event) => {
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
      Object.assign(clock, { from: performance.now(), shown: 0, drawn: 0 });
    }, true);
    // A typed note is on the page as soon as its pending note is.
    new MutationObserver(() => {
      if (clock.from && !clock.shown && document.querySelector('[data-testid="pending-note"], [data-pending-note]')) {
        const { from } = clock;
        clock.shown = -1;
        afterFrame((at) => { if (clock.from === from) clock.shown = at - from; });
      }
    }).observe(document.body, { childList: true, subtree: true });
    // So is an edit whose first lines are shown while the lines behind it are still being engraved.
    new MutationObserver(() => {
      if (!clock.from || clock.shown) return;
      const { from } = clock;
      clock.shown = -1;
      afterFrame((at) => { if (clock.from === from) clock.shown = at - from; });
    }).observe(canvas, { attributeFilter: ['data-shown-revision'] });
    new MutationObserver(() => {
      if (!clock.from || clock.drawn || !canvas.dataset.renderedRevision || canvas.dataset.renderedRevision === '-1') return;
      const { from } = clock;
      clock.drawn = -1;
      afterFrame((at) => { if (clock.from === from) clock.drawn = at - from; });
    }).observe(canvas, { attributeFilter: ['data-rendered-revision'] });
  });
}

const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

for (const view of ['continuous-vertical', 'page'] as const) {
  for (const [notes, measures, parts] of SIZES) {
    test(`edits at ${notes} notes, ${view}`, async ({ page }, testInfo) => {
      test.setTimeout(600_000);
      const session = await EntrySession.boot(page, testInfo, { xml: syntheticScore(measures, parts), screenshots: false });
      if (view === 'page') {
        await page.getByLabel('Score view mode').selectOption('page');
        await session.waitForScore();
      }
      await session.settle();
      await installClock(page);

      const timed = async (key: string, timeout = 60_000): Promise<Sample> => {
        await page.keyboard.press(key);
        await page.waitForFunction(() => ((window as typeof window & { __editClock?: { drawn: number } }).__editClock?.drawn ?? 0) > 0, null, { timeout });
        return page.evaluate(() => {
          const { shown, drawn } = (window as typeof window & { __editClock: { shown: number; drawn: number } }).__editClock;
          const { dataset } = document.querySelector<HTMLElement>('[data-testid="score-canvas"]')!;
          return { shown: shown > 0 ? shown : drawn, drawn, how: dataset.drawing === 'systems' ? 'systems' : dataset.drawingReason || 'whole' };
        });
      };
      const heads = page.locator('[data-testid="score-canvas"] .vf-notehead');
      const place = async (index: number) => {
        await page.keyboard.press('Escape');
        // Spread over the score: near its beginning the lines below move, near its end hardly any do.
        const count = await heads.count();
        await heads.nth(Math.floor((count - 1) * ((index * 0.381966) % 1))).scrollIntoViewIfNeeded();
        const { x, y } = await session.noteheadCenter(Math.floor((count - 1) * ((index * 0.381966) % 1)));
        await session.click(x, y);
        await session.settle();
      };

      const results: Record<string, Sample[]> = { pitch: [], value: [], delete: [], undo: [], paste: [], entry: [] };
      for (let index = 0; index < SAMPLES + WARM_UP; index += 1) {
        const keep = (kind: string, sample: Sample) => { if (index >= WARM_UP) results[kind]!.push(sample); };
        await place(index);
        keep('pitch', await timed('ArrowUp'));
        await session.settle();
        // A longer value needs room behind the note; the last one of the score has none and stays as it is.
        const longer = index % 2 === 0 ? await timed('5', 3000).catch(() => null) : null;
        keep('value', longer ?? await timed('3'));
        await session.settle();
        keep('undo', await timed('Control+z'));
        await session.settle();
        await page.keyboard.press('Control+c');
        keep('delete', await timed('Delete'));
        await session.settle();
        keep('paste', await timed('Control+v'));
        await session.settle();
      }
      await place(1);
      await page.keyboard.press('n');
      await page.keyboard.press('4');
      await session.settle();
      for (let index = 0; index < SAMPLES + WARM_UP; index += 1) {
        const sample = await timed('cdefgab'[index % 7]!);
        if (index >= WARM_UP) results.entry!.push(sample);
        await session.settle();
      }

      const rows = Object.entries(results).map(([kind, samples]) => {
        const shown = samples.map((sample) => sample.shown);
        const reasons = new Map<string, number>();
        samples.forEach(({ how }) => reasons.set(how, (reasons.get(how) ?? 0) + 1));
        return { kind, median: Math.round(median(shown)), p95: Math.round(p95(shown)), drawnP95: Math.round(p95(samples.map((sample) => sample.drawn))), how: Object.fromEntries(reasons) };
      });
      rows.forEach((row) => console.log(`latency ${view} ${notes} ${row.kind.padEnd(6)} median ${row.median} p95 ${row.p95} drawn ${row.drawnP95} ${JSON.stringify(row.how)}`));
      const out = process.env.NEX_LATENCY_OUTPUT ?? testInfo.outputDir;
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(`${out}/edits-${view}-${notes}.json`, JSON.stringify({ view, notes, rows, results }, null, 2));
      if (process.env.NEX_LATENCY_ENFORCE === '1') expect(rows.filter((row) => row.p95 > EDIT_BUDGET(notes))).toEqual([]);
    });
  }
}
