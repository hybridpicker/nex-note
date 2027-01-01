import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { guitarNote, guitarScore } from '../test/support/guitar-techniques';
import { EntrySession } from './support/entry-session';

async function exportAudio(page: Page) {
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill('export audio');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export audio file/ }).first().click();
  const path = await (await download).path();
  const file = await readFile(path);
  const rate = file.readUInt32LE(24);
  /** Decibels of a stretch of seconds. */
  const level = (from: number, to: number) => {
    let sum = 0;
    for (let frame = Math.round(from * rate); frame < to * rate; frame += 1) sum += (file.readInt16LE(44 + frame * 4) / 32768) ** 2;
    return 10 * Math.log10(sum / ((to - from) * rate) + 1e-12);
  };
  return { path, file, level };
}

test('the electric guitar plays its recordings, interpreted or as written', async ({ page }, testInfo) => {
  const quarters = (...names: string[]) => names.map((name) => guitarNote(name, 4)).join('');
  const xml = guitarScore(quarters('A3', 'B3', 'C4', 'D4'), quarters('E4', 'D4', 'C4', 'A3'), guitarNote('G3', 16));
  const packs: number[] = [];
  page.on('response', (response) => { if (/\/instruments\/electric-guitar\/\d+\.bin$/.test(response.url())) packs.push(response.status()); });
  await EntrySession.boot(page, testInfo, { xml });
  await page.unroute('**/api/midi');
  await page.route('**/api/midi', (route) => route.abort());
  await page.evaluate(() => { delete (window as { __NEX_NOTE_E2E_INSTRUMENT_LOADER__?: unknown }).__NEX_NOTE_E2E_INSTRUMENT_LOADER__; });

  const interpreted = await exportAudio(page);
  await testInfo.attach('interpreted.wav', { path: interpreted.path, contentType: 'audio/wav' });
  expect(packs.length).toBeGreaterThan(3);
  expect(packs.every((status) => status === 200)).toBe(true);

  await page.getByRole('button', { name: /^(Playback|Play mode)$/ }).first().click();
  const written = page.getByTestId('playback-panel').getByRole('button', { name: 'As written' });
  await written.click();
  await expect(written).toHaveAttribute('aria-pressed', 'true');
  const plain = await exportAudio(page);
  await testInfo.attach('written.wav', { path: plain.path, contentType: 'audio/wav' });

  // The phrase goes to its highest note and comes back; as written every note is as loud as the sample makes it.
  const arc = (sound: typeof plain) => sound.level(2.05, 2.4) - (sound.level(0.05, 0.4) + sound.level(3.55, 3.9)) / 2;
  expect(arc(interpreted)).toBeGreaterThan(arc(plain) + 1);
  // Neither is silent, and both are about as loud.
  for (const sound of [interpreted, plain]) expect(sound.level(0, 4)).toBeGreaterThan(-35);
  expect(Math.abs(interpreted.level(0, 4) - plain.level(0, 4))).toBeLessThan(3);
});
