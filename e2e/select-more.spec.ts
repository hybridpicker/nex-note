import { expect, test, type Page } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/* Ledger K7b: choosing notes by what they have in common, and exchanging two voices. */
const note = (step: string, octave: number, voice = 1, chord = false) => `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>${voice}</voice><type>quarter</type></note>`;
const CHORDS = scoreXml({
  beats: 4, beatType: 4, measures: 2,
  parts: [{ ...TREBLE, content: { '1:1': `${note('C', 5)}${note('E', 5, 1, true)}${note('D', 5)}${note('F', 5, 1, true)}${note('C', 5)}${note('D', 5)}`, '2:1': `${note('C', 5)}${note('C', 4)}${note('G', 5)}${note('A', 5)}` } }],
});
const marked = async (session: EntrySession) => [...(await session.xml()).matchAll(/<step>(\w)<\/step><octave>(\d)<\/octave>(?:(?!<\/note>)[\s\S])*<staccato/g)].map((match) => match[1]! + match[2]).join(' ');
const run = async (page: Page, query: string, title: string | RegExp) => {
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill(query);
  await page.getByRole('button', { name: title }).first().click();
};

test('the notes of one pitch are selected in the whole score, and the top notes within a selection', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  const dialog = page.getByTestId('select-more-dialog');
  const first = await session.noteheadCenter(4);
  await page.mouse.click(first.x, first.y, { button: 'right' });
  await page.getByTestId('score-context-menu').getByRole('menuitem', { name: 'Select more…' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Notes: 3');
  await dialog.getByLabel('Pitch', { exact: true }).uncheck();
  await dialog.getByLabel('Note name').check();
  await expect(dialog.getByRole('status')).toHaveText('Notes: 4');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await session.keys('Shift+s');
  await expect.poll(() => marked(session)).toBe('C5 C5 C5 C4');
  await session.keys('Cmd+z');

  // The top note of each chord of the first two beats.
  await session.keys('Escape');
  await session.clickNotehead(0);
  await session.keys('Cmd+a');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Select more…' }).click();
  await expect(dialog.getByRole('button', { name: 'Top note' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('status')).toHaveText('Notes: 8');
  await dialog.getByRole('button', { name: 'Select', exact: true }).click();
  await session.keys('Cmd+ArrowUp');
  await expect.poll(async () => [...(await session.xml()).matchAll(/<step>(\w)<\/step><octave>(\d)</g)].slice(0, 6).map((match) => match[1]! + match[2]).join(' ')).toBe('C5 E6 D5 F6 C6 D6');
});

test('two voices change places in the bar of the selection', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  await session.clickNotehead(0);
  await run(page, 'exchange voices', /Exchange voices 1 and 2/);
  await expect.poll(async () => summarizeScore(await session.xml()).filter((line) => / v2 @/.test(line)).length).toBe(6);
  const bars = summarizeScore(await session.xml()).filter((line) => / v1 @/.test(line));
  expect(bars.every((line) => line.startsWith('m2'))).toBe(true);
  await session.keys('Cmd+z');
  await expect.poll(async () => summarizeScore(await session.xml()).filter((line) => / v2 @/.test(line)).length).toBe(0);
});
