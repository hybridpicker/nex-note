import { expect, test } from '@playwright/test';

import { scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';
import { Pointer } from './support/pointer';

const height = (pitch: string) => Number(pitch.at(-1)) * 7 + 'CDEFGAB'.indexOf(pitch[0]!);

/* Ledger MO3: in a bar with notes the preview ended a ledger line above the staff, so nothing above C6 could be clicked. */
for (const parts of [1, 2]) {
  test(`MO3: a bar with notes takes clicks up to four ledger lines above and below (${parts} staves)`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 12, parts: Array.from({ length: parts }, () => ({ ...TREBLE })) }), screenshots: false });
    const mouse = new Pointer(session);
    await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
    await mouse.arm('value:quarter');
    const line = [[0, 'B5'], [1, 'D6'], [2, 'G6'], [3, 'A5']] as const;
    for (const [beat, pitch] of line) await mouse.note(5, beat, pitch);
    for (const [beat, pitch] of [[0, 'C4'], [1, 'D3'], [2, 'A3'], [3, 'E4']] as const) await mouse.note(6, beat, pitch, parts);
    const written = summarizeScore(await session.xml()).filter((entry) => /m[56] v1 /.test(entry) && !entry.includes('rest')).map((entry) => entry.split(' ').at(-2));
    expect(written).toEqual(['B5', 'D6', 'G6', 'A5', 'C4', 'D3', 'A3', 'E4']);
  });
}

test('MO4: a click in an empty bar beside the last note of the bar before writes where the preview stands', async ({ page }, testInfo) => {
  const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
  const session = await EntrySession.boot(page, testInfo, {
    xml: scoreXml({ beats: 4, beatType: 4, measures: 20, parts: [{ ...TREBLE, content: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`${index + 1}:1`, [...'CDEC'].map(quarter).join('')])) }] }), screenshots: false,
  });
  const mouse = new Pointer(session);
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
  await mouse.arm('value:half');
  const box = await mouse.staff(11);
  const last = await session.noteheadCenter(39);
  const before = await session.xml();
  const places: string[] = [];
  for (const [right, down] of [[2, 0], [3, 3], [5, -3], [8, 3]] as const) {
    const at = { x: box.x + right, y: last.y + down };
    await page.mouse.move(at.x, at.y, { steps: 3 });
    await expect.poll(async () => (await session.ghost())?.measure, { message: `preview ${right} px into the bar` }).toBe(11);
    await page.mouse.click(at.x, at.y);
    const wrote = await expect.poll(async () => summarizeScore(await session.xml()).some((line) => /m11 v1 @0 [A-G]5? ?\S* ?half/.test(line)), { timeout: 3_000 }).toBe(true).then(() => true, () => false);
    if (!wrote) { places.push(`${right}, ${down}`); continue; }
    await mouse.press(page.getByRole('button', { name: /^Undo/ }).first());
    await expect.poll(() => session.xml()).toBe(before);
  }
  expect(places, 'clicks that did something else than the preview showed').toEqual([]);
});

test('MO4: behind a dotted note the click writes on the beat of the preview, wherever in its reach it lands', async ({ page }, testInfo) => {
  const note = (step: string, duration: number, type: string, dot = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${dot}</note>`;
  const session = await EntrySession.boot(page, testInfo, {
    xml: scoreXml({ beats: 4, beatType: 4, measures: 8, parts: [{ ...TREBLE, content: { '1:1': `${note('C', 4, 'quarter')}${note('D', 2, 'eighth')}${note('E', 2, 'eighth')}${note('F', 6, 'quarter', '<dot/>')}<note><rest/><duration>2</duration><voice>1</voice><type>eighth</type></note>` } }] }), screenshots: false,
  });
  const mouse = new Pointer(session);
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
  await mouse.arm('value:eighth');
  const box = await mouse.staff(1);
  const before = await session.xml();
  const wrong: string[] = [];
  let tried = 0;
  for (let x = box.x + box.width * 0.6; x < box.x + box.width - 4; x += 7) {
    await page.mouse.move(x, box.y + box.height * 0.27, { steps: 3 });
    await page.waitForTimeout(150);
    const ghost = await session.ghost();
    if (!ghost) continue;
    tried += 1;
    const [num, den] = String(ghost.timestamp).split('/').map(Number);
    await page.mouse.click(x, box.y + box.height * 0.27);
    await expect.poll(async () => (await session.xml()) !== before, { timeout: 3_000 }).toBe(true).catch(() => undefined);
    const beat = (num! / den!) * 4;
    if (!summarizeScore(await session.xml()).some((line) => line.includes(`m1 v1 @${beat} ${ghost.pitch} eighth`))) wrong.push(`${Math.round(x - box.x)} px: preview ${ghost.pitch} at ${beat}`);
    if ((await session.xml()) !== before) { await mouse.press(page.getByRole('button', { name: /^Undo/ }).first()); await expect.poll(() => session.xml()).toBe(before); }
  }
  expect(tried).toBeGreaterThan(5);
  expect(wrong, 'clicks beside their preview').toEqual([]);
});

test('MO4: a hand that moves and presses within one frame writes where it pressed', async ({ page }, testInfo) => {
  const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 8, parts: [{ ...TREBLE, content: { '1:1': [...'CDEF'].map(quarter).join('') } }] }), screenshots: false });
  const mouse = new Pointer(session);
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
  await mouse.arm('value:quarter');
  const heads = await Promise.all([0, 1, 2, 3].map((index) => session.noteheadCenter(index)));
  const before = await session.xml();
  for (const [from, to] of [[3, 0], [0, 3], [1, 2], [2, 0]] as const) {
    await page.mouse.move(heads[from]!.x, heads[from]!.y - 20, { steps: 3 });
    await expect.poll(async () => String((await session.ghost())?.timestamp)).toMatch(new RegExp(`^${from * 4}/16|^${from}/4|^0/`));
    await page.mouse.click(heads[to]!.x, heads[to]!.y - 20);
    await expect.poll(async () => (await session.xml()) !== before).toBe(true);
    const changed = summarizeScore(await session.xml()).filter((line) => /m1 v1/.test(line)).filter((line) => !summarizeScore(before).includes(line)).map((line) => line.split(' ')[2] ?? '');
    expect([...new Set(changed)], `from beat ${from + 1} to beat ${to + 1}`).toEqual([`@${to}`]);
    await mouse.press(page.getByRole('button', { name: /^Undo/ }).first());
    await expect.poll(() => session.xml()).toBe(before);
  }
});

test('MO4: a note of another staff or beat near the pointer keeps its value; the click writes the preview', async ({ page }, testInfo) => {
  const content = (step: string, octave: number, duration: number, type: string) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`;
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 6, parts: [
    { id: 'P1', name: 'Cello', clefs: [{ sign: 'F', line: 4 }], content: { '2:1': content('E', 2, 8, 'half') + content('G', 2, 8, 'half') } }, { ...TREBLE, id: 'P2', name: 'Violin' },
  ] }), screenshots: false });
  const mouse = new Pointer(session);
  await mouse.press(page.getByRole('button', { name: /^Note Input/ }).first());
  await mouse.arm('value:eighth');
  const low = await session.noteheadCenter(0);
  const before = await session.xml();
  const cello = summarizeScore(before).filter((line) => line.startsWith('P1 '));
  let inViolin = 0;
  for (let down = 4; down < 56; down += 4) {
    await page.mouse.move(low.x + 2, low.y + down, { steps: 3 });
    await page.waitForTimeout(150);
    const ghost = await session.ghost();
    const violin = ghost && height(ghost.pitch!) >= height('C5');
    if (!violin) continue;
    inViolin += 1;
    await page.mouse.click(low.x + 2, low.y + down);
    await expect.poll(async () => (await session.xml()) !== before).toBe(true);
    const after = summarizeScore(await session.xml());
    expect(after.filter((line) => line.startsWith('P1 ')), `${down} px below the note`).toEqual(cello);
    const [num, den] = String(ghost.timestamp).split('/').map(Number);
    expect(after.join('\n')).toContain(`P2 m${ghost.measure} v1 @${(num! / den!) * 4} ${ghost.pitch} eighth`);
    await mouse.press(page.getByRole('button', { name: /^Undo/ }).first());
    await expect.poll(() => session.xml()).toBe(before);
  }
  expect(inViolin).toBeGreaterThan(1);
});

/* Ledger MO6: the nearest note took every click up to 24 px around it, and the staff lines did too, so a full bar could not be chosen. */
test('MO6: a click between the notes of a full bar selects the bar, a click on a note the note', async ({ page }, testInfo) => {
  const eighth = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>eighth</type></note>`;
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [{ ...TREBLE, content: { '2:1': [...'CDEFCDEF'].map(eighth).join('') } }] }), screenshots: false });
  const box = await new Pointer(session).staff(2);
  const lines = await page.locator('[data-testid="score-canvas"] .vf-stave path').evaluateAll((paths) => paths.map((path) => path.getBoundingClientRect()).filter((rect) => rect.width > 60).map((rect) => rect.top + rect.height / 2));
  const [top, bottom] = [Math.min(...lines), Math.max(...lines)];
  const heads = await Promise.all(Array.from({ length: 8 }, (_, index) => session.noteheadCenter(index)));
  const bar = heads.filter((head) => head.x > box.x && head.x < box.x + box.width).sort((left, right) => left.x - right.x);
  // Between two heads, on the lowest line and in the space below the notes.
  for (const y of [bottom, (3 * bottom + top) / 4]) {
    await page.mouse.click((bar[4]!.x + bar[5]!.x) / 2, y);
    await expect.poll(async () => (await session.state()).selectionCount).toBe(8);
    await page.keyboard.press('Escape');
  }
  for (const beside of [0, 3]) {
    await page.mouse.click(bar[2]!.x + beside, bar[2]!.y);
    await expect.poll(async () => (await session.state()).selectionCount).toBe(1);
    expect((await session.state()).selectedNote).toMatchObject({ measureNumber: 2, step: 'E' });
    await page.keyboard.press('Escape');
  }
});

/* Ledger MO7: one line up counted as a semitone, so an A pulled to the next line became an A sharp. */
test('MO7: a note dragged to another line is the pitch of that line, with the accidental of the bar', async ({ page }, testInfo) => {
  const quarter = (step: string, octave: number, alter = 0) => `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type>${alter ? '<accidental>flat</accidental>' : ''}</note>`;
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 3, fifths: 1, parts: [{ ...TREBLE, content: { '1:1': `${quarter('B', 4, -1)}${quarter('A', 4)}${quarter('D', 5)}${quarter('E', 5)}` } }] }), screenshots: false });
  const mouse = new Pointer(session);
  const line = async () => summarizeScore(await session.xml()).filter((entry) => /m1 v1/.test(entry)).map((entry) => entry.split(' ').at(-2));
  await mouse.dragNote(1, 1, 'A4', 1);
  expect(await line()).toEqual(['Bb4', 'Bb4', 'D5', 'E5']);
  await mouse.dragNote(1, 3, 'E5', 1);
  expect(await line()).toEqual(['Bb4', 'Bb4', 'D5', 'F#5']);
  await mouse.dragNote(1, 2, 'D5', -4);
  expect(await line()).toEqual(['Bb4', 'Bb4', 'G4', 'F#5']);
});

/* Ledger MO8: a drawn note was found by time and pitch alone, so a new grace note of the same pitch moved its main note. */
test('MO8: of a grace note and a main note of the same pitch, the one under the pointer is taken', async ({ page }, testInfo) => {
  const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
  const session = await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: { '1:1': `${quarter('B')}${quarter('C')}${quarter('D')}${quarter('E')}` } }] }), screenshots: false });
  const mouse = new Pointer(session);
  // Made in the app: a new grace note has another id than one that was read from a file.
  await mouse.select(1, 0, 'B4');
  await mouse.palette('Tuplets', /grace/i);
  /** The heads of the first beat from left to right: grace notes, then the main note. */
  const heads = async () => (await page.locator('[data-testid="score-canvas"] .vf-notehead').evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }))).sort((a, b) => a.x - b.x);
  const drag = async (index: number, steps: number) => {
    const head = (await heads())[index]!;
    await page.mouse.click(head.x, head.y);
    await session.settle();
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x, head.y + steps * 3.35, { steps: 6 });
    await page.mouse.up();
    await session.settle();
  };
  const first = async () => summarizeScore(await session.xml()).filter((line) => /^m1 v1 @0 /.test(line)).map((line) => line.replace('m1 v1 @0 ', ''));
  expect(await first()).toEqual(['B4 eighth [grace]', 'B4 quarter']);
  await drag(0, 2);
  expect(await first()).toEqual(['G4 eighth [grace]', 'B4 quarter']);
  await drag(1, 3);
  expect(await first()).toEqual(['G4 eighth [grace]', 'F4 quarter']);
});
