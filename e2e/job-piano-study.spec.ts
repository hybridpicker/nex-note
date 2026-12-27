import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';

/*
 * Job J2 of docs/first-class-editor-prompt.md: the piano study of the page corpus, written by keys from the
 * empty app. Two voices in each hand, triplets, an octave line, pedal, a passage in 5/8, a change of key and clef.
 */
const J2 = readFileSync('test/fixtures/page-corpus/j2.musicxml', 'utf8');
const facts = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line)).sort();

interface Note { bar: number; beat: number; letter: string; alter: number; octave: number; value: string; triplet: boolean; grace: boolean; tied: boolean; chord: Array<{ letter: string; octave: number }> }
const VALUE: Record<string, string> = { whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3' };
const position = (note: { letter?: string; step?: string; octave?: number }) => note.octave! * 7 + 'CDEFGAB'.indexOf((note.letter ?? note.step)!);
const SHARPS = 'FCGDAEB';

function notesOf(staff: number, voice: number): Note[] {
  const notes: Note[] = [];
  let tie = false;
  for (const line of summarizeScore(J2)) {
    const [, bar, beat, added, letter, sign, octave, value, rest] = new RegExp(`^s${staff} m(\\d+) v${voice} @([\\d.]+) (\\+?)([A-G])([#b]*)(\\d) (\\w+\\.?)(.*)$`).exec(line) ?? [];
    if (!bar) continue;
    if (added) { notes.at(-1)!.chord.push({ letter: letter!, octave: Number(octave) }); continue; }
    notes.push({ bar: Number(bar), beat: Number(beat), letter: letter!, alter: sign!.includes('b') ? -sign!.length : sign!.length, octave: Number(octave), value: value!, triplet: rest!.includes('3:2'), grace: rest!.includes('grace'), tied: tie, chord: [] });
    tie = rest!.includes('[tie]');
  }
  return notes.filter((note) => !note.grace);
}

/** What the key signature gives a letter: one sharp up to bar 12, then three flats. */
const inKey = (bar: number, letter: string) => (bar < 13 ? (letter === SHARPS[0] ? 1 : 0) : 'BEA'.includes(letter) ? -1 : 0);

test('J2: a piano study with two voices in each hand, from the empty app', async ({ page }, testInfo) => {
  test.setTimeout(480_000);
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
  const command = async (name: string) => {
    await page.getByTitle(/^Search commands \(/).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill(name);
    await keyboard.press('Enter');
    await session.settle();
  };
  const goTo = async (bar: number, staff = 1, voice = 1) => {
    await session.keys('Escape Cmd+f');
    const field = page.getByPlaceholder('Measure, p2, r1, A');
    await field.waitFor();
    await keyboard.type(String(bar));
    await keyboard.press('Enter');
    await keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    // Down through the voices and staves at the same beat.
    for (let step = 0; step < 4; step += 1) {
      const at = (await session.state()).selectedNote;
      if (at && at.staffIndex === staff && (at.voiceId === voice || voice === 0)) return;
      await session.keys('Alt+ArrowDown');
    }
  };
  const write = async (staff: number, voice: number) => {
    let bar = -1;
    let armed = '';
    let inTriplet = 0;
    for (const note of notesOf(staff, voice)) {
      if (note.bar !== bar && note.bar !== bar + 1) {
        await goTo(note.bar, staff, 1);
        await session.keys(`n Cmd+Alt+${voice}`);
        armed = '';
      }
      bar = note.bar;
      // A triplet is named by its whole length: a quarter, then three eighths.
      if (note.triplet && inTriplet % 3 === 0) await session.keys('5 Cmd+3');
      else if (!note.triplet && note.value !== armed) await session.keys(`${VALUE[note.value.replace('.', '')]}${note.value.endsWith('.') ? ' .' : ''}`);
      armed = note.triplet ? '' : note.value;
      inTriplet = note.triplet ? inTriplet + 1 : 0;
      if (note.tied) { await session.keys('t'); continue; }
      if (note.alter !== inKey(note.bar, note.letter)) await session.keys(note.alter > 0 ? '+' : note.alter < 0 ? '-' : '=');
      const wanted = position(note);
      await session.keys(note.letter.toLowerCase());
      const typed = await session.state();
      const reached = position((typed.noteInputAnchor?.step ? typed.noteInputAnchor : typed.selectedNote)!);
      for (let octave = reached; octave < wanted; octave += 7) await session.keys('Cmd+ArrowUp');
      for (let octave = reached; octave > wanted; octave -= 7) await session.keys('Cmd+ArrowDown');
      let top = wanted;
      for (const tone of note.chord) {
        await session.keys(`Alt+${position(tone) - top + 1}`);
        top = position(tone);
      }
    }
    await session.keys('Cmd+Alt+1 Escape');
  };

  await session.keys('Cmd+n');
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#instrument-search')).toBeFocused();
  await dialog.locator('#instrument-search').fill('piano');
  await keyboard.press('Enter');
  await dialog.getByRole('button', { name: /Score information/ }).press('Enter');
  await dialog.getByLabel('Title', { exact: true }).fill('Study in Two Voices');
  await dialog.getByLabel('Key signature').focus();
  await keyboard.type('G major');
  await dialog.getByLabel('Initial number of measures').fill('24');
  await keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();

  await goTo(9);
  await mark('Alt+Shift+M', '5/8');
  await goTo(13);
  await mark('Alt+Shift+K', 'Eb');
  await mark('Alt+Shift+M', '4/4');
  await goTo(15, 2);
  await mark('Alt+Shift+C', 'treble');
  await goTo(17, 2);
  await mark('Alt+Shift+C', 'bass');

  await write(1, 1);
  await write(2, 1);
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const bare = (lines: string[]) => lines.filter((line) => !line.includes('[grace]')).map((line) => line.replace(/ \[(?!3:2)[^\]]*\]/g, ''));
  const first = / v1 @| key | time | clef /;
  expect(bare(facts(await session.xml(), first))).toEqual(bare(facts(J2, first)));

  /** Selects whole bars, from the first note to the last. */
  const bars = async (from: number, to: number, staff = 1) => {
    await goTo(from, staff);
    while ((await session.state()).selectedNote!.measureNumber <= to) await session.keys('Shift+ArrowRight');
    await session.keys('Shift+ArrowLeft');
  };

  // The pedal, while the left hand has one voice.
  for (const bar of [1, 5, 21, 22]) {
    await bars(bar, bar, 2);
    await mark('Alt+Shift+O', 'ped');
  }
  await write(2, 2);
  await write(1, 2);
  const music = / v[12] @| key | time | clef | pedal /;
  expect(bare(facts(await session.xml(), music))).toEqual(bare(facts(J2, music)));

  // The rest of the marks.
  const beat = async (bar: number, notes: number) => { await goTo(bar); for (let step = 0; step < notes; step += 1) await session.keys('ArrowRight'); };
  for (const [bar, text] of [[1, 'Andante q=76'], [9, 'Più mosso e=184'], [13, 'Tempo I q=76']] as const) { await goTo(bar); await mark('Alt+Shift+T', text); }
  for (const [bar, text] of [[1, 'p'], [3, 'mf'], [5, 'pp'], [9, 'mf'], [12, 'f'], [13, 'p'], [17, 'mp'], [18, 'f'], [21, 'p'], [24, 'pp']] as const) { await goTo(bar); await mark('Alt+Shift+D', text); }
  await beat(7, 1);
  await mark('Alt+Shift+D', 'mp');
  for (const [bar, key] of [[2, '<'], [4, '>'], [11, '<'], [17, '<'], [20, '>']] as const) { await bars(bar, bar); await session.keys(key); }
  await bars(5, 6);
  await mark('Alt+Shift+O', '8va');
  for (const [bar, notes] of [[1, 3], [2, 5], [14, 3]] as const) { await goTo(bar); await session.keys(`${'Shift+ArrowRight '.repeat(notes)}s`); }
  await goTo(9);
  await session.keys('Shift+ArrowRight Shift+ArrowRight Shift+S');
  await goTo(7);
  await session.keys('Shift+V');
  await beat(3, 5);
  await command('trill');
  await goTo(8);
  await command('mordent');
  await beat(18, 1);
  await command('turn');
  await beat(8, 1);
  await command('fermata');
  for (const staff of [1, 2]) { await goTo(24, staff); await command('fermata'); }
  await goTo(21);
  await mark('Cmd+e', 'dolce');
  await goTo(23);
  await mark('Cmd+e', 'rit.');
  // The bars of 5/8 made the score two bars longer; the final barline comes back with the end.
  await goTo(25);
  await session.keys('Cmd+Shift+ArrowRight Cmd+Shift+ArrowRight Cmd+Delete');
  await goTo(7);
  // The new grace note is selected at once (KB6).
  await session.keys('/ Alt+Shift+ArrowDown');
  if (process.env.NEX_JOB_OUT) writeFileSync(process.env.NEX_JOB_OUT, await session.xml());
  const all = /^(s\d(?!.* direction$)|slur|tie)/;
  // The end of bar 17 and the beginning of bar 18 are one place.
  const same = (lines: string[]) => lines.map((line) => line.replace('m18 @0 wedge stop', 'm17 @4 wedge stop')).sort();
  expect(same(facts(await session.xml(), all))).toEqual(same(facts(J2, all)));
  const ornaments = (xml: string) => xml.match(/<(trill-mark|mordent|turn)\/>/g);
  expect(ornaments(await session.xml())).toEqual(ornaments(J2));
});
