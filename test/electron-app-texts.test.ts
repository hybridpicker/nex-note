import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { SUPPORTED_LOCALES } from '../lib/i18n.tsx';

const require = createRequire(import.meta.url);
const { TEXTS, createAppTexts, textFor } = require('../electron/app-texts.cjs');
const main = readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');

test('WF30: the desktop shell has every text in every language of the app', () => {
  assert.deepEqual(Object.keys(TEXTS).sort(), [...SUPPORTED_LOCALES].sort());
  const keys = Object.keys(TEXTS.en);
  const placeholders = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
  for (const locale of SUPPORTED_LOCALES) {
    assert.deepEqual(Object.keys(TEXTS[locale]).sort(), [...keys].sort(), locale);
    for (const key of keys) assert.deepEqual(placeholders(TEXTS[locale][key]), placeholders(TEXTS.en[key]), `${locale} ${key}`);
  }
  for (const [, key] of main.matchAll(/(?:\bsay|appTexts\.text)\('(\w+)'/g)) assert.ok(keys.includes(key!), key);
});

test('WF30: no entry of the menu bar has a text written into the code', () => {
  const menus = main.slice(main.indexOf('function buildApplicationMenuTemplate'), main.indexOf('function isElectronDevRuntime'));
  const fixed = [...menus.matchAll(/label: (['`][^\n]*)/g)].map((match) => match[1]).filter((label) => !label!.startsWith("'Gonville'"));
  assert.deepEqual(fixed, []);
});

test('WF30: the language of the window is there again at the next start', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nex-texts-'));
  try {
    const first = createAppTexts({ userDataPath: dir });
    assert.equal(first.text('edit'), 'Edit');
    first.setLanguage('en');
    first.setLanguage('de-AT');
    first.setLanguage('it');
    assert.equal(first.text('quitApp', { app: 'Nex Note' }), 'Nex Note beenden');
    // Written in the background; a busy machine may take its time.
    const next = () => createAppTexts({ userDataPath: dir }).text('edit');
    for (let tries = 0; tries < 200 && next() !== 'Bearbeiten'; tries += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(next(), 'Bearbeiten');
    assert.throws(() => textFor('de', 'nothing'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
