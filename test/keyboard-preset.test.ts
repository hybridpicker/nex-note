import assert from 'node:assert/strict';
import { translate } from '../lib/i18n.tsx';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { act } from 'react-test-renderer';

import { commandSynonyms, plainLetters, SYNONYM_IDS } from '../lib/command-synonyms.ts';
import { INLINE_ENTRY_SHORTCUT_LABELS } from '../src/score-input/inline-entry.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { summarizeScore } from './support/score-summary.ts';
import { keyEvent, mountEditor } from './support/entry-harness.ts';
import {
  KEYBOARD_PRESETS,
  KEYBOARD_PRESET_BINDINGS,
  KEYBOARD_PRESET_LABELS,
  PRESET_COMMAND_KEYS,
  applyKeyboardPreset,
  describeKeyboardPreset,
  isKeyboardPreset,
  presetShortcutLabel,
  setActiveKeyboardPreset,
  translatePresetKey,
  type KeyboardPresetId,
  type PresetKeyEvent,
} from '../src/score-input/keyboard-preset.ts';
import { commandOfChord, commandWithKey, withOwnKeys } from '../src/score-input/own-keys.ts';

const EMPTY = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE }] });

/** "Numpad4", "Shift+KeyH", "Alt+Digit2", "Cmd+Alt+Digit5", "Key:=" (a produced character without a code). */
function pressed(token: string): PresetKeyEvent {
  const parts = token.split('+');
  const base = parts.pop()!;
  const modifiers = new Set(parts.map((part) => part.toLowerCase()));
  const shiftKey = modifiers.has('shift');
  let key = base;
  let code = base;
  if (base.startsWith('Key:')) {
    key = base.slice(4);
    code = '';
  } else if (/^Key[A-Z]$/.test(base)) {
    key = shiftKey ? base.slice(3) : base.slice(3).toLowerCase();
  } else if (/^(Digit|Numpad)[0-9]$/.test(base)) {
    key = base.slice(-1);
  }
  return { key, code, shiftKey, altKey: modifiers.has('alt'), metaKey: modifiers.has('cmd'), ctrlKey: modifiers.has('ctrl') };
}

function nativeEvent(token: string) {
  return {
    ...pressed(token),
    repeat: false,
    type: 'keydown',
    preventDefault() {},
    stopPropagation() {},
    target: { tagName: 'DIV', isContentEditable: false, closest: () => null },
  } as unknown as KeyboardEvent;
}

/** Types preset keys through the real note editor and returns the resulting MusicXML. */
function typeWithPreset(preset: KeyboardPresetId, tokens: string[]) {
  const editor = mountEditor(EMPTY);
  for (const token of tokens) {
    act(() => { editor.current.handleKeyDown(applyKeyboardPreset(nativeEvent(token), preset)); });
    editor.rerender();
  }
  const xml = editor.xml;
  editor.unmount();
  return xml;
}

function typeNexNote(script: string) {
  const editor = mountEditor(EMPTY);
  editor.press(script);
  const xml = editor.xml;
  editor.unmount();
  return xml;
}

test('the default preset leaves every key alone', () => {
  for (const token of ['Numpad4', 'Digit3', 'KeyH', 'KeyN', 'Alt+Digit2', 'Key:=']) {
    assert.equal(translatePresetKey('nexnote', pressed(token)), null, token);
    const event = nativeEvent(token);
    assert.equal(applyKeyboardPreset(event, 'nexnote'), event, token);
  }
});

test('every preset has a label and a description, and unknown ids are rejected', () => {
  for (const preset of KEYBOARD_PRESETS) {
    assert.ok(KEYBOARD_PRESET_LABELS[preset]);
    for (const language of ['en', 'de', 'fr', 'es', 'zh'] as const) {
      const text = describeKeyboardPreset(preset, (key) => translate(language, key));
      assert.ok(text.length > 0 && !text.includes('preset.'), `${language} ${preset}`);
      // WF34: the list was English in every language.
      if (language !== 'en') assert.notEqual(text, describeKeyboardPreset(preset, (key) => translate('en', key)));
    }
    assert.ok(Array.isArray(KEYBOARD_PRESET_BINDINGS[preset]));
  }
  assert.equal(isKeyboardPreset('finale'), true);
  assert.equal(isKeyboardPreset('dorico'), false);
  assert.equal(isKeyboardPreset(null), false);
});

test('Sibelius keypad: the keys name the Sibelius values, not the printed digits', () => {
  const key = (token: string) => translatePresetKey('sibelius', pressed(token));
  assert.deepEqual(key('Numpad4'), { key: '5', code: 'Digit5', shiftKey: false, altKey: false, metaKey: false, ctrlKey: false });
  assert.equal(key('Numpad1')?.key, '2', '32nd');
  assert.equal(key('Numpad6')?.key, '7', 'whole');
  assert.equal(key('Numpad7')?.key, '=', 'natural');
  assert.equal(key('Numpad8')?.key, '+', 'sharp');
  assert.equal(key('Numpad9')?.key, '-', 'flat');
  assert.equal(key('Numpad0')?.key, '0', 'rest');
  assert.equal(key('NumpadDecimal')?.key, '.', 'dot');
  assert.equal(key('NumpadEnter')?.key, 't', 'tie');
  assert.deepEqual([key('NumpadDivide')?.key, key('NumpadDivide')?.shiftKey], ['V', true], 'accent');
});

test('Sibelius: the digit row adds intervals, Alt+digit chooses the voice, H writes hairpins', () => {
  const key = (token: string) => translatePresetKey('sibelius', pressed(token));
  assert.deepEqual([key('Digit3')?.key, key('Digit3')?.altKey], ['3', true]);
  const voice = key('Alt+Digit2');
  assert.deepEqual([voice?.key, voice?.altKey, voice?.metaKey], ['2', true, true]);
  assert.equal(key('Alt+Digit7'), null);
  assert.equal(key('KeyH')?.key, '<');
  assert.equal(key('Shift+KeyH')?.key, '>');
  assert.equal(key('Cmd+KeyH'), null, 'Cmd+H stays the system shortcut');
  assert.equal(key('Cmd+Digit3'), null, 'Cmd+3 stays the triplet');
  assert.equal(key('KeyC'), null, 'pitch letters are untouched');
});

test('Sibelius laptop: the digit row is the keypad', () => {
  const key = (token: string) => translatePresetKey('sibelius-laptop', pressed(token));
  assert.equal(key('Digit4')?.key, '5', 'quarter');
  assert.equal(key('Digit4')?.altKey, false);
  assert.equal(key('Digit8')?.key, '+', 'sharp');
  assert.equal(key('Digit0')?.key, '0', 'rest');
  assert.equal(key('Numpad3')?.key, '4', 'an attached keypad works too');
});

test('Finale: digit row intervals, 9 triplet, laptop durations, accidentals and stem flip', () => {
  const key = (token: string) => translatePresetKey('finale', pressed(token));
  assert.deepEqual([key('Digit3')?.key, key('Digit3')?.altKey], ['3', true]);
  const triplet = key('Digit9');
  assert.deepEqual([triplet?.key, triplet?.metaKey, triplet?.altKey], ['3', true, false]);
  const quarter = key('Cmd+Alt+Digit5');
  assert.deepEqual([quarter?.key, quarter?.metaKey, quarter?.altKey], ['5', false, false]);
  assert.equal(key('Numpad5'), null, 'keypad digits already select durations');
  assert.equal(key('Key:=')?.key, '+', 'sharp');
  assert.equal(key('KeyN')?.key, '=', 'natural');
  assert.deepEqual([key('Shift+KeyN')?.key, key('Shift+KeyN')?.shiftKey], ['n', false], 'note input');
  assert.equal(key('KeyL')?.key, 'x');
  assert.equal(key('Key:\\')?.key, 'j');
  assert.equal(key('Alt+KeyG')?.key, '/');
  const layer = key('Shift+Alt+Digit2');
  assert.deepEqual([layer?.key, layer?.metaKey, layer?.altKey, layer?.shiftKey], ['2', true, true, false]);
});

test('a preset never translates keys typed into a form control', () => {
  const event = { ...nativeEvent('Numpad4'), target: { tagName: 'INPUT' } } as unknown as KeyboardEvent;
  assert.equal(applyKeyboardPreset(event, 'sibelius'), event);
});

test('the stand-in event forwards preventDefault to the real event', () => {
  let prevented = 0;
  const event = { ...nativeEvent('Numpad4'), preventDefault() { prevented += 1; } } as unknown as KeyboardEvent;
  const translated = applyKeyboardPreset(event, 'sibelius');
  assert.notEqual(translated, event);
  translated.preventDefault();
  assert.equal(prevented, 1);
});

test('Sibelius keys write the same music as the Nex Note keys', () => {
  // Quarter C, eighth D with a sharp, eighth rest, half E with an added third.
  const sibelius = typeWithPreset('sibelius', [
    'KeyN', 'Numpad4', 'KeyC', 'Numpad3', 'Numpad8', 'KeyD', 'Numpad0', 'Numpad5', 'KeyE', 'Digit3',
  ]);
  const nexNote = typeNexNote('N 5 c 4 + d 0 6 e Alt+3');
  assert.equal(sibelius, nexNote);
  assert.notEqual(sibelius, EMPTY, 'the keys wrote something');
  assert.match(sibelius, /<type>half<\/type>/);
});

test('Sibelius laptop keys write the same music as the Nex Note keys', () => {
  const laptop = typeWithPreset('sibelius-laptop', ['KeyN', 'Digit4', 'KeyC', 'Digit3', 'Digit9', 'KeyD', 'Digit0']);
  assert.equal(laptop, typeNexNote('N 5 c 4 - d 0'));
  assert.notEqual(laptop, EMPTY);
});

test('Finale keys write the same music as the Nex Note keys', () => {
  const finale = typeWithPreset('finale', [
    'Shift+KeyN', 'Numpad5', 'KeyC', 'Cmd+Alt+Digit4', 'Key:=', 'KeyD', 'KeyL', 'Digit3',
  ]);
  assert.equal(finale, typeNexNote('N 5 c 4 + d x Alt+3'));
  assert.notEqual(finale, EMPTY);
  assert.match(finale, /<chord\/>/, 'the digit row added an interval');
  assert.match(finale, /<alter>1<\/alter>/, '= wrote a sharp');
});

test('keyEvent tokens of the harness still mean Nex Note keys under the default preset', () => {
  const event = keyEvent('5');
  assert.equal(applyKeyboardPreset(event, 'nexnote'), event);
});

test('intervals below: Alt+Shift+digit, and Shift+digit for Sibelius and Finale', () => {
  const below = typeNexNote('N 5 e Alt+Shift+3');
  assert.match(below, /<step>E<\/step>[\s\S]*<chord\/>[\s\S]*<step>C<\/step>/, 'a third below E is C');
  assert.notEqual(below, typeNexNote('N 5 e Alt+3'));
  assert.equal(typeWithPreset('sibelius', ['KeyN', 'Numpad4', 'KeyE', 'Shift+Digit3']), below);
  assert.equal(typeWithPreset('sibelius-laptop', ['KeyN', 'Digit4', 'KeyE', 'Shift+Digit3']), below);
  assert.equal(typeWithPreset('finale', ['Shift+KeyN', 'Numpad5', 'KeyE', 'Shift+Digit3']), below);
});

test('clef, key, time signature and expression open the field of the same name', () => {
  const field = (preset: KeyboardPresetId, token: string) => {
    const key = translatePresetKey(preset, pressed(token));
    return key && [key.key, key.altKey, key.shiftKey];
  };
  assert.deepEqual(field('sibelius', 'KeyT'), ['M', true, true]);
  assert.deepEqual(field('finale', 'Alt+KeyT'), ['M', true, true]);
  assert.deepEqual(field('finale', 'Alt+KeyC'), ['C', true, true]);
  assert.deepEqual(field('finale', 'Alt+KeyK'), ['K', true, true]);
  assert.deepEqual(field('finale', 'KeyX'), ['D', true, true]);
  assert.equal(field('finale', 'KeyT'), null, 'T stays the tie of Simple Entry');
});

test('a shown key is the key of the active preset', () => {
  assert.equal(presetShortcutLabel('T', 'nexnote'), 'T');
  assert.equal(presetShortcutLabel('T', 'sibelius'), 'Keypad Enter');
  assert.equal(presetShortcutLabel('Alt/Option+Shift+M', 'sibelius'), 'T');
  assert.equal(presetShortcutLabel('5', 'sibelius'), 'Keypad 4');
  assert.equal(presetShortcutLabel('5', 'sibelius-laptop'), '4');
  assert.equal(presetShortcutLabel('X', 'finale'), 'L');
  assert.equal(presetShortcutLabel('Add third above (Alt/Option+3)', 'finale'), 'Add third above (3)');
  assert.equal(presetShortcutLabel('Add interval above: Alt/Option+1–9', 'sibelius'), 'Add interval above: 1–9');
  assert.equal(presetShortcutLabel('Cmd/Ctrl+C', 'finale'), 'Cmd/Ctrl+C', 'keys no preset changes stay');
});

test('the words of other programs belong to actions the Command Center has', () => {
  const app = readFileSync(new URL('../components/NexNoteApp.tsx', import.meta.url), 'utf8');
  const ids = [...app.matchAll(/id: [`']([\w-]+)/g)].map((match) => match[1]!);
  for (const id of SYNONYM_IDS) {
    const kind = /^inline-entry-(\w+)$/.exec(id)?.[1];
    if (kind) assert.ok(kind in INLINE_ENTRY_SHORTCUT_LABELS, id);
    else assert.ok(ids.some((entry) => (id.endsWith('*') ? entry.startsWith(id.slice(0, -1)) || id.startsWith(entry) : entry === id)), id);
  }
  assert.match(commandSynonyms('structure-set-ending-1'), /volta/);
  assert.match(commandSynonyms('hairpin-crescendo'), /smart shape/);
  assert.equal(commandSynonyms('unknown'), '');
  assert.equal(plainLetters(' Clé Schlüssel '), 'cle schlussel');
});

test('WF24: after an interval the next letter goes on, as after Shift and a letter', () => {
  const onsets = (script: string) => summarizeScore(typeNexNote(script)).flatMap((line) => / v1 @([\d.]+ \+?[A-G]\d)/.exec(line)?.[1] ?? []);
  assert.deepEqual(onsets('N 6 g Alt+3 Alt+3 d Alt+5 e'), ['0 G4', '0 +B4', '0 +D5', '2 D4', '2 +A4', '0 E4']);
  assert.deepEqual(onsets('N 5 g Alt+Shift+3 a'), ['0 G4', '0 +E4', '1 A4']);
  assert.equal(typeNexNote('N 5 g Alt+3 Alt+3 c'), typeNexNote('N 5 g Shift+B Shift+D c'));
});

test('SW1: the MuseScore preset gives the keys of MuseScore 4 and names them', () => {
  assert.equal(translatePresetKey('musescore', pressed('Cmd+KeyD'))?.code, 'KeyD');
  assert.equal(translatePresetKey('musescore', pressed('Cmd+KeyD'))?.altKey, true);
  assert.equal(typeWithPreset('musescore', ['KeyN', 'Digit5', 'KeyC', 'KeyD', 'ArrowLeft', 'Cmd+Shift+KeyH']), typeNexNote('N 5 c d ArrowLeft Cmd+Shift+B'));
  for (const token of ['KeyD', 'Alt+KeyD', 'Cmd+Shift+KeyD', 'KeyI', 'Digit5', 'Cmd+ArrowUp']) assert.equal(translatePresetKey('musescore', pressed(token)), null, token);
  assert.equal(presetShortcutLabel('Alt/Option+Shift+D', 'musescore'), 'Cmd/Ctrl+D');
  assert.equal(presetShortcutLabel('Lower octave (Shift+ArrowDown / Cmd/Ctrl+ArrowDown)', 'musescore'), 'Lower octave (Cmd/Ctrl+ArrowDown)');
  assert.equal(presetShortcutLabel('Shift ArrowUp', 'musescore'), 'Cmd/Ctrl+ArrowUp');
  assert.equal(presetShortcutLabel('Mode: Insert (I)', 'musescore'), 'Mode: Insert', 'a key that means something else is not named');
  assert.equal(presetShortcutLabel('Mode: Insert (I)', 'nexnote'), 'Mode: Insert (I)');

  const commands = [{ id: 'instruments', title: 'Instruments' }, { id: 'duplicate', title: 'Duplicate', shortcut: 'Cmd/Ctrl+D' }, { id: 'tie', title: 'Tie', shortcut: 'T' }];
  assert.equal(commandOfChord('I', {}), null, 'the default keeps its keys');
  assert.deepEqual(withOwnKeys(commands, {}), commands);
  try {
    setActiveKeyboardPreset('musescore');
    assert.equal(commandOfChord('I', {}), 'instruments');
    assert.equal(commandOfChord('Shift+ArrowUp', {}), 'select-staff-up');
    assert.equal(commandOfChord('I', { tie: 'I' }), 'tie', 'an own key goes before the one of the preset');
    assert.equal(commandOfChord('I', { instruments: 'Alt+I' }), null, 'a command with an own key gives the other back');
    assert.deepEqual(withOwnKeys(commands, {}).map((command) => command.shortcut), ['I / F7', undefined, 'T'], 'Cmd+D is the dynamics there');
    assert.equal(commandWithKey('F7', withOwnKeys(commands, {}), {}), 'Instruments');
    assert.equal(commandWithKey('T', withOwnKeys(commands, {}), {}), 'Tie');
  } finally {
    setActiveKeyboardPreset('nexnote');
  }
});

test('SW1: every key a preset has for a command belongs to one the Command Center has', () => {
  const app = readFileSync(new URL('../components/NexNoteApp.tsx', import.meta.url), 'utf8');
  for (const id of Object.values(PRESET_COMMAND_KEYS).flatMap((keys) => Object.values(keys))) {
    assert.ok(app.includes(`id: '${id}'`) || (id.startsWith('select-staff-') && app.includes('id: `select-staff-${direction}`')), id);
  }
});

test('SW1: Alt+0 is the tenth', () => {
  const onsets = (script: string) => summarizeScore(typeNexNote(script)).flatMap((line) => / v1 @([\d.]+ \+?[A-G]\d)/.exec(line)?.[1] ?? []);
  assert.deepEqual(onsets('N 6 c Alt+0 d'), ['0 C5', '0 +E6', '2 D5']);
  assert.deepEqual(onsets('N 6 c Alt+Shift+0 d'), ['0 C5', '0 +A3', '2 D4']);
});

test('SW1: H is the German name of B', () => {
  assert.equal(typeNexNote('N 5 a h Shift+D 4 h'), typeNexNote('N 5 a b Shift+D 4 b'));
  assert.notEqual(typeNexNote('N 5 a h'), typeNexNote('N 5 a'));
});
