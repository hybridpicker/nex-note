import { expect, test } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/*
 * The mouse in note input (M5 and SP4 in docs/first-class-editor-ledger.md): a value that is longer
 * than the rest of the bar, and clicks that come faster than the score is drawn.
 */

const note = (step: string, octave: number, duration: number, type: string) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`;
const rest = (duration: number, type: string) => `<note><rest/><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`;
const score = (...bars: string[]) => `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${
  bars.map((bar, index) => `<measure number="${index + 1}">${index === 0 ? '<attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${bar}</measure>`).join('')
}</part></score-partwise>`;

const QUARTERS = note('C', 5, 4, 'quarter') + note('D', 5, 4, 'quarter') + note('E', 5, 4, 'quarter') + note('F', 5, 4, 'quarter');

test('a click with a value longer than the rest of the bar is tied over the barline, and the preview shows it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: score(note('C', 5, 8, 'half') + rest(8, 'half'), rest(16, 'whole')) });
  await session.keys('N 7');
  await session.settle();
  const half = await session.noteheadCenter(0);
  const bar = await session.measureBox(1);
  // The middle of the second half of the bar, at the height of the first note.
  await page.mouse.move(bar.x + bar.width * 0.72, half.y, { steps: 4 });
  await expect.poll(() => session.ghost()).toMatchObject({ measure: 1, timestamp: '8/16', mode: 'replace' });
  await session.click(bar.x + bar.width * 0.72, half.y);
  expect(await session.voice()).toEqual(['m1@0 C5 half', 'm1@2 C5 half~', 'm2@0 C5 half', 'm2@2 r half']);
  await session.keys('Control+z');
  expect(await session.voice()).toEqual(['m1@0 C5 half', 'm1@2 r half', 'm2@0 r whole']);
});

test('Shift and a click with a longer value writes over the notes that follow', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: score(QUARTERS, rest(16, 'whole')) });
  await session.keys('N 6');
  await session.settle();
  const second = await session.noteheadCenter(1);
  // One step above the note: its own pitch would only take hold of the note.
  await session.click(second.x, second.y - 5, { modifiers: ['Shift'] });
  // A half from the second beat is written over the middle of the bar, as from the keys.
  const [first, ...rest_] = await session.voice();
  expect(first).toBe('m1@0 C5 quarter');
  const entered = /^m1@1 ([A-G]5) quarter~$/.exec(rest_[0] ?? '')?.[1];
  expect(entered).toBeTruthy();
  expect(rest_.slice(1)).toEqual([`m1@2 ${entered} quarter`, 'm1@3 F5 quarter', 'm2@0 r whole']);
});

test('clicks made while the score is drawn again are entered where they were aimed', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: score(QUARTERS, rest(16, 'whole'), rest(16, 'whole'), rest(16, 'whole')) });
  await session.keys('N 5');
  await session.settle();
  const height = (await session.noteheadCenter(0)).y;
  const bars = [await session.measureBox(2), await session.measureBox(3), await session.measureBox(4)];
  await page.mouse.move(bars[0]!.x + bars[0]!.width * 0.3, height, { steps: 4 });
  await expect.poll(() => session.ghost()).toMatchObject({ measure: 2 });
  // In one task: no drawing can land between them.
  await page.evaluate((points) => {
    for (const { x, y } of points) {
      const target = document.elementFromPoint(x, y)!;
      const init = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true };
      target.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }));
      target.dispatchEvent(new PointerEvent('pointerup', init));
    }
  }, bars.map((bar) => ({ x: bar.x + bar.width * 0.3, y: height })));
  const entered = async () => (await session.voice()).filter((line) => line.includes('C5 quarter') && !line.startsWith('m1'));
  await expect.poll(async () => (await entered()).map((line) => line.slice(0, 2)), { timeout: 15_000 }).toEqual(['m2', 'm3', 'm4']);
});
