/*
 * WF30 and WF32 of docs/first-class-editor-ledger.md: the menu bar of the desktop app speaks the language
 * of the app, changes with it, and both are still there after a restart. Needs `npm run build` first.
 */
import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test.describe.configure({ timeout: 150_000 });
test.skip(!fs.existsSync('.next/standalone/server.js'), 'run `npm run build` first');

async function launch(userData: string) {
  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: String(28_600 + test.info().workerIndex) } as Record<string, string>;
  delete env.NEX_NOTE_ELECTRON_DEV;
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`, ...(process.env.NEX_E2E_ELECTRON_ARGS?.split(' ') ?? [])], env });
  const page = await app.firstWindow();
  await expect(page.locator('input[type="file"]').first()).toBeAttached({ timeout: 60_000 });
  return { app, page };
}

/** Every text of the menu bar, menus within menus included. */
function menuTexts(app: ElectronApplication) {
  return app.evaluate(({ Menu }) => {
    const out: string[] = [];
    const walk = (menu: Electron.Menu | null | undefined) => menu?.items.forEach((item) => {
      if (item.type !== 'separator') out.push(item.label);
      walk(item.submenu);
    });
    walk(Menu.getApplicationMenu());
    return out;
  });
}

test('WF30, WF32: the menu bar follows the language of the app, also after a restart', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-language-'));
  try {
    const first = await launch(userData);
    await expect.poll(() => menuTexts(first.app)).toEqual(expect.arrayContaining(['File', 'Edit', 'View', 'Window', 'Help', 'Undo']));
    const english = await menuTexts(first.app);
    await first.page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    const words = { de: ['Bearbeiten', 'Rückgängig', 'Fenster'], fr: ['Édition', 'Annuler', 'Fenêtre'], es: ['Editar', 'Deshacer', 'Ventana'], zh: ['编辑', '撤销', '窗口'] };
    // Same in every language: names, and words that are spelled alike.
    const alike = /^(Nex Note.*|Gonville|Zoom|Services|Instruments…)$/;
    for (const [locale, expected] of Object.entries(words).reverse()) {
      await first.page.locator('#nex-note-language').selectOption(locale);
      await expect.poll(() => menuTexts(first.app)).toEqual(expect.arrayContaining(expected));
      const now = await menuTexts(first.app);
      expect(now).toHaveLength(english.length);
      expect(now.filter((text, index) => text === english[index] && !alike.test(text)), locale).toEqual([]);
    }
    await first.app.close();

    const second = await launch(userData);
    await expect(second.page.locator('html')).toHaveAttribute('lang', 'de');
    await expect.poll(() => menuTexts(second.app)).toEqual(expect.arrayContaining(words.de));
    await second.app.close();
  } finally {
    fs.rmSync(userData, { recursive: true, force: true });
  }
});
