import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { EntrySession } from './support/entry-session';

/* DS6 to DS9 of docs/first-class-editor-ledger.md: navigator and layout, playback, settings. */

// Two pages by a written break, so that the number does not depend on how close the systems stand.
const TWO_PAGES = readFileSync('test/fixtures/page-corpus/j2.musicxml', 'utf8').replace(/<measure number="9">/g, '$&<print new-page="yes"/>');
const quarter = (step: string, tab = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${tab}</note>`;
const part = (id: string, notes: string) => `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><sound tempo="240"/>${notes}</measure><measure number="2">${notes}</measure></part>`;
const TUNE = quarter('C') + quarter('D') + quarter('E') + quarter('F');
const DUO = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Piano</part-name></score-part></part-list>${part('P1', TUNE)}${part('P2', TUNE)}</score-partwise>`;

const mode = (page: Page, name: string) => page.getByTestId('workspace-modes').getByRole('button', { name }).click();

test.use({ viewport: { width: 1586, height: 992 } });

test('the navigator shows every page and goes there, and margins and breaks can be shown', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: TWO_PAGES });
  await mode(page, 'Layout');
  const navigator = page.getByTestId('score-navigator');
  const pages = navigator.getByRole('button', { name: /^Page \d/ });
  await expect(pages).toHaveCount(2);
  await expect(pages.first().locator('img')).toBeVisible();
  expect(await pages.first().locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  // The page fits the width beside both panels.
  const viewport = page.getByTestId('score-viewport');
  await expect.poll(() => viewport.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await pages.last().click();
  await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
  await expect(page.locator('.nex-bottom-bar')).toContainText('Page 2 of 2');

  await expect(page.getByTestId('page-margins')).toHaveCount(2);
  await page.getByLabel('Show margins').uncheck();
  await expect(page.getByTestId('page-margins')).toHaveCount(0);
});

test('a written break is marked only when breaks are shown', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: DUO.replaceAll('<measure number="2">', '<measure number="2"><print new-system="yes"/>') });
  await mode(page, 'Layout');
  await expect(page.getByTestId('written-break')).toHaveCount(0);
  await page.getByLabel('Show breaks').check();
  await expect(page.locator('[data-testid="written-break"][data-break="system"]')).toHaveCount(1);
});

test('"Remove all breaks" lets the bars fill the lines, and one undo brings the breaks back', async ({ page }, testInfo) => {
  // As a score looks that an earlier version imported with a break for every line of the converter.
  const session = await EntrySession.boot(page, testInfo, { xml: TWO_PAGES.replace(/(<measure number="(?!1")[^>]*>)/g, '$1<print new-system="yes"/>') });
  const written = async () => ((await session.xml()).match(/new-system="yes"/g) ?? []).length;
  const before = await written();
  expect(before).toBeGreaterThan(4);
  await mode(page, 'Layout');
  await page.getByRole('button', { name: 'Remove all breaks' }).click();
  await expect.poll(written).toBe(0);
  await expect(page.getByRole('button', { name: 'Remove all breaks' })).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(written).toBe(before);
});

test('spacing and header of the layout panel change the page', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: DUO });
  await mode(page, 'Layout');
  const panel = page.getByTestId('page-layout-panel');
  const canvas = page.getByTestId('score-canvas');
  const spread = () => canvas.evaluate((element) => {
    const tops = [...element.querySelectorAll('.vf-notehead')].map((head) => head.getBoundingClientRect().top);
    return tops.length ? Math.max(...tops) - Math.min(...tops) : 0;
  });
  await panel.getByRole('button', { name: 'Spacing' }).click();
  await panel.getByRole('button', { name: 'Compact' }).click();
  await expect.poll(() => session.xml()).toMatch(/staff-distance|staffSpacing/i);
  const compact = await spread();
  await panel.getByRole('button', { name: 'Choir' }).click();
  await expect.poll(spread).toBeGreaterThan(compact + 4);

  await panel.getByRole('button', { name: 'Title and header' }).click();
  await panel.getByLabel('Title', { exact: true }).fill('Morning Song');
  await panel.getByLabel('Title', { exact: true }).press('Enter');
  await expect(canvas.getByText('Morning Song')).toBeVisible();
});

test('playback repeats the score, the meters move, and a muted part stays still', async ({ page }) => {
  // Without the entry session: it plays a silent instrument, and the meters need the real sounds.
  await page.addInitScript((xml) => localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename: 'duo.musicxml' })), DUO);
  await page.goto('/?locale=en');
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 20_000 });
  await mode(page, 'Playback');
  const parts = page.getByTestId('mixer-part');
  await expect(parts).toHaveCount(2);
  await parts.last().getByRole('button', { name: 'Mute Piano' }).click();
  await page.getByRole('button', { name: 'Repeat the selected bars, or the whole score' }).click();
  await page.evaluate(() => {
    const peak = { flute: 0, piano: 0 }; (window as unknown as { nexPeak: typeof peak }).nexPeak = peak;
    const width = (index: number) => {
      const bar = document.querySelectorAll('[data-testid="mixer-part"]')[index]?.querySelector<HTMLElement>('[data-testid="level-meter"] .origin-left');
      return Number(/scaleX\(([\d.]+)\)/.exec(bar?.style.transform ?? '')?.[1] ?? 0);
    };
    window.setInterval(() => { peak.flute = Math.max(peak.flute, width(0)); peak.piano = Math.max(peak.piano, width(1)); }, 30);
  });
  await page.getByRole('button', { name: /^Play(?!back)/ }).first().click();
  const viewport = page.getByTestId('score-viewport');
  const measure = () => viewport.getAttribute('data-playback-measure');
  await expect.poll(measure, { timeout: 20_000, intervals: [50] }).toBe('2');
  // Two bars at 240 last two seconds: without the loop bar 1 never comes back.
  await expect.poll(measure, { timeout: 10_000, intervals: [50] }).toBe('1');
  await expect.poll(measure, { timeout: 10_000, intervals: [50] }).toBe('2');
  const peak = await page.evaluate(() => (window as unknown as { nexPeak: { flute: number; piano: number } }).nexPeak);
  expect(peak.flute).toBeGreaterThan(0.1);
  expect(peak.piano).toBe(0);
  await page.getByRole('button', { name: 'Stop repeating' }).click();
  await expect(viewport).toHaveAttribute('data-playback-active', 'false', { timeout: 10_000 });
});

test('the settings show every area, apply at once and give the focus back', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: DUO });
  const gear = page.getByTestId('header-overflow-trigger');
  await gear.click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Playback' }).click();
  const loop = dialog.getByRole('switch', { name: /^Repeat/ });
  await loop.check();
  await dialog.getByRole('slider', { name: 'Master volume' }).fill('0.5');
  await expect(dialog).toContainText('−6 dB');
  await dialog.getByRole('button', { name: 'Note input' }).click();
  const hear = dialog.getByRole('switch', { name: 'Hear notes while writing' });
  const before = await hear.isChecked();
  await hear.click();
  await expect(hear).toBeChecked({ checked: !before });
  await dialog.getByRole('button', { name: 'AI assistant' }).click();
  const provider = dialog.getByTestId('provider-selector');
  await provider.getByRole('button', { name: /Ollama/ }).click();
  await provider.getByTitle('Add custom model').click();
  await provider.getByPlaceholder('model:tag').fill('llama3:8b');
  await provider.getByPlaceholder('model:tag').press('Enter');
  await expect(provider.getByTitle('llama3:8b')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Manual' })).toHaveAttribute('href', /user-manual/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(gear).toBeFocused();
  await mode(page, 'Playback');
  await expect(page.getByRole('button', { name: 'Stop repeating' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('playback-panel').getByRole('slider', { name: 'Master volume' })).toHaveValue('0.5');

  await gear.click();
  await dialog.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await dialog.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByPlaceholder('Search keyboard shortcuts')).toBeFocused();
});

test('a click on the score draws no frame, the Tab key still does', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: DUO });
  const viewport = page.getByTestId('score-viewport');
  const frame = () => viewport.evaluate((element) => (document.activeElement === element ? getComputedStyle(element).outlineStyle : 'no focus'));
  await session.clickNotehead(1);
  await expect.poll(frame).toBe('none');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect.poll(frame).toBe('solid');
});

test('a selected fret number takes the colour, its white box does not', async ({ page }, testInfo) => {
  const tab = '<notations><technical><string>2</string><fret>1</fret></technical></notations>';
  const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines></staff-details></attributes>${quarter('C', tab).repeat(4)}</measure></part></score-partwise>`;
  await EntrySession.boot(page, testInfo, { xml });
  const note = page.getByTestId('score-canvas').locator('.vf-tabnote').first();
  await note.click();
  await expect.poll(() => note.locator('text').first().evaluate((text) => (text as SVGElement).style.fill)).not.toBe('');
  expect(await note.locator('rect').evaluateAll((boxes) => boxes.map((box) => (box as SVGElement).style.fill))).not.toContain(await note.locator('text').first().evaluate((text) => (text as SVGElement).style.fill));
});

test('the view follows the wheel in a score opened after another one was closed', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: TWO_PAGES });
  await page.keyboard.press('Control+w');
  await page.getByRole('button', { name: 'New score', exact: true }).click();
  const viewport = page.getByTestId('score-viewport');
  await expect(viewport.locator('.vf-stave').first()).toBeVisible();
  const zoom = page.getByLabel('Zoom percent');
  const before = Number(await zoom.inputValue());
  await viewport.hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(before);
});
