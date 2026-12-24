import { expect, test, type Page } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/* FB12, FB13 and FB18 of docs/first-class-editor-ledger.md: what a click on a note that is there does. */

type NoteOptions = { voice?: number; chord?: boolean; staff?: number };
const note = (step: string, octave: number, duration: number, type: string, { voice = 1, chord = false, staff }: NoteOptions = {}) => (
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration>`
  + `<voice>${voice}</voice><type>${type}</type>${staff ? `<staff>${staff}</staff>` : ''}</note>`
);
const chord = (tones: Array<[string, number]>, duration: number, type: string) => tones.map(([step, octave], index) => note(step, octave, duration, type, { chord: index > 0 })).join('');
/** Every pitch of a tone that is clicked stands once in the piece, so the pitch names the notehead. */
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
${chord([['C', 4], ['E', 4], ['G', 4]], 2, 'half')}${note('A', 4, 1, 'quarter')}${note('B', 4, 1, 'quarter')}</measure>
<measure number="2">${note('E', 5, 2, 'half')}${note('D', 5, 2, 'half')}<backup><duration>4</duration></backup>${note('F', 4, 4, 'whole', { voice: 2 })}</measure>
<measure number="3">${note('F', 5, 1, 'quarter')}${note('G', 5, 1, 'quarter')}${note('A', 5, 1, 'quarter')}${note('B', 5, 1, 'quarter')}</measure>
<measure number="4">${note('C', 5, 4, 'whole')}</measure></part></score-partwise>`;

async function boot(page: Page, testInfo: Parameters<typeof EntrySession.boot>[1]) {
  await page.addInitScript(() => {
    const target = window as typeof window & { __starts?: unknown[]; __NEX_NOTE_E2E_INSTRUMENT_LOADER__?: unknown };
    target.__starts = [];
    target.__NEX_NOTE_E2E_INSTRUMENT_LOADER__ = async () => ({ start(pitch: unknown) { target.__starts!.push(pitch); }, stop() {} });
  });
  return EntrySession.boot(page, testInfo, { xml: XML, stubAudio: false });
}

/** The middle of the notehead at `pitch`, found by its place on the staff. */
async function head(page: Page, pitch: string) {
  await expect.poll(() => page.getByTestId('score-canvas').evaluate((element) => (
    (element as HTMLElement).dataset.documentRevision === (element as HTMLElement).dataset.renderedRevision
  ))).toBe(true);
  const at = await page.evaluate((name) => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const staves = [...canvas.querySelectorAll('.vf-stave')].map((stave) => {
      const lines = [...stave.querySelectorAll('path')].map((path) => path.getBoundingClientRect()).filter((rect) => rect.width > 20 && rect.height < 3);
      const ys = lines.map((line) => line.y + line.height / 2).sort((left, right) => left - right);
      return { left: lines[0]!.left, right: lines[0]!.right, top: ys[0]!, step: (ys.at(-1)! - ys[0]!) / 8 };
    });
    const wanted = 'CDEFGAB'.indexOf(name[0]!) + 7 * Number(name[1]);
    const topLine = 'CDEFGAB'.indexOf('F') + 7 * 5;
    for (const element of canvas.querySelectorAll('.vf-notehead')) {
      const box = element.getBoundingClientRect();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const stave = staves.filter((entry) => x >= entry.left && x <= entry.right).sort((left, right) => Math.abs(left.top - y) - Math.abs(right.top - y))[0];
      if (stave && topLine - Math.round((y - stave.top) / stave.step) === wanted) return { x, y };
    }
    return null;
  }, pitch);
  if (!at) throw new Error(`${pitch} is not drawn`);
  return at;
}
const click = async (session: EntrySession, page: Page, pitch: string, modifiers: Array<'Shift'> = []) => {
  const at = await head(page, pitch);
  await session.click(at.x, at.y, { modifiers });
};
const count = async (session: EntrySession) => (await session.state()).selectionCount;
/** The notes handed to the instrument since `silence`. */
const sounded = (page: Page) => page.evaluate(() => (
  (window as typeof window & { __starts?: Array<string | number> }).__starts ?? []).map(Number).sort((left, right) => left - right));
const silence = (page: Page) => page.evaluate(() => { (window as typeof window & { __starts?: unknown[] }).__starts = []; });
/** The pitches that are left, bar by bar. */
async function pitches(session: EntrySession) {
  return (await session.core()).score.parts[0].staves[0].measures.map((measure) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => (
    event.kind === 'note' ? [`${event.pitch.step}${event.pitch.octave}`] : []
  ))).sort().join(' '));
}
const ALL = ['A4 B4 C4 E4 G4', 'D5 E5 F4', 'A5 B5 F5 G5', 'C5'];

test('FB12: a click on a tone of a chord takes and sounds the chord, the next click only the tone', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  await click(session, page, 'E4');
  expect(await count(session)).toBe(3);
  await expect.poll(() => sounded(page)).toEqual([60, 64, 67]);
  await silence(page);
  await click(session, page, 'E4');
  expect(await count(session)).toBe(1);
  expect((await session.state()).selectedNote).toMatchObject({ step: 'E', octave: 4 });
  await expect.poll(() => sounded(page)).toEqual([64]);
  await click(session, page, 'G4');
  expect((await session.state()).selectedNote).toMatchObject({ step: 'G', octave: 4 });
  expect(await count(session)).toBe(1);
  // From somewhere else it is the chord again.
  await click(session, page, 'A4');
  await click(session, page, 'G4');
  expect(await count(session)).toBe(3);
});

test('FB12: the tones of another voice that start there are taken and sound as well', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  await click(session, page, 'E5');
  expect(await count(session)).toBe(2);
  await expect.poll(() => sounded(page)).toEqual([65, 76]);
  await session.keys('Delete');
  expect(await pitches(session)).toEqual(['A4 B4 C4 E4 G4', 'D5', 'A5 B5 F5 G5', 'C5']);
  await session.keys('Cmd+z');
  expect(await pitches(session)).toEqual(ALL);
});

test('FB12: Delete, the arrows and a mark act on what is blue', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  await click(session, page, 'E4');
  await session.keys('Delete');
  expect((await pitches(session))[0]).toBe('A4 B4');
  await session.keys('Cmd+z');
  await click(session, page, 'A4');
  await click(session, page, 'E4');
  await click(session, page, 'E4');
  await session.keys('Delete');
  expect((await pitches(session))[0]).toBe('A4 B4 C4 G4');
  await session.keys('Cmd+z');
  await click(session, page, 'A4');
  await click(session, page, 'E4');
  await session.keys('Cmd+ArrowUp');
  expect((await pitches(session))[0]).toBe('A4 B4 C5 E5 G5');
});

test('FB12: a drag moves only the tone that was grabbed', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  const from = await head(page, 'G4');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 14, { steps: 6 });
  await page.mouse.up();
  await session.settle();
  const moved = (await pitches(session))[0]!.split(' ');
  expect(moved).toHaveLength(5);
  expect(moved).not.toContain('G4');
  for (const stays of ['A4', 'B4', 'C4', 'E4']) expect(moved).toContain(stays);
  expect(await count(session)).toBe(1);
});

for (const [from, to, size, left] of [
  // The second voice of bar 2 takes no part: neither end stands in it.
  ['B4', 'G5', 5, ['A4 C4 E4 G4', 'F4', 'A5 B5', 'C5']],
  ['A5', 'F5', 3, ['A4 B4 C4 E4 G4', 'D5 E5 F4', 'B5', 'C5']],
  ['E4', 'A4', 4, ['B4', 'D5 E5 F4', 'A5 B5 F5 G5', 'C5']],
] as const) {
  test(`FB13: Shift-click from ${from} to ${to} marks what lies between, not the bars`, async ({ page }, testInfo) => {
    const session = await boot(page, testInfo);
    await click(session, page, from);
    await click(session, page, to, ['Shift']);
    expect(await count(session)).toBe(size);
    await expect(page.locator('[data-selected-measure="true"]')).toHaveCount(0);
    await session.keys('Delete');
    expect(await pitches(session)).toEqual(left);
    await session.keys('Cmd+z');
    expect(await pitches(session)).toEqual(ALL);
  });
}

test('FB13: Shift beside a note goes on with the notes; Shift on empty bars still marks bars', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  await click(session, page, 'F5');
  const bar = await session.measureBox(4);
  await session.click(bar.x + bar.width * 0.85, bar.y + bar.height * 0.9, { modifiers: ['Shift'] });
  expect(await count(session)).toBe(5);
  await session.keys('Escape Escape');
  const first = await session.measureBox(3);
  await session.click(first.x + first.width - 4, first.y + first.height - 2);
  await session.click(bar.x + bar.width * 0.85, bar.y + bar.height * 0.9, { modifiers: ['Shift'] });
  await session.keys('Delete');
  expect(await pitches(session)).toEqual(['A4 B4 C4 E4 G4', 'D5 E5 F4', '', '']);
});

/** The first bar as `value pitches`, a chord in one word. */
async function firstBar(session: EntrySession) {
  const events = (await session.core()).score.parts[0].staves[0].measures[0].voices[0].events;
  const lines: string[] = [];
  for (const event of events) {
    const name = event.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}` : 'rest';
    if (event.kind === 'note' && event.isChord) lines[lines.length - 1] += `+${name}`;
    else lines.push(`${event.durationType}${event.isDotted ? '.' : ''} ${name}`);
  }
  return lines;
}

test('FB18: in note input a click gives the note the armed value and leaves what follows', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  await session.keys('N 4');
  const at = await head(page, 'A4');
  await session.move(at.x, at.y);
  await expect(page.getByTestId('ghost-note-preview')).toContainText('Change value');
  await session.click(at.x, at.y);
  expect(await firstBar(session)).toEqual(['half C4+E4+G4', 'eighth A4', 'eighth rest', 'quarter B4']);
  expect((await session.state()).noteInputMode).toBe(true);
  // The same value again only selects.
  const depth = (await session.state()).historyDepth;
  await click(session, page, 'A4');
  expect((await session.state()).historyDepth).toBe(depth);
  await session.keys('Cmd+z');
  expect(await firstBar(session)).toEqual(['half C4+E4+G4', 'quarter A4', 'quarter B4']);
});

test('FB18: a chord changes as a whole, a dragged note keeps its value', async ({ page }, testInfo) => {
  const session = await boot(page, testInfo);
  await session.keys('N 4');
  await click(session, page, 'E4');
  const bar = await firstBar(session);
  expect(bar[0]).toBe('eighth C4+E4+G4');
  expect(bar.slice(-2)).toEqual(['quarter A4', 'quarter B4']);
  await session.keys('Cmd+z');
  const from = await head(page, 'B4');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 8, { steps: 3 });
  await page.mouse.move(from.x, from.y - 16, { steps: 3 });
  await page.mouse.up();
  await session.settle();
  const dragged = await firstBar(session);
  expect(dragged.slice(0, 2)).toEqual(['half C4+E4+G4', 'quarter A4']);
  expect(dragged[2]).toMatch(/^quarter (?!B4)/);
});
