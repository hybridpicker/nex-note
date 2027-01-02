import { expect, test, type Page } from '@playwright/test';

type Point = [x: number, y: number];

const note = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${note('G', 4)}${note('A', 4)}${note('B', 4)}${note('D', 5)}</measure><measure number="2"><note><rest measure="yes"/><duration>16</duration><voice>1</voice></note></measure><measure number="3">${note('C', 5)}${note('C', 5)}${note('C', 5)}${note('C', 5)}</measure></part></score-partwise>`;

const line = (from: Point, to: Point, steps = 12): Point[] => Array.from({ length: steps + 1 }, (_, index) => [
  from[0] + ((to[0] - from[0]) * index) / steps, from[1] + ((to[1] - from[1]) * index) / steps,
]);
const HEAD: Point[] = [[-0.5, 0.3], [0.5, -0.3], [-0.45, 0.4], [0.55, -0.2], [-0.35, 0.45], [0.5, 0]];
const head = (x: number, y: number) => HEAD.slice(1).flatMap(([dx, dy], index) => line([x + HEAD[index]![0], y + HEAD[index]![1]], [x + dx, y + dy], 5));

async function boot(page: Page) {
  await page.addInitScript((score) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml: score, filename: 'handwriting.musicxml' }));
  }, xml);
  await page.goto('/nex-note-app/');
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-edit-map-measure-count', /^[1-9]\d*$/);
  await page.getByTestId('score-viewport').focus();
  await page.keyboard.press('Escape');
}

/** The staff lines and noteheads as they stand on the screen. */
async function drawing(page: Page) {
  // The page takes its width once more after it opened.
  let last = '';
  await expect.poll(async () => {
    const before = last;
    last = JSON.stringify(await measureDrawing(page));
    return before === last;
  }, { intervals: [400] }).toBe(true);
  return measureDrawing(page);
}

function measureDrawing(page: Page) {
  return page.evaluate(() => {
    const heads = [...document.querySelectorAll('[data-testid="score-canvas"] .vf-notehead')].map((element) => element.getBoundingClientRect())
      .map((box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }));
    // G4 lies on the second line from below, D5 on the second from above: two spaces apart.
    const space = (heads[0]!.y - heads[3]!.y) / 2;
    return { heads, space, top: heads[3]!.y - space };
  });
}

/** Handwriting opens in its own window; these tests write directly on the page. */
async function writeOnPage(page: Page) {
  await page.getByRole('button', { name: 'Write on the page' }).click();
  await expect(page.getByTestId('handwriting-layer')).toBeVisible();
}

async function openHandwriting(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('handwriting');
  await page.keyboard.press('Enter');
  await writeOnPage(page);
}

async function drawWithMouse(page: Page, stroke: Point[]) {
  await page.mouse.move(...stroke[0]!);
  await page.mouse.down();
  for (const point of stroke.slice(1)) await page.mouse.move(...point);
  await page.mouse.up();
}

async function drawWithPen(page: Page, stroke: Point[]) {
  await page.evaluate((points) => {
    const layer = document.querySelector('[data-handwriting]')!;
    const send = (type: string, [clientX, clientY]: number[]) => layer.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: 'pen', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX, clientY,
    }));
    // A pointer made by a script cannot be captured.
    (layer as HTMLElement).setPointerCapture = () => undefined;
    send('pointerdown', points[0]!);
    points.slice(1).forEach((point) => send('pointermove', point));
    send('pointerup', points[points.length - 1]!);
  }, stroke);
}

const music = (page: Page) => page.evaluate(() => {
  const score = (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml?: string } }).__NEX_NOTE_E2E_STATE__?.xml ?? '';
  return [...new DOMParser().parseFromString(score, 'application/xml').querySelectorAll('measure')].map((bar) => [...bar.querySelectorAll('note')].map((entry) => (
    `${entry.querySelector('rest') ? 'r' : `${entry.querySelector('step')!.textContent}${entry.querySelector('octave')!.textContent}`}:${entry.querySelector('type')?.textContent ?? 'bar'}${entry.querySelector('dot') ? '.' : ''}`
  )).join(' '));
});

const FIRST = 'G4:quarter A4:quarter B4:quarter D5:quarter';

test('the mouse strikes a note out, and one undo brings it back', async ({ page }) => {
  await boot(page);
  const printed = await drawing(page);
  await openHandwriting(page);
  // A hand needs larger staves than the page has.
  await expect.poll(async () => (await measureDrawing(page)).space).toBeGreaterThan(17);
  const { heads, space } = await drawing(page);
  await drawWithMouse(page, line([heads[1]!.x - 1.2 * space, heads[1]!.y + 0.5 * space], [heads[1]!.x + 1.2 * space, heads[1]!.y - 0.5 * space]));
  await expect(page.getByTestId('handwriting-ink')).toHaveCount(1);
  await expect.poll(async () => (await music(page))[0]).toBe('G4:quarter r:quarter B4:quarter D5:quarter');
  await expect(page.getByTestId('handwriting-ink')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await music(page))[0]).toBe(FIRST);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('handwriting-layer')).toHaveCount(0);
  await expect.poll(async () => (await measureDrawing(page)).space).toBeCloseTo(printed.space, 0);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 1366, height: 1024 } });

  test('the pencil writes in an empty bar, dots a printed note and says when it read nothing', async ({ page }) => {
    await boot(page);
    await page.getByTestId('handwriting-toggle').click();
    await writeOnPage(page);
    await expect(page.getByTestId('handwriting-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await measureDrawing(page)).space).toBeGreaterThan(17);
    const { heads, space, top } = await drawing(page);
    const from = heads[3]!.x; const room = heads[4]!.x - from;
    const at = (part: number, y: number, dx = 0): Point => [from + room * part + dx * space, top + y * space];
    const drawn = (x: number, y: number, up: boolean): Point[][] => [
      head(0, 0).map(([dx, dy]) => at(x, y + dy, dx)), up ? line(at(x, y, 0.55), at(x, y - 3.4, 0.6)) : line(at(x, y, -0.5), at(x, y + 3.4, -0.55)),
    ];
    const middle = 0.6;
    for (const stroke of [...drawn(middle - 0.12, 3, true), ...drawn(middle + 0.12, 1.5, false)]) await drawWithPen(page, stroke);
    await expect.poll(async () => (await music(page))[1]).toBe('G4:quarter C5:quarter r:half');
    expect((await music(page))[0]).toBe(FIRST);

    const now = await drawing(page);
    const dot: Point = [now.heads[1]!.x + 1.4 * now.space, now.heads[1]!.y - 0.1 * now.space];
    await drawWithPen(page, [dot, [dot[0] + 1.2, dot[1] + 1], [dot[0] + 0.3, dot[1] + 1.5]]);
    await expect.poll(async () => (await music(page))[0]).toBe('G4:quarter A4:quarter. B4:eighth D5:quarter');

    const far: Point = [now.heads[0]!.x, now.top + 30 * now.space];
    await drawWithPen(page, line(far, [far[0] + 20, far[1] + 4]));
    await expect(page.getByTestId('handwriting-message')).toBeVisible();

    await page.getByTestId('pencil-focus-toggle').click();
    await expect(page.getByTestId('handwriting-layer')).toHaveCount(0);
  });

  test('notes written one after another follow each other without rests between them', async ({ page }) => {
    await boot(page);
    await page.getByTestId('handwriting-toggle').click();
    await writeOnPage(page);
    await expect.poll(async () => (await measureDrawing(page)).space).toBeGreaterThan(17);
    for (const [index, y] of [3, 2.5, 2, 1.5].entries()) {
      const now = await drawing(page);
      const x = index === 0 ? now.heads[3]!.x + 0.6 * (now.heads[4]!.x - now.heads[3]!.x) : now.heads[3 + index]!.x + 3.5 * now.space;
      const at = ([dx, dy]: Point): Point => [x + dx * now.space, now.top + (y + dy) * now.space];
      await drawWithPen(page, head(0, 0).map(at));
      await drawWithPen(page, line([0.55, 0], [0.6, -3.4]).map(at));
      const written = ['G4', 'A4', 'B4', 'C5'].slice(0, index + 1).map((name) => `${name}:quarter`).join(' ');
      await expect.poll(async () => (await music(page))[1]!.replace(/( r:\w+)+$/, '')).toBe(written);
    }
  });

  test('two fingers zoom while the pencil writes by hand', async ({ page }) => {
    await boot(page);
    await page.getByTestId('handwriting-toggle').click();
    await writeOnPage(page);
    await expect.poll(async () => (await measureDrawing(page)).space).toBeGreaterThan(17);
    const before = await drawing(page);
    await page.evaluate(() => {
      const layer = document.querySelector('[data-handwriting]')!;
      const send = (type: string, pointerId: number, clientX: number) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType: 'touch', clientX, clientY: 420 }));
      send('pointerdown', 11, 500); send('pointerdown', 12, 700);
      for (let step = 1; step <= 10; step += 1) { send('pointermove', 11, 500 - 6 * step); send('pointermove', 12, 700 + 6 * step); }
      send('pointerup', 11, 440); send('pointerup', 12, 760);
    });
    await expect.poll(async () => (await measureDrawing(page)).space).toBeGreaterThan(before.space * 1.2);
    await expect(page.getByTestId('handwriting-ink')).toHaveCount(0);
  });
});
