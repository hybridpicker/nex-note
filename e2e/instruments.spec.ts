import { expect, test } from '@playwright/test';

import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { EntrySession } from './support/entry-session';

/* WF1 of docs/first-class-editor-ledger.md: the instruments of an open score. Job J4 starts with three and adds the fourth. */
// Without the brackets of a new score: the tests set their own.
const TRIO = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'clarinet-bb', 'cello'], measureCount: 4 }).replace(/<part-group[\s\S]*?<\/part-group>/g, '');

const score = async (session: EntrySession) => importMusicXmlToCore(await session.xml()).score;
const names = async (session: EntrySession) => (await score(session)).parts.map((part) => part.name);

test('instruments are added, moved, replaced and bracketed in one step that Undo takes back', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TRIO });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Instruments/ }).click();
  const dialog = page.getByTestId('instruments-dialog');
  await expect(dialog.getByRole('option', { name: 'Flute' })).toBeFocused();

  await dialog.getByRole('option', { name: 'Clarinet in Bb' }).click();
  await dialog.getByRole('searchbox').fill('horn');
  await dialog.getByRole('button', { name: 'Horn in F' }).click();
  await expect(dialog.getByRole('option')).toHaveCount(4);
  await dialog.getByRole('searchbox').fill('');
  await dialog.getByRole('option', { name: 'Cello' }).click();
  await dialog.getByRole('button', { name: 'Replace…' }).click();
  await dialog.getByRole('button', { name: 'Bassoon', exact: true }).click();
  await dialog.getByRole('option', { name: 'Flute' }).click();
  await dialog.getByRole('option', { name: 'Bassoon' }).click({ modifiers: ['Shift'] });
  await dialog.getByRole('button', { name: 'Bracket', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);

  await expect.poll(() => names(session)).toEqual(['Flute', 'Clarinet in Bb', 'Horn in F', 'Bassoon']);
  expect((await score(session)).partGroups).toEqual([{ startPartId: 'P1', endPartId: 'P3', symbol: 'bracket', barlines: true }]);
  await expect.poll(() => page.locator('[data-testid="score-canvas"]').textContent()).toContain('Horn in F');

  await session.keys('Cmd+z');
  await expect.poll(() => names(session)).toEqual(['Flute', 'Clarinet in Bb', 'Cello']);
});

test('with keys alone: select two, move them, remove one; Escape changes nothing', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TRIO });
  const before = await session.xml();
  const open = async () => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill('instruments');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('instruments-dialog').getByRole('option', { name: 'Flute' })).toBeFocused();
  };
  await open();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('instruments-dialog')).toHaveCount(0);
  expect(await session.xml()).toBe(before);

  await open();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Delete');
  await expect(page.getByRole('status')).toContainText('Leaves the score with its music: Flute');
  await page.getByRole('button', { name: 'Apply' }).press('Enter');
  await expect.poll(() => names(session)).toEqual(['Cello', 'Clarinet in Bb']);
});

test('WF31: in the German app new and added parts have German names, on the page too', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'viola'], measureCount: 4 }, 'de'), url: '/nex-note-app/?locale=de' });
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Instrumente/ }).click();
  const dialog = page.getByTestId('instruments-dialog');
  await dialog.getByRole('option', { name: 'Viola' }).click();
  await dialog.getByRole('searchbox').fill('klarinette');
  await dialog.getByRole('button', { name: 'Klarinette in B', exact: true }).click();
  await dialog.getByRole('searchbox').fill('flöte');
  await dialog.getByRole('button', { name: 'Flöte', exact: true }).click();
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect.poll(() => names(session)).toEqual(['Flöte', 'Viola', 'Klarinette in B', 'Flöte 2']);
  const { parts } = await score(session);
  expect(parts.map((part) => part.abbreviation)).toEqual(['Fl.', 'Va.', 'Kl.', 'Fl.']);
  expect(parts[2]!.chromaticTranspose).toBe(-2);
  await expect.poll(() => page.locator('[data-testid="score-canvas"]').textContent()).toContain('Klarinette in B');
  if (process.env.NEX_E2E_PICTURES) await page.screenshot({ path: `${process.env.NEX_E2E_PICTURES}/names-de.png` });
});
