import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/** Nex Note Live with a made-up folder in place of Google Drive. */

const hash = (xml: string) => {
  let a = 0x811c9dc5; let b = 0x01000193;
  for (let index = 0; index < xml.length; index += 1) {
    const code = xml.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b + code, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${xml.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
};
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** Two parts, chord symbols, eighths and quarters. */
function song(title: string, bars: number, seed: number) {
  const part = (id: string, clef: string, octave: number) => `<part id="${id}">${Array.from({ length: bars }, (_, bar) => `<measure number="${bar + 1}">${bar ? '' : `<attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${clef}</attributes>`}${id === 'P1' ? `<harmony><root><root-step>${STEPS[(bar + seed) % 7]}</root-step></root><kind>minor-seventh</kind></harmony>` : ''}${[1, 1, 2, 1, 1, 2].map((duration, index) => `<note><pitch><step>${STEPS[(bar + index + seed) % 7]}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${duration === 1 ? 'eighth' : 'quarter'}</type></note>`).join('')}</measure>`).join('')}</part>`;
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${title}</work-title></work><identification><creator type="composer">Made Up</creator></identification><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Bass</part-name></score-part></part-list>${part('P1', '<clef><sign>G</sign><line>2</line></clef>', 4)}${part('P2', '<clef><sign>F</sign><line>4</line></clef>', 2)}</score-partwise>`;
}

class Drive {
  files = new Map<string, { name: string; folder: string; text: string; modifiedAt: number }>();
  offline = false;
  library(id: string, xml: string, count = 1) {
    const text = JSON.stringify({ format: 'nex-note-sync', version: 1, id, seen: { mac: count }, device: { id: 'mac', name: 'Mac' },
      entry: { name: `${id}.musicxml`, format: 'musicxml', favorite: false, createdAt: 1, updatedAt: Date.now() + count, contentHash: hash(xml) }, xml });
    this.files.set(id, { name: `${id.replace(/ /g, '-')}.mac.json`, folder: 'Nex Note Sync', text, modifiedAt: Date.now() });
  }
  file(name: string, text: string) { this.files.set(name, { name, folder: 'Nex Note', text, modifiedAt: Date.now() - 86_400_000 }); }
}

async function ipad(context: BrowserContext, drive: Drive) {
  await context.exposeFunction('driveCall', (action: string, id?: string) => {
    if (drive.offline) throw new Error('offline');
    if (action === 'list') return [...drive.files].map(([key, { name, folder, text, modifiedAt }]) => ({ id: key, name, folder, modifiedAt, stamp: hash(text) }));
    return drive.files.get(id!)!.text;
  });
  await context.addInitScript(() => {
    if (window.top !== window) return;
    const call = (window as unknown as { driveCall: (...args: unknown[]) => Promise<never> }).driveCall;
    const get = (key: string) => localStorage.getItem(`test:${key}`);
    const status = async () => ({ signedIn: get('in') === '1', folder: get('folder') });
    Object.assign(window, { nexNoteLiveDevice: {
      status, signIn: async () => { localStorage.setItem('test:in', '1'); return status(); }, signOut: async () => localStorage.removeItem('test:in'),
      folders: async (parent?: string) => (parent ? parent === 'music' ? [{ id: 'nex', name: 'Nex Note' }] : [] : [{ id: 'music', name: 'Music' }]),
      chooseFolder: async (folder: { name: string }) => localStorage.setItem('test:folder', folder.name),
      list: () => call('list'), read: async (id: string) => new TextEncoder().encode(await call('read', id)),
      stage: async () => undefined,
      pdfPages: async (_bytes: Uint8Array, width: number) => Promise.all([1, 2].map(async (number) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 210, height: 297 });
        canvas.getContext('2d')!.fillText(`Page ${number} at ${width}`, 20, 40);
        return { width: 210, height: 297, image: await new Promise<Blob>((done) => { canvas.toBlob((blob) => done(blob!)); }) };
      })),
    } });
  });
  const page = await context.newPage();
  await page.goto('/live/');
  return page;
}

async function signIn(page: Page) {
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.getByRole('button', { name: 'Music' }).click();
  await page.getByRole('button', { name: 'Nex Note', exact: true }).click();
  await page.getByRole('button', { name: 'Use “Nex Note”' }).click();
}
const status = (page: Page) => page.getByTestId('live-status');
const viewport = (page: Page) => page.getByTestId('score-viewport');
const onStage = (page: Page, title: string) => expect(page.locator(`[data-testid="score-viewport"][data-score="${title}"][data-ready] [data-stage-sheet]`)).toBeVisible({ timeout: 20_000 });
const scrolled = (page: Page) => viewport(page).evaluate((view) => view.scrollTop);

test.use({ viewport: { width: 1032, height: 1376 } });

test('a setlist is played from the first to the last page after a restart without network, and a new version waits until it is over', async ({ context }) => {
  test.setTimeout(240_000);
  const drive = new Drive();
  const titles = Array.from({ length: 15 }, (_, index) => `Song ${String(index + 1).padStart(2, '0')}`);
  titles.forEach((title, index) => drive.library(title, song(title, index % 4 === 1 ? 72 : 20, index)));
  const page = await ipad(context, drive);
  await signIn(page);
  await expect(status(page)).toContainText('15 scores, all on this iPad', { timeout: 30_000 });

  await page.getByRole('button', { name: 'Setlists' }).click();
  await page.getByRole('button', { name: 'New setlist' }).click();
  await page.getByLabel('Name of the setlist').fill('Gig');
  for (const title of titles) await page.getByRole('button', { name: `Add “${title}”` }).click();
  await page.getByLabel('Note, such as “capo 2”: Song 02').fill('capo 2');
  await expect(page.getByTestId('live-ready')).toHaveText('15 of 15 ready to play', { timeout: 120_000 });
  await page.screenshot({ path: 'test-results/live-setlist.png' });

  // The music changes at home, and the iPad hears of it before the network is gone.
  drive.offline = true;
  await page.reload();
  await expect(status(page)).toContainText('No connection to Google Drive');
  await page.getByRole('button', { name: 'Setlists' }).click();
  await page.getByTestId('live-setlist').click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const slowest: number[] = [];
  for (const [index, title] of titles.entries()) {
    await onStage(page, title);
    if (index === 1) { await expect(page.getByTestId('stage-note')).toHaveText('capo 2'); await page.screenshot({ path: 'test-results/live-stage.png' }); }
    if (index === 3) { drive.offline = false; drive.library('Song 05', song('Song 05', 24, 40), 2); }
    await page.waitForTimeout(400);
    // The pedal turns through the score; the last turn opens the next one.
    for (let turn = 0; turn < 60; turn += 1) {
      const took = await page.evaluate(async ({ last }) => {
        const view = () => document.querySelector<HTMLElement>('[data-testid="score-viewport"]')!;
        const before = view().dataset.score;
        const top = view().scrollTop;
        const begin = performance.now();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true }));
        await new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); });
        if (view().dataset.score === before && view().scrollTop !== top) return null;
        if (last) return 0;
        while (view().dataset.score === before || !view().dataset.ready || !view().querySelector('[data-stage-sheet] svg path')) await new Promise((done) => { requestAnimationFrame(done); });
        await new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); });
        return performance.now() - begin;
      }, { last: index === titles.length - 1 });
      if (took !== null) { slowest.push(took); break; }
      if (index === 1 && turn === 0) expect(await scrolled(page)).toBeGreaterThan(0);
    }
  }
  console.log('next score after ms:', slowest.map(Math.round).join(' '));
  expect(slowest).toHaveLength(15);
  expect(Math.max(...slowest)).toBeLessThan(1_000);
  await expect(page.getByTestId('stage-last-line')).toHaveText('End of the setlist');

  await viewport(page).hover();
  await page.getByRole('button', { name: 'Leave the stage view' }).click();
  await expect(page.getByTestId('live-running')).toContainText('“Gig” is running, score 15 of 15');
  await expect(status(page)).toContainText('all on this iPad', { timeout: 20_000 });
  await expect(page.getByTestId('live-offer')).toHaveCount(0);
  await page.getByRole('button', { name: 'End setlist' }).click();
  await expect(page.getByTestId('live-offer')).toContainText('Newer versions are here: Song 05');
  await page.getByRole('button', { name: 'Use the newer versions' }).click();
  await expect(page.getByTestId('live-offer')).toHaveCount(0);
  await page.getByRole('button', { name: 'Scores', exact: true }).click();
  await expect(page.getByTestId('live-score').filter({ hasText: 'Song 05' })).toContainText('Changed');
});

test('a setlist that runs goes on at its score after a restart, and keeps its version over a restart too', async ({ context }) => {
  const drive = new Drive();
  for (const title of ['One', 'Two', 'Three']) drive.library(title, song(title, 12, title.length));
  const page = await ipad(context, drive);
  await signIn(page);
  await expect(status(page)).toContainText('3 scores');
  await page.getByRole('button', { name: 'Setlists' }).click();
  await page.getByRole('button', { name: 'New setlist' }).click();
  for (const title of ['One', 'Two', 'Three']) await page.getByRole('button', { name: `Add “${title}”` }).click();
  // The order changes by dragging.
  const handle = page.getByRole('button', { name: 'Move “Three”' });
  const first = (await page.getByTestId('live-entry').first().boundingBox())!;
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(first.x + 20, first.y + 40, { steps: 4 });
  await page.mouse.move(first.x + 20, first.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId('live-entry').first()).toContainText('1. Three');
  await page.getByRole('button', { name: '2. One' }).click();
  await onStage(page, 'One');
  drive.library('One', song('One', 30, 9), 2);
  await page.reload();
  await expect(page.getByTestId('live-running')).toContainText('score 2 of 3');
  await expect(status(page)).toContainText('3 scores, all');
  const height = () => page.locator('[data-stage-sheet]').evaluate((sheet) => sheet.clientHeight);
  await page.getByRole('button', { name: 'Go on' }).click();
  await onStage(page, 'One');
  const old = await height();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'End setlist' }).click();
  await page.getByRole('button', { name: 'Use the newer versions' }).click();
  await page.getByRole('button', { name: 'Scores', exact: true }).click();
  await page.getByTestId('live-score').filter({ hasText: 'One' }).click();
  await onStage(page, 'One');
  expect(await height()).toBeGreaterThan(old * 1.5);
});

test('half turns, swipes, part, size, the dark look and the gig lock', async ({ context }) => {
  const drive = new Drive();
  drive.library('Long', song('Long', 64, 3));
  drive.file('Plan.pdf', '%PDF-1.7 made up %%EOF');
  const page = await ipad(context, drive);
  await signIn(page);
  await expect(status(page)).toContainText('2 scores');
  await page.screenshot({ path: 'test-results/live-home.png' });
  const open = page.getByTestId('live-score').filter({ hasText: 'Long' });
  await open.click();
  await onStage(page, 'Long');
  const controls = page.getByTestId('stage-controls');
  const wake = () => page.mouse.move(500 + Math.random() * 50, 700);

  await wake();
  await controls.getByLabel('Turn in two steps').click();
  const half = page.getByTestId('stage-half');
  await page.keyboard.press('ArrowRight');
  expect(await scrolled(page)).toBe(0);
  expect((await half.boundingBox())!.height).toBeGreaterThan(200);
  await page.screenshot({ path: 'test-results/live-half.png' });
  await page.keyboard.press('ArrowRight');
  const second = await scrolled(page);
  expect(second).toBeGreaterThan(400);
  expect((await half.boundingBox())?.height ?? 0).toBeLessThan(5);
  await page.keyboard.press('ArrowLeft');
  expect(await scrolled(page)).toBe(0);
  await wake();
  await controls.getByLabel('Turn in two steps').click();

  const swipe = (from: [number, number], to: [number, number]) => page.evaluate(([start, end]) => {
    const target = document.elementFromPoint(...start as [number, number])!;
    const fire = (type: string, [clientX, clientY]: number[]) => target.dispatchEvent(new PointerEvent(type, { clientX, clientY, pointerType: 'touch', isPrimary: true, pointerId: 7, bubbles: true }));
    fire('pointerdown', start); fire('pointerup', end);
    target.dispatchEvent(new MouseEvent('click', { clientX: end[0], clientY: end[1], bubbles: true }));
  }, [from, to]);
  await swipe([700, 700], [400, 690]);
  expect(await scrolled(page)).toBe(second);
  await swipe([500, 400], [500, 800]);
  expect(await scrolled(page)).toBe(0);
  // A tap at the top is for the buttons, one elsewhere turns and leaves them hidden.
  await expect(controls).toHaveClass(/opacity-0/, { timeout: 5_000 });
  await swipe([700, 700], [700, 700]);
  expect(await scrolled(page)).toBe(second);
  await expect(controls).toHaveClass(/opacity-0/);
  await swipe([300, 30], [300, 30]);
  expect(await scrolled(page)).toBe(second);
  await expect(controls).toHaveClass(/opacity-100/);
  await page.keyboard.press('Home');

  const height = () => page.locator('[data-stage-sheet]').evaluate((sheet) => sheet.clientHeight);
  const whole = await height();
  await wake();
  await controls.getByLabel('Part').selectOption({ label: 'Bass' });
  await expect.poll(height).toBeLessThan(whole * 0.8);
  await wake();
  await controls.getByLabel('Dark stage').click();
  await wake();
  await controls.getByRole('button', { name: /^Zoom in/i }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/live-dark.png' });
  const mine = await height();

  await wake();
  await controls.getByRole('button', { name: /^Gig lock/ }).click();
  await wake();
  await expect(controls.getByRole('button')).toHaveCount(1);
  await controls.getByRole('button').click();
  await expect(page.getByTestId('stage-view')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stage-view')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  expect(await scrolled(page)).toBeGreaterThan(0);
  await controls.getByRole('button').hover();
  await page.mouse.down();
  await expect(page.getByTestId('live-home')).toBeVisible();
  await page.mouse.up();

  // Part and size are remembered, over a restart too.
  await page.reload();
  await open.click();
  await onStage(page, 'Long');
  expect(await height()).toBe(mine);
  await controls.getByRole('button').hover();
  await page.mouse.down();
  await expect(page.getByTestId('live-home')).toBeVisible();
  await page.mouse.up();
  await page.getByTestId('live-score').filter({ hasText: 'Plan' }).click();
  await onStage(page, 'Plan');
  await expect(page.locator('[data-stage-sheet] img')).toHaveCount(2);
  await page.keyboard.press('ArrowRight');
  expect(await scrolled(page)).toBeGreaterThan(1_000);
});

test('the entry page loads nothing of the editor and no AI', async ({ page }) => {
  const scripts: string[] = [];
  page.on('response', async (response) => { if (response.url().includes('/_next/static/') && response.url().includes('.js')) scripts.push(await response.text().catch(() => '')); });
  await page.goto('/live/');
  await expect(page.getByText('Nex Note Live is an app for the iPad')).toBeVisible();
  const all = scripts.join('\n');
  expect(all.length).toBeGreaterThan(10_000);
  for (const mark of ['nex-app-shell', '/api/chat', 'chat-panel']) expect(all.includes(mark), mark).toBe(false);
});
