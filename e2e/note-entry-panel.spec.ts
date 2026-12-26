import { expect, test, type Page } from '@playwright/test';
import { EntrySession } from './support/entry-session';

/* DS3 of docs/first-class-editor-ledger.md: note entry, piano and MIDI state after board screen 03. */

const note = (step: string, octave: number, staff: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>${staff}</voice><type>quarter</type><staff>${staff}</staff></note>`;
const PIANO = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${
  [1, 2, 3].map((bar) => `<measure number="${bar}">${bar === 1 ? '<attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>' : ''}${
    ['G', 'A', 'B', 'C'].map((step) => note(step, step === 'C' ? 5 : 4, 1)).join('')}<backup><duration>4</duration></backup>${['G', 'A', 'B', 'C'].map((step) => note(step, step === 'C' ? 3 : 2, 2)).join('')}</measure>`).join('')
}</part></score-partwise>`;

test.use({ viewport: { width: 1586, height: 992 } });

const panel = (page: Page) => page.getByTestId('note-entry-panel');
const choice = (page: Page, name: string) => panel(page).locator(`[data-entry-choice="${name}"]`);
const key = (page: Page, midi: number) => page.getByTestId('touch-piano').locator(`[data-midi="${midi}"]`);
const firstNotes = async (session: EntrySession) => [...(await session.xml()).matchAll(/<step>(\w)<\/step>(?:<alter>(-?\d)<\/alter>)?<octave>(\d)<\/octave>/g)]
  .slice(0, 4).map(([, step, alter, octave]) => `${step}${alter === '1' ? '#' : alter === '-1' ? 'b' : ''}${octave}`).join(' ');

test('the note entry panel sets voice, pitch, value and articulation of the note at the cursor', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: PIANO });
  await expect(panel(page)).toHaveCount(0);
  await session.clickNotehead(0);
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('[data-entry-pitch]')).toHaveText('G4');

  await choice(page, 'pitch-up').click();
  await expect(panel(page).locator('[data-entry-pitch]')).toHaveText('G♯4');
  await expect.poll(() => firstNotes(session)).toBe('G#4 A4 B4 C5');
  await choice(page, 'pitch-down').click();
  await expect.poll(() => firstNotes(session)).toBe('G4 A4 B4 C5');

  await expect(choice(page, 'accent')).toHaveAttribute('aria-pressed', 'false');
  await choice(page, 'accent').click();
  await expect(choice(page, 'accent')).toHaveAttribute('aria-pressed', 'true');
  expect(await session.xml()).toMatch(/<accent\b/);
  await choice(page, 'trill').click();
  await expect.poll(async () => /<trill-mark\b/.test(await session.xml())).toBe(true);

  await choice(page, 'voice-2').click();
  await expect(choice(page, 'voice-2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-armed-field="voice"]')).toHaveAttribute('data-armed-value', '2');
  await choice(page, 'voice-1').click();
  await panel(page).getByRole('combobox', { name: 'Value' }).selectOption('8');
  await expect(page.locator('[data-armed-field="value"]')).toHaveAttribute('data-armed-value', 'eighth');

  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
});

test('the piano below the score shows the selected note, writes in note input and only sounds outside it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: PIANO });
  const toggle = page.locator('.nex-bottom-bar').getByRole('button', { name: 'Keyboard' });
  await expect(page.getByTestId('piano-panel')).toHaveCount(0);
  await toggle.click();
  await expect(page.getByTestId('piano-panel')).toBeVisible();
  // Both hands are in view: the keys stand still when the cursor changes the staff.
  await expect(key(page, 48)).toBeVisible();
  await expect(key(page, 84)).toBeVisible();

  await session.clickNotehead(0);
  await expect(key(page, 67)).toHaveAttribute('data-chosen', 'true');
  const before = await session.xml();
  await key(page, 70).click();
  expect(await session.xml()).toBe(before);

  await page.keyboard.press('n');
  await key(page, 66).click({ position: { x: 5, y: 10 } });
  await expect.poll(() => firstNotes(session)).toBe('F#4 A4 B4 C5');
  // The keys of the computer still write: the score kept the focus.
  await page.keyboard.press('e');
  await expect.poll(() => firstNotes(session)).toMatch(/^F#4 E\d B4 C5$/);

  await page.getByTestId('piano-panel').getByRole('button', { name: 'Keyboard' }).click();
  await expect(page.getByTestId('piano-panel')).toHaveCount(0);
  await toggle.click();
  await page.reload();
  await expect(page.getByTestId('piano-panel')).toBeVisible();
});

test('the MIDI line says whether a keyboard is connected and leads to its settings', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const port = { id: 'one', name: 'Synthetic keys', state: 'connected', onmidimessage: null };
    const access = { inputs: new Map([[port.id, port]]), onstatechange: null as null | (() => void) };
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access });
    Object.assign(window, { midiTest: { port, access } });
  });
  await EntrySession.boot(page, testInfo, { xml: PIANO });
  await page.keyboard.press('n');
  const line = panel(page).locator('[data-midi-status]');
  await expect(line).toHaveAttribute('data-midi-status', 'idle');
  await line.click();
  await page.getByRole('button', { name: 'Enable MIDI', exact: true }).click();
  await page.getByTestId('advanced-note-input').getByRole('button', { name: /Close/ }).click();
  await expect(line).toHaveAttribute('data-midi-status', 'connected');
  await expect(line).toContainText('connected');
  await page.evaluate(() => {
    const { port, access } = (window as unknown as { midiTest: { port: { state: string }; access: { onstatechange: () => void } } }).midiTest;
    port.state = 'disconnected';
    access.onstatechange();
  });
  await expect(line).toHaveAttribute('data-midi-status', 'waiting');
});

for (const [locale, natural, sharp, black, piano] of [['de', 'H4', 'Gis4', 'Cis4', 'Klaviatur'], ['fr', 'Si4', 'Sol♯4', 'Do♯4', 'Clavier']] as const) {
  test(`DS13: pitches have ${locale} names in the panel, the status line, the inspector and on the keys`, async ({ page }, testInfo) => {
    const session = await EntrySession.boot(page, testInfo, { xml: PIANO, url: `/nex-note-app/?locale=${locale}` });
    const status = page.getByTestId('selection-status');
    await session.clickNotehead(2);
    await expect(status).toContainText(` ${natural} `);
    await expect(page.getByTestId('inspector-note-properties').locator('[data-property="pitch"]')).toHaveText(natural);
    await session.clickNotehead(0);
    await page.keyboard.press('n');
    await choice(page, 'pitch-up').click();
    await expect(panel(page).locator('[data-entry-pitch]')).toHaveText(sharp);
    await expect(status).toContainText(` ${sharp} `);
    await page.locator('.nex-bottom-bar').getByRole('button', { name: piano }).click();
    await expect(key(page, 61)).toHaveAttribute('aria-label', black);
    await expect(key(page, 71)).toHaveAttribute('aria-label', natural);

    // The preview under the pointer speaks the language too, and a click still writes what it shows.
    await page.keyboard.press('Escape');
    await page.keyboard.press('n');
    const head = await session.noteheadCenter(2);
    await session.move(head.x, head.y);
    await expect(page.getByTestId('pitch-chip')).toContainText(natural);
    await expect(page.getByTestId('ghost-note-preview')).toHaveAttribute('data-ghost-pitch', 'B4');
    // Keys and file stay: H and B write the same note, whatever it is called.
    expect(await session.xml()).toContain('<step>B</step>');
    if (process.env.NEX_E2E_PICTURES) await page.screenshot({ path: `${process.env.NEX_E2E_PICTURES}/pitch-${locale}.png` });
  });
}
