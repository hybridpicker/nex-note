import { expect, test } from '@playwright/test';

import { REFERENCE_TASKS, type ReferenceTask } from '../test/support/reference-tasks';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';
import { Pointer } from './support/pointer';

/*
 * R7 and R8 of docs/note-entry-mastery-prompt.md (gate 6 of docs/first-class-editor-prompt.md): R1 and R6 again, with
 * the mouse alone. The keyboard types text and nothing else.
 */

test.use({ actionTimeout: 8_000 });

const task = (id: ReferenceTask['id']) => REFERENCE_TASKS.find((entry) => entry.id === id)!;
const result = async (session: EntrySession) => summarizeScore(await session.xml()).sort();

test('R7: eight bars of melody with the mouse alone', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const session = await EntrySession.boot(page, testInfo, { xml: task('R1').start(), screenshots: false });
  const mouse = new Pointer(session);
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());

  // Bar, value, then beat and pitch of every note. A dot or a sign is armed for one note.
  let armed = '';
  let dotted = false;
  const write = async (bar: number, beat: number, value: string, pitch: string) => {
    // An empty bar offers its beginning only, as in MuseScore: the rest before a note is written.
    if (bar === 2 && beat === 1) { await mouse.arm('value:quarter'); await mouse.rest(); armed = 'quarter'; dotted = false; }
    const name = value.replace('.', '');
    if (armed !== name) { await mouse.arm(`value:${name}`); armed = name; dotted = false; }
    if (dotted !== value.endsWith('.')) { await mouse.arm('dot:toggle'); dotted = !dotted; }
    const sign = /#/.test(pitch) ? 'sharp' : /[A-G]b/.test(pitch) ? 'flat' : '';
    if (sign) await mouse.arm(`accidental:${sign}`);
    await mouse.note(bar, beat, pitch);
  };
  for (const [bar, beat, value, pitch] of [
    [1, 0, 'quarter', 'C5'], [1, 1, 'eighth', 'D5'], [1, 1.5, 'eighth', 'E5'], [1, 2, 'quarter.', 'F5'], [1, 3.5, 'eighth', 'G5'],
    [2, 1, 'quarter', 'G#5'], [2, 2, 'quarter', 'Bb5'], [2, 3, 'quarter', 'A5'],
    [3, 0, 'half', 'G5'], [3, 2, 'quarter', 'F5'], [3, 3, 'quarter', 'E5'],
    [4, 0, 'quarter', 'E5'], [4, 1, 'eighth', 'D5'], [4, 1.5, 'eighth', 'C5'], [4, 2, 'quarter', 'C5'], [4, 3, 'quarter', 'D5'],
    [5, 0, 'quarter', 'C5'], [5, 0, 'quarter', 'E5'], [5, 0, 'quarter', 'G5'], [5, 1, 'quarter', 'D5'], [5, 2, 'half', 'E5'],
    [6, 0, 'quarter', 'C5'], [6, 1, 'quarter', 'D5'], [6, 2, 'quarter', 'E5'], [6, 3, 'quarter', 'F5'],
    [7, 0, 'quarter', 'G5'], [7, 1, 'quarter', 'A5'], [7, 2, 'half', 'B5'],
    [8, 0, 'whole', 'C6'],
  ] as const) await write(bar, beat, value, pitch);
  // The triplet: the quarter C, which the button of the palette divides.
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
  await mouse.select(4, 2, 'C5');
  await mouse.palette('Tuplets', /triplet/i);
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
  armed = '';
  await write(4, 2 + 1 / 3, 'eighth', 'D5');
  await write(4, 2 + 2 / 3, 'eighth', 'E5');
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());

  await mouse.select(3, 3, 'E5');
  await mouse.palette('Ties', /^Tie|tie/);
  await mouse.select(5, 1, 'D5');
  await mouse.palette('Tuplets', /grace/i);
  await mouse.select(6, 0, 'C5');
  await mouse.palette('Dynamics', /^Forte/);
  await mouse.select(6, 1, 'D5');
  await mouse.palette('Articulations', /^Accent/);
  await mouse.select(6, 2, 'E5');
  await mouse.press(page.locator('[data-quick-tool="slur"]'));
  const end = await mouse.select(7, 0, 'G5');
  const core = await session.core();
  if (core.slurs.length !== 1) throw new Error(`${core.slurs.length} slurs`);
  await mouse.selectLine('.vf-curve, .vf-slur, [id^="slur"]', 1);
  await mouse.dragEnd('stop', end.x);

  expect(await result(session)).toEqual([...task('R1').expected!].sort());
});

test('R8: the marks of R6 with the mouse alone', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const session = await EntrySession.boot(page, testInfo, { xml: task('R6').start(), screenshots: false });
  const mouse = new Pointer(session);
  await mouse.menu(1, 0, 'C5', /^Tempo/, 'Allegro q=120');
  await mouse.menu(1, 0, 'C5', /^Rehearsal/, 'A');
  await mouse.menu(5, 0, 'E5', /^Rehearsal/, 'B');
  await mouse.menu(7, 0, 'F5', /^Staff text/, 'dolce');
  for (const [bar, pitch, name] of [[1, 'C5', /^Mezzo forte/], [5, 'E5', /^Forte/], [7, 'F5', /^Piano/]] as const) {
    await mouse.select(bar, 0, pitch);
    await mouse.palette('Dynamics', name);
  }
  await mouse.select(2, 0, 'G5');
  await mouse.palette('Articulations', /^Accent/);
  for (const [beat, pitch] of [[0, 'A5'], [1, 'G5'], [2, 'F5'], [3, 'E5']] as const) { await mouse.select(3, beat, pitch); await mouse.palette('Articulations', /^Staccato\b/); }
  for (const [beat, pitch] of [[0, 'F5'], [1, 'E5'], [2, 'D5'], [3, 'E5']] as const) { await mouse.select(7, beat, pitch); await mouse.palette('Articulations', /^Tenuto/); }

  // A slur and a hairpin begin over one note or bar; their end is dragged where it belongs.
  for (const [bar, first, last] of [[1, 'C5', 'F5'], [5, 'E5', 'A5']] as const) {
    const { x } = await mouse.select(bar, 3, last);
    await mouse.select(bar, 0, first);
    await mouse.press(page.locator('[data-quick-tool="slur"]'));
    await mouse.selectLine('.vf-curve, .vf-slur, [id^="slur"]', bar);
    await mouse.dragEnd('stop', x);
  }
  for (const [bar, first, kind] of [[3, 'A5', /crescendo/i], [6, 'G5', /diminuendo|decrescendo/i]] as const) {
    const box = await mouse.staff(bar);
    const head = await mouse.select(bar, 0, first);
    await mouse.palette('Dynamics', kind);
    if (!(await result(session)).includes(`m${bar} @4 wedge stop`)) {
      await mouse.selectHairpin(bar, head);
      await mouse.dragEnd('stop', box.x + box.width - 8);
    }
  }
  expect(await result(session)).toEqual([...task('R6').expected!].sort());
});
