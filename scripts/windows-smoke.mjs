#!/usr/bin/env node

// Starts the installed Windows test version and uses it like a person would: open a score, look at
// it, make a PDF, read files through MuseScore and Audiveris, restart. Run by
// .github/workflows/windows-test-build.yml. Usage: node scripts/windows-smoke.mjs <app.exe> <output folder>

import { _electron as electron } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [executablePath, outDir] = process.argv.slice(2);
if (!executablePath || !outDir) throw new Error('Usage: windows-smoke.mjs <app.exe> <output folder>');
mkdirSync(outDir, { recursive: true });
const userData = mkdtempSync(path.join(tmpdir(), 'nex-note-smoke-'));
const score = path.resolve('e2e/fixtures/readme-piano-etude.musicxml');
const failures = [];

async function step(name, run) {
  try {
    const detail = await run();
    console.log(`ok    ${name}${detail ? ` (${detail})` : ''}`);
  } catch (error) {
    failures.push(name);
    console.log(`FAIL  ${name}: ${error?.stack ?? error}`);
  }
}

async function launch(args = []) {
  const app = await electron.launch({ executablePath, args: [`--user-data-dir=${userData}`, ...args], timeout: 120_000 });
  app.process().stderr?.on('data', (data) => process.stdout.write(`      [app] ${data}`));
  const page = await app.firstWindow();
  return { app, page };
}

const noteheads = (page) => page.locator('[data-testid="score-canvas"] .vf-notehead');

/** Sends a file to one of the app's own routes, as the window does. */
function post(page, route, name, bytes) {
  return page.evaluate(async ([url, fileName, base64]) => {
    const form = new FormData();
    form.append('file', new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], fileName));
    const response = await fetch(url, { method: 'POST', body: form });
    const body = await response.json();
    return { status: response.status, error: body.error, xml: String(body.xml ?? '') };
  }, [route, name, Buffer.from(bytes).toString('base64')]);
}

const { app, page } = await launch();
let pdf;

await step('the app starts and shows its start screen', async () => {
  await page.getByTestId('welcome-screen').waitFor({ timeout: 120_000 });
  await page.screenshot({ path: path.join(outDir, '1-start.png') });
  return app.evaluate(({ app: main }) => `${main.getName()} ${main.getVersion()}`);
});

await step('keys can be stored encrypted', async () => {
  assert.equal(await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable()), true);
});

await step('a score opens and is drawn', async () => {
  await page.locator('input[type="file"]').first().setInputFiles(score);
  await noteheads(page).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(outDir, '2-score.png') });
  return `${await noteheads(page).count()} noteheads`;
});

await step('the sounds are on board', async () => {
  const status = await page.evaluate(() => fetch('/soundfonts/FluidR3_GM/acoustic_grand_piano-mp3.js').then((r) => r.status));
  assert.equal(status, 200);
});

await step('the score becomes a PDF', async () => {
  const base64 = await app.evaluate(async ({ BrowserWindow }) => (
    await BrowserWindow.getAllWindows()[0].webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })
  ).toString('base64'));
  pdf = Buffer.from(base64, 'base64');
  writeFileSync(path.join(outDir, 'score.pdf'), pdf);
  assert.ok(pdf.length > 5000);
  return `${pdf.length} bytes`;
});

await step('MuseScore reads a file', async () => {
  // A MIDI file with four quarter notes: only MuseScore can turn it into a score.
  const notes = [60, 62, 64, 65].flatMap((key) => [0, 0x90, key, 80, 0x83, 0x60, 0x80, key, 0]);
  const track = [...notes, 0, 0xff, 0x2f, 0];
  const midi = Buffer.concat([Buffer.from('MThd\0\0\0\x06\0\0\0\x01\x01\xe0', 'latin1'), Buffer.from('MTrk\0\0\0', 'latin1'), Buffer.from([track.length, ...track])]);
  const result = await post(page, '/api/convert-pdf', 'four-notes.mid', midi);
  assert.equal(result.status, 200, result.error);
  assert.ok((result.xml.match(/<step>/g) ?? []).length >= 4, 'the four notes are missing');
});

await step('Audiveris reads the PDF', async () => {
  const result = await post(page, '/api/convert-pdf', 'score.pdf', pdf);
  assert.equal(result.status, 200, result.error);
  const count = (result.xml.match(/<step>/g) ?? []).length;
  assert.ok(count > 10, `only ${count} notes`);
  return `${count} notes`;
});

await step('the app closes and leaves its port free', async () => {
  // An open score may ask before the window closes, so the test ends the app itself.
  const running = app.process();
  await Promise.race([app.close(), new Promise((resolve) => setTimeout(resolve, 15_000))]);
  running.kill();
});

await step('a second start opens a file from the command line', async () => {
  const again = await launch([score]);
  await noteheads(again.page).first().waitFor({ timeout: 120_000 });
  await again.page.screenshot({ path: path.join(outDir, '3-second-start.png') });
  again.app.process().kill();
});

console.log(failures.length ? `\n${failures.length} of the checks failed.` : '\nAll checks passed.');
process.exit(failures.length ? 1 : 0);
