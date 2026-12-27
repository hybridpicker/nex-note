import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';

import { JOB_KEYS } from '../test/support/job-keys';
import { inProgram, PRESET_OF, type ProgramKeys } from '../test/support/program-keys';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';
import { LayoutKeyboard } from './support/layout-keys';

/*
 * SW8 of docs/first-class-editor-ledger.md: a lead sheet and a piano study with the documented keys of Sibelius
 * and Finale, on a US and a German keyboard, with and without a number pad.
 */
const PROGRAMS: ProgramKeys[] = ['sibelius', 'sibelius-laptop', 'finale', 'finale-laptop'];
const FACTS = { J1: /^(m\d+ (?!.* direction$)|slur|tie|lyric)/, J2: /^(s\d (?!.* direction$)|slur|tie)/ };

for (const id of ['J1', 'J2'] as const) {
  const job = JOB_KEYS.find((entry) => entry.id === id)!;
  const facts = (xml: string) => summarizeScore(xml).filter((line) => FACTS[id].test(line)).map((line) => line.replace('m18 @0 wedge stop', 'm17 @4 wedge stop')).sort();
  for (const program of PROGRAMS) {
    for (const layout of ['us', 'de'] as const) {
      test(`${id} with the keys of ${program} on a ${layout.toUpperCase()} keyboard`, async ({ page }, testInfo) => {
        test.setTimeout(300_000);
        await page.addInitScript((preset) => {
          localStorage.setItem('nex-note.keyboardPreset', preset);
          Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
        }, PRESET_OF[program]);
        const session = await EntrySession.empty(page, testInfo, { layout });
        const keyboard = new LayoutKeyboard(page, layout);
        const dialog = page.getByRole('dialog');
        const script = inProgram(job.nex, program);
        const created = script.indexOf('Cmd+Enter');
        const trace: string[] = [];
        for (const [index, token] of script.entries()) {
          await keyboard.press(token);
          if (index === created) {
            await expect(dialog).toHaveCount(0);
            await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-edit-map-measure-count', /^[1-9]\d*$/, { timeout: 15_000 });
          } else await page.evaluate(() => new Promise(requestAnimationFrame));
          if (process.env.NEX_JOB_OUT) { const at = (await session.state().catch(() => null))?.selectedNote; trace.push(`${token}\t${at ? `s${at.staffIndex} m${at.measureNumber} ${at.timestampNum}/${at.timestampDen} ${at.step ?? ''}${at.octave ?? ''}` : '-'}`); }
        }
        if (process.env.NEX_JOB_OUT) writeFileSync(`${process.env.NEX_JOB_OUT}-${id}-${program}-${layout}.txt`, trace.join('\n'));
        await session.settle();
        expect(facts(await session.xml())).toEqual(facts(job.end));
      });
    }
  }
}

const J4 = JOB_KEYS.find((entry) => entry.id === 'J4')!.end;
const usePreset = (page: Page, preset: string) => page.addInitScript((id) => {
  localStorage.setItem('nex-note.keyboardPreset', id);
  Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
}, preset);
const count = async (session: EntrySession, pattern: RegExp) => (await session.xml()).match(pattern)?.length ?? 0;

test('SW9: F8 to F12 open the keypad layouts of Sibelius, and the panel shows and runs their keys', async ({ page }, testInfo) => {
  await usePreset(page, 'sibelius');
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const keyboard = new LayoutKeyboard(page, 'us');
  const sheet = page.getByTestId('key-sheet');
  await session.clickNotehead(0);
  const before = await count(session, /<fermata/g);
  await expect(sheet).toHaveCount(0);
  await keyboard.press('F10');
  await expect(sheet).toBeVisible();
  await keyboard.press('Numpad1');
  await expect.poll(() => count(session, /<fermata/g)).toBe(before + 1);
  // The same key on the panel takes it back, and the score keeps the keys.
  await sheet.getByRole('button').filter({ hasText: /^1/ }).click();
  await expect.poll(() => count(session, /<fermata/g)).toBe(before);
  await keyboard.press('Numpad8');
  await expect.poll(() => count(session, /<strong-accent/g)).toBeGreaterThan(0);
  // The next layout, a cell without a function, and back.
  await keyboard.press('NumpadAdd');
  await expect(sheet).toHaveAttribute('aria-label', /jazz/i);
  const xml = await session.xml();
  await keyboard.press('Numpad0');
  await keyboard.press('F7');
  await expect(sheet).toHaveCount(0);
  expect(await session.xml()).toBe(xml);
});

test('SW9: Sibelius arrows go by step, Space makes a new slur or hairpin longer, W and Shift+P change the view', async ({ page }, testInfo) => {
  await usePreset(page, 'sibelius');
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const keyboard = new LayoutKeyboard(page, 'us');
  await session.clickNotehead(0);
  const pitch = async () => { const note = (await session.state()).selectedNote!; return `${note.step}${note.octave}`; };
  const first = await pitch();
  await keyboard.press('ArrowUp');
  await expect.poll(pitch).not.toBe(first);
  await keyboard.press('ArrowDown');
  await expect.poll(pitch).toBe(first);

  const hairpins = async () => summarizeScore(await session.xml()).filter((line) => /^P1 .*wedge/.test(line)).slice(0, 2);
  const before = await hairpins();
  await keyboard.press('h');
  await expect.poll(hairpins).not.toEqual(before);
  const short = await hairpins();
  await keyboard.press('Space');
  await expect.poll(hairpins, 'Space moves the end and does not play').not.toEqual(short);
  await keyboard.press('Shift+Space');
  await expect.poll(hairpins).toEqual(short);

  const parts = () => page.getByTestId('score-canvas').getAttribute('data-edit-map-measure-count');
  const whole = await parts();
  await keyboard.press('w');
  await expect.poll(parts, 'one part has fewer bars drawn than the score').not.toBe(whole);
  await keyboard.press('w');
  await expect.poll(parts).toBe(whole);
});

test('SW9: Finale asks for a letter after Alt+A, and Enter breaks no line', async ({ page }, testInfo) => {
  await usePreset(page, 'finale');
  const session = await EntrySession.boot(page, testInfo, { xml: J4 });
  const keyboard = new LayoutKeyboard(page, 'de');
  const sheet = page.getByTestId('key-sheet');
  await session.clickNotehead(0);
  const staccati = await count(session, /<staccato/g);
  await keyboard.press('Alt+a');
  await expect(sheet).toBeVisible();
  await keyboard.press('s');
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => count(session, /<staccato/g)).not.toBe(staccati);
  await keyboard.press('Alt+a');
  await keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  const xml = await session.xml();
  await keyboard.press('Enter');
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await session.xml(), 'Enter is no key of Simple Entry').toBe(xml);
});

test('SW9: during entry a layout key marks the note just written', async ({ page }, testInfo) => {
  await usePreset(page, 'sibelius');
  const session = await EntrySession.empty(page, testInfo, { layout: 'us' });
  const keyboard = new LayoutKeyboard(page, 'us');
  for (const token of ['Cmd+n', ...'flute', 'Enter', 'Enter', 'Cmd+Enter']) await keyboard.press(token);
  await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-edit-map-measure-count', /^[1-9]\d*$/, { timeout: 15_000 });
  for (const token of ['n', 'Numpad4', 'c', 'F10', 'Numpad8', 'd', 'Numpad1', 'F7', 'Numpad5', 'e']) {
    await keyboard.press(token);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await session.settle();
  const notes = [...(await session.xml()).matchAll(/<note\b[\s\S]*?<\/note>/g)].map(([note]) => `${/<step>(\w)/.exec(note)?.[1] ?? '-'} ${/<type>(\w+)/.exec(note)?.[1] ?? ''}${note.includes('<strong-accent') ? ' ^' : ''}${note.includes('<fermata') ? ' fermata' : ''}`);
  expect(notes.slice(0, 3)).toEqual(['C quarter ^', 'D quarter fermata', 'E half']);
});

test('SW9: Speedy Entry of Finale', async ({ page }, testInfo) => {
  await usePreset(page, 'finale-speedy');
  const session = await EntrySession.empty(page, testInfo, { layout: 'de' });
  const keyboard = new LayoutKeyboard(page, 'de');
  for (const token of ['Cmd+n', ...'flute', 'Enter', 'Enter', 'Cmd+Enter']) await keyboard.press(token);
  await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-edit-map-measure-count', /^[1-9]\d*$/, { timeout: 15_000 });
  // On at the middle line; a quarter; two up, sharp, eighth; its double as a rest; and out.
  for (const token of ['Shift+n', '5', 'ArrowUp', 'ArrowUp', 's', '4', '4', 'r', '0']) {
    await keyboard.press(token);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await session.settle();
  expect(summarizeScore(await session.xml()).filter((line) => /m1 v1 @/.test(line)).map((line) => line.replace(/^.*v1 /, ''))).toEqual(['@0 B4 quarter', '@1 D#5 eighth', '@1.5 rest eighth', '@2 rest half']);
});
