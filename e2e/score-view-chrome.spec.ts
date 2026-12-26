import { expect, test } from '@playwright/test';
import { EntrySession } from './support/entry-session';

/* DS2 of docs/first-class-editor-ledger.md: header, toolbar and status bar after board screen 02. */

const NOTES = ['C', 'D', 'E', 'F'].map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`).join('');
const TUNE = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${NOTES}</measure></part></score-partwise>`;

test('DS2: note values and signs of the toolbar change the selected note', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1586, height: 992 });
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const tools = page.getByTestId('quick-note-tools');
  const status = page.locator('.nex-bottom-bar').getByTestId('selection-status');
  await session.clickNotehead(1);
  await expect(status).toHaveAttribute('data-status-beat', '2');
  await tools.locator('[data-quick-tool="sharp"]').click();
  await expect(status).toHaveAttribute('data-status-pitch', 'D♯5');
  await tools.locator('[data-quick-tool="value-8"]').click();
  await expect(status).toHaveAttribute('data-status-value', 'eighth');
  await expect(tools.locator('[data-quick-tool="value-8"]')).toHaveAttribute('aria-pressed', 'true');
});

test('DS2: settings wait behind the gear, exports in one menu, and nothing is cut off', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: TUNE });
  const header = page.getByTestId('app-header');
  for (const width of [1024, 1280, 1586]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await header.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  }
  await expect(page.locator('#nex-note-language')).toBeHidden();
  await header.getByTestId('header-overflow-trigger').click();
  await expect(page.locator('#nex-note-language')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#nex-note-language')).toBeHidden();
  await header.getByTestId('export-menu').click();
  await expect(page.getByRole('menuitem')).toHaveText([/^Print or save as PDF/, /^MusicXML/, /^MIDI/, /^Audio/, /^ABC notation/, /^Practice pack/, /^Save as/, /project/i]);
});

test('DS4: the layout mode shows the pages with their setup, and writing brings the old view back', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1586, height: 992 });
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const mode = (name: string) => page.getByTestId('workspace-modes').getByRole('button', { name });
  const view = page.getByLabel('Score view mode');
  const before = await view.inputValue();
  await mode('Layout').click();
  await expect(view).toHaveValue('page');
  await expect(page.getByTestId('left-notation-sidebar')).toBeHidden();
  const panel = page.getByTestId('page-layout-panel');
  await panel.getByRole('button', { name: 'Landscape' }).click();
  await panel.getByLabel('Left margin').fill('30');
  const sheet = () => page.getByTestId('score-canvas').locator('svg').first().evaluate((svg) => { const box = svg.getBoundingClientRect(); return box.width > box.height; });
  await expect.poll(sheet).toBe(true);
  await expect.poll(() => session.xml()).toMatch(/<left-margin>171\.\d+<\/left-margin>/);
  await page.getByTitle(/^Undo/).click();
  await expect(panel.getByLabel('Left margin')).not.toHaveValue('30');

  await page.keyboard.press('n');
  await expect(mode('Write')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('note-input-bar')).toBeVisible();
  await expect(view).toHaveValue(before);
});

test('the playback mode shows the mixer, and the toolbar opens and closes it', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1586, height: 992 });
  await EntrySession.boot(page, testInfo, { xml: TUNE });
  await page.getByTestId('workspace-modes').getByRole('button', { name: 'Playback' }).click();
  await expect(page.getByTestId('quick-note-tools')).toHaveCount(0);
  const mute = page.getByTestId('playback-panel').getByTitle('Mute');
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  // The mixer closes and opens from the toolbar, and keeps what was set.
  const button = page.locator('[data-panel-button="mixer"]');
  await button.click();
  await expect(page.getByTestId('playback-panel')).toHaveCount(0);
  await button.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
});

for (const locale of ['de', 'en', 'fr', 'es', 'zh']) {
  test(`DS14: nothing in the header touches anything else in ${locale} at 1024, 1120, 1280 and 1440 px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await EntrySession.boot(page, testInfo, { xml: TUNE, url: `/nex-note-app/?locale=${locale}`, name: 'Evening Song for Flute.musicxml', screenshots: false });
    // The dot for "saved" appears with the first edit.
    await session.clickNotehead(1);
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('save-state')).toHaveAttribute('data-save-state', 'saved');
    const found: string[] = [];
    for (const width of [1024, 1120, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      found.push(...await page.getByTestId('app-header').evaluate((header, at) => {
        const frame = header.getBoundingClientRect();
        const parts = [...header.querySelectorAll<HTMLElement>('button, [data-testid="save-state"], img')]
          .filter((element) => element.checkVisibility())
          .map((element) => ({ name: element.dataset.testid ?? element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.tagName, box: element.getBoundingClientRect(), clipped: element.scrollWidth - element.clientWidth, element }))
          .sort((a, b) => a.box.left - b.box.left);
        const faults: string[] = [];
        parts.forEach((part, index) => {
          if (part.box.left < frame.left || part.box.right > frame.right) faults.push(`${at}: ${part.name} leaves the header`);
          const next = parts[index + 1];
          if (next && next.box.left - part.box.right < 2) faults.push(`${at}: ${part.name} and ${next.name} are ${Math.round(next.box.left - part.box.right)} px apart`);
        });
        const name = header.querySelector<HTMLElement>('.nex-score-name .truncate');
        if (!name || name.clientWidth < 64) faults.push(`${at}: ${name?.clientWidth ?? 0} px are left for the name of the score`);
        return faults;
      }, width));
      if (process.env.NEX_E2E_PICTURES) await page.getByTestId('app-header').screenshot({ path: `${process.env.NEX_E2E_PICTURES}/header-${locale}-${width}.png` });
    }
    expect(found).toEqual([]);
  });
}
