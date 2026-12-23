import { expect, test } from '@playwright/test';

import { MOUSE_CORPUS } from '../test/support/mouse-corpus-fixtures';
import { EntrySession } from './support/entry-session';

// The engraver draws a grace note inside the group of its main note (ledger PG20).
test('a click on a notehead selects that note, beside a grace note too', async ({ page }, testInfo) => {
  const fixture = MOUSE_CORPUS.find((entry) => entry.name === 'grace')!;
  const session = await EntrySession.boot(page, testInfo, { xml: fixture.xml, screenshots: false });
  await page.keyboard.press('Escape');
  const heads = page.locator('[data-testid="score-canvas"] .vf-notehead');
  const zoomField = page.getByRole('spinbutton').first();

  for (const zoom of ['50', '100', '200']) {
    await zoomField.fill(zoom);
    await zoomField.press('Enter');
    await session.waitForScore();
    await session.settle();
    const boxes: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (let index = 0; index < 5; index += 1) boxes.push((await heads.nth(index).boundingBox())!);
    boxes.sort((left, right) => left.x - right.x);
    for (const [index, name] of ['D5', 'C5', 'E5', 'G5', 'F5'].entries()) {
      const box = boxes[index]!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect.poll(() => page.evaluate(() => {
        const state = (window as unknown as { __NEX_NOTE_BUG_REPORT_STATE__?: { events?: Array<{ action?: string; payload?: { note?: { step: string; octave: number } } }> } }).__NEX_NOTE_BUG_REPORT_STATE__;
        const note = (state?.events ?? []).filter((event) => event.action === 'note-click').at(-1)?.payload?.note;
        return note ? `${note.step}${note.octave}` : null;
      }), { message: `notehead ${index + 1} at ${zoom} %` }).toBe(name);
    }
  }
});
