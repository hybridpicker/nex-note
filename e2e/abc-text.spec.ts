/*
 * ABC notation in: a tune pasted on the start screen, the dialog over an open score, and a file. The music is read in the app,
 * so the conversion route must never be asked.
 */
import { _electron as electron, expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ANSWER = 'Here is your tune:\n\n```abc\nX:1\nT:Morning Walk\nM:4/4\nL:1/4\nK:G\n"G"G A B c | "D"d e f | g4 |]\n```\n\nEnjoy!';
const notes = (page: Page) => page.locator('[data-testid="score-viewport"] svg g.vf-stavenote');

async function paste(page: Page, text: string) {
  await page.evaluate((value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

test('ABC from a chat opens by pasting, by the dialog and as a file, and names the bars to check', async ({ page }) => {
  let converted = 0;
  await page.route('**/api/convert-pdf', async (route) => { converted += 1; await route.abort(); });
  await page.goto('/');
  await expect(page.locator('input[type="file"]').first()).toBeAttached();
  await paste(page, 'Only some words, no music.');
  await paste(page, ANSWER);
  await expect(page.getByText('Please check the bars 2:')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(notes(page)).toHaveCount(9, { timeout: 30_000 });
  await expect(page.getByText('Morning Walk').first()).toBeVisible();

  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Open ABC text');
  await page.keyboard.press('Enter');
  const dialog = page.getByTestId('abc-text-dialog');
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole('textbox');
  await expect(field).toBeFocused();
  await field.fill('no music');
  await expect(dialog.getByRole('button', { name: 'Open as a score' })).toBeDisabled();
  await field.fill('X:1\nT:Two Bars\nM:2/4\nL:1/4\nK:F\nF A | c2 |]');
  await dialog.getByRole('button', { name: 'Open as a score' }).click();
  await expect(notes(page)).toHaveCount(3, { timeout: 30_000 });

  await page.locator('input[type="file"]').first().setInputFiles({ name: 'reel.abc', mimeType: 'text/plain', buffer: Buffer.from('X:1\nT:Reel\nM:4/4\nL:1/8\nK:D\nd2 fd Ad fd |]\n') });
  await expect(notes(page)).toHaveCount(7, { timeout: 30_000 });
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'empty.abc', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByText(/no notes in 'empty\.abc'/)).toBeVisible();
  expect(converted).toBe(0);
});

test('desktop app: Paste in the menu opens a tune from the clipboard on the start screen', async () => {
  test.skip(!fs.existsSync('.next/standalone/server.js'), 'run `npm run build` first');
  test.setTimeout(120_000);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-abc-'));
  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: '28790' } as Record<string, string>;
  delete env.NEX_NOTE_ELECTRON_DEV;
  const app = await electron.launch({ args: ['.', `--user-data-dir=${path.join(temp, 'profile')}`, '--mute-audio', ...(process.env.NEX_E2E_ELECTRON_ARGS?.split(' ') ?? [])], env });
  const before = await app.evaluate(({ clipboard }) => clipboard.readText());
  try {
    const page = await app.firstWindow();
    await expect(page.locator('input[type="file"]').first()).toBeAttached({ timeout: 60_000 });
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), ANSWER);
    await app.evaluate(({ Menu }) => {
      const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => { for (const item of items) { if (item.accelerator === 'CommandOrControl+V') return item; const inside = item.submenu && find(item.submenu.items); if (inside) return inside; } };
      find(Menu.getApplicationMenu()!.items)!.click();
    });
    await expect(page.getByText('Please check the bars 2:')).toBeVisible({ timeout: 30_000 });
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), before);
    await app.close().catch(() => {});
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
