import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const quarters = (steps: string) => steps.split('').map((step) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': quarters('CEGB'), '2:1': quarters('CDEF') } }] });
const written = async (session: EntrySession) => [...(await session.xml()).matchAll(/<step>(\w)<\/step>(?:<alter>(-?1)<\/alter>)?<octave>(\d)</g)].map(([, step, alter, octave]) => `${step}${alter === '1' ? '#' : alter === '-1' ? 'b' : ''}${octave}`).join(' ');

test('the whole score goes to another key, and the selection moves within its key', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  const dialog = page.getByTestId('transpose-dialog');
  const open = async () => {
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'Transpose…' }).click();
  };
  await open();
  await expect(dialog.getByRole('button', { name: 'Transpose', exact: true })).toBeDisabled();
  await dialog.getByRole('combobox').selectOption({ label: 'E♭ major / C minor' });
  await dialog.getByRole('button', { name: 'Transpose', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => written(session)).toBe('Eb4 G4 Bb4 D5 Eb4 F4 G4 Ab4');
  expect(await session.xml()).toContain('<fifths>-3</fifths>');
  await session.keys('Cmd+z');
  await expect.poll(() => written(session)).toBe('C4 E4 G4 B4 C4 D4 E4 F4');

  await session.clickNotehead(4);
  await session.keys('Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight');
  await open();
  await expect(dialog.getByLabel('Only the selected notes')).toBeChecked();
  await dialog.getByRole('button', { name: 'Within the key' }).click();
  await dialog.getByRole('combobox').selectOption({ label: 'A third' });
  await dialog.getByRole('button', { name: 'Transpose', exact: true }).click();
  await expect.poll(() => written(session)).toBe('C4 E4 G4 B4 E4 F4 G4 A4');
});
