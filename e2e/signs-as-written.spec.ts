import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const whole = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>';
const sign = (kind: string) => `<direction placement="above"><direction-type><${kind}/></direction-type></direction>`;
const SIGNS = scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: { '1:1': sign('segno') + whole, '2:1': sign('coda') + whole, '3:1': whole } }] })
  .replace(/<fifths>[^<]*</, '<fifths>2<')
  .replace(/(<measure number="3"[^>]*>)/, '$1<attributes><key><fifths>-3</fifths></key></attributes>');

test('a coda sign without "To Coda" stands at the start of its bar, and a change of key has no naturals', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: SIGNS });
  await session.settle();
  await session.shot('signs');
  const canvas = page.locator('[data-testid="score-canvas"] svg');
  const texts = canvas.locator('text');
  await expect(texts.filter({ hasText: /^To/ })).toHaveCount(0);
  const bar = await session.measureBox(2);
  const coda = (await texts.filter({ hasText: 'Coda' }).first().boundingBox())!;
  const page1 = (await page.getByTestId('score-canvas').boundingBox())!;
  expect(Math.min(Math.abs(coda.x - bar.x), Math.abs(coda.x - page1.x - bar.x)), 'at the barline').toBeLessThan(bar.width / 3);
  await expect(canvas.locator('.vf-keysignature path'), 'two sharps at the start, three flats at the change').toHaveCount(5);
});

test('a slur over a line break goes on behind the clef', async ({ page }, testInfo) => {
  const slurred = (type: string) => whole.replace('</note>', `<notations><slur type="${type}" number="1"/></notations></note>`);
  const xml = scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [{ ...TREBLE, content: { '1:1': whole, '2:1': slurred('start'), '3:1': whole, '4:1': slurred('stop') } }] })
    .replace('<measure number="3">', '<measure number="3"><print new-system="yes"/>');
  const session = await EntrySession.boot(page, testInfo, { xml });
  await session.settle();
  await session.shot('slur');
  const curves = await page.locator('[data-testid="score-canvas"] svg .osmd-slur').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()).map(({ left, top }) => ({ left, top })));
  const clef = (await page.locator('[data-testid="score-canvas"] svg .vf-clef').last().boundingBox())!;
  expect(curves.length).toBeGreaterThan(1);
  const second = curves.reduce((low, curve) => (curve.top > low.top ? curve : low));
  expect(second.left).toBeGreaterThan(clef.x + clef.width);
});
