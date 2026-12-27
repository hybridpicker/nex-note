import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { EntrySession } from './support/entry-session';

/* WF55 to WF67 and PG73 of docs/first-class-editor-ledger.md: what two copyists found around the score in rounds 2 and 3. */
const blank = (more = {}) => createNewScoreXml({ ...createDefaultNewScoreDraft(), title: 'Harbour', instrumentIds: ['flute', 'clarinet-bb', 'cello'], measureCount: 24, ...more });
const PICKUP = { pickup: { enabled: true, beats: 1, beatType: 4 } };
const status = (page: Page) => page.locator('.nex-bottom-bar').getByTestId('selection-status');
const viewport = (page: Page) => page.getByTestId('score-viewport');

test('WF55 and WF56: Find and the playback count the bars as the page does, the pickup is bar 0', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank(PICKUP) });
  for (const [typed, shown] of [['12', '12'], ['0', '0'], ['1', '1']] as const) {
    await session.keys('Cmd+f');
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await expect(status(page)).toContainText(`Bar ${shown},`);
    await page.keyboard.press('Escape');
  }
  await session.keys('Cmd+f');
  await page.keyboard.type('12');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await expect(page.locator('.nex-bottom-bar')).toContainText(/Bar 1[234](?!\d)/);
  await expect(page.locator('.nex-bottom-bar')).not.toContainText('Measure');
  await page.keyboard.press('Space');
});

test('WF57: every New Score begins afresh, with the keys in the first field', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  for (let round = 0; round < 2; round += 1) {
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: /^New/ }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement!.tagName))).toBe(true);
    // The copyist left it on its last page; the next one opened there for a moment and lost the focus.
    await dialog.getByRole('button', { name: /Score information|Information/ }).first().click();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('WF59 and WF67: Cmd+P prints the pages, Escape and a button leave the print view', async ({ page }, testInfo) => {
  await page.addInitScript(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed += 1; }; });
  const session = await EntrySession.boot(page, testInfo, { xml: blank() });
  await session.keys('Cmd+p');
  await expect(page.locator('.nex-print-preview .vf-stave').first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.nex-print-preview')).toHaveCount(0);
  await expect(page.getByTestId('score-canvas')).toBeVisible();
  await session.keys('Cmd+p');
  await page.locator('.nex-print-preview-shell').getByRole('button', { name: 'Back to edit view' }).click();
  await expect(page.locator('.nex-print-preview')).toHaveCount(0);
});

test('WF61: with a part on the page the export offers it as a file of its own', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  const partsIn = async (item: RegExp) => {
    await page.getByTestId('export-menu').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
    const zip = await JSZip.loadAsync(readFileSync((await download.path())!));
    const xml = await zip.file(/^[^/]*\.(musicxml|xml)$/)[0]!.async('string');
    return { name: download.suggestedFilename(), parts: [...xml.matchAll(/<part id="(P\d)">/g)].map((match) => match[1]) };
  };
  expect((await partsIn(/^MusicXML/)).parts).toEqual(['P1', 'P2', 'P3']);
  await page.getByLabel('Score or part').selectOption({ label: 'Clarinet in Bb' });
  await expect(status(page)).toBeVisible();
  const part = await partsIn(/MusicXML: Clarinet/);
  expect(part.parts).toEqual(['P2']);
  expect(part.name).toContain('Clarinet');
  expect((await partsIn(/MusicXML: full score/)).parts).toEqual(['P1', 'P2', 'P3']);
});

test('WF65: another part and another score begin at the head of the page', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank({ measureCount: 80 }) });
  await page.getByLabel('Score view mode').selectOption('page');
  const top = () => viewport(page).evaluate((element) => element.scrollTop);
  const down = () => viewport(page).evaluate((element) => { element.scrollTo({ top: 600 }); return element.scrollTop; });
  expect(await down()).toBeGreaterThan(300);
  await page.getByLabel('Score or part').selectOption({ label: 'Cello' });
  await expect.poll(top).toBe(0);
  await page.getByLabel('Score or part').selectOption({ index: 0 });
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').nth(20)).toBeAttached({ timeout: 20_000 });
  expect(await down()).toBeGreaterThan(300);
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /^New/ }).first().click();
  await page.getByRole('button', { name: /^Flute/ }).first().click();
  await page.getByRole('button', { name: 'Create score' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(top).toBe(0);
});

test('WF66: a field that closes leaves no frame around the score, Tab shows one', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank() });
  await session.keys('Cmd+Home Cmd+t');
  await page.keyboard.press('Escape');
  await expect(viewport(page)).toBeFocused();
  const frame = () => viewport(page).evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(await frame()).toBe('none');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(viewport(page)).toBeFocused();
  expect(await frame()).toBe('solid');
});

test('PG73: D.S. al Coda and D.C. al Fine end at the barline', async ({ page }, testInfo) => {
  const words = (bar: number, text: string) => (xml: string) => xml.replace(new RegExp(`(<measure number="${bar}">)`), `$1<direction placement="above"><direction-type><words>${text}</words></direction-type><staff>1</staff></direction>`);
  const xml = [words(2, 'D.S. al Coda'), words(6, 'D.C. al Fine')].reduce((score, add) => add(score), blank({ instrumentIds: ['flute'], measureCount: 8 }));
  await EntrySession.boot(page, testInfo, { xml });
  for (const text of ['D.S. al Coda', 'D.C. al Fine']) {
    const gap = await page.getByTestId('score-canvas').evaluate((canvas, wanted) => {
      const label = [...canvas.querySelectorAll('text')].find((element) => element.textContent === wanted)!.getBoundingClientRect();
      const staves = [...canvas.querySelectorAll('.vf-stave')].map((element) => element.getBoundingClientRect());
      const own = staves.filter((box) => box.left < label.left + label.width / 2 && box.right > label.left + label.width / 2 && box.bottom > label.top).sort((a, b) => a.top - b.top)[0]!;
      return (own.right - label.right) / (own.height / 4);
    }, text);
    expect(gap, text).toBeGreaterThan(-0.3);
    expect(gap, text).toBeLessThan(1);
  }
});

const sung = (words: Array<[string, string]>) => {
  let index = 0;
  return blank({ instrumentIds: ['voice'], measureCount: 4 }).replace(/<note>[\s\S]*?<\/note>/g, () => Array.from({ length: 2 }, () => {
    const [text, syllabic] = words[index % words.length]!;
    index += 1;
    return `<note><pitch><step>A</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>half</type><lyric number="1"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric></note>`;
  }).join(''));
};

test('WF69: a double click on a syllable opens it, and it stays in its word', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: sung([['har', 'begin'], ['bour', 'end'], ['wind', 'single'], ['sings', 'single']]) });
  const syllable = (text: string) => page.getByTestId('score-canvas').locator('text', { hasText: new RegExp(`^${text}$`) });
  const lines = async () => [...(await session.xml()).matchAll(/<syllabic>(\w+)<\/syllabic>\s*<text>([^<]*)</g)].slice(0, 4).map((match) => `${match[2]}:${match[1]}`);
  await syllable('bour').first().dblclick();
  const field = page.getByTestId('inline-entry-popover').locator('input').first();
  await expect(field).toHaveValue('bour');
  await field.fill('bor');
  await page.keyboard.press('Enter');
  await expect.poll(lines).toEqual(['har:begin', 'bor:end', 'wind:single', 'sings:single']);
  await syllable('wind').first().dblclick();
  await expect(field).toHaveValue('wind');
  await field.fill('');
  await page.keyboard.press('Enter');
  await expect.poll(lines).toEqual(['har:begin', 'bor:end', 'sings:single', 'har:begin']);
});

test('WF70: the status bar names a selected chord symbol', async ({ page }, testInfo) => {
  const xml = blank({ instrumentIds: ['flute'], measureCount: 4 }).replace('<measure number="2">', '<measure number="2"><harmony><root><root-step>G</root-step></root><kind>dominant</kind></harmony>');
  await EntrySession.boot(page, testInfo, { xml });
  await page.getByTestId('score-canvas').locator('text', { hasText: /^G7$/ }).first().click();
  await expect(status(page)).toContainText('Bar 2');
  await expect(status(page)).toContainText('G7');
});

test('WF71: Go to and a click select the note, not its grace note with it', async ({ page }, testInfo) => {
  const note = (step: string, grace: boolean) => `<note>${grace ? '<grace slash="yes"/>' : ''}<pitch><step>${step}</step><octave>5</octave></pitch>${grace ? '' : '<duration>32</duration>'}<voice>1</voice><type>${grace ? 'eighth' : 'whole'}</type></note>`;
  let bar = 0;
  const xml = blank({ instrumentIds: ['flute'], measureCount: 4 }).replace(/<note>[\s\S]*?<\/note>/g, (rest) => ((bar += 1) === 3 ? note('D', true) + note('C', false) : rest));
  const session = await EntrySession.boot(page, testInfo, { xml });
  await session.keys('Cmd+f');
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(status(page)).toContainText('C5');
  await expect(status(page)).toContainText('Bar 3');
  // A click on the note leaves its grace note alone as well.
  await session.keys('Escape');
  await page.locator('[data-testid="score-canvas"] .vf-stavenote').nth(2).locator('.vf-notehead').first().click();
  await expect(status(page)).toContainText('C5');
  await session.keys('ArrowUp');
  await expect.poll(async () => [...(await session.xml()).matchAll(/<step>(\w)<\/step>(?:\s*<alter>(-?\d)<\/alter>)?/g)].map((match) => `${match[1]}${match[2] ?? ''}`)).toEqual(['D', 'C1']);
});

test('PG74: the last syllable of a bar keeps clear of the first of the next', async ({ page }, testInfo) => {
  const note = (step: string, octave: number, duration: number, type: string, text: string) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${duration === 12 ? '<dot/>' : ''}<lyric number="1"><syllabic>single</syllabic><text>${text}</text></lyric></note>`;
  let bar = 0;
  await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['voice'], measureCount: 8 }).replace(/<note>[\s\S]*?<\/note>/g, () => ((bar += 1) % 2
    ? `${note('G', 4, 16, 'half', 'while')}${note('A', 4, 12, 'quarter', 'the')}${note('B', 4, 4, 'eighth', 'strength')}`
    : `${note('C', 5, 16, 'half', 'murmurs')}${note('C', 5, 16, 'half', 'through')}`)) });
  const gaps = await page.getByTestId('score-canvas').evaluate((canvas) => {
    const staff = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    const boxes = [...canvas.querySelectorAll('text')].filter((text) => /^(while|the|strength|murmurs|through)$/.test(text.textContent!)).map((text) => text.getBoundingClientRect());
    return boxes.slice(1).flatMap((box, index) => (Math.abs(box.top - boxes[index]!.top) < 3 ? [(box.left - boxes[index]!.right) / staff] : []));
  });
  expect(gaps.length).toBeGreaterThan(3);
  expect(Math.min(...gaps)).toBeGreaterThan(0.5);
});

test('PG75: the name of a part stands beside the title, not close above the staff', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  await page.getByLabel('Score or part').selectOption({ label: 'Clarinet in Bb' });
  const name = page.getByTestId('score-canvas').locator('text', { hasText: /^Clarinet in B/ });
  await expect(name).toHaveCount(1);
  const [label, title, staff] = await Promise.all([name, page.getByTestId('score-canvas').locator('text', { hasText: /^Harbour$/ }), page.locator('[data-testid="score-canvas"] .vf-stave').first()].map(async (item) => (await item.boundingBox())!));
  expect(label.y + label.height).toBeLessThan(title.y + title.height + 1);
  expect(staff.y - label.y - label.height).toBeGreaterThan(staff.height / 2);
  expect(label.x + label.width).toBeLessThan(title.x);
});
