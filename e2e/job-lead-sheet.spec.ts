import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/*
 * Job J1 of docs/first-class-editor-prompt.md: the lead sheet of the page corpus, written by keys alone.
 * The app starts empty; the score is made in the New Score dialog.
 */
const J1 = readFileSync('test/fixtures/page-corpus/j1.musicxml', 'utf8');
/** What the summary says of a line without the ids of the program that wrote it. */
const facts = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line));

const NOTES = [
  '5 0 4 c e 5 . g 4 f', '6 e 5 d 0', '6 . d 5 c', '7 b',
  '4 a c e g 5 + f 0', '5 . g 4 f 6 d', '4 e e 5 g f e', '7 d',
  '6 c a', '7 b', '5 c d e c', '6 . b 5 0',
  '5 e 4 t d 5 c b', '6 a c', '5 d f 6 b', '6 a + f',
  '6 g f', '6 e c', '7 b', '7 t',
].join(' ');

test('J1: a lead sheet from the empty app to its last bar, by keys alone', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const session = await EntrySession.empty(page, testInfo);
  const { keyboard } = page;
  const popover = page.getByTestId('inline-entry-popover');
  /** Opens a field at the selection, types and commits. */
  const mark = async (key: string, text: string) => {
    await session.keys(key);
    await expect(popover, key).toBeVisible();
    await keyboard.type(text);
    await keyboard.press('Enter');
    await expect(popover, text).toHaveCount(0);
  };
  const goTo = async (bar: number) => {
    await session.keys('Escape Cmd+f');
    const field = page.getByPlaceholder('Measure, p2, r1, A');
    await field.waitFor();
    await keyboard.type(String(bar));
    await keyboard.press('Enter');
    await keyboard.press('Escape');
    await expect(field).toHaveCount(0);
  };

  // A new score: one voice, B flat major, 20 bars.
  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  await keyboard.type('soprano');
  await keyboard.press('Enter');
  await dialog.getByRole('button', { name: /Score information/ }).press('Enter');
  await dialog.getByLabel('Title', { exact: true }).focus();
  await keyboard.type('Evening Study');
  await dialog.getByLabel('Key signature').focus();
  await keyboard.type('Bb major');
  await dialog.getByLabel('Initial number of measures').focus();
  await keyboard.press('ControlOrMeta+a');
  await keyboard.type('20');
  await keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();

  // The notes.
  await session.keys('n');
  await session.keys(NOTES);
  await session.keys('Escape');
  expect(facts(await session.xml(), /^m\d+ .*(note|rest)|^[A-G]/)).toEqual(facts(J1, /^m\d+ .*(note|rest)|^[A-G]/));

  // Chord symbols: Space goes to the next beat or note.
  const chords = new Map(facts(J1, / harmony /).map((line) => { const [, bar, beat, name] = /^m(\d+) @([\d.]+) harmony (.+)$/.exec(line)!; return [`${bar}:${beat}`, name!] as const; }));
  const onsets = new Map<number, Set<number>>();
  for (const line of facts(J1, /^m\d+ v1 @/)) { const [, bar, beat] = /^m(\d+) v1 @([\d.]+)/.exec(line)!; onsets.set(Number(bar), (onsets.get(Number(bar)) ?? new Set([0, 1, 2, 3])).add(Number(beat))); }
  await goTo(1);
  await session.keys('Cmd+k');
  for (let bar = 1; bar <= 20; bar += 1) {
    for (const beat of [...onsets.get(bar)!].sort((left, right) => left - right)) {
      const chord = chords.get(`${bar}:${beat}`);
      if (chord) await keyboard.type(chord);
      if (bar < 20 || beat < 3) await keyboard.press('Space');
    }
  }
  await session.keys('Escape Escape');
  expect(facts(await session.xml(), / harmony /)).toEqual(facts(J1, / harmony /));

  // Two verses: Space ends a word, a hyphen a syllable. The field opens on the first verse still free.
  const verse = (number: number) => facts(J1, new RegExp(`^lyric ${number} `)).map((line) => { const [, text, place] = /"([^"]*)" (\w+)/.exec(line)!; return `${text}${place === 'begin' || place === 'middle' ? '-' : ' '}`; }).join('').trimEnd();
  for (const number of [1, 2]) {
    await goTo(1);
    await session.keys('ArrowRight Cmd+l');
    await keyboard.type(verse(number));
    await session.keys('Enter Escape');
  }
  expect(facts(await session.xml(), /^lyric/)).toEqual(facts(J1, /^lyric/));

  // Tempo, rehearsal marks, repeat, endings and jumps.
  await goTo(1);
  await mark('Alt+Shift+T', 'Medium Swing q=132');
  await mark('Cmd+m', 'A');
  await mark('Alt+Shift+R', '|:');
  await mark('Alt+Shift+R', 'segno');
  for (const [bar, key, text] of [[5, 'Cmd+m', 'B'], [8, 'Alt+Shift+R', 'To Coda'], [13, 'Cmd+m', 'C'], [16, 'Alt+Shift+R', '||'], [16, 'Alt+Shift+R', 'D.S. al Coda'], [17, 'Alt+Shift+R', 'coda'], [20, 'Alt+Shift+R', '|]']] as const) {
    await goTo(bar);
    await mark(key, text);
  }
  await goTo(9);
  await session.keys('Shift+ArrowRight Shift+ArrowRight');
  await mark('Alt+Shift+R', '1.');
  await goTo(10);
  await mark('Alt+Shift+R', ':|');
  await goTo(11);
  await session.keys('Cmd+Shift+ArrowRight Cmd+Shift+ArrowRight');
  await mark('Alt+Shift+R', '2.-');
  const rest = /metronome|rehearsal|segno|coda|words|left|right|ending/i;
  expect(facts(await session.xml(), rest)).toEqual(facts(J1, rest));
});
