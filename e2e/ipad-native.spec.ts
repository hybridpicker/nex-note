import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';

const fixtureXml = fs.readFileSync(
  path.join(process.cwd(), 'e2e', 'fixtures', 'simple.musicxml'),
  'utf8',
);

test.use({
  viewport: { width: 834, height: 1194 },
  isMobile: true,
  hasTouch: true,
});

test('native iPad portrait keeps the score usable and opens side panels as overlays @smoke', async ({ page }) => {
  const browserErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
  });
  page.on('pageerror', (error) => browserErrors.push(error.message));

  await page.addInitScript(({ xml }) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({
      xml,
      filename: 'ipad-layout-test.musicxml',
    }));
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('nex-note-native', 'nex-note-ios');
    });
  }, { xml: fixtureXml });

  await page.goto('/nex-note-app/');
  await expect(page.getByTestId('export-menu')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('left-notation-sidebar-collapsed-rail')).toBeVisible();
  await expect(page.getByTestId('workspace-collapsed-rail')).toBeVisible();

  const initialLayout = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-testid="app-header"]');
    const scoreColumn = document.querySelector<HTMLElement>('.nex-score-column');
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      headerClientWidth: header?.clientWidth ?? 0,
      headerScrollWidth: header?.scrollWidth ?? 0,
      scoreWidth: scoreColumn?.getBoundingClientRect().width ?? 0,
    };
  });

  expect(initialLayout.documentWidth).toBe(initialLayout.viewportWidth);
  expect(initialLayout.headerScrollWidth).toBe(initialLayout.headerClientWidth);
  expect(initialLayout.scoreWidth).toBeGreaterThan(750);

  await page.getByTestId('left-notation-sidebar-collapsed-rail').getByRole('button').first().tap();
  await expect(page.locator('.nex-left-tools-panel')).toBeVisible();
  const leftOpenScoreWidth = await page.locator('.nex-score-column').evaluate(
    (element) => element.getBoundingClientRect().width,
  );
  expect(leftOpenScoreWidth).toBeGreaterThan(750);

  await page.locator('.nex-left-tools-header').getByRole('button').tap();
  await page.getByTestId('workspace-collapsed-rail').getByRole('button').tap();
  await expect(page.getByTestId('workspace-panel')).toBeVisible();
  const rightPanelBox = await page.getByTestId('workspace-panel').boundingBox();
  expect(rightPanelBox).not.toBeNull();
  expect(rightPanelBox!.x + rightPanelBox!.width).toBeLessThanOrEqual(834);
  expect(await page.locator('.nex-score-column').evaluate(
    (element) => element.getBoundingClientRect().width,
  )).toBeGreaterThan(800);

  expect(browserErrors).toEqual([]);
});

test('native iPad exposes a contextual touch action for deleting the selected note @smoke', async ({ page }) => {
  await page.addInitScript(({ xml }) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({
      xml,
      filename: 'ipad-delete-test.musicxml',
    }));
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('nex-note-native', 'nex-note-ios');
    });
  }, { xml: fixtureXml });

  await page.goto('/nex-note-app/');
  await expect(page.getByTestId('export-menu')).toBeVisible({ timeout: 20_000 });

  await expect.poll(() => page.evaluate(() => (
    Boolean((window as typeof window & {
      __NEX_NOTE_E2E_SELECT_NOTE__?: (locator: {
        measureNumber: number;
        staffIndex: number;
        voiceId: number;
        timestampNum: number;
        timestampDen: number;
      }) => boolean;
    }).__NEX_NOTE_E2E_SELECT_NOTE__?.({
      measureNumber: 1,
      staffIndex: 1,
      voiceId: 1,
      timestampNum: 0,
      timestampDen: 1,
    }))
  ))).toBe(true);

  const actions = page.getByTestId('ipad-selection-actions');
  await expect(actions).toBeVisible();
  await expect(actions).toContainText('Selected: C4');

  await page.getByTestId('ipad-delete-note').tap();

  await expect.poll(() => page.evaluate(() => (
    (window as typeof window & {
      __NEX_NOTE_E2E_STATE__?: { xml: string };
    }).__NEX_NOTE_E2E_STATE__?.xml.includes('<rest') ?? false
  ))).toBe(true);
  await expect.poll(() => page.evaluate(() => (
    (window as typeof window & {
      __NEX_NOTE_E2E_STATE__?: { xml: string };
    }).__NEX_NOTE_E2E_STATE__?.xml.includes('<pitch><step>C</step><octave>4</octave></pitch>') ?? true
  ))).toBe(false);
});

test('native iPad plays and enters without a server that renders MIDI @smoke', async ({ page }) => {
  // What the bundled app gets from its scheme handler for a path without a file extension.
  let answered = 0;
  await page.route('**/api/midi', async (route) => {
    answered += 1;
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<!DOCTYPE html><html><body>Nex Note</body></html>' });
  });
  await page.addInitScript(({ xml }) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename: 'ipad-offline-playback.musicxml' }));
    const probe = { starts: 0 };
    Object.assign(window, {
      __offlineAudioProbe: probe,
      __NEX_NOTE_E2E_INSTRUMENT_LOADER__: async () => ({ start() { probe.starts += 1; }, stop() {} }),
    });
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('nex-note-native', 'nex-note-ios');
    });
  }, { xml: fixtureXml });
  await page.goto('/nex-note-app/');
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 20_000 });
  const state = () => page.evaluate(() => {
    const e2e = (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { playbackState?: string; playbackError?: string | null } }).__NEX_NOTE_E2E_STATE__;
    return { playback: e2e?.playbackState, error: e2e?.playbackError ?? null };
  });

  // A tap on a note loads the MIDI for the position to play from.
  await page.locator('[data-testid="score-canvas"] .vf-notehead').first().tap();
  await expect.poll(() => answered).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __offlineAudioProbe: { starts: number } }).__offlineAudioProbe.starts)).toBeGreaterThan(0);
  const heardOnTap = await page.evaluate(() => (window as unknown as { __offlineAudioProbe: { starts: number } }).__offlineAudioProbe.starts);

  await page.locator('button[title^="Play ("]:visible').first().tap();
  await expect.poll(async () => (await state()).playback).toBe('playing');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __offlineAudioProbe: { starts: number } }).__offlineAudioProbe.starts)).toBeGreaterThan(heardOnTap);
  expect((await state()).error).toBeNull();
});

test('native iPad exports, opens and answers without a server @smoke', async ({ page }) => {
  // The bundled app answers every route with its own page (see "plays and enters without a server").
  await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!DOCTYPE html><html><body>Nex Note</body></html>' }));
  await page.addInitScript(({ xml }) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename: 'ipad-offline.musicxml' }));
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('nex-note-native', 'nex-note-ios');
    });
  }, { xml: fixtureXml });
  await page.goto('/nex-note-app/');
  await expect(page.locator('[data-testid="score-canvas"] .vf-notehead').first()).toBeVisible({ timeout: 20_000 });
  const scoreXml = () => page.evaluate(() => (window as typeof window & { __NEX_NOTE_E2E_STATE__?: { xml: string } }).__NEX_NOTE_E2E_STATE__?.xml ?? '');

  // A browser downloads where the iPad opens its share sheet; the file is the same.
  const exported = async (label: string) => {
    const download = page.waitForEvent('download');
    await page.getByTestId('export-menu').tap();
    await page.getByRole('menuitem', { name: label }).tap();
    const file = await download;
    return { name: file.suggestedFilename(), bytes: fs.readFileSync((await file.path())!) };
  };
  const abc = await exported('ABC notation');
  expect(abc.name).toBe('ipad-offline.abc');
  expect(abc.bytes.toString('utf8')).toMatch(/^X:/m);
  const practice = await exported('Practice pack');
  expect(Object.keys(JSON.parse(practice.bytes.toString('utf8')))).not.toHaveLength(0);
  const mxl = await exported('MusicXML');
  expect(mxl.name).toBe('ipad-offline.mxl');
  expect(mxl.bytes.subarray(0, 2).toString()).toBe('PK');

  await page.getByTestId('workspace-collapsed-rail').getByRole('button').tap();
  await page.getByRole('button', { name: 'AI assistant' }).tap();
  const chat = page.locator('[data-chat-panel="true"]');
  await expect(chat).toBeVisible();
  // No server, no provider: a key would be of no use here.
  await expect(page.getByText('Connect AI')).toHaveCount(0);
  await expect(page.getByTestId('arranger-presets').getByRole('button')).toHaveCount(2);
  await chat.getByRole('button', { name: 'Tempo 90', exact: true }).tap();
  await chat.getByRole('textbox').press('Enter');
  await expect.poll(scoreXml).toMatch(/tempo="90"/);
  await chat.getByRole('textbox').fill('Make it sound like a lazy summer evening');
  await chat.getByRole('textbox').press('Enter');
  await expect(chat.getByText(/needs an AI provider/)).toBeVisible();

  // The exported file opens again, and a file that needs a converter says where it can be converted.
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: 'back-again.mxl', mimeType: 'application/vnd.recordare.musicxml', buffer: mxl.bytes });
  await expect(page.getByTitle('back-again.mxl').first()).toBeVisible();
  expect(await scoreXml()).not.toMatch(/tempo="90"/);
  await input.setInputFiles({ name: 'song.mscz', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
  await expect(page.getByText(/song\.mscz can only be converted on the computer/).first()).toBeVisible();
});
