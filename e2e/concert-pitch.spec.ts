import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

const J4 = readFileSync(path.join(process.cwd(), 'test/fixtures/page-corpus/j4.musicxml'), 'utf8');

test('WF3: the score switches to concert pitch and back', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const clarinetKeys = async () => (await session.xml()).match(/<part id="P2">[\s\S]*?<\/part>/)![0].match(/<fifths>-?\d+/g);
  const before = summarizeScore(await session.xml());
  const toggle = page.getByTestId('concert-pitch-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await clarinetKeys()).toEqual(['<fifths>2', '<fifths>4']);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(clarinetKeys).toEqual(['<fifths>0', '<fifths>2']);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(summarizeScore(await session.xml())).toEqual(before);
  await session.keys('Cmd+z');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
});
