import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

import { guitarScore, TECHNIQUE_BARS } from '../test/support/guitar-techniques';
import { EntrySession } from './support/entry-session';

test('bends, slides, hammer-ons and the other techniques are heard with the real guitar sound', async ({ page }, testInfo) => {
  const names = Object.keys(TECHNIQUE_BARS) as Array<keyof typeof TECHNIQUE_BARS>;
  await EntrySession.boot(page, testInfo, { xml: guitarScore(...names.map((name) => TECHNIQUE_BARS[name])) });
  await page.unroute('**/api/midi');
  await page.route('**/api/midi', (route) => route.abort());
  await page.evaluate(() => { delete (window as { __NEX_NOTE_E2E_INSTRUMENT_LOADER__?: unknown }).__NEX_NOTE_E2E_INSTRUMENT_LOADER__; });
  await page.getByTitle(/^Search commands \(/).click();
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill('export audio');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export audio file/ }).first().click();
  const path = await (await download).path();
  const file = await readFile(path);
  await testInfo.attach('techniques.wav', { path, contentType: 'audio/wav' });

  const rate = file.readUInt32LE(24);
  const sample = (frame: number) => file.readInt16LE(44 + frame * 4) / 32768;
  const level = (bar: keyof typeof TECHNIQUE_BARS, from: number, to: number) => {
    const first = Math.round((names.indexOf(bar) * 2 + from) * rate);
    const last = Math.round((names.indexOf(bar) * 2 + to) * rate);
    let sum = 0;
    for (let frame = first; frame < last; frame += 1) sum += sample(frame) ** 2;
    return 10 * Math.log10(sum / (last - first) + 1e-12);
  };
  /** The pick is heard in the high frequencies. */
  const brightness = (bar: keyof typeof TECHNIQUE_BARS) => {
    const first = Math.round((names.indexOf(bar) * 2 + 1) * rate);
    let sum = 0;
    for (let frame = first; frame < first + 0.06 * rate; frame += 1) sum += (sample(frame + 1) - 0.97 * sample(frame)) ** 2;
    return 10 * Math.log10(sum);
  };
  /** Semitones above A3, by autocorrelation. */
  const pitch = (bar: keyof typeof TECHNIQUE_BARS, at: number) => {
    const first = Math.round((names.indexOf(bar) * 2 + at) * rate);
    const window = Math.round(0.03 * rate);
    const match = (lag: number) => {
      let ab = 0; let aa = 0; let bb = 0;
      for (let frame = first; frame < first + window; frame += 1) { const [a, b] = [sample(frame), sample(frame + lag)]; ab += a * b; aa += a * a; bb += b * b; }
      return ab / Math.sqrt(aa * bb + 1e-12);
    };
    let best = { lag: 0, value: -1 };
    for (let lag = Math.round(rate / 300); lag <= Math.round(rate / 170); lag += 1) { const value = match(lag); if (value > best.value) best = { lag, value }; }
    const [left, right] = [match(best.lag - 1), match(best.lag + 1)];
    const lag = best.lag + (left - right) / (2 * (left - 2 * best.value + right));
    return 12 * Math.log2(rate / lag / 220);
  };
  expect(pitch('hammer', 1.1)).toBeCloseTo(2, 0);
  expect(pitch('pull', 1.1)).toBeCloseTo(0, 0);
  // The second note comes in without the pick, but it is clearly there.
  for (const bar of ['hammer', 'pull', 'slide'] as const) expect(brightness(bar), bar).toBeLessThan(brightness('plain') - 2.5);
  for (const bar of ['hammer', 'pull', 'slide'] as const) expect(level(bar, 1.05, 1.4), bar).toBeGreaterThan(level('plain', 1.05, 1.4) - 5);
  expect(pitch('slide', 0.5)).toBeCloseTo(0, 0);
  expect(pitch('slide', 0.9)).toBeGreaterThan(0.6);
  expect(pitch('slide', 0.9)).toBeLessThan(2.8);
  expect(pitch('slide', 1.1)).toBeCloseTo(3, 0);
  expect(Math.abs(pitch('bend', 0.03))).toBeLessThan(0.4);
  expect(pitch('bend', 0.6)).toBeCloseTo(2, 0);
  const vibrato = Array.from({ length: 20 }, (_, index) => pitch('vibrato', 0.6 + index * 0.02));
  expect(Math.max(...vibrato) - Math.min(...vibrato)).toBeGreaterThan(0.25);
  expect(level('palm', 0.5, 0.8)).toBeLessThan(level('plain', 0.5, 0.8) - 10);
  // Against its own stroke: how fast a plain note fades depends on the guitar.
  expect(level('dead', 0.3, 0.8)).toBeLessThan(level('dead', 0, 0.1) - 20);
  expect(level('dead', 0.3, 0.8)).toBeLessThan(level('plain', 0.3, 0.8) - 15);
  expect(level('ring', 1, 1.5)).toBeGreaterThan(level('plain', 0.5, 0.9) - 12);
});
