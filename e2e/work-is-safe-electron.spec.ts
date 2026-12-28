/*
 * Gate 1 of docs/first-class-editor-prompt.md in the desktop app: the packaged server, the real
 * profile folder, real restarts. Needs `npm run build` first (it starts `.next/standalone`).
 *
 * NEX_E2E_ELECTRON_APP="dist/macos/mac-arm64/Nex Note Dev.app" runs the packaged app instead. It runs
 * from a copy that does not know its checkout: the Developer App would first build itself anew there.
 */
import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { pianoScoreOfSize } from '../test/support/safety-fixtures';

test.describe.configure({ mode: 'parallel', timeout: 150_000 });
const PACKAGED = process.env.NEX_E2E_ELECTRON_APP ?? '';
test.skip(!PACKAGED && !fs.existsSync('.next/standalone/server.js'), 'run `npm run build` first');

/** The program of the packaged app in a copy of its own for each worker, or null for the checkout. */
let packagedProgram: string | null = null;
let copies = '';
test.beforeAll(() => {
  if (!PACKAGED) return;
  copies = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-packaged-'));
  const bundle = path.join(copies, path.basename(PACKAGED));
  fs.cpSync(PACKAGED, bundle, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
  const buildInfo = path.join(bundle, 'Contents/Resources/app/.next/standalone/nex-note-build.json');
  const { sourceRepo: _checkout, ...build } = JSON.parse(fs.readFileSync(buildInfo, 'utf8')) as { sourceRepo?: string };
  fs.writeFileSync(buildInfo, JSON.stringify(build));
  const programs = path.join(bundle, 'Contents', 'MacOS');
  packagedProgram = path.join(programs, fs.readdirSync(programs)[0]!);
});
test.afterAll(() => { if (copies) fs.rmSync(copies, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

interface Desktop { app: ElectronApplication; page: Page }

/** Ports of their own, so that the tests run beside each other and beside an installed app. */
function portFor(offset: number) {
  return 28_100 + test.info().workerIndex * 10 + offset;
}

async function launch(userData: string, port: number): Promise<Desktop> {
  const env = { ...process.env, NEX_NOTE_ELECTRON_STANDALONE: '1', NEX_NOTE_APP_PORT: String(port) } as Record<string, string>;
  delete env.NEX_NOTE_ELECTRON_DEV;
  const app = await electron.launch({
    ...(packagedProgram ? { executablePath: packagedProgram } : {}),
    args: [...(packagedProgram ? [] : ['.']), `--user-data-dir=${userData}`, ...(process.env.NEX_E2E_ELECTRON_ARGS?.split(' ') ?? [])],
    env,
  });
  // Never the profile of the person whose machine this is.
  expect(await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'))).toBe(fs.realpathSync(userData));
  if (packagedProgram) expect(await app.evaluate(({ app: electronApp }) => electronApp.isPackaged)).toBe(true);
  const page = await app.firstWindow();
  await expect(page.locator('input[type="file"]').first()).toBeAttached({ timeout: 60_000 });
  // The field stands in the page of the server before the app listens to it; a file given to it then is lost.
  await page.waitForFunction(() => Object.keys(document.querySelector('input[type="file"]') ?? {}).some((key) => key.startsWith('__reactProps')));
  return { app, page };
}

function published(page: Page) {
  return page.evaluate(() => (
    (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml: string; filename: string; saveState?: string } })
      .__NEX_NOTE_E2E_STATE__ ?? null
  ));
}

function pitches(xml: string) {
  return [...xml.matchAll(/<step>(\w)<\/step>\s*(?:<alter>(-?\d+)<\/alter>)?\s*<octave>(\d)<\/octave>/g)]
    .map((match) => `${match[1]}${match[2] ?? ''}${match[3]}`).join(' ');
}

async function openScore(page: Page, name: string) {
  await page.locator('input[type="file"]').first().setInputFiles({
    name, mimeType: 'application/vnd.recordare.musicxml+xml', buffer: Buffer.from(pianoScoreOfSize(20 * 1024)),
  });
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 60_000 });
}

async function raiseFirstNote(page: Page) {
  const before = pitches((await published(page))!.xml);
  await expect(async () => {
    await page.locator('[data-testid="score-canvas"] .vf-notehead').first().click({ force: true, timeout: 5_000 });
    await page.keyboard.press('ArrowUp');
    expect(pitches((await published(page))!.xml)).not.toBe(before);
  }).toPass({ timeout: 30_000 });
  return pitches((await published(page))!.xml);
}

async function openFromLibrary(page: Page, name: string) {
  await page.getByRole('button', { name: 'All scores', exact: true }).click();
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('button', { name: `Open · ${name}`, exact: true }).click({ timeout: 15_000 });
  await expect.poll(async () => (await published(page))?.filename, { timeout: 30_000 }).toBe(name);
  await expect.poll(async () => pitches((await published(page))!.xml).length, { timeout: 30_000 }).toBeGreaterThan(0);
  return pitches((await published(page))!.xml);
}

async function withProfile(run: (userData: string) => Promise<void>) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-note-safety-'));
  try {
    await run(userData);
  } finally {
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('the desktop app shows its library again after a restart', async () => {
  await withProfile(async (userData) => {
    const first = await launch(userData, portFor(0));
    await openScore(first.page, 'restart.musicxml');
    const edited = await raiseFirstNote(first.page);
    await first.app.close();

    const second = await launch(userData, portFor(0));
    try {
      expect(await openFromLibrary(second.page, 'restart.musicxml')).toBe(edited);
    } finally {
      await second.app.close();
    }
  });
});

test('a killed desktop app loses at most the last two seconds', async () => {
  await withProfile(async (userData) => {
    const first = await launch(userData, portFor(1));
    await openScore(first.page, 'killed.musicxml');
    const edited = await raiseFirstNote(first.page);
    await first.page.waitForTimeout(2_000);
    const closed = first.app.waitForEvent('close');
    first.app.process().kill('SIGKILL');
    await closed;

    const second = await launch(userData, portFor(1));
    try {
      expect(await openFromLibrary(second.page, 'killed.musicxml')).toBe(edited);
    } finally {
      await second.app.close();
    }
  });
});

test('Save As writes a file, Save writes it again, and quitting asks about what is not stored', async () => {
  await withProfile(async (userData) => {
    const { app, page } = await launch(userData, portFor(4));
    const target = path.join(userData, 'My Song.musicxml');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as unknown as typeof dialog.showSaveDialog;
    }, target);
    const menu = (label: string) => app.evaluate(({ Menu }, wanted) => {
      const file = Menu.getApplicationMenu()!.items.find((item) => item.label === 'File')!;
      file.submenu!.items.find((item) => item.label === wanted)!.click();
    }, label);

    await openScore(page, 'draft.musicxml');
    const opened = pitches((await published(page))!.xml);
    await menu('Save As…');
    await expect.poll(() => (fs.existsSync(target) ? pitches(fs.readFileSync(target, 'utf8')) : '')).toBe(opened);
    await expect.poll(async () => (await published(page))?.filename).toBe('My Song.musicxml');

    const edited = await raiseFirstNote(page);
    await menu('Save');
    await expect.poll(() => pitches(fs.readFileSync(target, 'utf8'))).toBe(edited);

    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    const unsaved = await raiseFirstNote(page);
    await app.evaluate(({ app: electronApp }) => { electronApp.quit(); });
    const question = page.getByTestId('app-dialog');
    await expect(question).toContainText('My Song.musicxml');
    await question.getByRole('button', { name: 'Cancel' }).click();
    expect(pitches((await published(page))!.xml)).toBe(unsaved);

    const closed = app.waitForEvent('close');
    await app.evaluate(({ app: electronApp }) => { electronApp.quit(); });
    await question.getByRole('button', { name: 'Discard changes' }).click();
    await closed;
  });
});

test('scores that older versions left at another address come back once', async () => {
  await withProfile(async (userData) => {
    const old = await launch(userData, portFor(2));
    // Written before the library is read, the list would be taken over by this very start.
    await expect.poll(() => fs.existsSync(path.join(userData, 'library-rescue.json'))).toBe(true);
    await old.page.evaluate((xml) => {
      localStorage.setItem('nex-note:score-library', JSON.stringify([{
        id: 'former-1', name: 'former.musicxml', xml, format: 'musicxml', sizeBytes: xml.length, measures: 1, parts: 1,
        favorite: true, createdAt: 1, updatedAt: 2, lastOpenedAt: 3,
      }]));
    }, pianoScoreOfSize(8 * 1024, 3));
    // Chromium writes localStorage to disk with a delay; closing the app writes the rest.
    await old.app.close();
    // The start above marked the rescue as done for this new profile. Older versions had no marker.
    fs.rmSync(path.join(userData, 'library-rescue.json'), { force: true });

    const next = await launch(userData, portFor(3));
    try {
      expect(await openFromLibrary(next.page, 'former.musicxml')).toBe(pitches(pianoScoreOfSize(8 * 1024, 3)));
      await expect.poll(() => fs.existsSync(path.join(userData, 'library-rescue.json'))).toBe(true);
    } finally {
      await next.app.close();
    }
  });
});
