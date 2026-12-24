import { expect, test } from '@playwright/test';
import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { EntrySession } from './support/entry-session';

/* FB1 to FB8 of docs/first-class-editor-ledger.md: what the test of the Mac app on 2026-12-24 found. */

const EMPTY_EIGHT_BARS = scoreXml({ beats: 4, beatType: 4, measures: 8, parts: [{ ...TREBLE }] });

/** Every note of the first voice as `value` and `pitch`, without rests. */
async function notes(session: EntrySession) {
  return (await session.core()).score.parts[0].staves[0].measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events))
    .flatMap((event) => (event.kind === 'note' ? [`${event.durationType} ${event.pitch.step}${event.pitch.octave}`] : []));
}

test('FB1: a half note clicked over the quarter of the click before replaces it, as in MuseScore', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: EMPTY_EIGHT_BARS });
  await session.keys('N 5');
  const box = (await session.measureBox(1))!;
  const x = box.x + box.width * 0.6;
  await session.click(x, box.y + box.height * 0.6);
  await session.settle();
  await expect.poll(() => notes(session)).toHaveLength(1);
  const head = await session.noteheadCenter(0);
  await session.keys('6');
  await session.move(head.x + 1, head.y - 16);
  const preview = page.getByTestId('ghost-note-preview');
  await expect(preview).toContainText('Half note');
  await expect(preview).toContainText('Replace');
  await session.click(head.x, head.y - 15);
  await session.settle();
  const written = await notes(session);
  expect(written).toHaveLength(1);
  expect(written[0]).toContain('half');
});

test('FB1: the preview of a chord tone names the value of the chord it joins', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: EMPTY_EIGHT_BARS });
  await session.keys('N 5 c 6');
  const head = await session.noteheadCenter(0);
  await page.keyboard.down('Alt');
  await session.move(head.x, head.y - 20);
  const preview = page.getByTestId('ghost-note-preview');
  await expect(preview).toContainText('Add to chord');
  await expect(preview).toContainText('Quarter note');
  await expect(preview).not.toContainText('Half note');
  await session.click(head.x, head.y - 20, { modifiers: ['Alt'] });
  await page.keyboard.up('Alt');
  await session.settle();
  const written = await notes(session);
  expect(written).toHaveLength(2);
  expect(written.every((line) => line.startsWith('quarter'))).toBe(true);
});

test('FB2: opening a MuseScore file names it at once, and a stopped converter is explained', async ({ page }) => {
  await page.goto('/nex-note-app?locale=en');
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  await page.route('**/api/convert-pdf', async (route) => {
    await new Promise((done) => { setTimeout(done, 600); });
    await route.fulfill({ status: 500, json: { error: 'libc++abi: mutex lock failed', reason: 'musescore-stopped' } });
  });
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __seen: string[] }).__seen = seen;
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="embed-status"]')?.textContent?.trim();
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'invented.mscz', mimeType: 'application/zip', buffer: Buffer.from('PK') });
  const problem = page.getByTestId('embed-error');
  await expect(problem).toContainText('MuseScore stopped while it converted invented.mscz');
  await expect(problem).not.toContainText(/libc|mutex/);
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(seen[0]).toBe('Opening invented.mscz…');
  expect(seen).toContain('Converting score file…');
});

test('FB2: a file dropped on an open score opens', async ({ page }) => {
  await page.goto('/nex-note-app?locale=en');
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'first.musicxml', mimeType: 'application/xml', buffer: Buffer.from(createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['piano'], title: 'First' })),
  });
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').first()).toBeVisible();
  const second = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['piano'], title: 'Second' });
  const drag = (type: string) => page.evaluate(([name, music]) => {
    const data = new DataTransfer();
    data.items.add(new File([music], 'second.musicxml'));
    return !document.querySelector('[data-testid="score-viewport"]')!
      .dispatchEvent(new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer: data }));
  }, [type, second]);
  expect(await drag('dragover'), 'the app takes the file, not the browser').toBe(true);
  await expect(page.locator('.start-drop')).toBeVisible();
  expect(await drag('drop')).toBe(true);
  await expect(page.locator('.start-drop')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (
    (window as unknown as { __NEX_NOTE_E2E_STATE__?: { filename: string } }).__NEX_NOTE_E2E_STATE__?.filename
  ))).toMatch(/^second\./);
});

test('FB3: opening a score leaves its line breaks alone and fills the lines', async ({ page }) => {
  // Three instruments with five staves, one break of the user before bar 9.
  const parts = [{ ...TREBLE, name: 'Guitar' }, { ...TREBLE, id: 'P2', name: 'Piano' }, { ...TREBLE, id: 'P3', name: 'Bass' }];
  const music = scoreXml({ beats: 4, beatType: 4, measures: 13, parts }).replace(/(<measure number="9"[^>]*>)/, '$1<print new-system="yes"/>');
  await page.route('**/api/convert-pdf', (route) => route.fulfill({ json: { xml: music, filename: 'invented.mxl' } }));
  await page.goto('/nex-note-app?locale=en');
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'invented.mscz', mimeType: 'application/zip', buffer: Buffer.from('PK') });
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').first()).toBeVisible();
  const breaks = await page.evaluate(() => {
    const xml = (window as unknown as { __NEX_NOTE_E2E_STATE__: { xml: string } }).__NEX_NOTE_E2E_STATE__.xml;
    const part = new DOMParser().parseFromString(xml, 'application/xml').querySelector('part')!;
    return [...part.querySelectorAll('print[new-system="yes"], print[new-page="yes"]')].map((print) => print.parentElement!.getAttribute('number'));
  });
  expect(breaks).toEqual(['9']);
  const systems = await page.evaluate(() => new Set([...document.querySelectorAll('[data-testid="score-canvas"] .vf-stave')]
    .map((stave) => Math.round(stave.getBoundingClientRect().top))).size / 3);
  expect(systems, 'lines for 13 empty bars').toBeLessThanOrEqual(5);
});
