import { expect, test, type Page } from '@playwright/test';

type Point = [x: number, y: number];

const rest = '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>';
const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${['G', 'A', 'B', 'G'].map(quarter).join('')}</measure><measure number="2">${rest}</measure><measure number="3">${rest}</measure></part></score-partwise>`;

const line = (from: Point, to: Point, steps = 12): Point[] => Array.from({ length: steps + 1 }, (_, index) => [
  from[0] + ((to[0] - from[0]) * index) / steps, from[1] + ((to[1] - from[1]) * index) / steps,
]);
const HEAD: Point[] = [[-0.5, 0.3], [0.5, -0.3], [-0.45, 0.4], [0.55, -0.2], [-0.35, 0.45], [0.5, 0]];
const head = (x: number, y: number) => HEAD.slice(1).flatMap(([dx, dy], index) => line([x + HEAD[index]![0], y + HEAD[index]![1]], [x + dx, y + dy], 5));
const note = (x: number, y: number) => [head(x, y), line([x + 0.55, y], [x + 0.6, y - 3.4])];
const slash = (x: number) => [line([x - 1, 3], [x + 1, 1.1])];

/** Draws in staff spaces of a bar of the window. */
async function write(page: Page, bar: number, strokes: Point[][], pointerType = 'pen') {
  await page.evaluate(({ bar, strokes, pointerType }) => {
    const surface = document.querySelector('[data-testid="handwriting-surface"]')! as SVGSVGElement;
    const origin = surface.getBoundingClientRect();
    const place = (document.querySelectorAll('[data-testid="pad-bar"]')[bar] as SVGGElement).dataset;
    const [left, top, space] = [origin.left + Number(place.left), origin.top + Number(place.top), Number(place.space)];
    surface.setPointerCapture = () => undefined;
    for (const stroke of strokes) {
      const send = (type: string, [x, y]: number[]) => surface.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1,
        clientX: left + x! * space, clientY: top + y! * space,
      }));
      send('pointerdown', stroke[0]!);
      stroke.slice(1).forEach((point) => send('pointermove', point));
      send('pointerup', stroke[stroke.length - 1]!);
    }
  }, { bar, strokes, pointerType });
}

const readings = (page: Page) => page.getByTestId('pad-event').evaluateAll((events) => events.map((event) => event.getAttribute('data-read')).join(' '));
const music = (page: Page) => page.evaluate(() => {
  const score = (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml?: string } }).__NEX_NOTE_E2E_STATE__?.xml ?? '';
  return [...new DOMParser().parseFromString(score, 'application/xml').querySelectorAll('measure')].map((bar) => [...bar.querySelectorAll('note')].map((entry) => (
    `${entry.querySelector('rest') ? 'r' : entry.querySelector('notehead')?.textContent === 'slash' ? 'slash' : `${entry.querySelector('step')!.textContent}${entry.querySelector('alter')?.textContent === '1' ? '#' : ''}${entry.querySelector('octave')!.textContent}`}:${entry.querySelector('type')?.textContent ?? 'bar'}`
  )).join(' '));
});
/** The first bar has music: it is shown before the empty ones. */
const PRINTED = '16@6 16@5 16@4 16@6';
const FIRST = 'G4:quarter A4:quarter B4:quarter G4:quarter';
const SLASHES = 'slash:quarter slash:quarter slash:quarter slash:quarter';

for (const [name, viewport] of [['landscape', { width: 1366, height: 1024 }], ['portrait', { width: 1024, height: 1366 }]] as const) {
  test.describe(name, () => {
    test.use({ hasTouch: true, viewport });
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((score) => {
        localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml: score, filename: 'pad.musicxml' }));
      }, xml);
      await page.goto('/nex-note-app/');
      await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('handwriting-toggle').click();
      await expect(page.getByTestId('pad-target')).toHaveText('Bar 1');
    });

    test('ink stays and is read at once, goes into the score in one step, and the window moves on', async ({ page }, info) => {
      const surface = page.getByTestId('handwriting-surface');
      const before = await surface.boundingBox();
      await write(page, 1, slash(3));
      await expect.poll(() => readings(page)).toBe(`${PRINTED} slash16`);
      await write(page, 1, [slash(8), slash(13), slash(18)].flat());
      await expect.poll(() => readings(page)).toBe(`${PRINTED} slash16 slash16 slash16 slash16`);
      await write(page, 2, [...note(3, 0), ...note(8, 1.5)]);
      await expect.poll(() => readings(page)).toBe(`${PRINTED} slash16 slash16 slash16 slash16 16@0 16@3`);
      // Nothing moves, and the score is untouched until the writer says so.
      expect(await surface.boundingBox()).toEqual(before);
      await expect(page.getByTestId('handwriting-ink')).toHaveCount(8);
      expect(await music(page)).toEqual([FIRST, 'r:bar', 'r:bar']);
      await page.screenshot({ path: info.outputPath('pad.png') });
      await page.getByTestId('pad-insert').click();
      await expect.poll(() => music(page)).toEqual([FIRST, SLASHES, 'F#5:quarter C5:quarter r:half']);
      await expect(page.getByTestId('handwriting-ink')).toHaveCount(0);
      await expect(page.getByTestId('pad-target')).toHaveText('Bar 3');
      await page.keyboard.press('ControlOrMeta+z');
      await expect.poll(() => music(page)).toEqual([FIRST, 'r:bar', 'r:bar']);
    });

    test('a tap corrects what was read, and the last stroke can be taken back', async ({ page }, info) => {
      await write(page, 1, [...note(3, 3), ...note(9, 2)]);
      await expect.poll(() => readings(page)).toBe(`${PRINTED} 16@6 16@4`);
      await write(page, 1, [[[3, 3]]], 'touch');
      await expect(page.getByTestId('pad-correction')).toBeVisible();
      await page.getByRole('button', { name: 'Higher' }).click();
      await page.getByRole('button', { name: 'Sharp', exact: true }).click();
      await page.screenshot({ path: info.outputPath('correct.png') });
      await expect.poll(() => readings(page)).toBe(`${PRINTED} 16@5sharp 16@4`);
      await page.getByRole('button', { name: 'Slash', exact: true }).click();
      await expect.poll(() => readings(page)).toBe(`${PRINTED} slash16 16@4`);
      await page.getByRole('button', { name: 'Done' }).click();
      // The arrow takes back the three corrections, then the stem and the head.
      for (let step = 0; step < 3; step += 1) await page.getByTestId('pad-undo').click();
      await expect.poll(() => readings(page)).toBe(`${PRINTED} 16@6 16@4`);
      for (let step = 0; step < 2; step += 1) await page.getByTestId('pad-undo').click();
      await expect.poll(() => readings(page)).toBe(`${PRINTED} 16@6`);
      await page.getByTestId('pad-clear').click();
      await expect(page.getByTestId('handwriting-ink')).toHaveCount(0);
      await page.getByTestId('pad-close').click();
      await expect(page.getByTestId('handwriting-pad')).toHaveCount(0);
    });

    test('music that is there is shown and changed, with the pencil and with a tap', async ({ page }, info) => {
      await expect.poll(() => readings(page)).toBe(PRINTED);
      await expect(page.getByTestId('pad-insert')).toBeDisabled();
      const [first, second] = await page.getByTestId('pad-event').evaluateAll((events) => events.map((event) => {
        const head = (event.querySelector('path') as SVGPathElement).getBoundingClientRect();
        const bar = (document.querySelector('[data-testid="pad-bar"]') as SVGGElement).dataset;
        const origin = document.querySelector('[data-testid="handwriting-surface"]')!.getBoundingClientRect();
        return (head.x + head.width / 2 - origin.left - Number(bar.left)) / Number(bar.space);
      }));
      await write(page, 0, [[[first! + 1.2, 3], [first! + 1.25, 3.06]]]);
      await expect.poll(() => readings(page)).toBe('16.@6 8@5 16@4 16@6');
      await write(page, 0, [[[second!, 2.5]]], 'touch');
      await page.getByRole('button', { name: 'Higher' }).click();
      await expect.poll(() => readings(page)).toBe('16.@6 8@4 16@4 16@6');
      await page.getByRole('button', { name: 'Done' }).click();
      await page.screenshot({ path: info.outputPath('printed.png') });
      await page.getByTestId('pad-insert').click();
      await expect.poll(() => music(page)).toEqual(['G4:quarter B4:eighth B4:quarter G4:quarter', 'r:bar', 'r:bar']);
      await expect(page.getByTestId('pad-target')).toHaveText('Bar 1');
    });

    test('an eighth that was read gets its dot', async ({ page }) => {
      await write(page, 1, [...note(3, 2.5), line([3.6, -0.9], [4.6, 0.6])]);
      await expect.poll(() => readings(page)).toBe(`${PRINTED} 8@5`);
      await write(page, 1, [[[4, 2.4]]]);
      await expect.poll(() => readings(page)).toBe(`${PRINTED} 8.@5`);
      await page.getByTestId('pad-insert').click();
      await expect.poll(async () => (await music(page))[1]).toMatch(/^A4:eighth r:/);
    });

    test('a bar that is too long cannot be inserted, and the window says why', async ({ page }) => {
      await write(page, 1, [3, 7, 11, 15, 19].flatMap(slash));
      await expect(page.getByTestId('pad-too-long')).toContainText('5 of 4');
      await expect(page.getByTestId('pad-insert')).toBeDisabled();
    });
  });
}

test('a score with drums only says that there is no staff to write on', async ({ page }) => {
  await page.addInitScript((score) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml: score, filename: 'drums.musicxml' }));
  }, xml.replace('<sign>G</sign><line>2</line>', '<sign>percussion</sign>'));
  await page.goto('/nex-note-app/');
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('handwriting');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('handwriting-pad')).toContainText('needs a staff with notes');
  await page.getByTestId('handwriting-pad').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('handwriting-pad')).toHaveCount(0);
});
