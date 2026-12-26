import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const note = (step: string, tuplet = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${tuplet && `<notations><tuplet number="1" type="${tuplet}"/></notations>`}</note>`;
const TRIPLETS = (note('C', 'start') + note('E') + note('G', 'stop')).repeat(4);
const TUNE = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': TRIPLETS, '2:1': TRIPLETS } }] }).replace(/<divisions>\d+</, '<divisions>6<');

test('every triplet has its number, and the inspector hides it, writes 3:2 or sets a bracket', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TUNE });
  await page.getByTitle(/Show panel/).click();
  await page.getByRole('button', { name: 'Inspector' }).click();
  const paths = () => page.locator('[data-testid="score-canvas"] svg path').count();
  const style = async () => (await session.core()).tuplets.map((tuplet) => `${tuplet.bracket ?? 'auto'}/${tuplet.showNumber ?? 'actual'}`);
  await session.settle();
  const numbered = await paths();
  await session.shot('numbers');
  await session.clickNotehead(0);
  const tuplet = page.getByTestId('score-inspector').getByRole('group', { name: 'Tuplet' });
  await session.keys('Control+a');
  await tuplet.getByLabel('Number').selectOption('none');
  await expect.poll(async () => new Set(await style())).toEqual(new Set(['auto/none']));
  await session.settle();
  expect(numbered - await paths(), 'eight triplets had a 3').toBe(8);

  await session.keys('Escape Control+z');
  await session.settle();
  await session.clickNotehead(4);
  await tuplet.getByLabel('Number').selectOption('both');
  await tuplet.getByLabel('Bracket').selectOption('true');
  await expect.poll(async () => (await style()).slice(0, 3)).toEqual(['auto/actual', 'true/both', 'auto/actual']);
  await session.settle();
  await session.shot('style');
});
