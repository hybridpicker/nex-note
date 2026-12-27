import { expect, test, type Page } from '@playwright/test';

import { JOB_KEYS } from '../test/support/job-keys';
import { EntrySession } from './support/entry-session';
import { LayoutKeyboard } from './support/layout-keys';
import { Pointer } from './support/pointer';

/* WF36: the clefs with an 8 or a 15, from the palette and typed, on the page as in the file. */
const QUARTET = JOB_KEYS.find((entry) => entry.id === 'J4')!.end;
const clefs = (xml: string, part: string) => [...(new RegExp(`<part id="${part}">[\\s\\S]*?</part>`).exec(xml)?.[0] ?? '').matchAll(/<clef\b[^>]*>([\s\S]*?)<\/clef>/g)]
  .map(([, clef]) => clef!.replace(/<[^>]*>|\s+/g, ' ').trim().replace(/ +/g, ' '));
/** How many outlines each clef of the page has: the clef and its 8, or the 5 of its 15. */
const outlines = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="score-canvas"] .vf-clef')].map((clef) => clef.querySelectorAll('path').length));
const notes = (bars: string[]) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">${bars.map((clef, index) => `<measure number="${index + 1}"><attributes>${index ? '' : '<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>'}${clef}</attributes>${'<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>'.repeat(4)}</measure>`).join('')}</part></score-partwise>`;
const clef = (sign: string, line: number, octaves: number) => `<clef><sign>${sign}</sign><line>${line}</line>${octaves ? `<clef-octave-change>${octaves}</clef-octave-change>` : ''}</clef>`;

test('WF36: the palette sets the clef of the selected part only, and takes the 8 away with it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: QUARTET });
  await session.clickNotehead(0);
  const before = { first: clefs(await session.xml(), 'P1'), second: clefs(await session.xml(), 'P2') };
  const mouse = new Pointer(session);
  await mouse.palette('Clefs', /^Treble clef 15ma alta$/);
  for (const name of ['Treble clef', 'Treble clef 8va alta', 'Treble clef 8va bassa', 'Alto clef', 'Tenor clef', 'Bass clef', 'Bass clef 8va alta', 'Bass clef 8va bassa']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect.poll(async () => clefs(await session.xml(), 'P1')[0]).toBe('G 2 2');
  await mouse.palette('Clefs', /^Treble clef$/);
  await expect.poll(async () => clefs(await session.xml(), 'P1')).toEqual(before.first);
  expect(clefs(await session.xml(), 'P2')).toEqual(before.second);
});

test('WF36: a clef is typed with its number and drawn with it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: notes([clef('G', 2, 0), '']) });
  const keyboard = new LayoutKeyboard(page, 'us');
  await session.clickNotehead(4);
  await keyboard.press('Alt+Shift+c');
  for (const letter of 'bass') await keyboard.press(letter);
  for (const token of ['Space', '8', 'v', 'b', 'Enter']) await keyboard.press(token);
  await expect.poll(async () => clefs(await session.xml(), 'P1')).toEqual(['G 2', 'F 4 -1']);
  await session.settle();
  await expect.poll(() => outlines(page)).toContain(2);
});

test('WF36: a file with an 8 or a 15 at any clef opens and shows them', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: notes([clef('C', 3, -1), clef('C', 4, -1), clef('F', 4, 1), clef('G', 2, 2), clef('F', 4, -2)]) });
  await expect.poll(async () => outlines(page)).toEqual([2, 2, 2, 2, 2]);
});

test('DS15: the keys in the New Score dialog have their names in the language of the app', async ({ page }) => {
  await page.goto('/nex-note-app/?locale=de');
  await expect(page.getByTestId('welcome-screen')).toBeVisible({ timeout: 15_000 });
  const keyboard = new LayoutKeyboard(page, 'de');
  for (const token of ['Cmd+n', ...'flute', 'Enter', 'Enter']) await keyboard.press(token);
  const list = page.locator('select').filter({ has: page.locator('option[value="b-flat-major"]') });
  await expect(list.locator('option[value="b-flat-major"]')).toHaveText('B-Dur');
  await expect(list.locator('option[value="f-sharp-minor"]')).toHaveText('fis-Moll');
});
