/*
 * The whole way from Claude Desktop to the page: the switch in the settings of the desktop app, the packed extension
 * started the way Claude Desktop starts it, and the score in the open window.
 * Needs `npm run build` and `npm run claude:extension` first.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inventMelody, playMelody } from '../test/support/played-melody';
import { wav24 } from '../test/support/wav24';

const PACKAGE = path.resolve('dist/claude-desktop/nex-note.mcpb');
test.describe.configure({ timeout: 150_000 });
test.skip(!fs.existsSync('.next/standalone/server.js') || !fs.existsSync(PACKAGE), 'run `npm run build` and `npm run claude:extension` first');

const note = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${['C', 'D', 'E', 'F'].map(note).join('')}</measure></part></score-partwise>`;

const SWITCH = 'AI agents may work in Nex Note';
type Answer = { text: string; isError: boolean; image?: { data: string; mimeType: string }; json: () => Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The desktop app with a profile of its own, and the packed extension beside it. */
async function start(offset: number) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-claude-'));
  const userData = path.join(temp, 'profile');
  const connectionFile = path.join(userData, 'agent-connection.json');
  const extension = path.join(temp, 'extension');
  execFileSync('unzip', ['-q', PACKAGE, '-d', extension]);

  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: String(28_700 + offset + 10 * test.info().parallelIndex) } as Record<string, string>;
  for (const name of ['NEX_NOTE_ELECTRON_DEV', 'NEX_NOTE_ENABLE_LOCAL_AGENT', 'NEX_NOTE_AGENT_SECRET', 'NEX_NOTE_AGENT_FILE']) delete env[name];
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`, '--mute-audio', ...(process.env.NEX_E2E_ELECTRON_ARGS?.split(' ') ?? [])], env });
  const client = new Client({ name: 'test', version: '1' });
  return {
    app,
    client,
    temp,
    connectionFile,
    async connect() {
      const { mcp_config: command } = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8')).server;
      await client.connect(new StdioClientTransport({
        command: process.execPath,
        args: command.args.map((arg: string) => arg.replace('${__dirname}', extension)),
        env: { NEX_NOTE_AGENT_FILE: connectionFile },
      }));
    },
    async tool(name: string, args: Record<string, unknown> = {}): Promise<Answer> {
      const { content, isError } = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 }) as { content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; isError?: boolean };
      const text = content.find((entry) => entry.type === 'text')?.text ?? '';
      const image = content.find((entry) => entry.type === 'image') as Answer['image'];
      return { text, image, isError: isError === true, json: () => { if (isError) throw new Error(`${name}: ${text}`); return JSON.parse(text); } };
    },
    async stop() {
      await client.close().catch(() => {});
      await app.close().catch(() => {});
      fs.rmSync(temp, { recursive: true, force: true });
    },
  };
}

async function flipSwitch(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  const dialog = page.getByTestId('settings-dialog');
  await dialog.getByRole('button', { name: 'AI assistant' }).click();
  await dialog.getByLabel(SWITCH).click();
  return dialog;
}

test('Claude Desktop reads and edits the open score once the user allows it', async () => {
  const { app, client, connectionFile, connect, tool, stop } = await start(0);
  try {
    const page = await app.firstWindow();
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'claude.musicxml', mimeType: 'application/xml', buffer: Buffer.from(XML) }, { timeout: 60_000 });
    const canvas = page.getByTestId('score-canvas');
    await expect(canvas.locator('.vf-notehead')).toHaveCount(4, { timeout: 30_000 });

    await connect();
    expect(client.getInstructions()).toContain('list_open_scores');
    expect((await client.listTools()).tools).toHaveLength(20);
    const refused = await tool('list_open_scores');
    expect(refused.isError, 'off until the user allows it').toBe(true);
    expect(refused.text).toContain(SWITCH);

    const dialog = await flipSwitch(page);
    await expect(dialog.getByLabel(SWITCH)).toBeChecked();
    if (process.env.NEX_E2E_SCREENSHOT) await dialog.getByTestId('claude-desktop-settings').scrollIntoViewIfNeeded();
    if (process.env.NEX_E2E_SCREENSHOT) await page.screenshot({ path: process.env.NEX_E2E_SCREENSHOT });
    await dialog.getByRole('button', { name: 'Done' }).click();
    expect(fs.statSync(connectionFile).mode & 0o777).toBe(0o600);

    await expect.poll(async () => (await tool('list_open_scores')).text, { timeout: 15_000 }).toContain('claude.musicxml');
    const { scoreKey } = (await tool('list_open_scores')).json().scores[0];
    const read = (await tool('get_measures', { scoreKey, startMeasureNumber: 1 })).json();
    expect(read.measures[0].staves[0].voices[1]).toBe('0/4 quarter C4, 1/4 quarter D4, 2/4 quarter E4, 3/4 quarter F4');
    expect((await tool('describe_score_commands')).text).toContain('"type":"setTitle"');

    // Every other program starts the launcher that the settings name; the app's own runtime is enough for it.
    const launcher = path.join(path.dirname(connectionFile), 'nex-note-agent');
    expect(execFileSync(launcher, ['call', 'list_open_scores'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } as unknown as NodeJS.ProcessEnv })).toContain(scoreKey);

    const preview = (await tool('preview_score_commands', { scoreKey, explanation: 'title and a longer note', commands: [
      { type: 'setTitle', title: 'Written by Claude' },
      { type: 'changeNotePitch', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'G', octave: 4, alter: 0 },
    ] })).json();
    expect(preview.newProblems).toEqual([]);
    await expect(canvas.getByText('Written by Claude')).toHaveCount(0);
    const applied = (await tool('apply_score_preview', { scoreKey, previewId: preview.previewId })).json();
    expect(applied).toMatchObject({ applied: true, live: true });
    await expect(canvas.getByText('Written by Claude')).toBeVisible();
    const after = (await tool('get_measures', { scoreKey: applied.scoreKey, startMeasureNumber: 1 })).json();
    expect(after.measures[0].staves[0].voices[1]).toMatch(/^0\/4 quarter G4,/);
    // The desktop app takes Undo from its menu bar, which keys sent to the page do not reach.
    await app.evaluate(({ Menu, BrowserWindow }) => {
      const items = Menu.getApplicationMenu()!.items.flatMap((item) => item.submenu?.items ?? []);
      items.find((item) => item.label === 'Undo')!.click(undefined, BrowserWindow.getAllWindows()[0], undefined);
    });
    await expect(canvas.getByText('Written by Claude')).toHaveCount(0);

    // From the score to a new chat in Claude Desktop. The link goes into a list here, not to the Claude of this computer.
    const askInMenu = (click: boolean) => app.evaluate(({ Menu, BrowserWindow }, press) => {
      const item = Menu.getApplicationMenu()!.items.flatMap((entry) => entry.submenu?.items ?? []).find((entry) => entry.label === 'Ask Claude…');
      if (press) item!.click(undefined, BrowserWindow.getAllWindows()[0], undefined);
      return item?.accelerator ?? null;
    }, click);
    await app.evaluate(({ app: electronApp, shell }) => {
      const links: string[] = [];
      Object.assign(globalThis, { links });
      electronApp.getApplicationNameForProtocol = () => 'Claude';
      shell.openExternal = async (url) => { links.push(url); };
    });
    const links = () => app.evaluate(() => (globalThis as unknown as { links: string[] }).links.map((url) => decodeURIComponent(url)));
    await canvas.locator('.vf-notehead').nth(1).click({ force: true });
    expect(await askInMenu(true)).toBe('CommandOrControl+Alt+C');
    await expect.poll(links).toEqual(['claude://claude.ai/new?q=In Nex Note, selected bar 1: ']);
    await page.getByRole('button', { name: 'Search commands' }).click();
    await page.getByPlaceholder('Search commands, exports, notation tools...').fill('Ask Claude');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await links()).length).toBe(2);

    await flipSwitch(page);
    await expect.poll(async () => (await tool('list_open_scores')).isError).toBe(true);
    expect(await askInMenu(false), 'no menu entry without the switch').toBeNull();
    expect(fs.existsSync(connectionFile)).toBe(false);
  } finally {
    await stop();
  }
});

test('Claude writes down a recorded melody and can go on with the score', async () => {
  const recordings = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-takes-'));
  const before = process.env.NEX_NOTE_AMPBENCH_DIR;
  process.env.NEX_NOTE_AMPBENCH_DIR = recordings;
  const sound = playMelody(inventMelody(2, { bars: 4 }), { bpm: 100, offset: 0.5, seed: 2 });
  fs.writeFileSync(path.join(recordings, 'private name.wav'), wav24(sound.samples, sound.sampleRate));
  fs.writeFileSync(path.join(recordings, 'Library.json'), JSON.stringify({ recordings: [{
    id: 'take-1', fileName: 'private name.wav', note: 'private note', createdAt: '2026-01-01T10:00:00Z', duration: 10, grid: { bpm: 100, beatsPerBar: 4, offset: 0.5, firstBar: 1 },
  }] }));
  try {
    const { app, connect, tool, stop } = await start(1);
    try {
      await (await flipSwitch(await app.firstWindow())).getByRole('button', { name: 'Done' }).click();
      await connect();
      const list = await tool('list_recordings');
      expect(list.json()).toEqual({ recordings: [{ recordingId: 'take-1', createdAt: '2026-01-01T10:00:00Z', duration: 10, bpm: 100, beatsPerBar: 4, hand: false }] });
      const written = (await tool('write_down_recording', { recordingId: 'take-1', title: 'Evening' })).json();
      expect(written.heard.bars).toBe(4);
      const bars = await tool('get_measures', { scoreKey: written.scoreKey, startMeasureNumber: 1, endMeasureNumber: 2 });
      expect(bars.isError).toBeFalsy();
      expect((await tool('write_down_recording', { recordingId: 'nothing' })).text).toContain('no such recording');
    } finally {
      await stop();
    }
  } finally {
    if (before === undefined) delete process.env.NEX_NOTE_AMPBENCH_DIR; else process.env.NEX_NOTE_AMPBENCH_DIR = before;
    fs.rmSync(recordings, { recursive: true, force: true });
  }
});

test('from the start page Claude writes a score, looks at it, plays, shows, exports and takes back', async () => {
  const { app, temp, connect, tool, stop } = await start(1);
  try {
    const downloads = path.join(temp, 'downloads');
    fs.mkdirSync(downloads);
    await app.evaluate(({ app: electronApp }, folder) => electronApp.setPath('downloads', folder), downloads);
    const page = await app.firstWindow();
    await (await flipSwitch(page)).getByRole('button', { name: 'Done' }).click();
    await connect();
    await expect.poll(async () => (await tool('list_library')).text, { timeout: 20_000 }).toBe('{"total":0,"scores":[]}');
    expect((await tool('list_open_scores')).text).toContain('no score is open');
    expect((await tool('create_score', { title: 'x', instruments: ['kazoo'] })).text).toContain('no instrument "kazoo"');

    const created = (await tool('create_score', { title: 'Morning Waltz', instruments: ['flute', 'piano'], key: 'G major', timeSignature: '3/4', measures: 40, tempo: 120 })).json();
    const { scoreKey } = created;
    const canvas = page.getByTestId('score-canvas');
    await expect(canvas.getByText('Morning Waltz')).toBeVisible({ timeout: 30_000 });
    const parts = (await tool('get_measures', { scoreKey, startMeasureNumber: 1 })).json().parts;
    expect(parts).toHaveLength(2);
    const flute = parts[0].corePartId;

    const change = async (key: string, explanation: string, commands: unknown[]) => {
      const preview = (await tool('preview_score_commands', { scoreKey: key, explanation, commands })).json();
      expect(preview.newProblems).toEqual([]);
      return (await tool('apply_score_preview', { scoreKey: key, previewId: preview.previewId })).json();
    };
    const at = (measureNumber: number, beat: number) => ({ corePartId: flute, measureNumber, staffIndex: 1, voiceId: 1, timestampNum: beat, timestampDen: 4 });
    await change(scoreKey, 'a first phrase', ['G', 'A', 'B'].map((step, beat) => ({ type: 'insertNoteAt', ...at(1, beat), step, octave: 4, alter: 0, durationType: 'quarter' })));
    await expect(canvas.locator('.vf-notehead')).not.toHaveCount(0);
    await change(scoreKey, 'a title', [{ type: 'setTitle', title: 'Evening Waltz' }]);
    await expect(canvas.getByText('Evening Waltz')).toBeVisible();

    // Its own changes, one by one, and nothing beyond them.
    expect((await tool('undo_last_change', { scoreKey })).json()).toMatchObject({ undone: true, scoreKey });
    await expect(canvas.getByText('Morning Waltz')).toBeVisible();
    expect((await tool('get_measures', { scoreKey, startMeasureNumber: 1 })).json().measures[0].staves[0].voices[1]).toMatch(/quarter G4.*quarter A4.*quarter B4/);

    const picture = await tool('see_page', { scoreKey });
    expect(picture.json()).toMatchObject({ page: 1, firstMeasureNumber: 1 });
    const pages = picture.json().pages as number;
    expect(pages).toBeGreaterThan(1);
    const png = Buffer.from(picture.image!.data, 'base64');
    expect([png.readUInt32BE(16) > 1000, png.readUInt32BE(20)]).toEqual([true, 1568]);
    const ofPart = await tool('see_page', { scoreKey, partId: flute, area: 'top' });
    const last = await tool('see_page', { scoreKey, measureNumber: 40 });
    expect(last.json()).toMatchObject({ page: pages, lastMeasureNumber: 40 });
    if (process.env.NEX_E2E_PAGES) {
      fs.writeFileSync(path.join(process.env.NEX_E2E_PAGES, 'page.png'), png);
      fs.writeFileSync(path.join(process.env.NEX_E2E_PAGES, 'part.png'), Buffer.from(ofPart.image!.data, 'base64'));
    }
    expect((await tool('see_page', { scoreKey, page: 99 })).text).toContain(`There are ${pages} pages`);
    await expect(page.locator('[data-agent-pages]')).toHaveCount(0);

    // The window of Claude covers the one of Nex Note, or the user has put it away.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
    expect((await tool('see_page', { scoreKey, page: 2 })).json().page).toBe(2);
    const files: Record<string, string> = {};
    for (const [name, args] of Object.entries({
      pdf: { format: 'pdf' }, part: { format: 'pdf', partId: flute }, parts: { format: 'pdf', allParts: true },
      again: { format: 'pdf' }, musicxml: { format: 'musicxml' }, mxl: { format: 'mxl', partId: flute }, midi: { format: 'midi' }, abc: { format: 'abc' }, zip: { format: 'parts' },
      // The sounds are fetched, not in the repository: `npm run soundfonts:fetch`.
      ...(fs.existsSync('.next/standalone/public/soundfonts') ? { wav: { format: 'wav' } } : {}),
    })) {
      const { file, folder } = (await tool('export_file', { scoreKey, ...args })).json();
      expect(folder).toBe('Downloads');
      files[name] = file;
    }
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore());
    expect(files).toMatchObject({ pdf: 'Morning Waltz.pdf', again: 'Morning Waltz (2).pdf', musicxml: 'Morning Waltz.musicxml', midi: 'Morning Waltz.mid', parts: 'Morning Waltz - parts.pdf' });
    expect(fs.readdirSync(downloads).sort()).toEqual(Object.values(files).sort());
    const bytes = (name: string) => fs.readFileSync(path.join(downloads, files[name]));
    if (process.env.NEX_E2E_PAGES) for (const name of ['pdf', 'parts']) fs.copyFileSync(path.join(downloads, files[name]), path.join(process.env.NEX_E2E_PAGES, `${name}.pdf`));
    const { PDFDocument } = await import('pdf-lib');
    const pageCount = async (name: string) => (await PDFDocument.load(bytes(name))).getPageCount();
    expect(await pageCount('pdf')).toBe(pages);
    expect(await pageCount('part')).toBe(ofPart.json().pages);
    expect(await pageCount('parts')).toBeGreaterThan(await pageCount('part'));
    expect(bytes('midi').subarray(0, 4).toString()).toBe('MThd');
    if (files.wav) expect(bytes('wav').subarray(0, 4).toString()).toBe('RIFF');
    else expect((await tool('export_file', { scoreKey, format: 'wav' })).text).toContain('could not be loaded');
    expect(bytes('musicxml').toString()).toContain('Morning Waltz');
    for (const name of ['mxl', 'zip']) expect(bytes(name).subarray(0, 2).toString()).toBe('PK');

    expect((await tool('show_in_score', { scoreKey, startMeasureNumber: 38, endMeasureNumber: 39, partId: flute })).json()).toMatchObject({ shown: true });
    await expect.poll(async () => (await tool('get_selection', { scoreKey })).text).toContain('38');
    await expect.poll(() => page.getByTestId('score-canvas').evaluate((node) => { let el: Element | null = node; while (el && el.scrollTop === 0) el = el.parentElement; return el?.scrollTop ?? 0; })).toBeGreaterThan(100);
    expect((await tool('show_in_score', { scoreKey, partId: flute, onlyThisPart: true, viewMode: 'page', zoomPercent: 80 })).json()).toEqual({ shown: true });
    expect((await tool('show_in_score', { scoreKey, onlyThisPart: false })).json()).toEqual({ shown: true });

    expect((await tool('control_playback', { scoreKey, action: 'play', startMeasureNumber: 1, endMeasureNumber: 2, tempo: 200 })).json()).toEqual({ playback: 'playing', repeats: true });
    expect((await tool('control_playback', { scoreKey, action: 'stop' })).json()).toEqual({ playback: 'stopped' });
    expect((await tool('control_playback', { scoreKey, action: 'play', startMeasureNumber: 99 })).isError).toBe(true);

    expect((await tool('save_score', { scoreKey })).json()).toEqual({ savedInLibrary: true });
    expect((await tool('save_score', { scoreKey, overwriteFile: true })).text).toContain('has not chosen a file');
    const copy = (await tool('copy_score', { scoreKey, name: 'Morning Waltz, easy' })).json();
    expect(copy.scoreKey).not.toBe(scoreKey);
    expect((await tool('undo_last_change', { scoreKey: copy.scoreKey })).isError, 'a copy has no changes of its own').toBe(true);
    await change(copy.scoreKey, 'a title', [{ type: 'setTitle', title: 'Easy Waltz' }]);
    const library = (await tool('list_library', { query: 'waltz' })).json();
    expect(library.scores.map((score: { name: string; open?: boolean }) => [score.name, score.open === true])).toEqual([['Morning Waltz, easy.musicxml', true], ['Morning Waltz.musicxml', false]]);
    const reopened = (await tool('open_library_score', { libraryId: library.scores[1].libraryId })).json();
    expect(reopened.scoreKey).toBe(scoreKey);
    await expect(canvas.getByText('Morning Waltz')).toBeVisible({ timeout: 30_000 });
    expect((await tool('see_page', { scoreKey: copy.scoreKey })).isError, 'that score is closed').toBe(true);

    // On macOS the app runs on without a window, and opens one when Claude needs it.
    if (process.platform === 'darwin') {
      await Promise.all([page.waitForEvent('close'), app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())]);
      // The server hears of the closed window a moment later, when its stream ends.
      await expect.poll(async () => (await tool('list_open_scores')).text).toContain('no score is open');
      expect(app.windows(), 'nothing to do in a window yet').toHaveLength(0);
      const [first, second] = await Promise.all([tool('list_library', { query: 'waltz' }), tool('list_library')]);
      expect([first.json().total, second.json().total]).toEqual([2, 2]);
      expect(app.windows()).toHaveLength(1);
      expect((await tool('open_library_score', { libraryId: library.scores[1].libraryId })).json().scoreKey).toBe(scoreKey);
      await expect(app.windows()[0].getByTestId('score-canvas').getByText('Morning Waltz')).toBeVisible({ timeout: 30_000 });
    }
  } finally {
    await stop();
  }
});
