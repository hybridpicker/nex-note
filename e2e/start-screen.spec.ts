import { expect, test, type Page } from '@playwright/test';
import { startScores } from './support/start-scores';

async function start(page: Page, count = 3, locale = 'en') {
  await page.route('**/api/chat', (route) => route.fulfill({ json: {} }));
  await page.addInitScript((scores) => {
    localStorage.setItem('nex-note:score-library', JSON.stringify(scores));
  }, startScores(count));
  await page.goto(`/nex-note-app?locale=${locale}`);
  await expect(page.getByTestId('welcome-screen')).toBeVisible({ timeout: 25_000 });
}

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

test('recent, library, templates and trash support search, view changes and keyboard actions', async ({ page }) => {
  await start(page, 30);
  const recent = button(page, 'Recently opened');
  const search = page.getByRole('searchbox');
  await expect(recent).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.start-notation .vf-notehead').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.start-card').last().locator('svg.vf-stave, .start-notation svg')).toHaveCount(0);
  await search.fill('etude 30');
  await expect(page.getByRole('article')).toHaveCount(1);
  await search.fill('nowhere');
  await expect(page.getByText('No matches')).toBeVisible();
  await button(page, 'Clear filters').click();
  await button(page, 'List view').click();
  await expect(page.locator('.start-mat')).toHaveCount(0);
  await button(page, 'All scores').click();
  await button(page, 'Show more').click();
  await expect(page.getByRole('article')).toHaveCount(30);
  const menu = button(page, 'Actions for Nocturne');
  await menu.press('Enter');
  await page.keyboard.press('Tab');
  await expect(button(page, 'Open')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.click();
  await button(page, 'Toggle favorite').click();
  await expect(button(page, 'Favorite · Nocturne')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Favorites').click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await menu.click();
  await button(page, 'Move to trash').click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await button(page, 'Trash').click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await menu.click();
  await button(page, 'Restore').click();
  await expect(page.getByText('The trash is empty.')).toBeVisible();
  await recent.click();
  await button(page, 'Show all').click();
  await expect(button(page, 'Templates')).toHaveAttribute('aria-current', 'page');
  await search.fill('Guitar');
  await expect(button(page, 'Guitar & TAB')).toBeVisible();
  await expect(button(page, 'Piano')).toHaveCount(0);
  await recent.click();
  await button(page, 'Grid view').click();
  await expect(page.locator('.start-mat').first()).toBeVisible();
  await button(page, 'Open · Nocturne.musicxml').click();
  await expect(page.getByTestId('app-header')).toContainText('Nocturne');
  await expect(page.getByTestId('welcome-screen')).toHaveCount(0);
});

for (const [label, expected] of [
  ['Piano', /<part-name>Piano<\/part-name>/],
  ['Guitar & TAB', /<sign>TAB<\/sign>/],
  ['String quartet', /Violin 1[\s\S]+Violin 2[\s\S]+Viola[\s\S]+Cello/],
  ['Lead sheet', /<part-name>Soprano<\/part-name>/],
] as const) {
  test(`one click creates the ${label} score`, async ({ page }) => {
    await start(page, 0);
    await expect(page.getByText('No files yet')).toBeVisible();
    await button(page, label).click();
    await expect(page.getByTestId('export-menu')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => page.evaluate(() => (
      window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml: string } }
    ).__NEX_NOTE_E2E_STATE__?.xml ?? '')).toMatch(expected);
  });
}

async function drop(page: Page, names: string[]) {
  const dataTransfer = await page.evaluateHandle(({ names, xml }) => {
    const data = new DataTransfer();
    for (const name of names) data.items.add(new File([xml], name, { type: name.endsWith('.png') ? 'image/png' : 'application/xml' }));
    return data;
  }, { names, xml: startScores(1)[0].xml });
  const target = page.getByRole('main');
  await target.dispatchEvent('dragover', { dataTransfer });
  await expect(page.getByText('Drop score files here').last()).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer });
  await dataTransfer.dispose();
}

test('WF31: a score made on the German start screen has parts with German names', async ({ page }) => {
  await page.goto('/nex-note-app/?locale=de');
  await page.getByRole('button', { name: /^Klavier/ }).first().click();
  await expect(page.locator('[data-testid="score-canvas"]')).toContainText('Klavier', { timeout: 15_000 });
});

test('dropping MusicXML opens the score from anywhere on the start screen', async ({ page }) => {
  await start(page, 0);
  await drop(page, ['Dropped.musicxml']);
  await expect(page.getByTestId('app-header')).toContainText('Dropped', { timeout: 15_000 });
});

test('multiple dropped pages reach one import with progress and both files', async ({ page }) => {
  await start(page, 1);
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/convert-pdf', async (route) => {
    await waiting;
    await route.fulfill({ json: { success: true, filename: 'Batch.musicxml', xml: startScores(1)[0].xml } });
  });
  const request = page.waitForRequest('**/api/convert-pdf');
  await drop(page, ['page-2.png', 'page-1.png']);
  try {
    expect((await request).postData()).toMatch(/page-1.png[\s\S]*page-2.png/);
    await expect(page.getByTestId('embed-status')).toContainText('Reading 2 image pages');
  } finally {
    release();
  }
  await expect(page.getByTestId('app-header')).toContainText('Batch', { timeout: 15_000 });
});

test('long title and missing preview stay within one card', async ({ page }) => {
  await page.addInitScript((score) => {
    localStorage.setItem('nex-note:score-library', JSON.stringify([{ ...score, name: 'Etude'.repeat(100), xml: '<invalid/>' }]));
  }, startScores(1)[0]);
  await page.goto('/nex-note-app');
  await expect(page.getByText('Preview unavailable')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(await page.getByRole('article').evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true);
});

for (const [width, height] of [[1586, 992], [1280, 800], [1194, 834], [834, 1194]]) {
  test.describe(`start screen at ${width} × ${height}`, () => {
    const ipad = width < 1280;
    test.use({ viewport: { width, height }, hasTouch: ipad, isMobile: ipad });
    test('cards, touch targets and header fit', async ({ page }) => {
      if (ipad) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.classList.add('nex-note-native', 'nex-note-ios');
      }));
      await start(page, 3, 'de');
      await expect(page.getByRole('heading', { name: 'Zuletzt geöffnet' })).toBeVisible();
      await expect(page.locator('.start-notation > svg')).toHaveCount(ipad ? 3 : 2, { timeout: 20_000 });
      expect(await page.locator('.start-templates img').evaluateAll((images) =>
        images.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
      const issues = await page.getByTestId('welcome-screen').evaluate((root) => {
        const bad = Array.from(root.querySelectorAll('button,a,input')).filter((el) => {
          const box = el.getBoundingClientRect();
          return box.height > 0 && (box.width < 44 || box.height < 44 || box.left < 0 || box.right > innerWidth);
        });
        return bad.map((el) => el.outerHTML.slice(0, 120));
      });
      expect(issues).toEqual([]);
      if (ipad) await button(page, 'Alle Partituren').tap();
      else {
        await page.evaluate(() => document.documentElement.classList.add('nex-note-electron'));
        expect((await page.locator('.start-brand').boundingBox())!.x).toBeGreaterThanOrEqual(90);
        await button(page, 'Alle Partituren').click();
      }
      await expect(button(page, 'Alle Partituren')).toHaveAttribute('aria-current', 'page');
    });
  });
}

test('browser preview keeps Ollama out of status and settings', async ({ page }) => {
  await page.route('**/api/ollama-models', (route) => route.fulfill({ json: { aiEnabled: false, models: [] } }));
  await start(page, 0);
  await button(page, 'Settings').press('Space');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: 'AI assistant' }).click();
  await expect(settings).toContainText('In the Browser Preview');
  await expect(settings).not.toContainText('Ollama');
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(button(page, 'Settings')).toBeFocused();
  await button(page, 'Keyboard shortcuts').click();
  await expect(page.getByPlaceholder('Search keyboard shortcuts')).toBeFocused();
});

async function expectKeys(page: Page, preset: string) {
  await page.getByTestId('header-overflow-trigger').click();
  await expect(page.locator('#nex-note-keyboard-preset')).toHaveValue(preset);
  await page.keyboard.press('Escape');
}

test('SW5: a first start asks for the keys of the former program, once', async ({ page }) => {
  await start(page, 0);
  const question = page.getByTestId('start-keys-question');
  await expect(question.getByRole('heading', { name: 'Which program do you come from?' })).toBeVisible();
  await question.getByRole('button', { name: 'Sibelius', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expectKeys(page, 'sibelius');
  await page.reload();
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  await expectKeys(page, 'sibelius');
  await expect(question).toHaveCount(0);
});

test('SW1: who comes from MuseScore gets the keys of MuseScore 4', async ({ page }) => {
  await start(page, 0);
  await page.getByTestId('start-keys-question').getByRole('button', { name: 'MuseScore', exact: true }).click();
  await expectKeys(page, 'musescore');
});

test('SW5: the question can be skipped, and somebody with scores is not asked', async ({ page }) => {
  await start(page, 0, 'de');
  const question = page.getByTestId('start-keys-question');
  await question.getByRole('button', { name: 'Keines davon' }).click();
  await expect(question).toHaveCount(0);
  await expectKeys(page, 'nexnote');
});

test('SW6: actions are found under the names of other programs', async ({ page }) => {
  await start(page, 0, 'de');
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog');
  const search = dialog.locator('input').first();
  for (const [words, title] of [
    ['setup wizard', /Neue Partitur/], ['key signature tool', /Tonart/], ['armure', /Tonart/], ['clé', /Schlüssel/], ['cle', /Schlüssel/],
    ['smart shape', /Crescendo|Bindebogen|Legato/i], ['transposing score', /Klingende Notation/],
  ] as const) {
    await search.fill(words);
    await expect(dialog.getByRole('button', { name: title }).first(), words).toBeVisible();
  }
});
