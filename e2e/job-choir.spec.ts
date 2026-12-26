import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/*
 * Job J3 of docs/first-class-editor-prompt.md: a choir piece of the page corpus, written on two staves with
 * two voices each and words, then opened to four staves.
 */
const CLOSED = readFileSync('test/fixtures/page-corpus/j3-two-staves.musicxml', 'utf8');
const OPEN = readFileSync('test/fixtures/page-corpus/j3-four-staves.musicxml', 'utf8');
const facts = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line)).sort();
const VALUE: Record<string, string> = { whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3' };
const position = (letter: string, octave: number) => octave * 7 + 'CDEFGAB'.indexOf(letter);

test('J3: a choir piece on two staves with words, then on four', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(15_000);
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
    // Down through voices and staves at the same beat.
    const wanted = (await session.core()).score.parts[staff]!.id;
    for (let step = 0; step < 8 && (await session.state()).selectedNote!.corePartId !== wanted; step += 1) await session.keys('Alt+ArrowDown');
  };
  const command = async (name: string) => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill(name);
    await keyboard.press('Enter');
    await session.settle();
  };
  const write = async (part: number, voice: number) => {
    await goTo(1, part - 1);
    await session.keys(`n Cmd+Alt+${voice}`);
    let value = '';
    for (const line of summarizeScore(CLOSED)) {
      const [, , name, type] = new RegExp(`^P${part} m(\\d+) v${voice} @[\\d.]+ (rest|[A-G]\\d) (\\w+\\.?)`).exec(line) ?? [];
      if (!name) continue;
      if (type !== value) await session.keys(`${VALUE[type!.replace('.', '')]}${type!.endsWith('.') ? ' .' : ''}`);
      value = type!;
      if (name === 'rest') { await session.keys('0'); continue; }
      await session.keys(name[0]!.toLowerCase());
      const state = await session.state();
      const typed = (state.noteInputAnchor?.step ? state.noteInputAnchor : state.selectedNote)!;
      const wanted = position(name[0]!, Number(name[1]));
      const reached = position(typed.step!, typed.octave!);
      for (let octave = reached; octave < wanted; octave += 7) await session.keys('Cmd+ArrowUp');
      for (let octave = reached; octave > wanted; octave -= 7) await session.keys('Cmd+ArrowDown');
    }
    await session.keys('Cmd+Alt+1 Escape');
  };
  /** Types the words of a part: Space or a hyphen goes on, and passes a note that carries none. */
  const sing = async (part: number, staff: number) => {
    const words = new Map(summarizeScore(CLOSED).flatMap((line) => {
      const [, at, text, place] = new RegExp(`^lyric 1 \\S+@P${part} m(\\S+) "([^"]*)" (\\w+)`).exec(line) ?? [];
      return at ? [[at, `${text}${place === 'begin' || place === 'middle' ? '-' : ' '}`] as const] : [];
    }));
    const typed = facts(CLOSED, new RegExp(`^P${part} m\\d+ v1 @`)).filter((line) => !line.includes(' rest ')).map((line) => {
      const [, bar, beat] = /m(\d+) v1 @([\d.]+)/.exec(line)!;
      return words.get(`${bar}:${beat}`) ?? ' ';
    });
    await goTo(1, staff);
    await session.keys('Cmd+l');
    await keyboard.type(typed.join('').trimEnd());
    await session.keys('Enter Escape');
  };

  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  for (const name of ['Soprano', 'Bass']) {
    await dialog.locator('#instrument-search').fill(name);
    await dialog.getByRole('button', { name: new RegExp(`^${name} Voices`) }).press('Enter');
  }
  await dialog.getByRole('button', { name: /Score information/ }).press('Enter');
  await dialog.getByLabel('Title', { exact: true }).fill('Evening Song');
  await dialog.getByLabel('Initial number of measures').fill('8');
  await keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();

  for (const part of [1, 2]) for (const voice of [1, 2]) await write(part, voice);
  await sing(1, 0);
  await goTo(1);
  await mark('Alt+Shift+T', 'Calm q=72');
  await mark('Alt+Shift+D', 'p');
  await goTo(5);
  await mark('Alt+Shift+D', 'mf');
  await goTo(8);
  await mark('Alt+Shift+R', '|]');
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const all = /^(P\d(?!.* direction$)|slur|tie|lyric)/;
  expect(facts(await session.xml(), all)).toEqual(facts(CLOSED, all));

  // Two more staves, and each voice on its own.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Instruments/ }).click();
  const instruments = page.getByTestId('instruments-dialog');
  await instruments.getByRole('option', { name: 'Bass' }).click();
  await instruments.getByRole('button', { name: 'Replace…' }).click();
  await instruments.getByRole('button', { name: 'Tenor', exact: true }).click();
  await instruments.getByRole('searchbox').fill('bass');
  await instruments.getByRole('button', { name: 'Bass', exact: true }).click();
  await instruments.getByRole('searchbox').fill('alto');
  await instruments.getByRole('button', { name: 'Alto', exact: true }).click();
  await instruments.getByRole('searchbox').fill('');
  const names = async () => (await instruments.getByRole('option').allTextContents()).map((text) => /Soprano|Alto|Tenor|Bass/.exec(text)?.[0]);
  await expect.poll(async () => (await names()).length).toBe(4);
  const order = ['Soprano', 'Alto', 'Tenor', 'Bass'];
  for (const [index, name] of order.entries()) while ((await names()).indexOf(name) > index) await instruments.getByRole('option', { name }).press('Alt+ArrowUp');
  await instruments.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => importMusicXmlToCore(await session.xml()).score.parts.map((part) => part.name)).toEqual(order);

  for (const staff of [0, 2]) {
    await goTo(1, staff);
    await session.keys('Cmd+Shift+End');
    await command('Spread onto staves');
  }
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const music = / v\d @| key | time | clef /;
  expect(facts(await session.xml(), music)).toEqual(facts(OPEN, music));
  await session.shot('four-staves');
});
