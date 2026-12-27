import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

import { summarizeScore } from '../test/support/score-summary';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { EntrySession } from './support/entry-session';

/*
 * Job J4 of docs/first-class-editor-prompt.md: the wind quartet of the page corpus. It starts with three
 * instruments; the fourth is added, one is replaced and moved when there is music already.
 */
const J4 = readFileSync('test/fixtures/page-corpus/j4.musicxml', 'utf8');
const NAMES = ['Flute', 'Clarinet in Bb', 'Horn in F', 'Cello'];

const facts = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line)).sort();

interface Note { bar: number; letter: string; octave: number; sign: string; value: string; marks: string }
const VALUE: Record<string, string> = { whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3' };
const position = (note: { letter: string; octave: number }) => note.octave * 7 + 'CDEFGAB'.indexOf(note.letter);

/** The notes of a part of the end score, whole bars of rest left out. */
type Entry = Note | { bar: number; value: string; letter: 'rest' };
function notesOf(part: number): Entry[] {
  return summarizeScore(J4).flatMap((line): Entry[] => {
    const [, bar, name, value, marks] = new RegExp(`^P${part} m(\\d+) v1 @[\\d.]+ (rest|[A-G][#b]*\\d) (\\w+\\.?)(.*)$`).exec(line) ?? [];
    if (!bar) return [];
    if (name === 'rest') return [{ bar: Number(bar), letter: 'rest' as const, value: value! }];
    const [, letter, sign, octave] = /^([A-G])([#b]*)(\d)$/.exec(name!)!;
    return [{ bar: Number(bar), letter: letter!, sign: sign!, octave: Number(octave), value: value!, marks: marks! }];
  });
}

test('J4: a wind quartet that begins as a trio, with a key change, marks and a correction in a part', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const session = await EntrySession.empty(page, testInfo);
  const { keyboard } = page;
  const popover = page.getByTestId('inline-entry-popover');
  const mark = async (key: string, text: string) => {
    await session.keys(key);
    await expect(popover, `${key} ${text}`).toBeVisible();
    await keyboard.type(text);
    await keyboard.press('Enter');
    await expect(popover, text).toHaveCount(0);
  };
  const goTo = async (bar: number, staff = 0) => {
    await session.keys('Escape Cmd+f');
    const field = page.getByPlaceholder('Measure, p2, r1, A');
    await field.waitFor();
    await keyboard.type(String(bar));
    await keyboard.press('Enter');
    await keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    for (let step = 0; step < staff; step += 1) await session.keys('Alt+ArrowDown');
  };
  /** Types the notes of a part from the end score at one staff; `lower` steps below what is written there. */
  const write = async (part: number, staff: number, lower = 0) => {
    let before: number | null = null;
    let bar = -1;
    let value = '';
    for (const note of notesOf(part)) {
      if (note.bar !== bar && note.bar !== bar + 1) {
        await goTo(note.bar, staff);
        await session.keys('n');
        before = null;
        value = '';
      }
      bar = note.bar;
      if (note.value !== value) await session.keys(`${VALUE[note.value.replace('.', '')]}${note.value.endsWith('.') ? ' .' : ''}`);
      value = note.value;
      if (note.letter === 'rest') { await session.keys('0'); continue; }
      const wanted = position(note as Note) - lower;
      // The one note of the horn that is not in its key.
      if (part === 3 && note.letter === 'D') await session.keys('+');
      await session.keys('CDEFGAB'[wanted % 7]!.toLowerCase());
      const typed = (await session.state()).noteInputAnchor ?? (await session.state()).selectedNote;
      const reached: number = before === null || !typed ? position({ letter: typed!.step!, octave: typed!.octave! }) : before + ((wanted - before + 3 + 700) % 7) - 3;
      for (let octave = reached; octave < wanted; octave += 7) await session.keys('Cmd+ArrowUp');
      for (let octave = reached; octave > wanted; octave -= 7) await session.keys('Cmd+ArrowDown');
      before = wanted;
    }
    await session.keys('Escape');
  };

  const command = async (name: string) => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill(name);
    await keyboard.press('Enter');
    await session.settle();
  };

  // Three instruments in the wrong order, one of them to be replaced later.
  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  for (const name of ['flute', 'cello', 'violin']) {
    await dialog.locator('#instrument-search').fill(name);
    await keyboard.press('Enter');
  }
  await dialog.getByRole('button', { name: /Score information/ }).press('Enter');
  await dialog.getByLabel('Title', { exact: true }).fill('Wind Study');
  await dialog.getByLabel('Initial number of measures').fill('12');
  await keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();

  await goTo(9);
  await mark('Alt+Shift+K', 'D');
  await write(1, 0);
  await write(4, 1);
  await write(2, 2, 1); // for a violin as it sounds: a step below the clarinet

  // The violin becomes a clarinet, moves up, and the horn joins.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Instruments/ }).click();
  const instruments = page.getByTestId('instruments-dialog');
  await instruments.getByRole('option', { name: 'Violin' }).click();
  await instruments.getByRole('button', { name: 'Replace…' }).click();
  await instruments.getByRole('button', { name: 'Clarinet in Bb', exact: true }).click();
  await instruments.getByRole('option', { name: 'Clarinet in Bb' }).press('Alt+ArrowUp');
  await instruments.getByRole('searchbox').fill('horn');
  await instruments.getByRole('button', { name: 'Horn in F' }).click();
  await instruments.getByRole('searchbox').fill('');
  await expect(instruments.getByRole('option')).toHaveCount(4);
  while ((await instruments.getByRole('option').allTextContents()).findIndex((text) => text.includes('Horn')) > 2) await instruments.getByRole('option', { name: 'Horn in F' }).press('Alt+ArrowUp');
  await instruments.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => importMusicXmlToCore(await session.xml()).score.parts.map((part) => part.name)).toEqual(NAMES);

  await write(3, 2);
  const notes = / v1 @| key | time | clef /;
  const bare = (lines: string[]) => lines.map((line) => line.replace(/ \[(staccato|fermata)\]/, ''));
  expect(bare(facts(await session.xml(), notes))).toEqual(bare(facts(J4, notes)));

  // Tempo, dynamics, words, hairpin, slur, staccato and fermatas.
  await goTo(1);
  await mark('Alt+Shift+T', 'Allegretto q=104');
  await goTo(9);
  await mark('Cmd+m', 'A');
  for (const [staff, bar, text] of [[0, 1, 'mf'], [1, 1, 'mf'], [3, 1, 'mf'], [0, 4, 'f'], [1, 5, 'mp'], [3, 5, 'p'], [0, 9, 'p'], [1, 9, 'p'], [2, 9, 'p'], [3, 9, 'p']] as const) {
    await goTo(bar, staff);
    await mark('Alt+Shift+D', text);
  }
  await goTo(5, 1);
  await mark('Cmd+t', 'Solo');
  await goTo(3);
  await session.keys(`${'Shift+ArrowRight '.repeat(7)}<`);
  await goTo(1);
  await session.keys('Shift+ArrowRight Shift+ArrowRight Shift+ArrowRight s');
  await goTo(2);
  await session.keys('Shift+ArrowRight Shift+S');
  for (const staff of [0, 1, 2, 3]) {
    await goTo(12, staff);
    await command('fermata');
  }
  await goTo(12);
  await mark('Alt+Shift+R', '|]');
  // The tempo of the New Score dialog stands in the file as a direction without words.
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const all = /^(P\d(?!.* direction$)|slur|tie)/;
  expect(facts(await session.xml(), all)).toEqual(facts(J4, all));

  // One wrong note is corrected in the clarinet part; the score has it too, and the part prints transposed.
  await page.getByLabel('Score or part').selectOption({ label: 'Clarinet in Bb' });
  await expect(page.locator('[data-testid="score-canvas"]')).not.toContainText('Horn');
  await session.clickNotehead(0);
  await session.keys('ArrowUp');
  await expect.poll(async () => facts(await session.xml(), /^P2 m1 v1 @0 /)).toEqual(['P2 m1 v1 @0 G5 quarter.']);
  await page.getByLabel('Score or part').selectOption({ label: 'Full score' });
  await session.keys('Cmd+z');
  expect(facts(await session.xml(), all)).toEqual(facts(J4, all));
});
