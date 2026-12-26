import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

import { BASS, scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const bar = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>8</duration><voice>1</voice><type>half</type></note><note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>`;
const bars = (octave: number) => Object.fromEntries(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'].map((step, index) => [`${index + 1}:1`, bar(step, octave)]));

test('the score is written as an audio file: every note sounds at its time, the rests are quiet', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 8, parts: [{ ...TREBLE, content: bars(5) }, { ...BASS, content: bars(3) }] }) });
  // The real instruments and the real times, not the stand-ins of the entry tests.
  await page.unroute('**/api/midi');
  await page.route('**/api/midi', (route) => route.abort());
  await page.evaluate(() => { delete (window as { __NEX_NOTE_E2E_INSTRUMENT_LOADER__?: unknown }).__NEX_NOTE_E2E_INSTRUMENT_LOADER__; });
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill('export audio');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export audio file/ }).first().click();
  const saved = await download;
  expect(saved.suggestedFilename()).toMatch(/\.wav$/);

  const file = await readFile(await saved.path());
  const rate = file.readUInt32LE(24);
  const seconds = file.readUInt32LE(40) / 4 / rate;
  // Eight bars of 4/4 at 120 last 16 seconds.
  expect(seconds).toBeGreaterThan(15.9);
  expect(seconds).toBeLessThan(20);
  const loudness = (from: number, to: number) => {
    let sum = 0;
    const [first, last] = [Math.round(from * rate), Math.round(to * rate)];
    for (let frame = first; frame < last; frame += 1) sum += (file.readInt16LE(44 + frame * 4) / 32768) ** 2;
    return Math.sqrt(sum / (last - first));
  };
  for (let index = 0; index < 8; index += 1) {
    const [sounding, resting] = [loudness(index * 2 + 0.05, index * 2 + 0.8), loudness(index * 2 + 1.7, index * 2 + 1.95)];
    expect(sounding, `bar ${index + 1} sounds`).toBeGreaterThan(0.01);
    expect(resting, `bar ${index + 1} rests`).toBeLessThan(sounding / 4);
  }
});
