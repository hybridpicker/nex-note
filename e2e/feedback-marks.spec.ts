import { expect, test, type Page } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/* FB11, FB14, FB15 and FB17 of docs/first-class-editor-ledger.md: marks and texts on the page, by mouse. */

const note = (step: string, octave: number, duration: number, type: string, options: { alter?: number; voice?: number; staff?: number } = {}) => (
  `<note><pitch><step>${step}</step>${options.alter ? `<alter>${options.alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>${duration}</duration>`
  + `<voice>${options.voice ?? 1}</voice><type>${type}</type>${options.staff ? `<staff>${options.staff}</staff>` : ''}</note>`
);
const direction = (body: string, staff?: number) => (
  `<direction placement="below"><direction-type>${body}</direction-type>${staff ? `<staff>${staff}</staff>` : ''}</direction>`
);
const dynamic = (kind: string, staff?: number) => direction(`<dynamics><${kind}/></dynamics>`, staff);
const harmony = (step: string, kind: string, alter = 0) => (
  `<harmony><root><root-step>${step}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind>${kind}</kind></harmony>`
);
const quarters = (steps: string) => [...steps].map((step) => note(step, 4, 2, 'quarter')).join('');
const ATTRIBUTES = '<divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>';
const TREBLE = '<clef><sign>G</sign><line>2</line></clef>';
const score = (parts: string[][], head = '') => (
  `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">${head}<part-list>${parts.map((_, index) => `<score-part id="P${index + 1}"><part-name>Part ${index + 1}</part-name></score-part>`).join('')}</part-list>`
  + `${parts.map((bars, index) => `<part id="P${index + 1}">${bars.map((bar, at) => `<measure number="${at + 1}">${bar}</measure>`).join('')}</part>`).join('')}</score-partwise>`
);

const MARKS = score([[
  `<attributes>${ATTRIBUTES}${TREBLE}</attributes>${dynamic('p')}${quarters('EF')}${dynamic('mf')}${quarters('GA')}`,
  `${dynamic('p')}${quarters('EF')}${dynamic('p')}${quarters('GA')}`,
  `${dynamic('sfz')}${note('C', 5, 8, 'whole')}`,
  `${direction('<wedge type="crescendo" number="1"/>')}${quarters('EFG')}${direction('<wedge type="stop" number="1"/>')}${quarters('A')}`,
]]);

const PIANO = score([
  [`<attributes>${ATTRIBUTES}${TREBLE}</attributes>${dynamic('f')}${quarters('EFGA')}`],
  [`<attributes>${ATTRIBUTES}<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`
    + `${dynamic('p', 1)}${note('C', 5, 8, 'whole', { staff: 1 })}<backup><duration>8</duration></backup>${dynamic('p', 2)}${note('C', 3, 8, 'whole', { voice: 5, staff: 2 })}`],
]);

const CHORDS = score([[
  `<attributes>${ATTRIBUTES}${TREBLE}</attributes>${harmony('C', 'major')}${note('C', 5, 4, 'half')}${harmony('C', 'minor-seventh')}${note('E', 5, 4, 'half')}`,
  `${harmony('B', 'dominant', -1)}${note('D', 5, 4, 'half')}${harmony('F', 'half-diminished', 1)}${note('F', 4, 4, 'half', { alter: 1 })}`,
  // The second symbol stands on beat 3, where no note begins.
  `${harmony('G', 'minor-seventh')}<harmony><root><root-step>C</root-step></root><kind>dominant</kind><offset>4</offset></harmony>${note('G', 4, 8, 'whole')}`,
]]);

const TITLED = score(
  [[`<attributes>${ATTRIBUTES}${TREBLE}</attributes>${quarters('EFGA')}`]],
  '<work><work-title>Invented Tune</work-title></work><identification><creator type="composer">Nobody Atall</creator></identification>',
);

/** The marks of one kind in reading order, as `bar: values`. */
async function marks(session: EntrySession, kind: string, partIndex = 0) {
  return (await session.core()).score.parts[partIndex].staves.flatMap((staff) => staff.measures.flatMap((measure) => (
    measure.directions.filter((entry) => entry.kind === kind).map((entry) => `s${staff.staffIndex} m${measure.measureNumber} ${entry.value}`)
  )));
}

async function center(page: Page, selector: string, index = 0) {
  const box = await page.locator(`[data-testid="score-canvas"] ${selector}`).nth(index).boundingBox();
  if (!box) throw new Error(`${selector} ${index} is not drawn`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const noteCount = async (session: EntrySession) => ((await session.xml()).match(/<pitch>/g) ?? []).length;

for (const [index, name, left] of [
  [0, 'p', ['s1 m1 mf', 's1 m2 p', 's1 m2 p', 's1 m3 sfz']],
  [1, 'mf', ['s1 m1 p', 's1 m2 p', 's1 m2 p', 's1 m3 sfz']],
  [4, 'sfz', ['s1 m1 p', 's1 m1 mf', 's1 m2 p', 's1 m2 p']],
] as const) {
  test(`FB11: Delete takes away the clicked ${name} and no note`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: MARKS });
    const before = await noteCount(session);
    const at = await center(page, '.osmd-dynamic', index);
    await session.click(at.x, at.y);
    await expect(page.locator('.osmd-dynamic text').nth(index)).toHaveCSS('fill', 'rgb(26, 86, 219)');
    expect((await session.state()).selectedNote).toBeNull();
    await session.keys('Delete');
    expect(await marks(session, 'dynamics')).toEqual(left);
    expect(await noteCount(session)).toBe(before);
    await session.keys('Cmd+z');
    expect(await marks(session, 'dynamics')).toHaveLength(5);
  });
}

test('FB11: of two equal marks in a bar the clicked one goes, by the button of the palette', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: MARKS });
  await page.getByRole('button', { name: 'Show notation tools', exact: true }).click();
  const group = page.locator('.nex-note-sidebar-section-toggle').filter({ has: page.getByText('Selection', { exact: true }) });
  if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click();
  await session.settle();
  const at = await center(page, '.osmd-dynamic', 3);
  await session.click(at.x, at.y);
  const remove = page.getByRole('button', { name: /^Delete \(/ }).first();
  await expect(remove).toBeEnabled();
  await remove.click();
  await session.settle();
  const left = (await session.core()).score.parts[0].staves[0].measures[1].directions;
  expect(left.map((entry) => [entry.value, entry.timestampNum ?? 0])).toEqual([['p', 0]]);
});

test('FB11: the menu of a right click and the Edit menu delete the mark', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: MARKS });
  let at = await center(page, '.osmd-dynamic', 0);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.getByRole('menuitem', { name: /Delete selected mark/ }).click();
  await session.settle();
  expect(await marks(session, 'dynamics')).toEqual(['s1 m1 mf', 's1 m2 p', 's1 m2 p', 's1 m3 sfz']);
  at = await center(page, '.osmd-dynamic', 0);
  await session.click(at.x, at.y);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /Delete selected mark/ }).click();
  await session.settle();
  expect(await marks(session, 'dynamics')).toEqual(['s1 m2 p', 's1 m2 p', 's1 m3 sfz']);
});

test('FB11: the mark of the clicked staff and instrument goes', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: PIANO });
  const at = await center(page, '.osmd-dynamic', 2);
  await session.click(at.x, at.y);
  await session.keys('Backspace');
  expect(await marks(session, 'dynamics')).toEqual(['s1 m1 f']);
  expect(await marks(session, 'dynamics', 1)).toEqual(['s1 m1 p']);
});

test('FB11: a clicked hairpin goes as a whole', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: MARKS });
  const last = await session.measureBox(4);
  const dynamicLine = await center(page, '.osmd-dynamic', 2);
  // The hairpin stands under the first beats of bar 4, at the height of the dynamics.
  let removed = false;
  for (let dy = -14; dy <= 14 && !removed; dy += 4) {
    await session.click(last.x + last.width * 0.3, dynamicLine.y + dy);
    await session.keys('Delete');
    removed = (await marks(session, 'wedge')).length === 0;
    if (!removed && (await session.state()).canUndo) await session.keys('Cmd+z');
  }
  expect(removed).toBe(true);
  expect(await marks(session, 'wedge')).toEqual([]);
  expect(await noteCount(session)).toBe(13);
});

const chordField = (page: Page) => page.getByLabel('Inline chord symbol');

for (const [index, stored, changed] of [
  [0, 'C', ['s1 m1 G7', 's1 m1 Cmin7', 's1 m2 Bb7', 's1 m2 F#m7b5', 's1 m3 Gmin7', 's1 m3 C7']],
  [1, 'Cmin7', ['s1 m1 C', 's1 m1 G7', 's1 m2 Bb7', 's1 m2 F#m7b5', 's1 m3 Gmin7', 's1 m3 C7']],
  [2, 'Bb7', ['s1 m1 C', 's1 m1 Cmin7', 's1 m2 G7', 's1 m2 F#m7b5', 's1 m3 Gmin7', 's1 m3 C7']],
  [3, 'F#m7b5', ['s1 m1 C', 's1 m1 Cmin7', 's1 m2 Bb7', 's1 m2 G7', 's1 m3 Gmin7', 's1 m3 C7']],
  [5, 'C7', ['s1 m1 C', 's1 m1 Cmin7', 's1 m2 Bb7', 's1 m2 F#m7b5', 's1 m3 Gmin7', 's1 m3 G7']],
] as const) {
  test(`FB14: a double click opens ${stored} (symbol ${index + 1}) and changes it`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
    const at = await center(page, '.osmd-chord-symbol', index);
    await page.mouse.dblclick(at.x, at.y);
    await expect(chordField(page)).toBeFocused();
    await expect(chordField(page)).toHaveValue(stored);
    await page.keyboard.press('Escape');
    expect(await marks(session, 'harmony')).toHaveLength(6);
    await page.mouse.dblclick(at.x, at.y);
    await chordField(page).fill('G7');
    await page.keyboard.press('Enter');
    await session.settle();
    expect(await marks(session, 'harmony')).toEqual(changed);
  });
}

test('FB14: a clicked chord symbol is selected and can be deleted, as an emptied field does', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  let at = await center(page, '.osmd-chord-symbol', 2);
  await session.click(at.x, at.y);
  await expect(chordField(page)).toHaveCount(0);
  await session.keys('Delete');
  expect(await marks(session, 'harmony')).toEqual(['s1 m1 C', 's1 m1 Cmin7', 's1 m2 F#m7b5', 's1 m3 Gmin7', 's1 m3 C7']);
  at = await center(page, '.osmd-chord-symbol', 0);
  await page.mouse.dblclick(at.x, at.y);
  await chordField(page).fill('');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await marks(session, 'harmony')).toEqual(['s1 m1 Cmin7', 's1 m2 F#m7b5', 's1 m3 Gmin7', 's1 m3 C7']);
});

test('FB15: a click elsewhere closes the chord field, keeps what was typed and does its own work', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  const symbol = await center(page, '.osmd-chord-symbol', 0);
  await page.mouse.dblclick(symbol.x, symbol.y);
  await expect(chordField(page)).toBeFocused();
  // Unchanged text writes nothing. The field lies over the first two bars.
  const head = await session.noteheadCenter(4);
  await session.click(head.x, head.y);
  await expect(chordField(page)).toHaveCount(0);
  expect((await session.state()).selectedNote).toMatchObject({ measureNumber: 3, step: 'G' });
  expect((await session.state()).historyDepth).toBe(0);
  // Changed text is written, as with Enter.
  await page.mouse.dblclick(symbol.x, symbol.y);
  await chordField(page).fill('A7');
  await page.getByRole('button', { name: /^Play(?!back)/ }).first().click();
  await expect(chordField(page)).toHaveCount(0);
  await expect.poll(() => marks(session, 'harmony')).toContain('s1 m1 A7');
});

test('FB15: a click elsewhere closes the field of a dynamic; a text that is none changes nothing', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  await session.clickNotehead(0);
  await session.keys('Alt+Shift+D');
  await expect(page.getByTestId('inline-entry-popover')).toBeVisible();
  await page.keyboard.type('nonsense');
  const head = await session.noteheadCenter(1);
  await session.click(head.x, head.y);
  await expect(page.getByTestId('inline-entry-popover')).toHaveCount(0);
  expect(await marks(session, 'dynamics')).toEqual([]);
});

for (const view of ['continuous-vertical', 'page']) {
  test(`FB17: a double click on the title and the composer changes them (${view})`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: TITLED });
    await page.getByLabel('Score view mode').selectOption(view);
    await session.settle();
    const field = page.getByTestId('heading-editor');
    let at = await center(page, '.osmd-title');
    await page.mouse.dblclick(at.x, at.y);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('Invented Tune');
    await field.fill('Another Tune');
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    expect(await session.xml()).toContain('Invented Tune');
    await page.mouse.dblclick(at.x, at.y);
    await field.fill('Another Tune');
    await page.keyboard.press('Enter');
    await session.settle();
    expect((await session.core()).metadata.title).toBe('Another Tune');
    await expect(page.locator('.osmd-title')).toContainText('Another Tune');
    expect((await session.state()).historyDepth).toBe(1);
    at = await center(page, '.osmd-composer');
    await page.mouse.dblclick(at.x, at.y);
    await expect(field).toHaveValue('Nobody Atall');
    await field.fill('Somebody Else');
    // A click elsewhere takes it over, as in the chord field.
    const head = await session.noteheadCenter(0);
    await session.click(head.x, head.y);
    await expect(field).toHaveCount(0);
    expect((await session.core()).metadata.composer).toBe('Somebody Else');
  });
}
