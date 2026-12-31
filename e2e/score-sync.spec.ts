import { expect, test, type Browser, type Page } from '@playwright/test';

/** Two windows with a library each and one folder between them, as the iPad and the Mac have it. */

const note = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;
const score = (first: string) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${note(first, 4)}${note('A', 4)}${note('B', 4)}${note('C', 5)}</measure></part></score-partwise>`;

type Files = Map<string, { text: string; stamp: string }>;

async function device(browser: Browser, platform: string, files: Files, boot?: { name: string; xml: string }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await context.exposeFunction('syncFolderCall', (action: string, name?: string, data?: string) => {
    if (action === 'list') return [...files].map(([file, { stamp }]) => ({ name: file, stamp }));
    if (action === 'read') return files.get(name!)!.text;
    files.set(name!, { text: data!, stamp: `${Date.now()}-${files.size}-${data!.length}` });
    return undefined;
  });
  await context.addInitScript(({ platform: system, boot: first }) => {
    if (window.top !== window) return;
    const call = (window as unknown as { syncFolderCall: (...args: unknown[]) => Promise<unknown> }).syncFolderCall;
    const KEY = 'test:sync-folder';
    Object.assign(window, { nexNoteSyncFolder: {
      platform: system,
      status: async () => ({ folder: localStorage.getItem(KEY) }),
      choose: async () => { localStorage.setItem(KEY, 'Nex Note'); return { ok: true, folder: 'Nex Note' }; },
      forget: async () => localStorage.removeItem(KEY),
      list: () => call('list'), read: (file: string) => call('read', file), write: (file: string, data: string) => call('write', file, data),
    } });
    if (first && !localStorage.getItem('test:booted')) {
      localStorage.setItem('test:booted', '1');
      localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml: first.xml, filename: first.name }));
    }
  }, { platform, boot });
  const page = await context.newPage();
  await page.goto('/nex-note-app/');
  await expect(boot ? page.locator('[data-testid="score-canvas"] .vf-notehead').first() : page.getByTestId('welcome-screen')).toBeVisible({ timeout: 30_000 });
  return page;
}

const openLibrary = (page: Page) => page.locator('.nex-app-shell > header').getByTitle('Library').click();

async function turnOn(page: Page) {
  await openLibrary(page);
  await page.getByTestId('library-sync-start').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Choose folder' }).click();
  await expect(page.getByTestId('library-sync')).toContainText('Synchronized at', { timeout: 15_000 });
}

const music = (page: Page) => page.evaluate(() => {
  const xml = (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml?: string } }).__NEX_NOTE_E2E_STATE__?.xml ?? '';
  return [...new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('note')].map((entry) => `${entry.querySelector('step')?.textContent ?? 'r'}${entry.querySelector('alter')?.textContent === '1' ? '#' : ''}${entry.querySelector('octave')?.textContent ?? ''}`).join(' ');
});

/** Move the first note half a tone up. */
async function edit(page: Page) {
  await page.locator('[data-testid="score-canvas"] .vf-notehead').first().click();
  await page.keyboard.press('ArrowUp');
}

test('a score of one device opens on the other, and a change there arrives in the open score here', async ({ browser }) => {
  test.slow();
  const files: Files = new Map();
  const ipad = await device(browser, 'linux', files, { name: 'Waltz.musicxml', xml: score('E') });
  const mac = await device(browser, 'darwin', files, { name: 'Other.musicxml', xml: score('G') });
  await turnOn(ipad);
  await turnOn(mac);

  await mac.getByRole('button', { name: /^Waltz/ }).click();
  await expect.poll(() => music(mac)).toBe('E4 A4 B4 C5');
  await edit(mac);
  await expect.poll(() => music(mac)).not.toBe('E4 A4 B4 C5');
  const changed = await music(mac);
  await expect.poll(() => music(ipad), { timeout: 40_000 }).toBe(changed);

  // It goes on from there, in the other direction, and nothing is doubled.
  await edit(ipad);
  await expect.poll(() => music(ipad)).not.toBe(changed);
  const again = await music(ipad);
  await expect.poll(() => music(mac), { timeout: 40_000 }).toBe(again);
  await openLibrary(mac);
  await expect(mac.getByTestId('library-score-preview-frame')).toHaveCount(2);

  // At rest: two open scores do not send each other the same music for ever.
  const written = JSON.stringify([...files]);
  await mac.waitForTimeout(25_000);
  expect(JSON.stringify([...files])).toBe(written);
});

test('changed on both devices while they were apart: both versions are in both libraries', async ({ browser }) => {
  test.slow();
  const files: Files = new Map();
  const ipad = await device(browser, 'linux', files, { name: 'Waltz.musicxml', xml: score('E') });
  const mac = await device(browser, 'darwin', files, { name: 'Other.musicxml', xml: score('G') });
  await turnOn(ipad);
  await turnOn(mac);
  await mac.getByRole('button', { name: /^Waltz/ }).click();
  await expect.poll(() => music(mac)).toBe('E4 A4 B4 C5');
  // Nothing passes between the two while both write.
  const { set } = files;
  let apart = true;
  const held: Array<[string, { text: string; stamp: string }]> = [];
  files.set = (name, file) => {
    if (apart) held.push([name, file]);
    else set.call(files, name, file);
    return files;
  };
  await edit(ipad);
  await edit(mac); await mac.keyboard.press('ArrowUp');
  await expect.poll(() => new Set(held.map(([name]) => name)).size, { timeout: 40_000 }).toBeGreaterThan(1);
  apart = false;
  for (const [name, file] of held) set.call(files, name, file);

  await openLibrary(mac);
  for (const page of [ipad, mac]) await expect(page.getByTestId('library-score-preview-frame')).toHaveCount(3, { timeout: 60_000 });
  // The later change keeps the score, the other one has the name of its device.
  await expect.poll(() => music(ipad), { timeout: 40_000 }).toBe('F#4 A4 B4 C5');
  await expect(mac.getByRole('button', { name: /^Waltz \(Linux\)/ })).toBeVisible();
  await ipad.getByRole('button', { name: /^Waltz \(Linux\)/ }).click();
  await expect.poll(() => music(ipad)).toBe('F4 A4 B4 C5');
});

test('a new iPad gets the scores from the start screen', async ({ browser }) => {
  const files: Files = new Map();
  const mac = await device(browser, 'darwin', files, { name: 'Waltz.musicxml', xml: score('E') });
  await turnOn(mac);
  const ipad = await device(browser, 'linux', files);
  await ipad.getByTestId('library-sync-start').click();
  await ipad.getByRole('dialog').getByRole('button', { name: 'Choose folder' }).click();
  await ipad.getByRole('button', { name: /Waltz/ }).first().click({ timeout: 20_000 });
  await expect.poll(() => music(ipad)).toBe('E4 A4 B4 C5');
});
