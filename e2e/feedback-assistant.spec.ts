import { expect, test, type Page } from '@playwright/test';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { TREBLE, scoreXml } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

/* FB16, FB19 and FB20 of docs/first-class-editor-ledger.md: the bar while a file opens, and orders by a sentence. */

const chord = (root: string) => `<harmony><root><root-step>${root}</root-step></root><kind>major</kind></harmony>`;
const half = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>half</type></note>`;
const CHORDS = scoreXml({
  beats: 4, beatType: 4, measures: 8,
  parts: [{ ...TREBLE, content: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`${index + 1}:1`, `${chord('C')}${half('C')}${chord('G')}${half('E')}`])) }],
});

const say = async (page: Page, words: string) => {
  const showPanel = page.getByTitle('Show panel');
  if (await showPanel.isVisible()) await showPanel.click();
  if (!(await page.locator('[data-chat-panel]').isVisible())) await page.getByRole('button', { name: 'AI assistant', exact: true }).click();
  await page.locator('#nex-note-ai-message').fill(words);
  await page.keyboard.press('Enter');
};
const chordBars = async (session: EntrySession) => (await session.core()).score.parts[0].staves[0].measures
  .flatMap((measure) => measure.directions.filter((direction) => direction.kind === 'harmony').map(() => measure.measureNumber));

test('FB19: "lösche alle Akkorde" deletes them at once, one undo brings them back', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  await expect.poll(() => chordBars(session)).toHaveLength(16);
  await say(page, 'lösche alle akkorde');
  await expect(page.locator('[data-chat-panel]')).toContainText('16 Akkordsymbole gelöscht.');
  await expect.poll(() => chordBars(session)).toHaveLength(0);
  await expect(page.locator('[data-testid="score-canvas"] .osmd-chord-symbol')).toHaveCount(0);
  await expect(page.getByTestId('chat-preview')).toHaveCount(0);
  await say(page, 'undo');
  await expect.poll(() => chordBars(session)).toHaveLength(16);
  await say(page, 'delete the chords in bars 3 to 5');
  await expect.poll(() => chordBars(session)).toEqual([1, 1, 2, 2, 6, 6, 7, 7, 8, 8]);
  await say(page, 'delete the chords in bars 3 to 5');
  await expect(page.locator('[data-chat-panel]')).toContainText('There are no chord symbols in bars 3 to 5');
});

test('FB19: a suggestion without effect offers nothing to apply and uses no words of the program', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: CHORDS });
  await page.route('**/api/chat', (route) => route.fulfill({ json: {
    xml: CHORDS, commands: [], operations: [], explanation: 'Prepared.', requiresConfirmation: false, noChange: true, affectedMeasures: [], provider: 'ollama', model: 'invented', latencyMs: 1,
  } }));
  await say(page, 'make it nicer');
  const panel = page.locator('[data-chat-panel]');
  await expect(panel).toContainText('This suggestion would not change the score');
  await expect(panel).not.toContainText(/no-xml-change|addChords|Command batch/);
  await expect(page.getByTestId('chat-preview')).toHaveCount(0);
});

test('FB20: orders by a sentence change the score without a provider, "mach das rückgängig" takes the last one back', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  // Orders, not requests: where the server no longer has the score, the app sends the order again with all of it.
  const sent = new Set<string>();
  await page.route('**/api/chat', async (route) => { sent.add((route.request().postDataJSON() as { message: string }).message); await route.continue(); });
  const panel = page.locator('[data-chat-panel]');
  await say(page, 'Titel: Abendwind, Tempo 92 und Fermate auf die letzte Note');
  await expect(panel).toContainText('Titel „Abendwind“; Tempo 92; Fermate auf dem letzten Ton.');
  await expect.poll(async () => (await session.core()).metadata.title).toBe('Abendwind');
  await say(page, 'decresc in den letzten zwei takten');
  await expect(panel).toContainText('Diminuendo in Takt 7 bis 8.');
  await expect.poll(() => sent.size).toBe(2);
  await say(page, 'lösch den dritten Takt');
  await expect.poll(async () => (await session.core()).score.parts[0].staves[0].measures.length).toBe(7);
  await say(page, 'mach das rückgängig');
  await expect.poll(async () => (await session.core()).score.parts[0].staves[0].measures.length).toBe(8);
  expect([...sent], 'taking back needs no request').toEqual([
    'Titel: Abendwind, Tempo 92 und Fermate auf die letzte Note', 'decresc in den letzten zwei takten', 'lösch den dritten Takt',
  ]);
});

test('FB20: a piano accompaniment with broken chords stands in the score and is drawn', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: CHORDS });
  await say(page, 'mach eine Klavierbegleitung mit gebrochenen Akkorden dazu');
  await expect(page.locator('[data-chat-panel]')).toContainText('rechts gebrochene Akkorde in Achteln');
  await expect.poll(async () => (await session.core()).score.parts.length).toBe(2);
  const right = (await session.core()).score.parts[1].staves[0].measures[0].voices[0].events;
  expect(right.filter((event) => event.kind === 'note')).toHaveLength(8);
  await expect.poll(() => page.locator('[data-testid="score-canvas"] .vf-notehead').count()).toBeGreaterThan(60);
  if (process.env.NEX_SHOT) await page.screenshot({ path: process.env.NEX_SHOT });
});

/** Notes every value of the bar and every remaining time that was on the page. */
const watchBar = (page: Page) => page.evaluate(() => {
  const seen: Array<{ value: number; text: string; drawn: boolean }> = [];
  (window as unknown as { __bar: typeof seen }).__bar = seen;
  const look = () => {
    const bar = document.querySelector('[role="progressbar"]');
    if (bar) seen.push({ value: Number(bar.getAttribute('aria-valuenow')), text: bar.getAttribute('aria-valuetext') ?? '', drawn: Boolean(document.querySelector('[data-testid="score-canvas"] .vf-stave')) });
    requestAnimationFrame(look);
  };
  look();
});
const barSeen = (page: Page) => page.evaluate(() => (window as unknown as { __bar: Array<{ value: number; text: string; drawn: boolean }> }).__bar);
const openMscz = async (page: Page, answerAfter: number, answer: object, status = 200) => {
  await page.goto('/nex-note-app?locale=en');
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  await page.route('**/api/convert-pdf', async (route) => {
    await new Promise((done) => { setTimeout(done, answerAfter); });
    await route.fulfill({ status, json: answer });
  });
  await watchBar(page);
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'invented.mscz', mimeType: 'application/zip', buffer: Buffer.from('PK') });
};
const MUSIC = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['piano'], title: 'Invented' });

test('FB16: opening a MuseScore file shows a bar with the time left, full only when the score stands', async ({ page }) => {
  await openMscz(page, 4500, { xml: MUSIC, filename: 'invented.mxl' });
  await expect(page.getByRole('progressbar', { name: 'Opening the file' })).toBeVisible();
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  const seen = await barSeen(page);
  const values = seen.map((entry) => entry.value);
  expect(values).toEqual([...values].sort((left, right) => left - right));
  expect(new Set(values).size).toBeGreaterThan(5);
  expect(seen.filter((entry) => entry.value === 100).length).toBeGreaterThan(0);
  expect(seen.filter((entry) => entry.value === 100 && !entry.drawn)).toEqual([]);
  const texts = new Set(seen.map((entry) => entry.text));
  expect([...texts].some((text) => /About \d seconds left/.test(text)), [...texts].join('|')).toBe(true);
  expect(texts).toContain('Taking longer than expected…');
  const stored = await page.evaluate(() => localStorage.getItem('nex-note:opening-times'));
  expect(JSON.parse(stored!)).toHaveLength(1);
  expect(stored).not.toContain('invented');
});

test('FB16: the bar goes when opening fails, and short work shows none', async ({ page }) => {
  await openMscz(page, 1200, { error: 'stopped', reason: 'musescore-stopped' }, 500);
  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect(page.getByTestId('embed-error')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('nex-note:opening-times'))).toBeNull();
  await page.evaluate(() => { (window as unknown as { __bar: unknown[] }).__bar.length = 0; });
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'short.musicxml', mimeType: 'application/xml', buffer: Buffer.from(MUSIC) });
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('embed-status')).toHaveCount(0);
  expect((await barSeen(page)).filter((entry) => entry.value < 100)).toEqual([]);
});

test('muted rhythm slashes stay drawn, and the chat says what it did instead of "would not change the score"', async ({ page }, testInfo) => {
  const slash = '<note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type><stem>none</stem><notehead>slash</notehead></note>';
  const xml = scoreXml({
    beats: 4, beatType: 4, measures: 6,
    parts: [{ ...TREBLE, content: Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`${index + 1}:1`, index < 2 ? `${half('C')}${half('E')}` : slash.repeat(4)])) }],
  });
  const session = await EntrySession.boot(page, testInfo, { xml });
  const heads = page.locator('[data-testid="score-canvas"] .vf-notehead');
  await expect.poll(() => heads.count()).toBeGreaterThan(0);
  const drawn = await heads.count();
  await say(page, 'Die Slashes ab takt 3 sidn lautlose slashes deaktiviere den ton');
  await expect(page.locator('[data-chat-panel]')).toContainText('Slashes stumm geschaltet in Takt 3 bis 6.');
  const silent = async () => (await session.core()).score.parts[0].staves[0].measures
    .map((measure) => measure.voices.flatMap((voice) => voice.events).filter((event) => event.silent).length);
  await expect.poll(silent).toEqual([0, 0, 4, 4, 4, 4]);
  await expect.poll(() => heads.count()).toBe(drawn);
  await say(page, 'undo');
  await expect.poll(silent).toEqual([0, 0, 0, 0, 0, 0]);
});
