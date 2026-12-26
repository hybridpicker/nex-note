#!/usr/bin/env node
// One picture per score with three panels (this app, the bare engraver, MuseScore), for the screen and
// for the PDF, and the page checks as JSON. Zero findings mean a clean page.
//
//   npm run build && node scripts/page-triptych.mjs [name…] [--file x.musicxml] [--url http://localhost:3101]
//                                                    [--from-musescore] [--no-pictures] [--out dir]
//
// Without --url it serves the production build itself. Default output: test-results/page-triptych/.
// --from-musescore opens the files MuseScore exported instead of ours.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { buildCorpusScore, corpusNames, runMuseScore } from './build-page-corpus.mjs';
import { checkPrint, comparePage } from './page-report/checks.mjs';
import { readDrawn } from './page-report/drawn.mjs';
import { readExpected } from './page-report/expected.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => { const index = args.indexOf(name); return index < 0 ? null : args.splice(index, 2)[1]; };
const flag = (name) => { const index = args.indexOf(name); if (index >= 0) args.splice(index, 1); return index >= 0; };
const out = path.resolve(option('--out') ?? path.join(root, 'test-results/page-triptych'));
const givenUrl = option('--url');
const single = option('--file');
const fromMuseScore = flag('--from-musescore');
const pictures = !flag('--no-pictures');
const corpus = path.join(root, 'test/fixtures/page-corpus');
const PARALLEL = 5;
const A4 = { width: 210, height: 297 };

const jobs = single
  ? [{ name: path.basename(single).replace(/\.[^.]+$/, ''), xml: readFileSync(single, 'utf8') }]
  : (args.length ? args : corpusNames).map((name) => {
    const file = path.join(corpus, `${name}${fromMuseScore ? '.musescore' : ''}.musicxml`);
    return { name, xml: existsSync(file) ? readFileSync(file, 'utf8') : buildCorpusScore(name) };
  });
mkdirSync(out, { recursive: true });

async function answers(url) {
  try { return (await fetch(`${url}/nex-note-app`)).ok; } catch { return false; }
}

let server = null;
let url = givenUrl ?? 'http://localhost:3102';
if (!givenUrl) {
  server = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3102'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 80 && !(await answers(url)); i += 1) await new Promise((resolve) => { setTimeout(resolve, 250); });
}
if (!(await answers(url))) { server?.kill(); throw new Error(`Nothing answers at ${url}. Run \`npm run build\` first.`); }

const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: process.env.NEX_E2E_CHROME ?? (existsSync(macChrome) ? macChrome : undefined) });

async function drawInApp(job) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1.5 });
  try {
    await page.addInitScript(({ xml, filename }) => {
      localStorage.setItem('nex-note:e2e-boot', JSON.stringify({ xml, filename }));
    }, { xml: job.xml, filename: `${job.name}.musicxml` });
    await page.goto(`${url}/nex-note-app/?locale=en`);
    await page.locator('[data-testid="score-canvas"] .vf-stavenote').first().waitFor({ timeout: 120_000 });
    await page.getByLabel('Score view mode', { exact: true }).selectOption('page');
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-testid="score-canvas"]');
      const ready = Boolean(canvas?.querySelector('.vf-stavenote')) && !document.querySelector('[aria-busy="true"]') && !/Rendering…/.test(document.body.innerText);
      const target = window;
      target.__quiet = ready ? (target.__quiet ?? performance.now()) : undefined;
      return ready && performance.now() - target.__quiet > 500;
    }, null, { timeout: 120_000, polling: 100 });
    const screen = await page.evaluate(readDrawn, 'screen');
    if (pictures) {
      // The whole drawing, not the part the window shows.
      await page.evaluate(() => {
        const sheet = document.createElement('div');
        sheet.id = 'page-picture';
        sheet.style.cssText = 'position:absolute;top:0;left:0;z-index:2147483647;background:#fff';
        window.__NEX_NOTE_OSMD__.screen.container.querySelectorAll('svg').forEach((svg) => sheet.append(svg.cloneNode(true)));
        document.body.append(sheet);
      });
      await page.locator('#page-picture').screenshot({ path: path.join(out, `${job.name}.app.png`) });
      await page.evaluate(() => document.getElementById('page-picture').remove());
    }

    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: /print view/i }).click();
    await page.locator('.nex-print-preview .vf-stavenote').first().waitFor({ timeout: 120_000 });
    await page.waitForFunction(() => !/Rendering score\.\.\./.test(document.body.innerText));
    // The page as the printer gets it: A4 at 96 dots to the inch.
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await page.waitForTimeout(400);
    const print = await page.evaluate(readDrawn, 'print');
    await page.pdf({ path: path.join(out, `${job.name}.pdf`), preferCSSPageSize: true, printBackground: true });
    return { screen, print };
  } finally {
    await page.close();
  }
}

async function drawBare(job) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  try {
    await page.setContent('<body style="margin:0;background:#fff"><div id="score"></div></body>');
    await page.addScriptTag({ path: path.join(root, 'node_modules/opensheetmusicdisplay/build/opensheetmusicdisplay.min.js') });
    await page.evaluate(async (xml) => {
      const osmd = new window.opensheetmusicdisplay.OpenSheetMusicDisplay('score', { autoResize: false, pageFormat: 'A4_P', drawingParameters: 'default' });
      await osmd.load(xml);
      osmd.render();
    }, job.xml);
    await page.locator('#score').screenshot({ path: path.join(out, `${job.name}.engraver.png`) });
  } catch (error) {
    await page.setContent(`<body style="font:20px sans-serif;padding:40px">The bare engraver failed: ${String(error.message).slice(0, 200).replaceAll('<', '&lt;')}</body>`);
    await page.screenshot({ path: path.join(out, `${job.name}.engraver.png`) });
  } finally {
    await page.close();
  }
}

const picturesOf = (prefix) => readdirSync(out).filter((name) => name.startsWith(`${prefix}-`) && /-\d+\.png$/.test(name)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

async function compose(name, suffix, panels) {
  const page = await browser.newPage({ viewport: { width: 2100, height: 1000 } });
  try {
    const cells = panels.map(([title, files]) => `<section><h2>${title}</h2>${files.map((file) => `<img src="data:image/png;base64,${readFileSync(path.join(out, file)).toString('base64')}">`).join('')}</section>`).join('');
    await page.setContent(`<style>body{margin:0;display:flex;gap:12px;background:#d8dce6;font:14px sans-serif}section{flex:1;min-width:0}h2{margin:8px;font-size:18px}img{display:block;width:100%;margin-bottom:8px;background:#fff}</style>${cells}`);
    await page.screenshot({ path: path.join(out, `${name}.${suffix}.png`), fullPage: true });
  } finally {
    await page.close();
  }
}

const started = Date.now();
const report = {};
try {
  const sources = Object.fromEntries(jobs.map((job) => [job.name, path.join(out, `${job.name}.source.musicxml`)]));
  jobs.forEach((job) => writeFileSync(sources[job.name], job.xml));
  // Without pictures the exports in the corpus will do; `build-page-corpus.mjs` writes them with the scores.
  const inCorpus = (job) => path.join(corpus, `${job.name}.musescore.musicxml`);
  const hasExport = (job) => !pictures && !single && !fromMuseScore && existsSync(inCorpus(job));
  jobs.filter(hasExport).forEach((job) => copyFileSync(inCorpus(job), path.join(out, `${job.name}.export.musicxml`)));
  const forMuseScore = jobs.filter((job) => !hasExport(job));
  if (forMuseScore.length) runMuseScore(forMuseScore.flatMap((job) => [
    { in: sources[job.name], out: path.join(out, `${job.name}.export.musicxml`) },
    ...(pictures ? [{ in: sources[job.name], out: path.join(out, `${job.name}.musescore.png`) }] : []),
  ]));
  const queue = [...jobs];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const expected = readExpected(job.xml);
        const { beams } = readExpected(readFileSync(path.join(out, `${job.name}.export.musicxml`), 'utf8'));
        const { screen, print } = await drawInApp(job);
        writeFileSync(path.join(out, `${job.name}.drawn.json`), JSON.stringify({ screen, print }));
        const onScreen = comparePage(expected, screen, { beams });
        const inPrint = comparePage(expected, print, { beams });
        const mm = 25.4 / 96;
        const pages = spawnSync('pdftotext', ['-layout', path.join(out, `${job.name}.pdf`), '-'], { encoding: 'utf8' }).stdout.split('\f').slice(0, -1).map((text) => text.split(/\s+/).filter(Boolean));
        const pdf = checkPrint(onScreen, inPrint, {
          ...A4,
          pages,
          // The engraver writes some texts twice on one spot; the PDF gives them once.
          texts: [...new Map(print.texts.map((text) => [`${text.value} ${text.page} ${Math.round(text.x)} ${Math.round(text.y)}`, text.value])).values()],
          systems: print.systems.map((system) => ({ system, svg: print.svg[system.page] })).map(({ system, svg }) => ({
            top: (svg.top + system.y * svg.scale) * mm, bottom: (svg.top + (system.y + system.h) * svg.scale) * mm,
            left: (svg.left + system.x * svg.scale) * mm, right: (svg.left + (system.x + system.w) * svg.scale) * mm,
          })),
        });
        report[job.name] = { ...onScreen, print: pdf };
        if (pictures) {
          spawnSync('pdftoppm', ['-r', '110', '-png', path.join(out, `${job.name}.pdf`), path.join(out, `${job.name}.pdf`)]);
          await drawBare(job);
          const theirs = picturesOf(`${job.name}.musescore`);
          await compose(job.name, 'screen', [['Nex Note, page view', [`${job.name}.app.png`]], ['Engraver, untouched file', [`${job.name}.engraver.png`]], ['MuseScore', theirs]]);
          await compose(job.name, 'print', [['Nex Note, PDF', picturesOf(`${job.name}.pdf`)], ['Engraver, untouched file', [`${job.name}.engraver.png`]], ['MuseScore', theirs]]);
        }
      } catch (error) {
        report[job.name] = { error: String(error?.message ?? error).split('\n')[0] };
      }
    }
  }));
} finally {
  await browser.close();
  server?.kill();
}

const ordered = Object.fromEntries(jobs.map((job) => [job.name, report[job.name]]));
writeFileSync(path.join(out, 'report.json'), `${JSON.stringify(ordered, null, 2)}\n`);
const kinds = ['missing', 'barlines', 'beams', 'lines', 'stems', 'overlaps', 'spelling', 'placement', 'print'];
const totals = Object.fromEntries(kinds.map((kind) => [kind, 0]));
console.log(['score'.padEnd(26), ...kinds.map((kind) => kind.padStart(9))].join(''));
for (const [name, entry] of Object.entries(ordered)) {
  if (entry.error) { console.log(`${name.padEnd(26)} ERROR ${entry.error}`); continue; }
  kinds.forEach((kind) => { totals[kind] += entry[kind].length; });
  console.log([name.padEnd(26), ...kinds.map((kind) => String(entry[kind].length).padStart(9))].join(''));
}
console.log(['total'.padEnd(26), ...kinds.map((kind) => String(totals[kind]).padStart(9))].join(''));
console.log(`${Math.round((Date.now() - started) / 1000)} s; ${path.join(path.relative(process.cwd(), out) || '.', 'report.json')}`);
process.exitCode = Object.values(ordered).some((entry) => entry.error || kinds.some((kind) => entry[kind].length)) ? 1 : 0;
