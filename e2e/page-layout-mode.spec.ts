import { expect, test, type Page } from '@playwright/test';
import { EntrySession } from './support/entry-session';

/* DS4 of docs/first-class-editor-ledger.md: pages side by side and the distance of the systems (board screen 04). */

const BARS = 72;
const SCORE = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${Array.from({ length: BARS }, (_, bar) => `<measure number="${bar + 1}">${bar ? `${bar % 4 ? '' : '<print new-system="yes"/>'}` : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${'CDEF'.split('').map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`).join('')}</measure>`).join('')}</part></score-partwise>`;

test.use({ viewport: { width: 1586, height: 992 } });

const mode = (page: Page, name: string) => page.getByTestId('workspace-modes').getByRole('button', { name }).click();
const sheets = (page: Page) => page.getByTestId('score-canvas').locator(':scope > div[id^="osmdCanvasPage"]').evaluateAll((pages) => pages.map((entry) => {
  const { left, top, width } = entry.getBoundingClientRect();
  return { left: Math.round(left), top: Math.round(top), width: Math.round(width) };
}));
const drawn = async (page: Page) => {
  await expect(page.getByTestId('score-canvas')).not.toHaveAttribute('aria-busy', 'true');
  await page.waitForTimeout(300);
};
/** From the last line of each system to the first line of the next one on the same page, in millimetres. */
const systemGaps = (page: Page, which: 'screen' | 'print') => page.evaluate((drawing) => {
  type Staff = { StaffHeight: number; PositionAndShape: { AbsolutePosition: { y: number } } };
  const { osmd } = (window as unknown as { __NEX_NOTE_OSMD__: Record<string, { osmd: { GraphicSheet: { MusicPages: Array<{ MusicSystems: Array<{ StaffLines: Staff[] }> }> } } }> }).__NEX_NOTE_OSMD__[drawing]!;
  return osmd.GraphicSheet.MusicPages.flatMap(({ MusicSystems }) => MusicSystems.slice(1).map((system, index) => {
    const upper = MusicSystems[index]!.StaffLines.at(-1)!;
    // Four spaces are a staff of 7 mm.
    return (system.StaffLines[0]!.PositionAndShape.AbsolutePosition.y - upper.PositionAndShape.AbsolutePosition.y - upper.StaffHeight) * 7 / 4;
  }));
}, which);

test('two pages stand side by side, a click finds its note on the second one, and the writing mode has one column', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: SCORE });
  await mode(page, 'Layout');
  await drawn(page);
  const below = await sheets(page);
  expect(below.length).toBeGreaterThan(1);
  expect(new Set(below.map((sheet) => sheet.left)).size).toBe(1);

  await page.getByLabel('Two pages side by side').check();
  await expect.poll(async () => { const [first, second] = await sheets(page); return second!.top - first!.top; }).toBe(0);
  await drawn(page);
  const [first, second] = await sheets(page);
  expect(second!.left).toBeGreaterThanOrEqual(first!.left + first!.width + 12);
  const viewport = page.getByTestId('score-viewport');
  await expect.poll(() => viewport.evaluate((element) => element.scrollWidth - element.clientWidth), 'both pages fit the width').toBeLessThanOrEqual(1);
  const window = (await viewport.boundingBox())!;
  expect(Math.abs((first!.left - window.x) - (window.x + window.width - second!.left - second!.width)), 'the pair stands in the middle').toBeLessThanOrEqual(16);
  await expect(page.getByTestId('page-position')).toHaveText(/^Page 1–2 of/);

  // The dashed margins lie on both sheets.
  const margins = await page.getByTestId('page-margins').evaluateAll((guides) => guides.map((guide) => Math.round(guide.getBoundingClientRect().left)));
  expect(margins[1]! - margins[0]!).toBe(second!.left - first!.left);

  const head = page.locator('#osmdCanvasPage2 .vf-notehead').first();
  const box = (await head.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const bar = () => page.evaluate(() => (window as unknown as { __NEX_NOTE_E2E_STATE__: { selectedNote: { measureNumber: number; step: string } | null } }).__NEX_NOTE_E2E_STATE__.selectedNote);
  await expect.poll(async () => (await bar())?.step).toBe('C');
  expect((await bar())!.measureNumber).toBeGreaterThan(8);

  await mode(page, 'Write');
  await page.getByLabel('Score view mode').selectOption('page');
  await drawn(page);
  expect(new Set((await sheets(page)).map((sheet) => sheet.left)).size).toBe(1);
  // The choice is remembered.
  await mode(page, 'Layout');
  await expect(page.getByLabel('Two pages side by side')).toBeChecked();
  await expect.poll(async () => { const [one, two] = await sheets(page); return two!.top - one!.top; }).toBe(0);
});

test('the distance of the systems is the one of the field, on screen and in print, and Undo takes it back', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: SCORE });
  await mode(page, 'Layout');
  await drawn(page);
  const automatic = await systemGaps(page, 'screen');
  const pages = (await sheets(page)).length;
  const field = page.getByTestId('page-layout-panel').getByLabel('Distance between systems');
  await expect(field).toHaveValue('auto');
  await field.selectOption('20');
  const near = (gaps: number[], wanted: number) => gaps.every((gap) => Math.abs(gap - wanted) < 0.3);
  await expect.poll(async () => near(await systemGaps(page, 'screen'), 20)).toBe(true);
  expect(await session.xml()).toMatch(/<system-distance>114\.29<\/system-distance>/);
  await field.selectOption('25');
  await expect.poll(async () => near(await systemGaps(page, 'screen'), 25)).toBe(true);
  expect((await sheets(page)).length, 'fewer systems fit a page').toBeGreaterThan(pages);

  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /Print View/i }).click();
  await expect(page.locator('.nex-print-page').first()).toBeVisible();
  await expect.poll(async () => near(await systemGaps(page, 'print'), 25)).toBe(true);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /Print View|Score View|Edit/i }).first().click();

  await page.getByTestId('score-viewport').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => session.xml()).not.toContain('system-distance');
  await expect.poll(async () => Math.round((await systemGaps(page, 'screen'))[0]! * 10)).toBe(Math.round(automatic[0]! * 10));
});
