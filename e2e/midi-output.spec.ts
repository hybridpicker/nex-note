import { expect, test, type Page } from '@playwright/test';

import { CLARINET_BB, scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

// A part can be played by another program: the notes leave as MIDI, on the clock of the playhead.

const note = (step: string, notations = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type>${notations && `<notations>${notations}</notations>`}</note>`;
const VIOLIN = `${note('C', '<slur type="start" number="1"/>')}${note('D', '<slur type="stop" number="1"/>')}${note('E', '<articulations><staccato/></articulations>')}${note('F')}`;
const REST = '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>';
const DUO = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': VIOLIN } }, { ...CLARINET_BB, content: { '1:1': REST } }] });

type Message = { at: number; sentAt: number; data: number[] };

async function withOutputs(page: Page, ...names: string[]) {
  await page.addInitScript((outputNames) => {
    const sent: Message[] = [];
    type Message = { at: number; sentAt: number; data: number[] };
    const outputs = new Map(outputNames.map((name, index) => [`out-${index}`, {
      id: `out-${index}`, name, manufacturer: '', state: 'connected',
      send(data: number[], at?: number) { sent.push({ at: at ?? performance.now(), sentAt: performance.now(), data: [...data] }); },
    }]));
    const access = { inputs: new Map(), outputs, onstatechange: null };
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access });
    Object.assign(window, { midiSent: sent });
  }, names);
}
/** The built-in renderer plays the score itself; the answer of the test server has notes of its own. */
async function playScoreItself(page: Page, session: EntrySession) {
  await page.unroute('**/api/midi');
  await page.route('**/api/midi', (route) => route.abort());
  await page.reload();
  await session.waitForScore();
}
const sent = (page: Page) => page.evaluate(() => (window as unknown as { midiSent: Message[] }).midiSent);
const mixer = (page: Page) => page.getByTestId('playback-panel');

const CUBASE_MAP = `<?xml version="1.0" encoding="utf-8"?><InstrumentMap><string name="name" value="Test Strings" wide="true"/><member name="slots"><int name="ownership" value="1"/><list name="obj" type="obj">${
  [['Sustain', 24], ['Legato', 25], ['Staccato', 26]].map(([name, key]) => `<obj class="PSoundSlot" ID="1"><obj class="PSlotMidiAction" name="action" ID="2"><member name="midiMessages"><list name="obj" type="obj"><obj class="POutputEvent" ID="3"><int name="status" value="144"/><int name="data1" value="${key}"/><int name="data2" value="100"/></obj></list></member></obj><member name="name"><string name="s" value="${name}" wide="true"/></member></obj>`).join('')
}</list></member></InstrumentMap>`;

test('a part plays through a MIDI output with the articulations of an imported map', async ({ page }, testInfo) => {
  await withOutputs(page, 'Bus 1', 'Synthesizer');
  const session = await EntrySession.boot(page, testInfo, { xml: DUO });
  await playScoreItself(page, session);
  await page.getByRole('button', { name: 'Playback', exact: true }).click();
  const section = page.getByTestId('midi-output');
  await section.getByRole('button', { name: 'Connect MIDI output' }).click();
  await expect(section).toHaveAttribute('data-status', 'connected');

  const part = mixer(page).getByTestId('mixer-part').first();
  await expect(part.getByRole('slider')).toHaveCount(1);
  await part.getByLabel(/^Where .* plays$/).selectOption({ label: 'Bus 1' });
  await expect(part.getByRole('slider'), 'the other program has the volume').toHaveCount(0);
  await expect(part.getByLabel(/^MIDI channel of/)).toHaveValue('1');

  await section.getByRole('button', { name: 'Expression maps…' }).click();
  const dialog = page.getByTestId('expression-map-dialog');
  await expect(dialog.getByRole('button', { name: 'Spitfire Audio (UACC)' })).toBeVisible();
  await session.shot('spitfire');
  await dialog.getByTestId('expression-map-file').setInputFiles([
    { name: 'broken.expressionmap', mimeType: 'text/xml', buffer: Buffer.from('<nothing/>') },
    { name: 'strings.expressionmap', mimeType: 'text/xml', buffer: Buffer.from(CUBASE_MAP) },
  ]);
  await expect(dialog.getByRole('alert')).toHaveText('broken.expressionmap is not an expression map from Cubase.');
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Test Strings');
  await expect(dialog.getByTestId('expression-slot')).toHaveCount(3);
  await expect(dialog.getByLabel('Which notes Legato plays')).toHaveValue('legato');
  await dialog.getByLabel('Offset of Legato in milliseconds').fill('-120');
  await session.shot('map');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await part.getByLabel(/^Expression map of/).selectOption({ label: 'Test Strings' });
  await session.shot('mixer');

  await page.keyboard.press('Space');
  await expect.poll(async () => (await sent(page)).filter(({ data }) => (data[0]! & 0xf0) === 0x80 && data[1]! >= 60).length, { timeout: 15_000 }).toBe(4);
  const messages = await sent(page);
  const ons = messages.filter(({ data }) => data[0] === 0x90);
  expect(ons.map(({ data }) => data[1]), 'each change of the articulation comes before its note').toEqual([25, 72, 74, 26, 76, 24, 77]);
  const [first, second, third, fourth] = ons.filter(({ data }) => data[1]! >= 60).map(({ at }) => at) as [number, number, number, number];
  const quarter = second - first;
  // The first two are sent 120 ms early.
  expect(Math.abs(third - second - quarter - 120)).toBeLessThan(12);
  expect(Math.abs(fourth - third - quarter)).toBeLessThan(12);
  const offOf = (key: number) => messages.find(({ data }) => data[0] === 0x80 && data[1] === key)!.at;
  expect(offOf(72), 'a slurred note is held into the next').toBeGreaterThan(second);
  expect(messages.some(({ data }) => data[0] === 0xb0 && data[1] === 1), 'the dynamics are on the modulation wheel').toBe(true);
  expect(messages.filter(({ at, sentAt }) => at < sentAt - 5), 'nothing leaves too late').toEqual([]);
});

test('stop lets every note go, mute keeps a part silent, and the choice is there again with the score', async ({ page }, testInfo) => {
  await withOutputs(page, 'Bus 1');
  await EntrySession.boot(page, testInfo, { xml: scoreXml({ beats: 4, beatType: 4, measures: 4, parts: [{ ...TREBLE, content: Object.fromEntries([1, 2, 3, 4].map((bar) => [`${bar}:1`, '<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>'])) }] }) });
  await page.getByRole('button', { name: 'Playback', exact: true }).click();
  await page.getByRole('button', { name: 'Connect MIDI output' }).click();
  await mixer(page).getByLabel(/^Where .* plays$/).selectOption({ label: 'Bus 1' });
  await page.keyboard.press('Space');
  await expect.poll(async () => (await sent(page)).length).toBeGreaterThan(0);
  const pause = page.getByRole('button', { name: 'Pause (Space)' });
  await expect(pause).toBeVisible();
  await page.keyboard.press('Space');
  const count = async (status: number) => (await sent(page)).filter(({ data }) => data[0] === status).length;
  await expect(pause).toHaveCount(0);
  await expect.poll(async () => (await count(0x80)) - (await count(0x90))).toBe(0);
  const before = (await sent(page)).length;
  await mixer(page).getByRole('button', { name: /^Mute / }).click();
  await page.keyboard.press('Space');
  await page.waitForTimeout(700);
  expect((await sent(page)).length).toBe(before);

  await page.reload();
  await expect(page.getByTestId('export-menu')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Playback', exact: true }).click();
  await expect(mixer(page).getByLabel(/^Where .* plays$/)).toHaveValue('out-0', { timeout: 20_000 });
});
