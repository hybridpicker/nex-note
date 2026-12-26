import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

test('128th notes are typed after halving a 64th, and picked with the mouse', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 2, beatType: 4, measures: 2, parts: [TREBLE] }) });
  // As in MuseScore, Q halves the note just written, and the next ones follow in the same value.
  await session.keys('n 1 c q d e f g a b c');
  expect((await session.armed()).fields.value).toBe('128th');
  await session.keys('Escape');
  const short = async () => summarizeScore(await session.xml()).filter((line) => line.startsWith('m1 v1 @') && !line.includes('rest')).length;
  await expect.poll(short).toBe(8);
  expect((await session.xml()).match(/<type>128th<\/type>/g)!.length).toBeGreaterThanOrEqual(8);
  await session.clickNotehead(3);
  await session.keys('ArrowUp');
  await expect.poll(async () => /<alter>1<\/alter>/.test(await session.xml())).toBe(true);
  await page.getByTestId('score-canvas').first().screenshot({ path: testInfo.outputPath('short.png') });
});
