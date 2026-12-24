import { expect, test, type Page } from '@playwright/test';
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

const SIXTEENTHS = 'CDEFGAGF'.repeat(2).split('').map((step) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>16th</type></note>`).join('');
const sixteenths = (bars: number) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${
  Array.from({ length: bars }, (_, index) => `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${SIXTEENTHS}</measure>`).join('')
}</part></score-partwise>`;
const DENSE = sixteenths(13);

const drawn = (page: Page) => expect(page.getByTestId('score-canvas')).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });

for (const view of ['continuous-vertical', 'page'] as const) {
  test(`FB5: two fingers on the touchpad zoom by what they do, at the pointer (${view})`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    // Long enough that there is room to scroll wherever the zoom puts the bar.
    await EntrySession.boot(page, testInfo, { xml: sixteenths(60) });
    const viewport = page.getByTestId('score-viewport');
    if (view === 'page') {
      await page.locator('select').filter({ has: page.locator('option[value="page"]') }).selectOption('page');
      await expect(page.locator('.nex-page-canvas')).toBeVisible();
      await page.waitForTimeout(300);
      await drawn(page);
    }
    const zoom = page.getByLabel('Zoom percent');
    if (view === 'page') {
      // Already wider than the window, so that there is room to scroll sideways.
      await zoom.fill('150');
      await zoom.press('Enter');
      await expect.poll(() => viewport.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeGreaterThan(20);
      await page.waitForTimeout(300);
      await drawn(page);
    }
    const start = Number(await zoom.inputValue());
    await viewport.evaluate((node) => { node.scrollTo(200, 500); });
    const box = (await viewport.boundingBox())!;
    const pointer = { x: Math.round(box.x + box.width * 0.6), y: Math.round(box.y + box.height * 0.5) };
    /** The notehead nearest to the pointer, by its place among all of them, and where it is from there. */
    const nearest = () => page.evaluate(({ x, y }) => (
      [...document.querySelectorAll('[data-testid="score-canvas"] .vf-notehead')].map((head, index) => {
        const rect = head.getBoundingClientRect();
        return { index, x: rect.x + rect.width / 2 - x, y: rect.y + rect.height / 2 - y };
      }).sort((left, right) => Math.hypot(left.x, left.y) - Math.hypot(right.x, right.y))[0]
    ), pointer);
    // On a note: the bar under the pointer is what stays, and lines above and below it break anew.
    const target = await nearest();
    pointer.x = Math.round(pointer.x + target.x);
    pointer.y = Math.round(pointer.y + target.y);
    await page.mouse.move(pointer.x, pointer.y);
    const before = await nearest();
    const session = await page.context().newCDPSession(page);
    // A pinch arrives as many small wheel events; at one step each it ran to 300 %.
    await session.send('Input.synthesizePinchGesture', { ...pointer, scaleFactor: 1.5, relativeSpeed: 60, gestureSourceType: 'mouse' });
    await expect.poll(async () => Number(await zoom.inputValue()) / start).toBeGreaterThan(1.3);
    const scale = Number(await zoom.inputValue()) / start;
    expect(scale).toBeLessThan(1.7);
    await drawn(page);
    await expect(page.locator('[data-testid="score-viewport"] [style*="scale("]')).toHaveCount(0);
    const head = (await page.locator('[data-testid="score-canvas"] .vf-notehead').nth(before.index).boundingBox())!;
    expect(Math.abs(head.y + head.height / 2 - pointer.y - before.y * scale), 'the note stays at the height of the pointer').toBeLessThan(12);
    // The endless view breaks its lines anew; a page stays the same page.
    if (view === 'page') expect(Math.abs(head.x + head.width / 2 - pointer.x - before.x * scale), 'and beside it').toBeLessThan(12);
    else expect(head.x + head.width).toBeLessThan(box.x + box.width);
  });
}

test('FB6: "Transpose in Bb" works without an AI provider, and Undo takes it back', async ({ page }, testInfo) => {
  // An address where nothing answers: a request that needs the provider fails, whatever this computer has.
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postDataJSON();
    await route.continue({ postData: JSON.stringify({ ...body, provider: 'ollama', aiSettings: { ollamaBaseUrl: 'http://127.0.0.1:9' } }) });
  });
  const session = await EntrySession.boot(page, testInfo, { xml: EMPTY_EIGHT_BARS });
  await session.keys('N 5 c d Escape');
  const before = await notes(session);
  expect(before).toHaveLength(2);
  const showPanel = page.getByTitle('Show panel');
  if (await showPanel.isVisible()) await showPanel.click();
  await page.getByRole('button', { name: 'AI assistant', exact: true }).click();
  const input = page.locator('[data-chat-panel="true"] textarea');
  await input.fill('Transpose in Bb');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-chat-panel="true"]')).toContainText('from C major to Bb major: 2 semitones down');
  await expect.poll(async () => (await notes(session)).map((line) => line.split(' ')[1][0])).toEqual(['B', 'C']);
  await page.locator('[data-testid="score-viewport"]').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => notes(session)).toEqual(before);
});

test('FB3: at 100 % the score has the size of the print, and two bars of sixteenths fit a line', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: DENSE });
  const staves = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="score-canvas"] .vf-stave')].map((stave) => {
    const lines = [...stave.querySelectorAll('path')].map((path) => path.getBoundingClientRect()).filter((rect) => rect.width > 20 && rect.height < 3);
    return { top: Math.round(lines[0].y), height: Math.max(...lines.map((line) => line.y)) - Math.min(...lines.map((line) => line.y)) };
  }));
  // 7 mm at 96 px to the inch, as MuseScore draws it.
  expect((await staves())[0].height).toBeCloseTo(26.5, 0);
  const tops = (await staves()).map((stave) => stave.top);
  expect(tops.filter((top) => top === tops[0]).length).toBeGreaterThanOrEqual(2);
});

test('FB7: staff lines and notes stay on the sheet at every zoom and beside the navigator', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await EntrySession.boot(page, testInfo, { xml: DENSE });
  const outside = () => page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const sheet = canvas.getBoundingClientRect();
    const staves = [...canvas.querySelectorAll('.vf-stave')].map((stave) => stave.getBoundingClientRect());
    const end = Math.max(...staves.map((stave) => stave.right));
    return {
      lines: staves.filter((stave) => stave.right > sheet.right + 1).length,
      notes: [...canvas.querySelectorAll('.vf-notehead')].filter((head) => head.getBoundingClientRect().right > end + 1).length,
    };
  });
  const zoom = page.getByLabel('Zoom percent');
  for (const value of ['100', '200', '300']) {
    await zoom.fill(value);
    await zoom.press('Enter');
    await page.waitForTimeout(200);
    await drawn(page);
    expect(await outside(), `${value} %`).toEqual({ lines: 0, notes: 0 });
  }
  await page.getByTestId('score-viewport').focus();
  // The second score of a session: the first drawing of it had no viewport to watch (DS11).
  await page.keyboard.press('Control+w');
  await page.getByRole('button', { name: 'New score', exact: true }).click();
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').first()).toBeVisible();
  await page.getByRole('button', { name: 'Navigator', exact: true }).first().click();
  await expect(page.getByTestId('score-navigator')).toBeVisible();
  await page.waitForTimeout(400);
  await drawn(page);
  expect(await outside(), 'beside the navigator').toEqual({ lines: 0, notes: 0 });
});
