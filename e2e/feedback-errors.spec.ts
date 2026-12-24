import { expect, test } from '@playwright/test';
import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

/* FB1 to FB8 of docs/first-class-editor-ledger.md: what the test of the Mac app on 2026-12-24 found. */

const EMPTY_EIGHT_BARS = scoreXml({ beats: 4, beatType: 4, measures: 8, parts: [{ ...TREBLE }] });

/** Every note of the first voice as `value` and `pitch`, without rests. */
async function notes(session: EntrySession) {
  return (await session.core()).score.parts[0].staves[0].measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events))
    .flatMap((event) => (event.kind === 'note' ? [`${event.durationType} ${event.pitch.step}${event.pitch.octave}`] : []));
}

test('FB1: a half note clicked over the quarter of the click before replaces it, as in MuseScore', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: EMPTY_EIGHT_BARS });
  await session.keys('N 5');
  const box = (await session.measureBox(1))!;
  const x = box.x + box.width * 0.6;
  await session.click(x, box.y + box.height * 0.6);
  await session.settle();
  await expect.poll(() => notes(session)).toHaveLength(1);
  const head = await session.noteheadCenter(0);
  await session.keys('6');
  await session.move(head.x + 1, head.y - 16);
  const preview = page.getByTestId('ghost-note-preview');
  await expect(preview).toContainText('Half note');
  await expect(preview).toContainText('Replace');
  await session.click(head.x, head.y - 15);
  await session.settle();
  const written = await notes(session);
  expect(written).toHaveLength(1);
  expect(written[0]).toContain('half');
});

test('FB1: the preview of a chord tone names the value of the chord it joins', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: EMPTY_EIGHT_BARS });
  await session.keys('N 5 c 6');
  const head = await session.noteheadCenter(0);
  await page.keyboard.down('Alt');
  await session.move(head.x, head.y - 20);
  const preview = page.getByTestId('ghost-note-preview');
  await expect(preview).toContainText('Add to chord');
  await expect(preview).toContainText('Quarter note');
  await expect(preview).not.toContainText('Half note');
  await session.click(head.x, head.y - 20, { modifiers: ['Alt'] });
  await page.keyboard.up('Alt');
  await session.settle();
  const written = await notes(session);
  expect(written).toHaveLength(2);
  expect(written.every((line) => line.startsWith('quarter'))).toBe(true);
});
