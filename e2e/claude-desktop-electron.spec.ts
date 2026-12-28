/*
 * The whole way from Claude Desktop to the page: the switch in the settings of the desktop app, the packed extension
 * started the way Claude Desktop starts it, and the score in the open window.
 * Needs `npm run build` and `npm run claude:extension` first.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { _electron as electron, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PACKAGE = path.resolve('dist/claude-desktop/nex-note.mcpb');
test.describe.configure({ timeout: 150_000 });
test.skip(!fs.existsSync('.next/standalone/server.js') || !fs.existsSync(PACKAGE), 'run `npm run build` and `npm run claude:extension` first');

const note = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${['C', 'D', 'E', 'F'].map(note).join('')}</measure></part></score-partwise>`;

test('Claude Desktop reads and edits the open score once the user allows it', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-claude-'));
  const userData = path.join(temp, 'profile');
  const connectionFile = path.join(userData, 'agent-connection.json');
  const extension = path.join(temp, 'extension');
  execFileSync('unzip', ['-q', PACKAGE, '-d', extension]);

  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: String(28_700 + test.info().workerIndex) } as Record<string, string>;
  for (const name of ['NEX_NOTE_ELECTRON_DEV', 'NEX_NOTE_ENABLE_LOCAL_AGENT', 'NEX_NOTE_AGENT_SECRET', 'NEX_NOTE_AGENT_FILE']) delete env[name];
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`, ...(process.env.NEX_E2E_ELECTRON_ARGS?.split(' ') ?? [])], env });
  const client = new Client({ name: 'test', version: '1' });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args }) as { content: Array<{ text: string }>; isError?: boolean };
    return { text: content[0].text, isError: isError === true, json: () => JSON.parse(content[0].text) };
  };
  try {
    const page = await app.firstWindow();
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'claude.musicxml', mimeType: 'application/xml', buffer: Buffer.from(XML) }, { timeout: 60_000 });
    const canvas = page.getByTestId('score-canvas');
    await expect(canvas.locator('.vf-notehead')).toHaveCount(4, { timeout: 30_000 });

    const { mcp_config: start } = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8')).server;
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: start.args.map((arg: string) => arg.replace('${__dirname}', extension)),
      env: { NEX_NOTE_AGENT_FILE: connectionFile },
    }));
    expect(client.getInstructions()).toContain('list_open_scores');
    expect((await client.listTools()).tools).toHaveLength(8);
    const refused = await tool('list_open_scores');
    expect(refused.isError, 'off until the user allows it').toBe(true);
    expect(refused.text).toContain('Claude may read and edit open scores');

    const flip = async () => {
      await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
      const dialog = page.getByTestId('settings-dialog');
      await dialog.getByRole('button', { name: 'AI assistant' }).click();
      await dialog.getByLabel('Claude may read and edit open scores').click();
      return dialog;
    };
    const dialog = await flip();
    await expect(dialog.getByLabel('Claude may read and edit open scores')).toBeChecked();
    if (process.env.NEX_E2E_SCREENSHOT) await dialog.getByTestId('claude-desktop-settings').scrollIntoViewIfNeeded();
    if (process.env.NEX_E2E_SCREENSHOT) await page.screenshot({ path: process.env.NEX_E2E_SCREENSHOT });
    await dialog.getByRole('button', { name: 'Done' }).click();
    expect(fs.statSync(connectionFile).mode & 0o777).toBe(0o600);

    await expect.poll(async () => (await tool('list_open_scores')).text, { timeout: 15_000 }).toContain('claude.musicxml');
    const { scoreKey } = (await tool('list_open_scores')).json().scores[0];
    const read = (await tool('get_measures', { scoreKey, startMeasureNumber: 1 })).json();
    expect(read.measures[0].staves[0].voices[1]).toBe('0/4 quarter C4, 1/4 quarter D4, 2/4 quarter E4, 3/4 quarter F4');
    expect((await tool('describe_score_commands')).text).toContain('"type":"setTitle"');

    const preview = (await tool('preview_score_commands', { scoreKey, explanation: 'title and a longer note', commands: [
      { type: 'setTitle', title: 'Written by Claude' },
      { type: 'changeNotePitch', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'G', octave: 4, alter: 0 },
    ] })).json();
    expect(preview.droppedCommands).toEqual([]);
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

    await flip();
    await expect.poll(async () => (await tool('list_open_scores')).isError).toBe(true);
    expect(fs.existsSync(connectionFile)).toBe(false);
  } finally {
    await client.close().catch(() => {});
    await app.close().catch(() => {});
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
