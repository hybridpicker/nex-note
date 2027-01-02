import { expect, test } from '@playwright/test';

/** Forty bars of a guitar part with a chord symbol and a diagram over each. */
const bar = (number: number) => `<measure number="${number}">${number === 1 ? '<attributes><divisions>1</divisions><key><fifths>4</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction><sound tempo="144"/></direction>' : ''}
<harmony><root><root-step>E</root-step></root><kind>major</kind><frame><frame-strings>6</frame-strings><frame-frets>4</frame-frets><first-fret>12</first-fret><frame-note><string>6</string><fret>12</fret></frame-note><frame-note><string>4</string><fret>14</fret></frame-note></frame></harmony>
${'<note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>'.repeat(4)}</measure>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${Array.from({ length: 40 }, (_, index) => bar(index + 1)).join('')}</part></score-partwise>`;

test('the view that follows playback does not cut off the chords over the staff', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 620 });
  await page.addInitScript((xml) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename: 'chords.musicxml' }));
  }, XML);
  await page.goto('/');
  await expect(page.locator('[data-measure-number]').first()).toBeVisible({ timeout: 30_000 });

  /** How far the chord over this bar stands below the upper edge of the view. */
  const chordBelowEdge = (measureNumber: number) => page.evaluate((number) => {
    const view = document.querySelector('[data-testid="score-viewport"]')!.getBoundingClientRect();
    const bars = [...document.querySelectorAll(`[data-measure-number="${number}"]`)].map((element) => element.getBoundingClientRect());
    const staff = bars.find((box) => box.width > 0)!;
    const chords = [...document.querySelectorAll('[data-testid="score-viewport"] svg text')]
      .filter((element) => element.textContent?.trim() === 'E').map((element) => element.getBoundingClientRect())
      .filter((box) => box.left >= staff.left - 20 && box.left < staff.right && box.top < staff.top + 10);
    return Math.max(...chords.map((box) => box.top)) - view.top;
  }, measureNumber);

  const state = () => page.evaluate(() => (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { playbackState?: string } }).__NEX_NOTE_E2E_STATE__?.playbackState);
  for (const measureNumber of [1, 20]) {
    expect(await page.evaluate((number) => (window as typeof window & { __NEX_NOTE_E2E_SELECT_NOTE__?: (locator: object) => boolean })
      .__NEX_NOTE_E2E_SELECT_NOTE__?.({ measureNumber: number, staffIndex: 1, timestampNum: 0, timestampDen: 4 }), measureNumber)).toBe(true);
    await page.waitForTimeout(500);
    await page.keyboard.press('Space');
    await expect.poll(state, { timeout: 20_000 }).toBe('playing');
    await page.waitForTimeout(1_200);
    expect(await chordBelowEdge(measureNumber), `bar ${measureNumber}`).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `test-results/follow-${measureNumber}.png` });
    await page.keyboard.press('Space');
    await expect.poll(state).not.toBe('playing');
  }
});

test('the stage view shows the score alone, turns by whole systems, plays and leaves the score as it was', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.addInitScript((xml) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename: 'chords.musicxml' }));
  }, XML);
  await page.goto('/');
  await expect(page.locator('[data-measure-number]').first()).toBeVisible({ timeout: 30_000 });
  const read = () => page.evaluate(() => {
    const state = (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { playbackState?: string; xml?: string } }).__NEX_NOTE_E2E_STATE__;
    return { playing: state?.playbackState === 'playing', xml: state?.xml };
  });
  const before = (await read()).xml;

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('textbox').first().fill('stage view');
  await page.keyboard.press('Enter');
  const stage = page.getByTestId('stage-view');
  await expect(stage).toBeVisible();
  await expect(stage.locator('[data-layout-system-guide]').first()).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId('app-header')).toHaveCount(0);
  await expect(page.locator('.nex-bottom-bar')).toBeHidden();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/stage-1.png' });

  const view = stage.getByTestId('score-viewport');
  const top = () => view.evaluate((element) => element.scrollTop);
  expect(await top()).toBe(0);
  await page.keyboard.press('ArrowRight');
  await expect.poll(top).toBeGreaterThan(100);
  await page.screenshot({ path: 'test-results/stage-2.png' });
  await page.keyboard.press('PageUp');
  await expect.poll(top).toBe(0);

  // Keys that write or change notes in the editor do nothing here.
  for (const key of ['n', 'c', 'Delete', 'ArrowUp', 'r']) await page.keyboard.press(key);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await read()).playing, { timeout: 20_000 }).toBe(true);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await read()).playing).toBe(false);

  const size = () => stage.locator('[data-measure-number="1"]').first().evaluate((element) => element.getBoundingClientRect().height);
  const small = await size();
  await page.keyboard.press('+');
  await expect.poll(size).toBeGreaterThan(small);

  await page.keyboard.press('Escape');
  await expect(stage).toHaveCount(0);
  await expect(page.getByTestId('app-header')).toBeVisible();
  await expect(page.locator('.nex-zoom-value input')).toHaveValue('100');
  expect((await read()).xml).toBe(before);
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1032, height: 1376 } });

  test('the stage view opens with a button, and taps turn', async ({ page }) => {
    const long = XML.replace('</part>', `${Array.from({ length: 60 }, (_, index) => bar(index + 41)).join('')}</part>`);
    await page.addInitScript((xml) => {
      localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename: 'chords.musicxml' }));
      document.addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('nex-note-native', 'nex-note-ios'));
    }, long);
    await page.goto('/');
    await expect(page.locator('[data-measure-number]').first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('stage-open').tap();
    const stage = page.getByTestId('stage-view');
    await expect(stage.locator('[data-layout-system-guide]').first()).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(800);
    const top = () => stage.getByTestId('score-viewport').evaluate((element) => element.scrollTop);
    await page.touchscreen.tap(800, 700);
    await expect.poll(top).toBeGreaterThan(100);
    await page.screenshot({ path: 'test-results/stage-tablet.png' });
    await page.touchscreen.tap(120, 700);
    await expect.poll(top).toBe(0);
    await stage.getByTestId('stage-controls').getByRole('button').last().tap();
    await expect(stage).toHaveCount(0);
  });
});
