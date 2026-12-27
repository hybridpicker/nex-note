import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';
import { Pointer } from './support/pointer';

/* Ledger MO1: a range without a key held, for the mouse alone and for the iPad. */
const note = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
const bar = (steps: string) => [...steps].map((step) => note(step, 5)).join('');
const XML = scoreXml({ beats: 4, beatType: 4, measures: 5, parts: [{ ...TREBLE, content: { '1:1': bar('CDEF'), '2:1': bar('GFED'), '3:1': bar('CEGE'), '4:1': bar('DFAF') } }] });

test('MO1: "Select up to…" selects from a note to the next click, and from a bar to a bar', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: XML });
  const mouse = new Pointer(session);
  await mouse.menu(1, 1, 'D5', /^Select up to/);
  await expect(page.getByTestId('select-up-to-hint')).toHaveText(/Click the last note or bar/);
  await mouse.select(2, 2, 'E5');
  expect((await session.state()).selectionCount).toBe(6);
  await expect(page.getByTestId('select-up-to-hint')).toHaveCount(0);
  // It holds for one click only.
  await mouse.select(1, 0, 'C5');
  expect((await session.state()).selectionCount).toBe(1);

  await mouse.selectBars(2, 4);
  expect((await session.state()).selectionCount).toBe(12);

  // Escape leaves it and keeps the selection.
  await mouse.select(1, 0, 'C5');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Select up to…' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('select-up-to-hint')).toHaveCount(0);
  expect((await session.state()).selectionCount).toBe(1);
  await mouse.select(1, 2, 'E5');
  expect((await session.state()).selectionCount).toBe(1);
});

test.describe('with fingers', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1032, height: 1376 } });
  test('MO1: on the iPad the button beside a selected note does the same', async ({ page }, testInfo) => {
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('nex-note-native', 'nex-note-ios')));
    const session = await EntrySession.boot(page, testInfo, { xml: XML });
    const head = async (index: number) => { const at = await session.noteheadCenter(index); await page.touchscreen.tap(at.x, at.y); await session.settle(); };
    await head(1);
    await page.getByTestId('ipad-select-up-to').tap();
    await expect(page.getByTestId('select-up-to-hint')).toBeVisible();
    await head(6);
    expect((await session.state()).selectionCount).toBe(6);
  });
});
