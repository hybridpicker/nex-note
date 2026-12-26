import { expect, test } from '@playwright/test';

import { syntheticScore } from '../scripts/benchmark-note-entry';
import { EntrySession } from './support/entry-session';

/* MU25 of docs/first-class-editor-ledger.md: the score goes on below the edge of its view, behind the bar at the foot. */
test('a click on the bar at the foot reaches no note hidden behind it, and writes none', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: syntheticScore(60), screenshots: false });
  const bottom = await page.getByTestId('score-viewport').evaluate((view) => view.getBoundingClientRect().bottom);
  /** Noteheads that lie behind an empty place of the bar. */
  const hidden = await page.getByTestId('score-canvas').locator('.vf-notehead').evaluateAll((heads, edge) => heads.flatMap((head) => {
    const box = head.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const above = y > edge + 6 && y < innerHeight - 4 ? document.elementFromPoint(x, y) : null;
    return above && !above.closest('button, select, input') ? [{ x, y }] : [];
  }), bottom);
  expect(hidden.length, 'the case is on the screen').toBeGreaterThan(1);
  const before = await session.xml();
  await session.click(hidden[0]!.x, hidden[0]!.y);
  expect((await session.state()).selectedNote).toBeNull();

  await page.keyboard.press('n');
  await session.settle();
  for (const place of [hidden[0]!, hidden.at(-1)!]) await session.click(place.x, place.y - 6);
  expect(await session.xml(), 'nothing is written into a bar nobody sees').toBe(before);
});
