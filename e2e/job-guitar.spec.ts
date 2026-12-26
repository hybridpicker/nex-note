import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/*
 * Job J5 of docs/first-class-editor-prompt.md: a guitar piece of the page corpus, written by keys on the
 * notation staff with the tablature following it; then fingering, bends, a slur and the capo.
 */
const J5 = readFileSync('test/fixtures/page-corpus/j5.musicxml', 'utf8');
const facts = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line)).sort();
const VALUE: Record<string, string> = { whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3' };
const position = (letter: string, octave: number) => octave * 7 + 'CDEFGAB'.indexOf(letter);
/** String and fret of every note of the tablature, in order. */
const frets = (xml: string) => [...xml.matchAll(/<string>(\d)<\/string>\s*<fret>(\d+)<\/fret>/g)].map((match) => `${match[1]}:${match[2]}`);
const fingers = (xml: string) => [...xml.matchAll(/<fingering>([^<]*)</g)].map((match) => match[1]);
const bends = (xml: string) => [...xml.matchAll(/<bend-alter>([^<]*)</g)].map((match) => match[1]);

test('J5: a guitar piece with linked tablature, fingering, bends and capo', async ({ page }, testInfo) => {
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
  const goTo = async (bar: number, right = 0, tab = false) => {
    await session.keys('Escape Cmd+f');
    const field = page.getByPlaceholder('Measure, p2, r1, A');
    await field.waitFor();
    await keyboard.type(String(bar));
    await keyboard.press('Enter');
    await keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    for (let step = 0; step < right; step += 1) await session.keys('ArrowRight');
    if (tab) await session.keys('Alt+ArrowDown');
  };
  const command = async (name: string) => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill(name);
    await keyboard.press('Enter');
    await session.settle();
  };

  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  await keyboard.type('guitar + tab');
  await keyboard.press('Enter');
  await dialog.getByRole('button', { name: /Score information/ }).press('Enter');
  await dialog.getByLabel('Title', { exact: true }).fill('Etude with Capo');
  await dialog.getByLabel('Key signature').focus();
  await keyboard.type('G major');
  await dialog.getByLabel('Initial number of measures').fill('8');
  await keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();

  // The notes, chords from their lowest note up.
  await session.keys('n');
  let value = '';
  let top = 0;
  for (const line of summarizeScore(J5)) {
    const [, added, letter, sign, octave, type] = /^s1 m\d+ v1 @[\d.]+ (\+?)([A-G])(#?)(\d) (\w+)/.exec(line) ?? [];
    if (!letter) continue;
    const wanted = position(letter, Number(octave));
    if (added) {
      await session.keys(`Alt+${wanted - top + 1}`);
      top = wanted;
      continue;
    }
    if (type !== value) await session.keys(VALUE[type!]!);
    value = type!;
    if (sign && letter !== 'F') await session.keys('+');
    await session.keys(letter.toLowerCase());
    const state = await session.state();
    const typed = (state.noteInputAnchor?.step ? state.noteInputAnchor : state.selectedNote)!;
    const reached = position(typed.step!, typed.octave!);
    for (let at = reached; at < wanted; at += 7) await session.keys('Cmd+ArrowUp');
    for (let at = reached; at > wanted; at -= 7) await session.keys('Cmd+ArrowDown');
    top = wanted;
  }
  await session.keys('Escape');
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const music = / v1 @| key | time /;
  const bare = (lines: string[]) => lines.map((line) => line.replace(' [fermata]', ''));
  expect(bare(facts(await session.xml(), music))).toEqual(bare(facts(J5, music)));
  expect(frets(await session.xml())).toEqual(frets(J5));

  // Fingers: Space passes a note without one.
  const own = J5.split('<note>').slice(1).filter((note) => note.includes('<staff>1</staff>') && !note.includes('<chord/>')).map((note) => /<fingering>([^<]*)</.exec(note)?.[1] ?? '');
  await goTo(1);
  await session.keys('Alt+Shift+F');
  await keyboard.type(own.join(' ').trimEnd());
  await session.keys('Enter');
  await expect(popover).toHaveCount(0);
  expect(fingers(await session.xml())).toEqual(fingers(J5));

  // Bends on the tablature, a slur, tempo, dynamics, fermata, final barline.
  const tab = summarizeScore(J5).filter((line) => /^s2 m\d+ v1 @[\d.]+ [A-G]/.test(line));
  const bent = J5.split('<note>').slice(1).filter((note) => note.includes('<staff>2</staff>') && !note.includes('<chord/>')).map((note) => /<bend-alter>(\d)</.exec(note)?.[1]);
  for (const [index, semitones] of bent.entries()) {
    if (!semitones) continue;
    const bar = Number(/m(\d+)/.exec(tab[index]!)![1]);
    await goTo(bar, tab.slice(0, index).filter((line) => line.startsWith(`s2 m${bar} `)).length, true);
    await command(semitones === '2' ? 'Bend: whole step' : 'Bend: half step');
  }
  expect(bends(await session.xml())).toEqual(bends(J5));
  await goTo(3, 2);
  await session.keys('Shift+ArrowRight s');
  await goTo(1);
  await mark('Alt+Shift+T', 'Folk q=92');
  await mark('Alt+Shift+D', 'mf');
  await mark('Alt+Shift+X', 'Capo 2');
  await goTo(8);
  await command('fermata');
  await mark('Alt+Shift+R', '|]');
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const xml = await session.xml();
  expect(xml).toMatch(/<capo>2<\/capo>/);
  const all = /^(s\d (?!.* (direction$|clef |words ))|slur|tie)/;
  expect(facts(xml, all)).toEqual(facts(J5, all));
});
