import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';

import LanguageSettings from '../components/LanguageSettings.tsx';
import { I18nProvider, SUPPORTED_LOCALES, TRANSLATION_KEYS, detectLocale, getManualHref, getMidiOutputGuideHref, LOCALE_STORAGE_KEY, translate, useI18n } from '../lib/i18n.tsx';
import WelcomeScreen from '../components/WelcomeScreen.tsx';
import NewScoreDialog from '../components/NewScoreDialog.tsx';
import { DEFAULT_AI_MODEL_SETTINGS } from '../lib/ai-model-settings.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
}

const storage = new MemoryStorage();

function collectText(root: ReturnType<typeof create>['root']) {
  return root.findAll((node) => Array.isArray(node.children) && node.children.some((child) => typeof child === 'string'))
    .map((node) => node.children.filter((child) => typeof child === 'string').join(''))
    .join('\n');
}

function nodeText(node: ReturnType<typeof create>['root']): string {
  return node.children.map((child) => (
    typeof child === 'string' ? child : nodeText(child as unknown as ReturnType<typeof create>['root'])
  )).join('');
}

function buttonWithText(root: ReturnType<typeof create>['root'], text: string) {
  return root.findAll((node) => (
    node.type === 'button'
    && typeof node.props.onClick === 'function'
    && nodeText(node as ReturnType<typeof create>['root']).includes(text)
  ))[0];
}

function welcomeScreenProps(
  overrides: Partial<React.ComponentProps<typeof WelcomeScreen>> = {},
): React.ComponentProps<typeof WelcomeScreen> {
  return {
    onCreateBlankScore() {},
    onChooseTemplate() {},
    onOpenFile() {},
    onFileSelected() {},
    onOpenLibraryScore() {},
    onSettings() {},
    fileMenuItems: [],
    onCreateScore() {},
    onCommands() {},
    ...overrides,
  };
}

test.beforeEach(() => {
  storage.clear();
  Object.assign(globalThis, {
    localStorage: storage,
    window: {
      localStorage: storage,
      location: {
        search: '',
      },
      navigator: {
        language: 'en-US',
        languages: ['en-US'],
      },
    },
    document: {
      documentElement: {
        lang: '',
      },
    },
  });
});

test('locale detection picks closest supported locale and falls back to English', () => {
  assert.equal(detectLocale(['de-AT', 'en-US']), 'de');
  assert.equal(detectLocale(['fr-CA']), 'fr');
  assert.equal(detectLocale(['pt-BR', 'it-IT']), 'en');
});

test('the guides lead to files that exist', () => {
  for (const locale of SUPPORTED_LOCALES) {
    for (const href of [getManualHref(locale), getMidiOutputGuideHref(locale)]) {
      const file = href.replace('https://github.com/hybridpicker/nex-note/blob/main/', '');
      assert.ok(file.startsWith('docs/') && existsSync(new URL(`../${file}`, import.meta.url)), href);
    }
  }
  assert.ok(getManualHref('zh').endsWith('/user-manual.zh.md'));
  assert.ok(getManualHref('de').endsWith('/user-manual.md'));
});

test('all supported locales resolve every translation key without missing markers', () => {
  for (const locale of SUPPORTED_LOCALES) {
    for (const key of TRANSLATION_KEYS) {
      const value = translate(locale, key, { count: 2, plural: 's', language: 'test', mode: 'test', error: 'test' });
      assert.ok(value.trim(), `${locale}:${key} resolved to an empty translation`);
      assert.doesNotMatch(value, /^\[missing /, `${locale}:${key} fell back through a visible missing marker`);
    }
  }
});

/** The settings dialog links the manual like this; it needs a window of its own to open. */
function ManualLink() {
  return React.createElement('a', { href: useI18n().manualHref });
}

test('language setting persists, updates html lang, and changes visible labels', async () => {
  storage.setItem(LOCALE_STORAGE_KEY, 'de');
  let renderer: ReturnType<typeof create> | null = null;

  await act(async () => {
    renderer = create(
      React.createElement(I18nProvider, null,
        React.createElement(React.Fragment, null,
          React.createElement(LanguageSettings),
          React.createElement(ManualLink),
          React.createElement(WelcomeScreen, welcomeScreenProps()),
        ),
      ),
    );
  });

  assert.match(collectText(renderer!.root), /Zuletzt geöffnet/);
  assert.match(collectText(renderer!.root), /Streichquartett/);
  assert.match(collectText(renderer!.root), /Neue Partitur/);
  assert.equal((globalThis.document as { documentElement: { lang: string } }).documentElement.lang, 'de');

  const select = renderer!.root.findAllByProps({ id: 'nex-note-language' })[0];
  await act(async () => {
    select.props.onChange({ target: { value: 'es' } });
  });

  assert.equal(storage.getItem(LOCALE_STORAGE_KEY), 'es');
  assert.equal((globalThis.document as { documentElement: { lang: string } }).documentElement.lang, 'es');
  assert.match(collectText(renderer!.root), /Abiertas recientemente/);
  assert.match(collectText(renderer!.root), /Nueva partitura/);
  assert.equal(renderer!.root.findAllByType('a')[0].props.href, getManualHref('es'));

  await act(async () => {
    renderer?.unmount();
  });
});

test('i18n provider starts in English when no saved language exists', async () => {
  Object.assign(globalThis, {
    window: {
      localStorage: storage,
      navigator: {
        language: 'de-AT',
        languages: ['de-AT', 'de', 'en-US'],
      },
    },
  });
  let renderer: ReturnType<typeof create> | null = null;

  await act(async () => {
    renderer = create(
      React.createElement(I18nProvider, null,
        React.createElement(WelcomeScreen, welcomeScreenProps()),
      ),
    );
  });

  assert.match(collectText(renderer!.root), /Recently opened/);
  assert.equal((globalThis.document as { documentElement: { lang: string } }).documentElement.lang, 'en');
  assert.equal(storage.getItem(LOCALE_STORAGE_KEY), 'en');

  await act(async () => {
    renderer?.unmount();
  });
});

test('locale query parameter overrides saved language for preview links', async () => {
  storage.setItem(LOCALE_STORAGE_KEY, 'de');
  Object.assign(globalThis, {
    window: {
      localStorage: storage,
      location: {
        search: '?locale=en',
      },
      navigator: {
        language: 'de-AT',
        languages: ['de-AT', 'de', 'en-US'],
      },
    },
  });
  let renderer: ReturnType<typeof create> | null = null;

  await act(async () => {
    renderer = create(
      React.createElement(I18nProvider, null,
        React.createElement(WelcomeScreen, welcomeScreenProps()),
      ),
    );
  });

  assert.match(collectText(renderer!.root), /Recently opened/);
  assert.equal((globalThis.document as { documentElement: { lang: string } }).documentElement.lang, 'en');
  assert.equal(storage.getItem(LOCALE_STORAGE_KEY), 'en');

  await act(async () => {
    renderer?.unmount();
  });
});

test('welcome screen buttons trigger concrete start actions', async () => {
  const calls: string[] = [];
  let renderer: ReturnType<typeof create> | null = null;

  await act(async () => {
    renderer = create(
      React.createElement(I18nProvider, null,
        React.createElement(WelcomeScreen, welcomeScreenProps({
          onCreateBlankScore() { calls.push('blank'); },
          onCreateScore(draft) { calls.push(draft.instrumentIds.join(',')); },
          onChooseTemplate() { calls.push('template'); },
          onOpenFile() { calls.push('open'); },
        })),
      ),
    );
  });

  await act(async () => {
    buttonWithText(renderer!.root, 'New score').props.onClick();
    for (const name of ['Piano', 'Guitar & TAB', 'String quartet', 'Lead sheet']) {
      buttonWithText(renderer!.root, name).props.onClick();
    }
    buttonWithText(renderer!.root, 'Templates').props.onClick();
  });
  await act(async () => {
    buttonWithText(renderer!.root, 'Choose template').props.onClick();
    buttonWithText(renderer!.root, 'Open file').props.onClick();
  });

  assert.deepEqual(calls, ['blank', 'piano', 'guitar-tab', 'violin,violin,viola,cello', 'voice', 'template', 'open']);

  await act(async () => {
    renderer?.unmount();
  });
});

test('new score dialog can open directly on templates', async () => {
  let renderer: ReturnType<typeof create> | null = null;

  await act(async () => {
    renderer = create(
      React.createElement(I18nProvider, null,
        React.createElement(NewScoreDialog, {
          open: true,
          initialTab: 'templates',
          onClose() {},
          onCreate() {},
        }),
      ),
    );
  });

  assert.match(collectText(renderer!.root), /Grand staff piano score\./);

  await act(async () => {
    renderer?.unmount();
  });
});

test('new score dialog selects a local user template', async () => {
  const selected: string[] = [];
  let renderer: ReturnType<typeof create> | null = null;

  await act(async () => {
    renderer = create(
      React.createElement(I18nProvider, null,
        React.createElement(NewScoreDialog, {
          open: true,
          initialTab: 'templates',
          onClose() {},
          onCreate() {},
          userTemplates: [{
            id: 'local-template',
            source: 'local',
            name: 'Local Template',
            category: 'Private',
            description: 'Private local template.',
            filename: 'Local_Template.musicxml',
            format: 'musicxml',
            private: true,
            sourceLabel: 'Nex Note',
          }],
          onChooseUserTemplate(template) {
            selected.push(template.filename);
          },
        }),
      ),
    );
  });

  assert.match(collectText(renderer!.root), /Local Template/);

  await act(async () => {
    buttonWithText(renderer!.root, 'Local Template').props.onClick();
  });

  assert.deepEqual(selected, ['Local_Template.musicxml']);

  await act(async () => {
    renderer?.unmount();
  });
});

test('ghost note screen-reader detail is translated in every locale and names pitch, MIDI, voice, staff and measure', () => {
  for (const locale of SUPPORTED_LOCALES) {
    const value = translate(locale, 'note.pitchPreviewDetail', {
      pitch: 'C♯4', midi: 61, voice: 2, staff: 1, measure: 7,
    });
    assert.doesNotMatch(value, /missing/);
    for (const part of ['C♯4', '61', '2', '1', '7']) assert.ok(value.includes(part), `${locale}: ${part}`);
  }
});

test('every language has every text of the table', () => {
  const source = readFileSync(new URL('../lib/i18n.tsx', import.meta.url), 'utf8');
  const starts = ['en', 'de', 'fr', 'es', 'zh'].map((locale) => ({ locale, at: source.search(new RegExp(`const ${locale}\\b`)) })).sort((a, b) => a.at - b.at);
  const keys = new Map(starts.map(({ locale, at }, index) => [locale, new Set([...source.slice(at, starts[index + 1]?.at).matchAll(/^ {2}'([\w.-]+)':/gm)].map((match) => match[1]!))]));
  assert.ok(keys.get('en')!.size > 700);
  for (const [locale, own] of keys) assert.deepEqual([...keys.get('en')!].filter((key) => !own.has(key)), [], locale);
});
