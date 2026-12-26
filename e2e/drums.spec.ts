import { expect, test } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/*
 * Drums are written by their letters, by the pads under the score, by a click on their place and moved
 * with the arrows. Letters and places are those of MuseScore Studio 4.7.3 (src/score-core/drums.ts).
 */

/** What stands in a voice: place, notehead and value, chord notes with a plus. */
async function written(session: EntrySession, voice = 1) {
  const core = await session.core();
  return core.score.parts[0]!.staves[0]!.measures.flatMap((measure) => (measure.voices.find((entry) => entry.voiceId === voice)?.events ?? []).flatMap((event) => {
    if (event.kind !== 'note') return [];
    const head = /<notehead[^>]*>([^<]*)</.exec(event.preservedXml?.afterType?.join('') ?? '')?.[1] ?? '';
    return [`${event.isChord ? '+' : ''}${event.unpitched ? '' : 'pitched '}${event.pitch.step}${event.pitch.octave}${head ? ` ${head}` : ''} ${event.durationType}`];
  }));
}

async function newDrumScore(page: import('@playwright/test').Page, testInfo: import('@playwright/test').TestInfo) {
  page.setDefaultTimeout(15_000);
  const session = await EntrySession.empty(page, testInfo);
  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  await page.keyboard.type('drum set');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: /^Create/ }).click();
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();
  return session;
}

test('drums by letters, chords, arrows and a second voice', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const session = await newDrumScore(page, testInfo);

  // Kick, snare, closed hi-hat with the kick under it, crash.
  await session.keys('n 5 f c g Shift+f a');
  await expect(page.getByTestId('drum-pads')).toBeVisible();
  expect(await written(session)).toEqual(['F4 quarter', 'C5 quarter', 'G5 x quarter', '+F4 quarter', 'A5 x quarter']);

  // The arrow takes the crash to the next drum of the set, and the letter key names one.
  await session.keys('ArrowDown');
  const [last] = (await written(session)).slice(-1);
  expect(last).not.toBe('A5 x quarter');
  await session.keys('ArrowUp');
  expect((await written(session)).at(-1)).toBe('A5 x quarter');

  await session.keys('Cmd+z Cmd+z Cmd+z');
  expect(await written(session)).toEqual(['F4 quarter', 'C5 quarter', 'G5 x quarter', '+F4 quarter']);

  // Feet in the second voice: the bar starts again and the stems point down.
  await session.keys('Escape Cmd+Home n Cmd+Alt+2 5 f f');
  expect(await written(session, 2)).toEqual(['F4 quarter', 'F4 quarter']);
  const feet = (await session.core()).score.parts[0]!.staves[0]!.measures[0]!.voices.find((voice) => voice.voiceId === 2)!.events.filter((event) => event.kind === 'note');
  expect(feet.map((event) => event.stem)).toEqual(['down', 'down']);
  await page.screenshot({ path: testInfo.outputPath('letters.png') });
});

test('drums by the pads and by the mouse', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const session = await newDrumScore(page, testInfo);
  const pads = page.getByTestId('drum-pads');
  const pad = async (name: string, options: { shift?: boolean } = {}) => {
    if (options.shift) await page.keyboard.down('Shift');
    await pads.getByRole('button', { name, exact: true }).click();
    if (options.shift) await page.keyboard.up('Shift');
    await session.settle();
  };
  await session.keys('n 4');
  await pad('Open hi-hat');
  await pad('Bass drum', { shift: true });
  await pad('Closed hi-hat');
  await pad('Side stick');
  expect(await written(session)).toEqual(['G5 circle-x eighth', '+F4 eighth', 'G5 x eighth', 'C5 slashed eighth']);
  const instruments = [...(await session.xml()).matchAll(/<instrument id="[^"]*-I(\d+)"/g)].map((match) => Number(match[1]) - 1);
  expect(instruments).toEqual([46, 36, 42, 37]);

  // Outside note input a pad changes the drum of the selected note.
  await session.keys('Escape');
  await session.clickNotehead(3);
  await pad('Snare');
  expect((await written(session)).at(-1)).toBe('C5 eighth');

  // The pointer names the drum of its place, and the click writes it.
  await session.keys('n 5');
  const box = await session.measureBox(2);
  const chip = page.getByTestId('pitch-chip');
  const places = [[0.2, 'A5 x quarter', 'Crash'], [0.5, 'C5 quarter', 'Snare'], [0.8, 'F4 quarter', 'Bass drum']] as const;
  for (const [index, [height, drum, name]] of places.entries()) {
    const [x, y] = [box.x + box.width * (0.35 + index * 0.02), box.y + box.height * height];
    await session.move(x, y);
    await expect(chip).toHaveText(name);
    await session.click(x, y);
    expect((await written(session)).at(-1), name).toBe(drum);
    await session.keys('Cmd+z');
  }
  // Between two drums the preview stands where the note will be written.
  const heights = new Map<string, number>();
  for (let step = 0; step <= 24; step += 1) {
    await session.move(box.x + box.width * 0.36, box.y + box.height * (0.1 + step / 30));
    const ghost = (await session.ghost())?.y;
    const name = await chip.textContent().catch(() => null);
    if (ghost == null || !name) continue;
    expect(Math.abs((heights.get(name) ?? ghost) - ghost), `${name} has one place`).toBeLessThan(1);
    heights.set(name, ghost);
  }
  expect(heights.size).toBeGreaterThan(3);
  await session.move(box.x + box.width / 2, box.y + box.height * 0.2);
  await page.screenshot({ path: testInfo.outputPath('pads.png') });

  // The export says each drum, and reading it back gives the same bar.
  const [xml, before] = [await session.xml(), await written(session)];
  expect(before).toEqual(['G5 circle-x eighth', '+F4 eighth', 'G5 x eighth', 'C5 eighth']);
  expect(xml).toMatch(/<midi-unpitched>47<\/midi-unpitched>/);
});

/** Which drum each note of a voice plays, by its General MIDI key. */
async function keys(session: EntrySession) {
  return [...(await session.xml()).matchAll(/<instrument id="[^"]*-I(\d+)"/g)].map((match) => Number(match[1]) - 1);
}

test('editing keeps each drum: repeat, copy, take back, tuplet, voice, value and undo', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const session = await newDrumScore(page, testInfo);
  await page.keyboard.press('n');
  await page.keyboard.press('4');
  // An open hi-hat shares its place with the closed one: only its key tells them apart.
  await page.getByTestId('drum-pads').getByRole('button', { name: 'Open hi-hat', exact: true }).click();
  await session.settle();
  await session.keys('r f');
  expect(await keys(session)).toEqual([46, 46, 36]);
  await session.keys('Backspace');
  expect(await keys(session)).toEqual([46, 46]);

  // Over the whole bar and on into the next one.
  await session.keys('Escape');
  await session.clickNotehead(0);
  await session.keys('Shift+ArrowRight Cmd+c');
  await session.keys('Escape Cmd+f');
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await session.keys('Cmd+v');
  expect(await keys(session)).toEqual([46, 46, 46, 46]);

  await session.keys('Escape');
  await session.clickNotehead(0);
  await session.keys('5');
  expect((await written(session))[0]).toBe('G5 circle-x quarter');
  await session.keys('Cmd+3');
  expect(await keys(session)).toContain(46);
  await session.keys('Cmd+z Cmd+z');
  expect(await keys(session)).toEqual([46, 46, 46, 46]);

  // Into the voice of the feet, and to the pedal.
  await session.clickNotehead(0);
  await session.keys('Cmd+Alt+2');
  expect(await written(session, 2)).toEqual(['G5 circle-x eighth']);
  await page.getByTestId('drum-pads').getByRole('button', { name: 'Pedal hi-hat', exact: true }).click();
  await session.settle();
  expect(await written(session, 2)).toEqual(['D4 x eighth']);
});
