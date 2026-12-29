#!/usr/bin/env node
// Captures the screenshots of the public website (public/screenshots/tour/<locale>/<name>.webp)
// in English and German from synthetic scores of this repository. No real or third-party music.
//
// Usage: start a dev server, then run
//   node scripts/capture-site-screenshots.mjs [baseUrl] [name | locale/name ...]
// The default base URL is http://127.0.0.1:3000. Without names, every picture is taken.

import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const BASE_URL = (process.argv[2] ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const OUT_DIR = path.join(process.cwd(), 'public', 'screenshots', 'tour');
/** Every picture has this window, so the page needs one size only (lib/site/landing-copy.ts, TOUR_SIZE). */
const VIEWPORT = { width: 1200, height: 750 };
const PARALLEL = 4;

const CORPUS = 'test/fixtures/page-corpus';
const LABELS = {
  en: { edit: 'Describe your edit…', send: 'Send', notNow: 'Not now', keyboard: 'Keyboard', templates: 'Templates', chooseTemplate: 'Choose template', chooseInstruments: 'Choose instruments', instrumentField: 'Type an instrument name', quartet: ['violin', 'violin', 'viola', 'cello'] },
  de: { edit: 'Änderung beschreiben …', send: 'Senden', notNow: 'Nicht jetzt', keyboard: 'Klaviatur', templates: 'Vorlagen', chooseTemplate: 'Vorlage wählen', chooseInstruments: 'Instrumente wählen', instrumentField: 'Instrumentennamen eingeben', quartet: ['violine', 'violine', 'viola', 'cello'] },
};

// The provider's answer is a fixed one, so the picture needs no key and stays reproducible.
// The preview itself is drawn by the app.
const ASSISTANT = {
  en: {
    request: '/arrange add chord symbols for the whole piece',
    explanation: 'Prepared chord symbols for the whole etude. Review the preview before applying.',
    label: 'Arrangement assistant',
    plan: ['Read the harmony of each measure', 'Add one chord symbol per measure', 'Validate the result'],
    risk: 'Arrangement suggestions stay previewable before apply',
  },
  de: {
    request: '/arrange Akkordsymbole für das ganze Stück',
    explanation: 'Akkordsymbole für die ganze Etüde sind vorbereitet. Sieh dir die Vorschau an, bevor du sie übernimmst.',
    label: 'Arrangement-Assistent',
    plan: ['Harmonie jedes Taktes lesen', 'Ein Akkordsymbol pro Takt setzen', 'Ergebnis prüfen'],
    risk: 'Vorschläge bleiben eine Vorschau, bis du sie übernimmst',
  },
};

async function newPage(browser, locale) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, locale: locale === 'de' ? 'de-AT' : 'en-US' });
  const page = await context.newPage();
  await page.route('**/api/ollama-models', (route) => route.fulfill({ json: { models: [{ id: 'local-model', label: 'Local model' }] } }));
  return page;
}

/** Waits until the page of notes stands: drawn, not busy and without a notice, twice in a row. */
async function drawn(page) {
  let calm = 0;
  for (const end = Date.now() + 25_000; calm < 2;) {
    if (Date.now() > end) throw new Error('the score was not drawn in time');
    await page.waitForTimeout(350);
    const ready = await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="score-canvas"]');
      return Boolean(canvas?.querySelector('.vf-notehead')) && canvas.getAttribute('aria-busy') !== 'true'
        && !/Rendering score|Wird gezeichnet|Drawing/.test(document.body.innerText);
    });
    calm = ready ? calm + 1 : 0;
  }
}

async function boot(page, locale, file, change = (xml) => xml) {
  const xml = change((await fs.readFile(file, 'utf8')).replace(/Synthetic study|nex-note demo/g, 'Nex Note Demo'));
  const title = xml.match(/<(?:work-title|movement-title)>([^<]*)/)?.[1] ?? 'Demo';
  await page.addInitScript(({ xml, filename }) => {
    if (window.top === window) localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename }));
  }, { xml, filename: `${title}.musicxml` });
  await page.goto(`${BASE_URL}/?locale=${locale}`, { timeout: 45_000 });
  await drawn(page);
}

/** Clicks until the click has had its effect: the first one can come before the page listens. */
async function clickUntil(page, button, result) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await button.click();
    if (await result.waitFor({ timeout: 1500 }).then(() => true, () => false)) return;
  }
  throw new Error('a click had no effect');
}
const modeButton = (page, index) => page.getByTestId('workspace-modes').getByRole('button').nth(index);
const zoom = async (page, percent) => {
  const input = page.locator('.nex-bottom-bar input').last();
  await input.fill(String(percent));
  await input.press('Enter');
  await drawn(page);
};
const clickNote = async (page, index) => {
  const box = await page.locator('[data-testid="score-canvas"] .vf-notehead').nth(index).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
};

const SHOTS = {
  async editor(page, locale) {
    await boot(page, locale, `${CORPUS}/j2.musicxml`);
  },
  async write(page, locale, t) {
    await boot(page, locale, 'e2e/fixtures/readme-piano-etude.musicxml');
    await clickUntil(page, page.getByTestId('left-notation-sidebar-collapsed-rail').getByRole('button').first(), page.getByTestId('left-notation-sidebar'));
    await drawn(page);
    await page.locator('.nex-bottom-bar').getByRole('button', { name: t.keyboard, exact: true }).click();
    await clickNote(page, 3);
    await drawn(page);
  },
  async guitar(page, locale) {
    await boot(page, locale, `${CORPUS}/j5.musicxml`);
    await zoom(page, 125);
  },
  async leadsheet(page, locale) {
    await boot(page, locale, `${CORPUS}/j1.musicxml`);
  },
  async choir(page, locale) {
    await boot(page, locale, `${CORPUS}/j3-four-staves.musicxml`);
  },
  async score(page, locale) {
    await boot(page, locale, `${CORPUS}/j4.musicxml`);
  },
  async part(page, locale) {
    await boot(page, locale, `${CORPUS}/j4.musicxml`);
    await page.locator('.nex-bottom-bar select').first().selectOption('P2');
    await drawn(page);
  },
  async layout(page, locale) {
    await boot(page, locale, `${CORPUS}/j2.musicxml`, (xml) => xml.replace(/<measure number="13"[^>]*>/g, '$&<print new-page="yes"/>'));
    await clickUntil(page, modeButton(page, 1), page.getByTestId('page-layout-panel'));
    await drawn(page);
    await page.locator('input[type="checkbox"]').first().check();
    await drawn(page);
  },
  async playback(page, locale) {
    await boot(page, locale, `${CORPUS}/j4.musicxml`);
    await clickUntil(page, modeButton(page, 2), page.getByTestId('playback-panel'));
    await drawn(page);
    await page.keyboard.press('Space');
    await page.getByTestId('score-playhead').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3500);
  },
  async assistant(page, locale, t) {
    const text = ASSISTANT[locale];
    await page.route('**/api/chat', (route) => route.fulfill({ json: {
      requiresConfirmation: true, explanation: text.explanation, workflowLabel: text.label,
      commands: [{ type: 'addChords', chords: '1:G 2:G 3:C 4:G 5:G 6:C 7:D 8:G' }],
      affectedMeasures: [1, 2, 3, 4, 5, 6, 7, 8], ambiguities: [], plan: text.plan, riskReasons: [text.risk],
      validatorFindings: [], provider: 'ollama', model: 'local-model', latencyMs: 640,
    } }));
    await boot(page, locale, 'e2e/fixtures/readme-piano-etude.musicxml');
    const rail = page.getByTestId('workspace-collapsed-rail');
    if (await rail.isVisible()) await rail.getByRole('button').click();
    await page.getByTestId('workspace-panel').getByRole('button').nth(1).click();
    const field = page.getByPlaceholder(t.edit);
    await field.waitFor();
    const notNow = page.getByRole('button', { name: t.notNow, exact: true });
    if (await notNow.isVisible()) await notNow.click();
    await field.fill(text.request);
    await page.getByRole('button', { name: t.send, exact: true }).click();
    await page.getByTestId('chat-preview').waitFor({ timeout: 20_000 });
    await drawn(page);
  },
  async instruments(page, locale, t) {
    await page.goto(`${BASE_URL}/?locale=${locale}`, { timeout: 45_000 });
    await page.getByTestId('welcome-screen').waitFor({ timeout: 60_000 });
    const choose = page.getByRole('button', { name: t.chooseTemplate });
    await clickUntil(page, page.getByRole('button', { name: t.templates, exact: true }), choose);
    await choose.click();
    await page.getByRole('button', { name: t.chooseInstruments }).click();
    for (const name of t.quartet) {
      await page.getByPlaceholder(t.instrumentField).fill(name);
      await page.getByPlaceholder(t.instrumentField).press('Enter');
    }
    await page.waitForTimeout(800);
  },
  /** The question of the first start, for people who come from another program. */
  async switch(page, locale) {
    await page.goto(`${BASE_URL}/?locale=${locale}`, { timeout: 45_000 });
    await page.getByTestId('start-keys-question').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1000);
  },
  async start(page, locale) {
    const files = ['j2', 'j1', 'j4', 'j5'];
    const scores = await Promise.all(files.map(async (id, index) => {
      const xml = (await fs.readFile(`${CORPUS}/${id}.musicxml`, 'utf8')).replace(/Synthetic study/g, 'Nex Note Demo');
      const time = Date.now() - index * 3_600_000;
      return { id, name: `${xml.match(/<work-title>([^<]*)/)[1]}.musicxml`, xml, format: 'musicxml', sizeBytes: xml.length, measures: 12, parts: 1, favorite: index === 1, createdAt: time, updatedAt: time, lastOpenedAt: time };
    }));
    await page.addInitScript((library) => {
      if (window.top === window) localStorage.setItem('nex-note:score-library', JSON.stringify(library));
    }, scores);
    await page.goto(`${BASE_URL}/?locale=${locale}`, { timeout: 45_000 });
    await page.getByTestId('welcome-screen').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(5000);
  },
};

/** The picture LinkedIn and others show beside a link to the website (lib/site/site-metadata.ts). */
const SHARE = {
  en: { title: 'Free music notation for macOS and Linux', text: 'With the keys you know from MuseScore, Sibelius or Finale.' },
  de: { title: 'Kostenloser Notensatz für macOS und Linux', text: 'Mit den Tasten aus MuseScore, Sibelius oder Finale.' },
};
async function sharePicture(browser, locale) {
  const dataUrl = async (file, type) => `data:image/${type};base64,${(await fs.readFile(file)).toString('base64')}`;
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<style>
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; color: #0b0f14; font-family: 'Avenir Next', Avenir, sans-serif; background: radial-gradient(ellipse at top right, #d9d6ff, #f7f8fa 65%); }
    header { position: absolute; left: 60px; top: 48px; display: flex; align-items: center; gap: 16px; font-size: 32px; font-weight: 600; }
    header img { width: 60px; } h1 { position: absolute; left: 60px; top: 122px; margin: 0; font-size: 50px; line-height: 1.1; letter-spacing: -1px; }
    p { position: absolute; left: 60px; top: 192px; margin: 0; font-size: 27px; color: #4b5563; }
    .app { position: absolute; left: 60px; top: 262px; width: 1080px; border-radius: 16px; border: 1px solid #e2e6ee; box-shadow: 0 30px 90px -30px rgba(79, 70, 255, .6); }
  </style><header><img src="${await dataUrl('public/brand/nex-note-app-icon-192.png', 'png')}">Nex Note</header>
  <h1>${SHARE[locale].title}</h1><p>${SHARE[locale].text}</p><img class="app" src="${await dataUrl(path.join(OUT_DIR, locale, 'editor.webp'), 'webp')}">`);
  await page.waitForTimeout(300);
  const file = path.join(process.cwd(), 'public', 'brand', `share-${locale}.jpg`);
  await fs.writeFile(file, await sharp(await page.screenshot()).jpeg({ quality: 90 }).toBuffer());
  await page.close();
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}

const only = process.argv.slice(3);
const jobs = ['en', 'de'].flatMap((locale) => Object.keys(SHOTS).filter((name) => !only.length || only.includes(name) || only.includes(`${locale}/${name}`)).map((name) => ({ locale, name })));
for (const locale of ['en', 'de']) await fs.mkdir(path.join(OUT_DIR, locale), { recursive: true });
const failed = [];
const pictures = [];
// Unset means Playwright's own Chromium, never the installed Google Chrome (see playwright.config.ts).
const browser = await chromium.launch({ executablePath: process.env.NEX_E2E_CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const page = await newPage(browser, job.locale);
      const file = path.join(OUT_DIR, job.locale, `${job.name}.webp`);
      try {
        page.setDefaultTimeout(10_000);
        await SHOTS[job.name](page, job.locale, LABELS[job.locale]);
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.activeElement?.blur());
        await page.waitForTimeout(200);
        pictures.push({ file, data: await sharp(await page.screenshot()).webp({ quality: 86 }).toBuffer() });
      } catch (error) {
        if (process.env.DEBUG_DIR) await page.screenshot({ path: path.join(process.env.DEBUG_DIR, `fail-${job.locale}-${job.name}.png`) }).catch(() => {});
        failed.push(`${job.locale}/${job.name}: ${error.message.split('\n')[0]}`);
      } finally {
        await page.context().close();
      }
    }
  }));
  // Only now: the dev server reloads every open page when a file in public/ changes.
  for (const { file, data } of pictures) {
    await fs.writeFile(file, data);
    console.log(`wrote ${path.relative(process.cwd(), file)}`);
  }
  if (!only.length || only.includes('share')) for (const locale of ['en', 'de']) await sharePicture(browser, locale);
} finally {
  await browser.close();
}
if (failed.length) {
  console.error(failed.join('\n'));
  process.exitCode = 1;
}
