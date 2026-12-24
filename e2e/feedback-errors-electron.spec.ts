/*
 * FB2 of docs/first-class-editor-ledger.md in the desktop app: a file handed over by the Finder.
 * Needs `npm run build` first (it starts `.next/standalone`).
 */
import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { pianoScoreOfSize } from '../test/support/safety-fixtures';

test.skip(!fs.existsSync('.next/standalone/server.js'), 'run `npm run build` first');

const openFromFinder = (app: ElectronApplication, file: string) => app.evaluate((main, filePath) => {
  main.app.emit('open-file', { preventDefault() {} }, filePath);
}, file);

test('FB2: a file from the Finder is named at once, and one that cannot be read is reported', async () => {
  test.setTimeout(120_000);
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-open-'));
  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: String(28_300 + test.info().workerIndex) } as Record<string, string>;
  delete env.NEX_NOTE_ELECTRON_DEV;
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env });
  try {
    const page = await app.firstWindow();
    await expect(page.getByTestId('welcome-screen')).toBeVisible({ timeout: 60_000 });

    await openFromFinder(app, path.join(userData, 'gone.mscz'));
    await expect(page.getByTestId('embed-error')).toContainText('gone.mscz could not be read');

    const file = path.join(userData, 'invented.musicxml');
    fs.writeFileSync(file, pianoScoreOfSize(20 * 1024));
    // The next message can follow within a few milliseconds: write down each one instead of looking for it.
    await page.evaluate(() => {
      const shown: string[] = [];
      Object.assign(window, { __STATUS_SHOWN__: shown });
      new MutationObserver(() => {
        const text = document.querySelector('[data-testid="embed-status"]')?.textContent;
        if (text && shown.at(-1) !== text) shown.push(text);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await openFromFinder(app, file);
    await expect.poll(() => page.evaluate(() => (
      (window as typeof window & { __STATUS_SHOWN__?: string[] }).__STATUS_SHOWN__?.[0]
    ))).toContain('invented.musicxml');
    await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('embed-error')).toHaveCount(0);
  } finally {
    app.process().kill();
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
