import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const quarters = [...'CDEF'].map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': quarters } }] });

test('selected notes get a colour in the inspector, on the page and in the file', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await page.getByTitle(/Show panel/).click();
  await page.getByRole('button', { name: 'Inspector' }).click();
  await session.clickNotehead(1);
  await session.keys('Shift+ArrowRight');
  const colours = page.getByTestId('score-inspector').getByRole('group', { name: 'Colour' });
  await expect(colours.getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true');
  await colours.getByRole('button', { name: 'Red' }).click();
  await expect.poll(async () => (await session.xml()).match(/color="#D32F2F"/g)?.length).toBe(2);
  await expect(colours.getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'true');
  await session.settle();
  await session.keys('Escape');
  // Head and stem of the two, and nothing of the others.
  const drawn = () => page.locator('[data-testid="score-canvas"] .vf-stavenote').evaluateAll((notes) => notes.map((note) => /#D32F2F/i.test(note.innerHTML)));
  await expect.poll(drawn).toEqual([false, true, true, false]);
  await session.keys('Control+z');
  await expect.poll(async () => (await session.xml()).includes('color=')).toBe(false);
});
