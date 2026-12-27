import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { summarizeScore } from '../test/support/score-summary';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { EntrySession } from './support/entry-session';
import { Pointer } from './support/pointer';

/*
 * Jobs J1, J2 and J4 of docs/first-class-editor-prompt.md with the mouse (gate 6): every note is a click where the
 * preview shows it, every sign a button, a menu entry or a drag. The keyboard types text: titles, chord symbols, words.
 */

test.use({ actionTimeout: 8_000 });

const read = (name: string) => readFileSync(`test/fixtures/page-corpus/${name}.musicxml`, 'utf8');
const facts = (xml: string, pattern: RegExp) => summarizeScore(xml).filter((line) => pattern.test(line)).sort();

interface Note { bar: number; beat: number; pitch: string; value: string; marks: string; added: boolean }
/** The notes of one voice of the end score, in their order. `prefix` is what the summary puts before the bar. */
function notesOf(xml: string, prefix: string, voice: number): Note[] {
  return summarizeScore(xml).flatMap((line) => {
    const [, bar, beat, added, pitch, value, marks] = new RegExp(`^${prefix}m(\\d+) v${voice} @([\\d.]+) (\\+?)(rest|[A-G][#b]*\\d) (\\w+\\.?)(.*)$`).exec(line) ?? [];
    return bar ? [{ bar: Number(bar), beat: Number(beat), added: Boolean(added), pitch: pitch!, value: value!, marks: marks! }] : [];
  });
}

/** Writes a voice with clicks. `signs` says which accidental a note needs beside its key. */
async function write(mouse: Pointer, notes: Note[], staff: number, voice: number, inKey: (bar: number, letter: string) => string) {
  const { page } = mouse;
  const input = page.getByRole('button', { name: /^Note Input/ }).first();
  await mouse.press(input);
  if (voice > 1) await page.getByLabel('Voice', { exact: true }).first().selectOption(String(voice));
  let value = '';
  const accidentals = new Map<string, string>();
  for (const [index, note] of notes.entries()) {
    if (note.marks.includes('grace')) continue;
    const triplet = note.marks.includes('3:2');
    if (triplet && (notes[index - 1]?.beat ?? -1) !== note.beat && Math.abs(note.beat % 1) < 0.01) {
      // A quarter on the beat becomes a triplet; its other two notes are clicked into the rests.
      await arm('quarter');
      await mouse.note(note.bar, note.beat, note.pitch, staff);
      await mouse.press(input);
      await mouse.select(note.bar, note.beat, note.pitch, staff);
      await mouse.palette('Tuplets', /triplet/i);
      await mouse.press(input);
      if (voice > 1) await page.getByLabel('Voice', { exact: true }).first().selectOption(String(voice));
      value = '';
      continue;
    }
    await arm(note.value);
    // Rests are written where notes follow in their bar; behind the last note they stand by themselves.
    if (note.pitch === 'rest') {
      if (notes[index + 1]?.bar === note.bar && notes.slice(index + 1).some((later) => later.bar === note.bar && later.pitch !== 'rest')) await mouse.rest();
      continue;
    }
    const [, letter, sign] = /^([A-G])([#b]*)/.exec(note.pitch)!;
    const place = `${note.bar}:${note.pitch.replace(/[#b]/g, '')}`;
    if (sign !== (accidentals.get(place) ?? inKey(note.bar, letter!))) {
      await mouse.arm(`accidental:${sign === '#' ? 'sharp' : sign === 'b' ? 'flat' : 'natural'}`);
      accidentals.set(place, sign!);
    }
    await mouse.note(note.bar, note.beat, note.pitch, staff);
  }
  if (voice > 1) await page.getByLabel('Voice', { exact: true }).first().selectOption('1');
  await mouse.press(input);

  async function arm(wanted: string) {
    if (wanted === value) return;
    if (wanted.replace('.', '') !== value.replace('.', '')) { await mouse.arm(`value:${wanted.replace('.', '')}`); value = wanted.replace('.', ''); }
    if (wanted.endsWith('.') !== value.endsWith('.')) await mouse.arm('dot:toggle');
    value = wanted;
  }
}

async function newScore(session: EntrySession, mouse: Pointer, instruments: string[], title: string, bars: number, key?: string) {
  const { page } = session;
  await mouse.press(page.getByRole('button', { name: 'Show all' }));
  await mouse.press(page.getByRole('button', { name: /^Choose template/ }));
  const dialog = page.getByRole('dialog');
  await mouse.press(dialog.getByRole('button', { name: /Choose instruments/ }));
  for (const name of instruments) {
    await dialog.locator('#instrument-search').click();
    await dialog.locator('#instrument-search').fill(name);
    await mouse.press(dialog.getByRole('button', { name: new RegExp(name, 'i') }).first());
  }
  await mouse.press(dialog.getByRole('button', { name: /Score information/ }));
  await dialog.getByLabel('Title', { exact: true }).fill(title);
  if (key) await dialog.getByLabel('Key signature').selectOption({ label: key });
  await dialog.getByLabel('Initial number of measures').fill(String(bars));
  await dialog.getByRole('button', { name: /^Create/ }).click();
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();
}

test('J1 with the mouse: a lead sheet from the empty app to its last bar', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const J1 = read('j1');
  const session = await EntrySession.empty(page, testInfo);
  const mouse = new Pointer(session);
  await newScore(session, mouse, ['Soprano'], 'Evening Study', 20, 'Bb major');
  await write(mouse, notesOf(J1, '', 1), 1, 1, (_, letter) => ('BE'.includes(letter) ? 'b' : ''));
  const notes = /^m\d+ (v1|key|time|clef)/;
  const bare = (lines: string[]) => lines.map((line) => line.replace(/ \[(tie|fermata)\]/, ''));
  expect(bare(facts(await session.xml(), notes))).toEqual(bare(facts(J1, notes)));
  for (const [bar, pitch] of [[13, 'Eb5'], [19, 'Bb4']] as const) { await mouse.select(bar, 0, pitch); await mouse.palette('Ties', /tie/i); }
  await mouse.select(20, 0, 'Bb4');
  await mouse.palette('Articulations', /^Fermata/);

  // Chord symbols: the field opens once, Space goes to the next beat or note.
  const chords = new Map(facts(J1, / harmony /).map((line) => { const [, bar, beat, name] = /^m(\d+) @([\d.]+) harmony (.+)$/.exec(line)!; return [`${bar}:${beat}`, name!] as const; }));
  const onsets = new Map<number, Set<number>>();
  for (const line of facts(J1, /^m\d+ v1 @/)) { const [, bar, beat] = /^m(\d+) v1 @([\d.]+)/.exec(line)!; onsets.set(Number(bar), (onsets.get(Number(bar)) ?? new Set([0, 1, 2, 3])).add(Number(beat))); }
  let text = '';
  for (let bar = 1; bar <= 20; bar += 1) {
    for (const beat of [...onsets.get(bar)!].sort((left, right) => left - right)) text += `${chords.get(`${bar}:${beat}`) ?? ''}${bar < 20 || beat < 3 ? ' ' : ''}`;
  }
  await mouse.selectRest(1);
  await mouse.menuHere(/^Enter chord symbol/, text.trimEnd());
  expect(facts(await session.xml(), / harmony /)).toEqual(facts(J1, / harmony /));

  const verse = (number: number) => summarizeScore(J1).filter((line) => line.startsWith(`lyric ${number} `))
    .map((line) => { const [, word, place] = /"([^"]*)" (\w+)/.exec(line)!; return `${word}${place === 'begin' || place === 'middle' ? '-' : ' '}`; }).join('').trimEnd();
  for (const number of [1, 2]) await mouse.menu(1, 1, 'C5', /^Lyrics/, verse(number));
  expect(facts(await session.xml(), /^lyric/)).toEqual(facts(J1, /^lyric/));

  await mouse.selectRest(1);
  for (const [name, words] of [[/Tempo/, 'Medium Swing q=132'], [/Rehearsal/, 'A'], [/Repeat/, '|:'], [/Repeat/, 'segno']] as const) await mouse.field(name, words);
  for (const [bar, beat, pitch, name, words] of [
    [5, 0, 'A4', /Rehearsal/, 'B'], [8, 0, 'D5', /Repeat/, 'To Coda'], [10, 0, 'Bb4', /Repeat/, ':|'], [13, 0, 'Eb5', /Rehearsal/, 'C'],
    [16, 2, 'F#5', /Repeat/, '||'], [16, 2, 'F#5', /Repeat/, 'D.S. al Coda'], [17, 0, 'G5', /Repeat/, 'coda'], [20, 0, 'Bb4', /Repeat/, '|]'],
  ] as const) {
    await mouse.select(bar, beat, pitch);
    await mouse.field(name, words);
  }
  for (const [from, to, words] of [[9, 10, '1.'], [11, 12, '2.-']] as const) {
    await mouse.selectBars(from, to);
    await mouse.field(/Repeat/, words);
  }
  expect(facts(await session.xml(), /^(?!.* direction$)/)).toEqual(facts(J1, /^(?!.* direction$)/));
});

const SHARPS = 'FCGDAEB';
/** The sign a key gives a letter. */
const signOf = (fifths: number) => (_: number, letter: string) => (fifths > 0 && SHARPS.slice(0, fifths).includes(letter) ? '#' : fifths < 0 && SHARPS.slice(7 + fifths).includes(letter) ? 'b' : '');

async function mark(mouse: Pointer, group: string, name: RegExp, bar: number, beat: number, pitch: string, staff = 1) {
  await mouse.select(bar, beat, pitch, staff);
  await mouse.palette(group, name);
}

test('J4 with the mouse: a wind quartet that begins as a trio, with a correction in a part', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const J4 = read('j4');
  const session = await EntrySession.empty(page, testInfo);
  const mouse = new Pointer(session);
  await newScore(session, mouse, ['Flute', 'Cello', 'Violin'], 'Wind Study', 12);
  await mouse.selectBars(9, 9);
  await mouse.palette('Key signatures', /^D major/);

  const [concert, later] = [signOf(0), signOf(2)];
  const inConcert = (bar: number, letter: string) => (bar < 9 ? concert : later)(bar, letter);
  await write(mouse, notesOf(J4, 'P1 ', 1), 1, 1, inConcert);
  await write(mouse, notesOf(J4, 'P4 ', 1), 2, 1, inConcert);
  // For a violin as it sounds: a step below what the clarinet reads.
  await write(mouse, notesOf(J4, 'P2 ', 1).map((note) => {
    if (note.pitch === 'rest') return note;
    const [, letter, octave] = /^([A-G])[#b]*(\d)$/.exec(note.pitch)!;
    const step = Number(octave) * 7 + 'CDEFGAB'.indexOf(letter!) - 1;
    return { ...note, pitch: `${'CDEFGAB'[step % 7]}${inConcert(note.bar, 'CDEFGAB'[step % 7]!)}${Math.floor(step / 7)}` };
  }), 3, 1, inConcert);

  // The violin becomes a clarinet, moves up, and the horn joins.
  await mouse.press(page.getByRole('button', { name: 'Edit', exact: true }));
  await mouse.press(page.getByRole('menuitem', { name: /^Instruments/ }));
  const instruments = page.getByTestId('instruments-dialog');
  const option = (name: string) => instruments.getByRole('option', { name });
  const up = instruments.getByRole('button', { name: 'Move up' });
  await mouse.press(option('Violin'));
  await mouse.press(instruments.getByRole('button', { name: 'Replace…' }));
  await mouse.press(instruments.getByRole('button', { name: 'Clarinet in Bb', exact: true }));
  await mouse.press(option('Clarinet in Bb'));
  await mouse.press(up);
  await instruments.getByRole('searchbox').fill('horn');
  await mouse.press(instruments.getByRole('button', { name: 'Horn in F' }));
  await instruments.getByRole('searchbox').fill('');
  await mouse.press(option('Horn in F'));
  while ((await instruments.getByRole('option').allTextContents()).findIndex((text) => text.includes('Horn')) > 2) await mouse.press(up);
  await mouse.press(instruments.getByRole('button', { name: 'Apply' }));
  await expect.poll(async () => importMusicXmlToCore(await session.xml()).score.parts.map((part) => part.name)).toEqual(['Flute', 'Clarinet in Bb', 'Horn in F', 'Cello']);

  await write(mouse, notesOf(J4, 'P3 ', 1), 3, 1, (bar, letter) => signOf(bar < 9 ? 1 : 3)(bar, letter));
  const notes = / v1 @| key | time | clef /;
  const bare = (lines: string[]) => lines.map((line) => line.replace(/ \[(staccato|fermata)\]/, ''));
  expect(bare(facts(await session.xml(), notes))).toEqual(bare(facts(J4, notes)));

  /** The first note of a bar of a part. */
  const first = (part: number, bar: number) => notesOf(J4, `P${part} `, 1).find((note) => note.bar === bar && note.pitch !== 'rest')!;
  const at = (part: number, bar: number) => { const note = first(part, bar); return [bar, note.beat, note.pitch] as const; };
  await mouse.menu(...at(1, 1), /^Tempo/, 'Allegretto q=104');
  await mouse.menu(...at(1, 9), /^Rehearsal/, 'A');
  for (const [part, bar, name] of [[1, 1, 'Mezzo forte'], [2, 1, 'Mezzo forte'], [4, 1, 'Mezzo forte'], [1, 4, 'Forte'], [2, 5, 'Mezzo piano'], [4, 5, 'Piano'], [1, 9, 'Piano'], [2, 9, 'Piano'], [3, 9, 'Piano'], [4, 9, 'Piano']] as const) {
    await mark(mouse, 'Dynamics', new RegExp(`^${name}`), ...at(part, bar), part);
  }
  await mouse.menu(...at(2, 5), /^Staff text/, 'Solo', 2);
  await mouse.selectBars(3, 3);
  await mouse.palette('Dynamics', /^Crescendo/i);
  await mouse.span([1, 0, 'G5'], [1, 3, 'C6']);
  await mouse.press(page.locator('[data-quick-tool="slur"]'));
  const staccato = notesOf(J4, 'P1 ', 1).filter((note) => note.marks.includes('staccato'));
  for (const note of staccato) await mark(mouse, 'Articulations', /^Staccato\b/, note.bar, note.beat, note.pitch);
  for (const part of [1, 2, 3, 4]) await mark(mouse, 'Articulations', /^Fermata/, ...at(part, 12), part);
  await mouse.select(...at(1, 12));
  await mouse.palette('Barlines', /^Final barline/);
  const all = /^(P\d(?!.* direction$)|slur|tie)/;
  expect(facts(await session.xml(), all)).toEqual(facts(J4, all));

  // One wrong note is dragged up a step in the clarinet part; the score has it too. Undo is a button.
  await page.getByLabel('Score or part').selectOption({ label: 'Clarinet in Bb' });
  await expect(page.locator('[data-testid="score-canvas"]')).not.toContainText('Horn');
  await session.settle();
  const [, , pitch] = at(2, 1);
  mouse.part = 1;
  await mouse.dragNote(1, 0, pitch, 1);
  mouse.part = null;
  await expect.poll(async () => facts(await session.xml(), /^P2 m1 v1 @0 /)).toEqual(['P2 m1 v1 @0 G5 quarter.']);
  await page.getByLabel('Score or part').selectOption({ label: 'Full score' });
  await mouse.press(page.getByRole('button', { name: /^Undo/ }).first());
  expect(facts(await session.xml(), all)).toEqual(facts(J4, all));
});

test('J2 with the mouse: a piano study with two voices in each hand', async ({ page }, testInfo) => {
  test.setTimeout(900_000);
  const J2 = read('j2');
  const session = await EntrySession.empty(page, testInfo);
  const mouse = new Pointer(session);
  await newScore(session, mouse, ['Piano'], 'Study in Two Voices', 24, 'G major');
  const change = async (bar: number, group: string, name: RegExp, staff = 1) => { await mouse.selectBars(bar, bar, staff); await mouse.palette(group, name); };
  await change(9, 'Time signatures', /^Time 5\/8/);
  await change(13, 'Key signatures', /^E.? ?(b|♭|-flat)? ?major/);
  await change(13, 'Time signatures', /^Time 4\/4/);
  await change(15, 'Clefs', /^Treble clef$/, 2);
  await change(17, 'Clefs', /^Bass clef$/, 2);

  const inKey = (bar: number, letter: string) => signOf(bar < 13 ? 1 : -3)(bar, letter);
  await write(mouse, notesOf(J2, 's1 ', 1), 1, 1, inKey);
  await write(mouse, notesOf(J2, 's2 ', 1), 2, 1, inKey);
  const bare = (lines: string[]) => lines.filter((line) => !line.includes('[grace]')).map((line) => line.replace(/ \[(?!3:2)[^\]]*\]/g, ''));
  const first = / v1 @| key | time | clef /;
  expect(bare(facts(await session.xml(), first))).toEqual(bare(facts(J2, first)));

  for (const bar of [1, 5, 21, 22]) { await mouse.selectBars(bar, bar, 2); await mouse.field(/Line/, 'ped'); }
  await write(mouse, notesOf(J2, 's2 ', 2), 2, 2, inKey);
  await write(mouse, notesOf(J2, 's1 ', 2), 1, 2, inKey);
  const music = / v[12] @| key | time | clef | pedal /;
  expect(bare(facts(await session.xml(), music))).toEqual(bare(facts(J2, music)));

  /** The top note of the first voice at a place. */
  const at = (bar: number, beat = 0, staff = 1) => [bar, beat, notesOf(J2, `s${staff} `, 1).find((note) => note.bar === bar && Math.abs(note.beat - beat) < 0.01 && !note.marks.includes('grace'))!.pitch] as [number, number, string];
  for (const [bar, text] of [[1, 'Andante q=76'], [9, 'Più mosso e=184'], [13, 'Tempo I q=76']] as const) await mouse.menu(...at(bar), /^Tempo/, text);
  for (const [bar, name] of [[1, 'Piano'], [3, 'Mezzo forte'], [5, 'Pianissimo'], [9, 'Mezzo forte'], [12, 'Forte'], [13, 'Piano'], [17, 'Mezzo piano'], [18, 'Forte'], [21, 'Piano'], [24, 'Pianissimo']] as const) {
    await mark(mouse, 'Dynamics', new RegExp(`^${name} `), ...at(bar));
  }
  await mark(mouse, 'Dynamics', /^Mezzo piano/, ...at(7, 1));
  for (const [bar, name] of [[2, 'Crescendo'], [4, '(Decrescendo|Diminuendo)'], [11, 'Crescendo'], [17, 'Crescendo'], [20, '(Decrescendo|Diminuendo)']] as const) { await mouse.selectBars(bar, bar); await mouse.palette('Dynamics', new RegExp(`^${name}`, 'i')); }
  await mouse.selectBars(5, 6);
  await mouse.field(/Line/, '8va');
  for (const [bar, last] of [[1, 3], [2, 3], [14, 2]] as const) {
    await mouse.span(at(bar), at(bar, last));
    // A range takes both voices, and every voice would get its slur.
    await mouse.sameVoice();
    await mouse.press(page.locator('[data-quick-tool="slur"]'));
  }
  for (const bar of [19, 23]) await mark(mouse, 'Ties', /^Tie|tie/, ...at(bar));
  for (const beat of [0, 0.5, 1]) await mark(mouse, 'Articulations', /^Staccato\b/, ...at(9, beat));
  await mark(mouse, 'Articulations', /^Accent/, ...at(7));
  await mark(mouse, 'Articulations', /^Fermata/, ...at(8, 2));
  for (const staff of [1, 2]) await mark(mouse, 'Articulations', /^Fermata/, ...at(24, 0, staff), staff);
  await mark(mouse, 'Ornaments', /^Trill/, ...at(3, 3));
  await mark(mouse, 'Ornaments', /^Mordent/, ...at(8));
  // The other voice begins there too: a second click takes this note alone.
  await mouse.select(...at(18, 2));
  await mouse.again();
  await mouse.palette('Ornaments', /^Turn/);
  for (const [bar, words] of [[21, 'dolce'], [23, 'rit.']] as const) { await mouse.select(...at(bar)); await mouse.field(/Expression/, words); }
  // The bars of 5/8 made the score two bars longer; the final barline comes back with the end.
  await mouse.press(page.getByTitle(/Show panel/));
  await mouse.press(page.getByRole('button', { name: 'Inspector', exact: true }).last());
  for (const id of ['score', 'measure']) await mouse.press(page.locator(`button[aria-controls="score-inspector-section-${id}"]`));
  for (const bar of [26, 25]) { await mouse.selectBars(bar, bar); await mouse.press(page.getByRole('button', { name: `Delete m.${bar}` })); }
  await mouse.press(page.getByTitle(/Hide panel/));
  await mouse.select(...at(7));
  await mouse.palette('Tuplets', /grace/i);
  const grace = facts(await session.xml(), /\[grace\]/)[0]!;
  const written = / ([A-G])[#b]*(\d) /.exec(grace)!;
  const steps = 4 * 7 + 5 - (Number(written[2]) * 7 + 'CDEFGAB'.indexOf(written[1]!));
  if (steps !== 0) await mouse.dragNote(7, 0, `${written[1]}${written[2]}`, steps, 1, true);
  const all = /^(s\d(?!.* direction$)|slur|tie)/;
  // The end of bar 17 and the beginning of bar 18 are one place.
  const same = (lines: string[]) => lines.map((line) => line.replace('m18 @0 wedge stop', 'm17 @4 wedge stop')).sort();
  expect(same(facts(await session.xml(), all))).toEqual(same(facts(J2, all)));
  const ornaments = (xml: string) => xml.match(/<(trill-mark|mordent|turn)\/>/g);
  expect(ornaments(await session.xml())).toEqual(ornaments(J2));
});
