import { expect, test, type CDPSession, type Page } from '@playwright/test';

/*
 * Notes on a touch screen without a pencil (IP2 in docs/first-class-editor-ledger.md). The touches
 * go through the browser's own input pipeline (CDP), so scrolling, cancels and touch-action are real.
 */

test.use({ hasTouch: true, isMobile: true, viewport: { width: 1032, height: 1376 } });

const note = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>`;
const rest = '<note><rest measure="yes"/><duration>4</duration><voice>1</voice><staff>1</staff></note>';

/** One bar of four quarters, then empty bars. */
function score(bars: number, first = note('C', 5) + note('D', 5) + note('E', 5) + note('F', 5), clef = '<sign>G</sign><line>2</line>', fifths = 0) {
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${
    Array.from({ length: bars }, (_, index) => `<measure number="${index + 1}">${index === 0
      ? `<attributes><divisions>1</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef>${clef}</clef></attributes>${first}`
      : rest}</measure>`).join('')
  }</part></score-partwise>`;
}

async function boot(page: Page, xml: string) {
  await page.addInitScript((source) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml: source, filename: 'finger-entry.musicxml' }));
    document.addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('nex-note-native', 'nex-note-ios'));
  }, xml);
  await page.goto('/nex-note-app/');
  await expect(page.getByTestId('export-menu')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-edit-map-measure-count', /^[1-9]\d*$/);
  await page.getByTestId('pencil-focus-toggle').tap();
  await expect(page.getByTestId('touch-keyboard')).toBeVisible();
  await expect(page.getByTestId('score-viewport')).toHaveAttribute('data-finger-entry', 'true');
  await drawn(page);
}

async function drawn(page: Page) {
  await expect(page.getByTestId('score-canvas')).not.toHaveAttribute('aria-busy', 'true');
  await page.waitForTimeout(250);
}

/** The entered music: `C4 q`, chords as `C4+E4 q`, rests as `r w`, bars split by `|`. */
const music = (page: Page) => page.evaluate(() => {
  const xml = (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml?: string } }).__NEX_NOTE_E2E_STATE__?.xml ?? '';
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  return Array.from(parsed.querySelectorAll('measure')).map((measure) => {
    const events: string[] = [];
    for (const entry of Array.from(measure.querySelectorAll('note'))) {
      const text = (name: string) => entry.querySelector(name)?.textContent ?? '';
      const alter = { '1': '#', '-1': 'b' }[text('alter')] ?? '';
      if (!entry.querySelector('pitch')) { events.push('r'); continue; }
      const pitch = `${text('step')}${alter}${text('octave')}`;
      if (entry.querySelector('chord')) events[events.length - 1] += `+${pitch}`;
      else events.push(`${pitch}${{ whole: 'w', half: 'h', eighth: 'e', '16th': 's' }[text('type')] ?? ''}${entry.querySelector('dot') ? '.' : ''}`);
    }
    return events.join(' ');
  }).join(' | ');
});

type Point = { x: number; y: number };
class Fingers {
  constructor(private cdp: CDPSession) {}
  static async on(page: Page) { return new Fingers(await page.context().newCDPSession(page)); }
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point, id) => ({ ...point, id })) });
  }
  down(...points: Point[]) { return this.send('touchStart', points); }
  move(...points: Point[]) { return this.send('touchMove', points); }
  up(...left: Point[]) { return this.send('touchEnd', left); }
  async slide(from: Point[], to: Point[], steps = 8) {
    for (let step = 1; step <= steps; step += 1) {
      await this.move(...from.map((point, index) => ({
        x: point.x + ((to[index]!.x - point.x) * step) / steps, y: point.y + ((to[index]!.y - point.y) * step) / steps,
      })));
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  }
}

/** A place in a bar: `along` its width, `steps` half spaces under the top line. */
async function placeIn(page: Page, bar: number, along: number, steps: number): Promise<Point> {
  return page.evaluate(({ bar, along, steps }) => {
    const measure = document.querySelectorAll<SVGGElement>('[data-testid="score-canvas"] .vf-measure')[bar - 1]!;
    const lines = Array.from(measure.querySelectorAll<SVGPathElement>('.vf-stave path, .vf-stave rect, path'))
      .map((line) => line.getBoundingClientRect()).filter((box) => box.width > 30 && box.height < 3).sort((a, b) => a.top - b.top);
    const top = lines[0]!;
    const space = lines[1]!.top - top.top;
    return { x: top.left + top.width * along, y: top.top + top.height / 2 + (steps * space) / 2 };
  }, { bar, along, steps });
}

const key = (page: Page, midi: number) => page.locator(`[data-midi="${midi}"]`);
/** One note after the other: keys that go down within CHORD_WINDOW_MS (100 ms) of each other are a chord. */
async function play(page: Page, midi: number) {
  await page.waitForTimeout(150);
  await key(page, midi).tap();
}
const tool = (page: Page, name: string) => page.locator(`[data-touch-tool="${name}"]`);

test('the keys write a melody with values, a rest, a sign and a chord, and the last note goes away', async ({ page }) => {
  await boot(page, score(3, rest));
  const fingers = await Fingers.on(page);
  await tool(page, 'value-4').tap();
  await play(page, 60);
  await play(page, 62);
  await tool(page, 'value-8').tap();
  await play(page, 64);
  await tool(page, 'rest').tap();
  await tool(page, 'value-4').tap();
  await tool(page, 'flat').tap();
  await play(page, 71);
  await expect.poll(() => music(page)).toBe('C4 D4 E4e r Bb4 | r | r');
  await expect(tool(page, 'flat')).toHaveAttribute('aria-pressed', 'false');

  // Three fingers at once.
  const at = await Promise.all([60, 64, 67].map(async (midi) => {
    const box = (await key(page, midi).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height - 20 };
  }));
  await page.waitForTimeout(150);
  await fingers.down(...at);
  await fingers.up();
  await expect.poll(() => music(page)).toMatch(/^C4 D4 E4e r Bb4 \| C4\+E4\+G4 r/);

  await tool(page, 'take-back').tap();
  await expect.poll(() => music(page)).toMatch(/^C4 D4 E4e r Bb4 \| r/);
  await tool(page, 'take-back').tap();
  await expect.poll(() => music(page)).toMatch(/^C4 D4 E4e r r/);
  // The input goes on at the place of the note that was taken back.
  await tool(page, 'dot').tap();
  await tool(page, 'value-2').tap();
  await tool(page, 'dot').tap();
  await tool(page, 'value-4').tap();
  await play(page, 72);
  await expect.poll(() => music(page)).toMatch(/^C4 D4 E4e r C5/);
});

test('the keys go on past the last bar', async ({ page }) => {
  await boot(page, score(1, rest));
  await tool(page, 'value-2').tap();
  for (const midi of [60, 62, 64, 65, 67]) await play(page, midi);
  await expect.poll(() => music(page)).toMatch(/^C4h D4h \| E4h F4h \| G4h/);
});

test('the keyboard follows the clef and spells in the key', async ({ page }) => {
  await boot(page, score(2, rest, '<sign>F</sign><line>4</line>', -3));
  await expect(page.getByTestId('touch-piano')).toHaveAttribute('data-lowest-octave', '2');
  await tool(page, 'value-4').tap();
  await play(page, 51);
  await expect.poll(() => music(page)).toMatch(/^Eb3/);
});

test('a resting finger shows the loupe above it and writes the note where it is lifted', async ({ page }) => {
  await boot(page, score(3));
  const fingers = await Fingers.on(page);
  await tool(page, 'value-4').tap();
  const start = await placeIn(page, 2, 0.2, 4);
  await fingers.down(start);
  const loupe = page.getByTestId('pitch-loupe');
  await expect(loupe).toBeVisible();
  await expect(loupe).toHaveCount(1);
  await expect(loupe).toHaveAttribute('data-loupe-pitch', 'B4');
  await expect(loupe).toHaveAttribute('data-loupe-staff-step', '4');
  await expect(loupe).toContainText('Bar 2, beat 1');
  const box = (await loupe.boundingBox())!;
  const covered = box.x < start.x + 24 && box.x + box.width > start.x - 24 && box.y < start.y + 24 && box.y + box.height > start.y - 24;
  expect(covered, 'the loupe is clear of the fingertip').toBe(false);
  expect(await music(page)).toBe('C5 D5 E5 F5 | r | r');

  const end = await placeIn(page, 2, 0.2, 1);
  await fingers.slide([start], [end]);
  await expect(loupe).toHaveAttribute('data-loupe-pitch', 'E5');
  await expect(loupe).toHaveAttribute('data-loupe-staff-step', '1');
  await page.screenshot({ path: 'test-results/finger-entry/loupe.png' });
  await fingers.up();
  await expect(loupe).toHaveCount(0);
  await expect.poll(() => music(page)).toMatch(/^C5 D5 E5 F5 \| E5 r/);
});

test('a finger held on a note gives it the armed value, as a click does (FB18)', async ({ page }) => {
  const half = (step: string) => note(step, 5).replace('<duration>1', '<duration>2').replace('quarter', 'half');
  await boot(page, score(2, half('C') + half('E')));
  const fingers = await Fingers.on(page);
  await tool(page, 'value-8').tap();
  await drawn(page);
  const box = (await page.locator('[data-testid="score-canvas"] .vf-notehead').nth(1).boundingBox())!;
  await fingers.down({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/finger-entry/held-on-note.png' });
  expect(await music(page)).toBe('C5h E5h | r');
  await fingers.up();
  await expect.poll(() => music(page)).toMatch(/^C5h E5e r/);
  await expect(page.getByTestId('pitch-loupe')).toHaveCount(0);
});

test('a finger beside a barline still holds a note of the bar it is in', async ({ page }) => {
  await boot(page, score(3));
  const fingers = await Fingers.on(page);
  const end = await placeIn(page, 2, 1, 4);
  await fingers.down({ x: end.x - 5, y: end.y });
  await expect(page.getByTestId('pitch-loupe')).toContainText('Bar 2, beat');
  await fingers.up();
  await expect.poll(() => music(page)).toMatch(/^C5 D5 E5 F5 \| [^|]*B4[^|]*\| r$/);
  // And at its beginning, which moves when the note before it is drawn.
  await expect.poll(() => page.evaluate(() => (
    document.querySelectorAll('[data-testid="score-canvas"] .vf-measure')[1]!.querySelectorAll('.vf-stavenote').length
  ))).toBeGreaterThan(1);
  await drawn(page);
  const start = await placeIn(page, 3, 0, 4);
  await fingers.down({ x: start.x + 4, y: start.y });
  await expect(page.getByTestId('pitch-loupe')).toContainText('Bar 3, beat 1');
  // It stays that bar's note while the finger, still beside the barline, looks for the pitch.
  const from = { x: start.x + 4, y: start.y };
  await fingers.slide([from], [{ x: from.x, y: (await placeIn(page, 3, 0, 2)).y }]);
  await expect(page.getByTestId('pitch-loupe')).toContainText('D5');
  await fingers.up();
  await expect.poll(() => music(page)).toMatch(/^C5 D5 E5 F5 \| [^|]*B4[^|]*\| D5 r/);
});

test('WF197: the score listens for the lift without a gap while a finger holds a note', async ({ page }) => {
  // A listener exchanged between two listeners of one lift never hears it. That moment comes by chance, on a
  // busy page; that listeners are exchanged at all does not.
  await page.addInitScript(() => {
    const exchanged: string[] = [];
    Object.assign(window, { exchanged });
    const remove = window.removeEventListener.bind(window) as (type: string, ...rest: unknown[]) => void;
    Object.assign(window, { removeEventListener: (type: string, ...rest: unknown[]) => {
      if (type === 'pointerup' || type === 'pointercancel') exchanged.push(type);
      remove(type, ...rest);
    } });
  });
  await boot(page, score(3));
  const fingers = await Fingers.on(page);
  const place = await placeIn(page, 2, 0.5, 4);
  await page.evaluate(() => { (window as unknown as { exchanged: string[] }).exchanged.length = 0; });
  await fingers.down(place);
  await expect(page.getByTestId('pitch-loupe')).toContainText('B4');
  await fingers.slide([place], [{ x: place.x, y: (await placeIn(page, 2, 0.5, 2)).y }]);
  await expect(page.getByTestId('pitch-loupe')).toContainText('D5');
  expect(await page.evaluate(() => (window as unknown as { exchanged: string[] }).exchanged)).toEqual([]);
  await fingers.up();
  await expect.poll(() => music(page)).toMatch(/^C5 D5 E5 F5 \| [^|]*D5[^|]*\| r$/);
});

test('a second finger and a cancel let go of the held note', async ({ page }) => {
  await boot(page, score(3));
  const fingers = await Fingers.on(page);
  const before = await music(page);
  const start = await placeIn(page, 2, 0.2, 4);
  await fingers.down(start);
  await expect(page.getByTestId('pitch-loupe')).toBeVisible();
  await fingers.down(start, { x: start.x + 200, y: start.y + 200 });
  await expect(page.getByTestId('pitch-loupe')).toHaveCount(0);
  await fingers.up();
  await page.waitForTimeout(400);
  expect(await music(page)).toBe(before);
});

test('a tap writes nothing and moves the cursor, where the next key writes', async ({ page }) => {
  await boot(page, score(4));
  const before = await music(page);
  const third = await placeIn(page, 3, 0.6, 3);
  await page.touchscreen.tap(third.x, third.y);
  await expect(page.locator('[data-caret-measure]')).toHaveAttribute('data-caret-measure', '3');
  expect(await music(page)).toBe(before);
  await tool(page, 'value-4').tap();
  await play(page, 67);
  await expect.poll(() => music(page)).toMatch(/^C5 D5 E5 F5 \| r \| G4 r/);

  // On a written note the next key replaces it.
  await drawn(page);
  const head = (await page.locator('[data-testid="score-canvas"] .vf-notehead').nth(1).boundingBox())!;
  await page.touchscreen.tap(head.x + head.width / 2, head.y + head.height / 2);
  await expect(page.locator('[data-caret-measure]')).toHaveAttribute('data-caret-measure', '1');
  await play(page, 69);
  await expect.poll(() => music(page)).toMatch(/^C5 A4 E5 F5 \|/);
});

test('a tap on a rest in a bar of rests means that rest, and a whole note fills the bar (FB24)', async ({ page }) => {
  const restOf = (duration: number, type: string) => `<note><rest/><duration>${duration}</duration><voice>1</voice><type>${type}</type><staff>1</staff></note>`;
  const rests = restOf(1, '16th').repeat(6) + restOf(2, 'eighth') + restOf(8, 'half');
  await boot(page, score(3, rests).replace('<divisions>1<', '<divisions>4<').replaceAll('<duration>4</duration>', '<duration>16</duration>'));
  const drawnRests = () => page.evaluate(() => Array.from(document.querySelector('[data-testid="score-canvas"] .vf-measure')!.querySelectorAll('.vf-stavenote')).map((element) => {
    const box = element.getBoundingClientRect();
    const blue = Array.from(element.querySelectorAll('path')).some((path) => /26, 86, 219/.test(getComputedStyle(path).fill));
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, blue };
  }).sort((left, right) => left.x - right.x));
  const caret = page.getByTestId('note-input-caret');
  const beats = ['0/16', '1/16', '2/16', '3/16', '4/16', '5/16', '6/16', '8/16'];
  for (const index of [7, 5, 2, 0]) {
    const place = (await drawnRests())[index]!;
    await page.touchscreen.tap(place.x, place.y);
    await expect(caret).toHaveAttribute('data-caret-timestamp', beats[index]!);
    // The blue rest is the tapped one, and the caret stands beside it.
    await expect.poll(async () => (await drawnRests()).findIndex((entry) => entry.blue)).toBe(index);
    expect(Math.abs((await caret.boundingBox())!.x - place.x)).toBeLessThan(20);
  }
  await tool(page, 'value-1').tap();
  await play(page, 60);
  await expect.poll(() => music(page)).toMatch(/^C4w \| r \| r/);
});

test('a swipe over the staff scrolls and writes nothing', async ({ page }) => {
  await boot(page, score(120));
  const fingers = await Fingers.on(page);
  const before = await music(page);
  const viewport = page.getByTestId('score-viewport');
  const scrolled = () => page.evaluate(() => {
    let top = 0;
    for (let element: Element | null = document.querySelector('[data-testid="score-viewport"]'); element; element = element.parentElement) top += element.scrollTop;
    return top;
  });
  const box = (await viewport.boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height * 0.8 };
  await fingers.down(from);
  await fingers.slide([from], [{ x: from.x, y: from.y - 400 }], 16);
  await page.waitForTimeout(500);
  await fingers.up();
  await expect.poll(scrolled).toBeGreaterThan(200);
  await expect(page.getByTestId('pitch-loupe')).toHaveCount(0);
  expect(await music(page)).toBe(before);

  // Two fingers that move together scroll as well.
  const top = await scrolled();
  const pair = [{ x: box.x + 300, y: box.y + 200 }, { x: box.x + 420, y: box.y + 200 }];
  await fingers.down(pair[0]!);
  await fingers.down(...pair);
  await fingers.slide(pair, pair.map((point) => ({ x: point.x, y: point.y + 160 })), 16);
  await fingers.up();
  await expect.poll(scrolled).toBeLessThan(top - 100);
  expect(await music(page)).toBe(before);
});

test('two fingers zoom the score and write nothing', async ({ page }) => {
  await boot(page, score(12));
  const fingers = await Fingers.on(page);
  const before = await music(page);
  const staffWidth = () => page.locator('[data-testid="score-canvas"] .vf-notehead').first().evaluate((head) => head.getBoundingClientRect().width);
  const width = await staffWidth();
  const box = (await page.getByTestId('score-viewport').boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + 300 };
  const apart = (by: number) => [{ x: middle.x - by, y: middle.y }, { x: middle.x + by, y: middle.y }];
  await fingers.down(apart(100)[0]!);
  await fingers.down(...apart(100));
  await fingers.slide(apart(100), apart(190), 12);
  await fingers.up();
  await drawn(page);
  await expect.poll(staffWidth).toBeGreaterThan(width * 1.4);
  expect(await music(page)).toBe(before);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1), 'the page itself is not zoomed').toBe(1);
});

async function pen(page: Page, type: string, point: Point, buttons = 1) {
  await page.getByTestId('score-viewport').dispatchEvent(type, {
    bubbles: true, composed: true, cancelable: true, pointerId: 92, pointerType: 'pen', clientX: point.x, clientY: point.y, buttons, button: 0, isPrimary: true,
  });
}

test('once a pencil is used, only the pencil writes, until the fingers are asked for again', async ({ page }) => {
  await boot(page, score(3));
  const fingers = await Fingers.on(page);
  await tool(page, 'value-4').tap();
  const place = await placeIn(page, 2, 0.2, 4);
  await pen(page, 'pointerdown', place);
  // The hand lands beside the pencil during its very first stroke.
  await fingers.down({ x: place.x + 120, y: place.y + 60 });
  await page.waitForTimeout(400);
  await fingers.up();
  await pen(page, 'pointerup', place, 0);
  await expect.poll(() => music(page)).toMatch(/^C5 D5 E5 F5 \| B4 r[ r]* \| r$/);
  const written = await music(page);
  await expect(page.getByTestId('touch-keyboard')).toHaveCount(0);
  await expect(page.getByTestId('pencil-tools')).toBeVisible();
  await drawn(page);

  const other = await placeIn(page, 3, 0.3, 4);
  await fingers.down(other);
  await page.waitForTimeout(500);
  await expect(page.getByTestId('pitch-loupe')).toHaveCount(0);
  await fingers.up();
  expect(await music(page)).toBe(written);

  await page.getByTestId('write-with-fingers').tap();
  await expect(page.getByTestId('touch-keyboard')).toBeVisible();
  await expect(page.getByTestId('pencil-tools')).toHaveCount(0);
  await drawn(page);
  const again = await placeIn(page, 3, 0.3, 4);
  await fingers.down(again);
  await expect(page.getByTestId('pitch-loupe')).toBeVisible();
  await fingers.up();
  await expect.poll(() => music(page)).not.toBe(written);
});

test('a pencil that comes near takes the note out of the hand', async ({ page }) => {
  await boot(page, score(3));
  const fingers = await Fingers.on(page);
  const before = await music(page);
  const place = await placeIn(page, 2, 0.2, 4);
  await fingers.down(place);
  await expect(page.getByTestId('pitch-loupe')).toBeVisible();
  await pen(page, 'pointermove', { x: place.x - 80, y: place.y }, 0);
  await expect(page.getByTestId('pitch-loupe')).toHaveCount(0);
  await fingers.up();
  await page.waitForTimeout(300);
  expect(await music(page)).toBe(before);
});

test('the keyboard and its tools fit the window in both orientations', async ({ page }) => {
  await boot(page, score(12));
  for (const size of [{ width: 1032, height: 1376 }, { width: 1376, height: 1032 }, { width: 744, height: 1133 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    const board = (await page.getByTestId('touch-keyboard').boundingBox())!;
    expect(board.y + board.height).toBeLessThanOrEqual(size.height + 1);
    expect(board.height).toBeLessThan(size.height * 0.32);
    for (const name of ['value-1', 'take-back', 'octave-down', 'octave-up']) {
      const box = (await tool(page, name).boundingBox())!;
      expect(box.x, `${name} at ${size.width}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} at ${size.width}`).toBeLessThanOrEqual(size.width);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    expect((await key(page, 60).boundingBox())!.width).toBeGreaterThanOrEqual(48);
    await page.screenshot({ path: `test-results/finger-entry/keyboard-${size.width}.png` });
  }
});
