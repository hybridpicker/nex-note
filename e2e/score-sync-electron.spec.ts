import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The desktop app with a real folder. Needs `npm run build` first. */
test.describe.configure({ timeout: 120_000 });
test.skip(!fs.existsSync('.next/standalone/server.js'), 'run `npm run build` first');

test('the desktop app writes its library into the chosen folder', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-sync-'));
  const cloud = path.join(temp, 'Cloud');
  fs.mkdirSync(cloud);
  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: String(28_800 + test.info().parallelIndex) } as Record<string, string>;
  for (const name of ['NEX_NOTE_ELECTRON_DEV', 'NEX_NOTE_ENABLE_LOCAL_AGENT', 'NEX_NOTE_AGENT_SECRET', 'NEX_NOTE_AGENT_FILE']) delete env[name];
  const app = await electron.launch({ args: ['.', `--user-data-dir=${path.join(temp, 'profile')}`, '--mute-audio', ...(process.env.NEX_E2E_ELECTRON_ARGS?.split(' ') ?? [])], env });
  try {
    const page = await app.firstWindow({ timeout: 60_000 });
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    }, cloud);
    await page.getByTestId('library-sync-start').click({ timeout: 60_000 });
    await page.getByRole('dialog').getByRole('button').last().click();
    await expect(page.getByTestId('library-sync')).toHaveAttribute('data-sync-state', 'idle');
    await page.locator('.start-new').click();
    const folder = path.join(cloud, 'Nex Note Sync');
    await expect.poll(() => (fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => name.endsWith('.json')).length : 0), { timeout: 40_000 }).toBe(1);
    expect(fs.readFileSync(path.join(folder, fs.readdirSync(folder)[0]!), 'utf8')).toContain('score-partwise');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
