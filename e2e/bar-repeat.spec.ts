import { expect, test, type Page } from '@playwright/test';

import { CLARINET_BB, scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const quarters = (steps: string) => steps.split('').map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [
  { ...TREBLE, content: { '1:1': quarters('CDEF'), '2:1': quarters('GFED'), '3:1': quarters('GFED'), '4:1': quarters('CCCC') } },
  { ...CLARINET_BB, content: { '1:1': quarters('EEEE') } },
] });
const run = async (page: Page, query: string, title: RegExp) => {
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill(query);
  await page.getByRole('button', { name: title }).first().click();
};

test('selected bars get the sign %, and a note typed into one takes its place', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const signs = async () => (await session.core()).score.parts.map((part) => part.staves[0]!.measures.map((measure) => measure.measureRepeat ?? 0).join(''));
  await session.clickNotehead(4);
  await session.keys('Control+Shift+ArrowRight Control+Shift+ArrowRight');
  await run(page, 'repeat the bar', /^Repeat the bar before/);
  await expect.poll(signs).toEqual(['0110', '0000']);
  await session.settle();
  await session.shot('signs');

  // The bar can still be reached with the mouse, and the sign with it.
  const second = await session.measureBox(2);
  await session.click(second.x + second.width / 2, second.y + second.height / 4);
  await session.keys('n 5 a');
  await expect.poll(signs).toEqual(['0010', '0000']);
  await session.keys('Escape Control+z Control+z');
  await expect.poll(signs).toEqual(['0000', '0000']);

  await session.keys('Control+Shift+z');
  await expect.poll(signs).toEqual(['0110', '0000']);
  await session.settle();
  const third = await session.measureBox(3);
  await session.click(third.x + third.width / 2, third.y + third.height / 4);
  await session.keys('Delete');
  await expect.poll(signs).toEqual(['0100', '0000']);
});

test('a click on a bar selects its notes on that staff: they move, are copied and deleted', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const bars = async (part: number) => (await session.core()).score.parts[part]!.staves[0]!.measures.map((measure) => (
    measure.voices[0]!.events.map((event) => (event.kind === 'note' ? event.pitch.step : '-')).join('')));
  const first = await session.measureBox(1);
  await session.click(first.x + first.width * 0.7, first.y + first.height - 6);
  await session.shot('bar');
  await session.keys('Alt+Shift+ArrowUp');
  await expect.poll(() => bars(0)).toEqual(['DEFG', 'GFED', 'GFED', 'CCCC']);
  await session.keys('Control+c');
  const last = await session.measureBox(4);
  await session.click(last.x + last.width * 0.66, last.y + 6);
  await session.keys('Control+v');
  await expect.poll(() => bars(0)).toEqual(['DEFG', 'GFED', 'GFED', 'DEFG']);
  await session.click(last.x + last.width * 0.66, last.y + 6);
  await session.keys('Delete');
  await expect.poll(async () => (await bars(0))[3]).toMatch(/^-+$/);
  expect((await bars(1))[0]).toBe('EEEE');
});

test('slashes fill every selected bar', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await session.clickNotehead(0);
  await session.keys('Control+Shift+ArrowRight Control+Shift+ArrowRight');
  await session.keys('Control+/');
  await expect.poll(async () => (await session.xml()).match(/<notehead>slash</g)?.length).toBe(8);
  await session.keys('Control+z');
  await expect.poll(async () => (await session.xml()).includes('slash')).toBe(false);
});

test('Shift from bar to bar stays on the staff, and Delete leaves the other hand alone', async ({ page }, testInfo) => {
  const whole = (step: string, octave: number, staff: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>${staff}</voice><type>whole</type><staff>${staff}</staff></note>`;
  // The left hand of bar 2 has nothing written at all.
  const bars = [1, 2, 3, 4].map((bar) => `<measure number="${bar}">${bar === 1 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>' : ''}${whole('C', 5, 1)}${bar === 2 ? '' : `<backup><duration>4</duration></backup>${whole('C', 3, 2)}`}</measure>`).join('');
  const session = await EntrySession.boot(page, testInfo, { xml: `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${bars}</part></score-partwise>` });
  const click = async (bar: number, staff: number, modifiers: Array<'Shift'> = []) => {
    const box = (await page.locator(`[data-measure-number="${bar}"][data-measure-staff="${staff}"]`).first().boundingBox())!;
    for (const key of modifiers) await page.keyboard.down(key);
    await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.5);
    for (const key of modifiers) await page.keyboard.up(key);
  };
  /** How many bars are marked, and on how many staves. */
  const selected = () => page.locator('[data-selected-measure="true"]').evaluateAll((elements) => [elements.length, new Set(elements.map((element) => Math.round(element.getBoundingClientRect().top))).size]);
  const notesOf = async (octave: number) => ((await session.xml()).match(new RegExp(`<octave>${octave}</octave>`, 'g')) ?? []).length;

  await click(2, 2);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(400);
  expect([await notesOf(5), await notesOf(3)], 'an empty bar has nothing to delete').toEqual([4, 3]);

  await click(1, 1);
  await click(3, 1, ['Shift']);
  await expect.poll(selected).toEqual([3, 1]);
  await click(4, 1, ['Shift']);
  await expect.poll(selected, 'the first bar stays the beginning').toEqual([4, 1]);
  await click(2, 1, ['Shift']);
  await session.shot('range');
  await page.keyboard.press('Delete');
  await expect.poll(async () => [await notesOf(5), await notesOf(3)]).toEqual([2, 3]);
});
