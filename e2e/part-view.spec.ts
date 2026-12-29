import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { Midi } from '@tonejs/midi';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { EntrySession } from './support/entry-session';

/* WF2 of docs/first-class-editor-ledger.md: a part is a view of the score with a layout of its own. */
const J4 = readFileSync('test/fixtures/page-corpus/j4.musicxml', 'utf8');
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/MediaBox/g) ?? []).length;

test('a part is shown, corrected and laid out on its own, and the score has the correction', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const parts = async () => importMusicXmlToCore(await session.xml()).score.parts;
  const canvas = page.getByTestId('score-canvas');
  const staves = () => canvas.locator('.osmd-staffline').count();
  const inScore = await staves();
  await page.getByLabel('Score or part').selectOption('P2');
  await expect.poll(staves).toBeLessThan(inScore);
  await expect(canvas).toContainText('Clarinet in B♭');
  await expect(canvas).toContainText('= 104');

  await session.clickNotehead(0);
  await session.keys('ArrowUp');
  await expect.poll(async () => {
    const [first] = (await parts())[1]!.staves[0]!.measures[0]!.voices[0]!.events;
    return first?.kind === 'note' ? `${first.pitch.step}${first.pitch.alter}` : '';
  }).toBe('G0');
  expect((await parts()).length, 'the score is whole').toBe(4);

  const command = async (name: string) => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill(name);
    await page.keyboard.press('Enter');
  };
  await command('Page Setup');
  await page.getByTestId('page-setup-dialog').getByLabel('Staff size').selectOption('8');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => importMusicXmlToCore(await session.xml()).partLayouts?.P2?.pageSetup?.staffSize).toBe(8);
  expect(importMusicXmlToCore(await session.xml()).pageSetup).toBeUndefined();

  await page.getByLabel('Score or part').selectOption('');
  await expect.poll(staves).toBe(inScore);
});

test('long rests of a part are one rest, and open up for note input', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: J4 });
  const canvas = page.getByTestId('score-canvas');
  await page.getByLabel('Score or part').selectOption('P3');
  const bars = () => canvas.locator('.vf-measure').count();
  await expect.poll(bars).toBeLessThan(8);
  const collected = await bars();
  await canvas.locator('.vf-notehead').first().click({ force: true });
  await page.keyboard.press('n');
  await expect.poll(bars).toBeGreaterThan(collected);
});

test('all parts are printed one after another, each on pages of its own', async ({ page }, testInfo) => {
  await page.addInitScript(() => { window.print = () => { (window as typeof window & { __printed?: number }).__printed = ((window as typeof window & { __printed?: number }).__printed ?? 0) + 1; }; });
  await EntrySession.boot(page, testInfo, { xml: J4 });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Print all parts' }).click();
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __printed?: number }).__printed)).toBe(1);
  const heads = page.locator('.nex-print-preview');
  await expect(heads).toHaveCount(4);
  for (const [index, name] of ['Flute', 'Clarinet in B♭', 'Horn in F', 'Cello'].entries()) await expect(heads.nth(index)).toContainText(name);
  expect(pages(await page.pdf({ preferCSSPageSize: true }))).toBe(await page.locator('.nex-print-page').count());
});

test('gate 7: the score and every part hold everything on A4 and on Letter', async ({ page }, testInfo) => {
  await page.addInitScript(() => { window.print = () => { (window as typeof window & { __printed?: number }).__printed = ((window as typeof window & { __printed?: number }).__printed ?? 0) + 1; }; });
  const session = await EntrySession.boot(page, testInfo, { xml: J4, screenshots: false });
  const menu = async (name: string | RegExp) => {
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  const preview = page.locator('.nex-print-preview');
  /** What is on the sheets, without the breaks of the lines. */
  const printed = () => preview.evaluateAll((parts) => parts.map((part) => ({
    notes: part.querySelectorAll('.vf-notehead').length,
    words: [...part.querySelectorAll('svg text')].map((text) => text.textContent!.trim()).filter((text) => text && !/^\d+$/.test(text)).sort(),
    outside: [...part.querySelectorAll('.nex-print-page')].flatMap((sheet) => {
      const page = sheet.getBoundingClientRect();
      return [...sheet.querySelectorAll('svg path:not([d=""]), svg text')].map((shape) => shape.getBoundingClientRect())
        .filter((box) => box.width + box.height > 0 && (box.left < page.left || box.right > page.right + 1 || box.top < page.top || box.bottom > page.bottom + 1));
    }).length,
  })));
  const sizes = async () => [...new Set([...(await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)].map((match) => `${Math.round(Number(match[1]) * 25.4 / 72)}x${Math.round(Number(match[2]) * 25.4 / 72)}`))];
  const setPaper = async (paper: string) => {
    for (const part of ['', 'P1', 'P2', 'P3', 'P4']) {
      await page.getByLabel('Score or part').selectOption(part);
      await session.settle();
      await menu(/^Page Setup/);
      const dialog = page.getByTestId('page-setup-dialog');
      await dialog.getByLabel('Paper size').selectOption(paper);
      await dialog.getByRole('button', { name: 'Apply' }).click();
      await expect(dialog).toHaveCount(0);
    }
    await page.getByLabel('Score or part').selectOption('');
    await session.settle();
  };
  const printAll = async (time: number) => {
    await menu('Print all parts');
    await expect.poll(() => page.evaluate(() => (window as typeof window & { __printed?: number }).__printed)).toBe(time);
    const sheets = { size: await sizes(), content: await printed() };
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: /Back to edit view|Print View/ }).click();
    await expect(preview).toHaveCount(0);
    return sheets;
  };

  const a4 = await printAll(1);
  expect(a4.size).toEqual(['210x297']);
  expect(a4.content.map(({ outside }) => outside)).toEqual([0, 0, 0, 0]);
  await setPaper('letter');
  const letter = await printAll(2);
  expect(letter.size).toEqual(['216x279']);
  expect(letter.content, 'nothing is lost or cut off').toEqual(a4.content);
});

test('WF37: a tempo over rests stands on one line from the beginning of its bar', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: J4, screenshots: false });
  await page.getByLabel('Score view mode').selectOption('page');
  await page.getByLabel('Score or part').selectOption('P3');
  const canvas = page.getByTestId('score-canvas');
  await expect(canvas.locator('.vf-multirest').first()).toBeVisible();
  await expect.poll(() => canvas.evaluate((element) => {
    const word = [...element.querySelectorAll('svg text')].find((text) => text.textContent!.trim() === 'Allegretto')?.getBoundingClientRect();
    const number = element.querySelector('.vf-stavetempo text')?.getBoundingClientRect();
    const note = element.querySelector('.vf-stavetempo path')?.getBoundingClientRect();
    const meter = element.querySelector('.vf-measure > .vf-timesignature')?.getBoundingClientRect();
    if (!word || !number || !note || !meter) return null;
    const space = meter.height / 4;
    return { line: Math.abs(word.bottom - number.bottom) < space / 2, behind: note.left > word.right && note.left - word.right < 2 * space, start: Math.abs(word.left - meter.left) < space / 2 };
  })).toEqual({ line: true, behind: true, start: true });
});

test('the export offers the part on the page as a MIDI file, beside the one of the score', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: J4 });
  // The real file, not the empty one that stands in for it in the other tests.
  await page.unroute('**/api/midi');
  const midiOf = async (name: RegExp) => {
    await page.getByTestId('export-menu').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name }).click()]);
    const tracks = new Midi(readFileSync((await download.path())!)).tracks.filter((track) => track.notes.length);
    return { name: download.suggestedFilename(), tracks: tracks.length };
  };
  await page.getByLabel('Score or part').selectOption('P2');
  await expect(page.getByTestId('score-canvas')).toContainText('Clarinet in B♭');
  const part = await midiOf(/^MIDI: Clarinet/);
  expect(part.name).toMatch(/Clarinet.*\.mid$/);
  expect(part.tracks).toBe(1);
  expect((await midiOf(/^MIDI: full score/)).tracks).toBe(4);
});

test('the search of the palette finds the pedal, and a click sets the line over the selection', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  await session.clickNotehead(0);
  await page.getByRole('button', { name: 'Show notation tools' }).first().click();
  await page.getByLabel('Search symbols').fill('pedal');
  const button = page.getByRole('button', { name: 'Pedal line' });
  await expect(button).toBeVisible();
  await button.click();
  await expect.poll(async () => [...((await session.xml()) ?? '').matchAll(/<pedal type="(\w+)"/g)].map((mark) => mark[1])).toEqual(['start', 'stop']);
  await expect(page.getByTestId('score-canvas').locator('.vf-nex-pedal')).toHaveCount(1);
});
