// Keyboard presets for people who come from another notation program.
//
// A preset does not own any editing behaviour. It translates the key somebody presses in their
// familiar scheme into the key Nex Note's own scheme uses for the same action, before the existing
// handlers see the event. The default preset (`nexnote`, MuseScore-like) is the identity, so nothing
// changes for it. Keys a preset does not name keep their Nex Note meaning.
//
// This is a different axis from `keyboard-layout.ts`, which handles the physical layout
// (US, UK, QWERTZ) of the keyboard.

export const KEYBOARD_PRESET_STORAGE_KEY = 'nex-note.keyboardPreset';

export const KEYBOARD_PRESETS = ['nexnote', 'musescore', 'sibelius', 'sibelius-laptop', 'finale'] as const;
export type KeyboardPresetId = (typeof KEYBOARD_PRESETS)[number];

export const DEFAULT_KEYBOARD_PRESET: KeyboardPresetId = 'nexnote';

export const KEYBOARD_PRESET_LABELS: Record<KeyboardPresetId, string> = {
  nexnote: 'Nex Note',
  musescore: 'MuseScore 4',
  sibelius: 'Sibelius (keypad)',
  'sibelius-laptop': 'Sibelius (laptop)',
  finale: 'Finale (Simple Entry)',
};

export interface PresetKeyEvent {
  key: string;
  code: string;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}

export type KeyboardPresetTextKey = 'preset.own' | 'preset.keypad' | 'preset.instruments' | 'preset.dynamics' | 'preset.extendStaff' | 'preset.mixer' | 'preset.insertBars' | 'preset.insertB' | 'preset.voices' | 'preset.hairpins' | 'preset.intervalBelow' | 'preset.intervalAbove' | 'preset.time' | 'preset.sibeliusSame' | 'preset.values6' | 'preset.values8' | 'preset.accidentals' | 'preset.sharpFlatNatural' | 'preset.rest' | 'preset.dot' | 'preset.tie' | 'preset.accents' | 'preset.asKeypad' | 'preset.triplet' | 'preset.clefTimeKey' | 'preset.expression' | 'preset.inputToggle' | 'preset.flipStem' | 'preset.enharmonic' | 'preset.grace' | 'preset.layers' | 'preset.finaleSame';

export interface KeyboardPresetBinding {
  /** What the person presses in their familiar scheme. */
  keys: string;
  action: KeyboardPresetTextKey;
}

type Modifiers = Partial<Pick<PresetKeyEvent, 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey'>>;

function canonical(key: string, code: string, modifiers: Modifiers = {}): PresetKeyEvent {
  return { key, code, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...modifiers };
}

// Nex Note's own keys for each action (see docs/keyboard-shortcuts.md).
const DURATION_DIGIT = { '32nd': 2, '16th': 3, eighth: 4, quarter: 5, half: 6, whole: 7 } as const;
const duration = (digit: number) => canonical(String(digit), `Digit${digit}`);
const intervalAbove = (digit: number) => canonical(String(digit), `Digit${digit}`, { altKey: true });
const intervalBelow = (digit: number) => canonical(String(digit), `Digit${digit}`, { altKey: true, shiftKey: true });
const typed = (name: 'K' | 'M' | 'C' | 'D') => canonical(name, `Key${name}`, { altKey: true, shiftKey: true });
const voice = (digit: number) => canonical(String(digit), `Digit${digit}`, { metaKey: true, altKey: true });
const tuplet = (digit: number) => canonical(String(digit), `Digit${digit}`, { metaKey: true });
const letter = (name: string, modifiers: Modifiers = {}) => canonical(
  modifiers.shiftKey ? name.toUpperCase() : name.toLowerCase(),
  `Key${name.toUpperCase()}`,
  modifiers,
);
// Symbol keys carry no physical code: the produced character names the action on every layout.
const NATURAL = canonical('=', '');
const SHARP = canonical('+', '');
const FLAT = canonical('-', '');
const REST = canonical('0', 'Digit0');
const DOT = canonical('.', 'Period');
const TIE = letter('t');
const CRESCENDO = canonical('<', '');
const DIMINUENDO = canonical('>', '');
const ACCENT = letter('v', { shiftKey: true });
const STACCATO = letter('s', { shiftKey: true });
const TENUTO = letter('n', { shiftKey: true });
const FLIP_STEM = letter('x');
const ENHARMONIC = letter('j');
const GRACE_NOTE = canonical('/', '');
const NOTE_INPUT = letter('n');

function command(event: PresetKeyEvent) {
  return event.metaKey || event.ctrlKey;
}

function plain(event: PresetKeyEvent) {
  return !command(event) && !event.altKey && !event.shiftKey;
}

function digitRow(event: PresetKeyEvent): number | null {
  const match = /^Digit([0-9])$/.exec(event.code);
  return match ? Number(match[1]) : null;
}

function numpadDigit(event: PresetKeyEvent): number | null {
  const match = /^Numpad([0-9])$/.exec(event.code);
  return match ? Number(match[1]) : null;
}

/** The printed Latin letter; the physical code only when the key produced something else (Option glyphs). */
function printedLetter(event: PresetKeyEvent): string | null {
  if (event.key.length === 1 && /^[a-z]$/i.test(event.key)) return event.key.toUpperCase();
  return /^Key([A-Z])$/.exec(event.code)?.[1] ?? null;
}

// Sibelius keypad, first layout ("common notes").
const SIBELIUS_KEYPAD_DIGITS: Record<number, PresetKeyEvent> = {
  0: REST,
  1: duration(DURATION_DIGIT['32nd']),
  2: duration(DURATION_DIGIT['16th']),
  3: duration(DURATION_DIGIT.eighth),
  4: duration(DURATION_DIGIT.quarter),
  5: duration(DURATION_DIGIT.half),
  6: duration(DURATION_DIGIT.whole),
  7: NATURAL,
  8: SHARP,
  9: FLAT,
};

const SIBELIUS_KEYPAD_OPERATORS: Record<string, PresetKeyEvent> = {
  NumpadDecimal: DOT,
  NumpadEnter: TIE,
  NumpadDivide: ACCENT,
  NumpadMultiply: STACCATO,
  NumpadSubtract: TENUTO,
};

function translateSibelius(event: PresetKeyEvent, laptop: boolean): PresetKeyEvent | null {
  if (command(event)) return null;

  if (!event.altKey && !event.shiftKey) {
    const keypad = numpadDigit(event);
    if (keypad !== null) return SIBELIUS_KEYPAD_DIGITS[keypad] ?? null;
    const operator = SIBELIUS_KEYPAD_OPERATORS[event.code];
    if (operator) return operator;
  }

  const row = digitRow(event);
  if (row !== null) {
    // Alt/Option+1..4 chooses the voice.
    if (event.altKey && !event.shiftKey) return row >= 1 && row <= 4 ? voice(row) : null;
    if (plain(event)) {
      // Laptop: the digit row is the keypad. Desktop: the digit row adds an interval above.
      if (laptop) return SIBELIUS_KEYPAD_DIGITS[row] ?? null;
      return row >= 1 && row <= 9 ? intervalAbove(row) : null;
    }
    if (event.shiftKey && !event.altKey) return row >= 1 && row <= 9 ? intervalBelow(row) : null;
    return null;
  }

  // T is the time signature; the tie is on the keypad.
  if (plain(event) && printedLetter(event) === 'T') return typed('M');
  if (!event.altKey && printedLetter(event) === 'H') return event.shiftKey ? DIMINUENDO : CRESCENDO;
  return null;
}

function translateFinale(event: PresetKeyEvent): PresetKeyEvent | null {
  const row = digitRow(event);
  if (row !== null) {
    // Laptop duration keys: Cmd/Ctrl+Option+1..8. The keypad digits already select durations.
    if (command(event) && event.altKey && !event.shiftKey) return row >= 1 && row <= 8 ? duration(row) : null;
    // Layers: Shift+Option+1..4.
    if (!command(event) && event.altKey && event.shiftKey) return row >= 1 && row <= 4 ? voice(row) : null;
    if (plain(event)) {
      if (row >= 1 && row <= 8) return intervalAbove(row);
      if (row === 9) return tuplet(3);
    }
    if (!command(event) && event.shiftKey && !event.altKey) return row >= 1 && row <= 8 ? intervalBelow(row) : null;
    return null;
  }

  if (command(event)) return null;
  const name = printedLetter(event);
  if (event.altKey) {
    if (event.shiftKey) return null;
    if (name === 'G') return GRACE_NOTE;
    return name === 'C' ? typed('C') : name === 'T' ? typed('M') : name === 'K' ? typed('K') : null;
  }
  if (name === 'X' && !event.shiftKey) return typed('D');
  if (!event.shiftKey && event.key === '=') return SHARP;
  if (!event.shiftKey && event.key === '\\') return ENHARMONIC;
  if (name === 'N') return event.shiftKey ? NOTE_INPUT : NATURAL;
  if (name === 'L' && !event.shiftKey) return FLIP_STEM;
  return null;
}

// MuseScore 4.6 (src/app/configs/data/shortcuts.xml): add-dynamic and the second key of insert-b. The rest of what differs
// from Nex Note's own keys are commands, below.
function translateMuseScore(event: PresetKeyEvent): PresetKeyEvent | null {
  if (!command(event) || event.altKey) return null;
  const name = printedLetter(event);
  if (name === 'D' && !event.shiftKey) return typed('D');
  if (name === 'H' && event.shiftKey) return letter('B', { metaKey: true, shiftKey: true });
  return null;
}

/** Keys of a preset for commands of the Command Center, by the name `chordOf` gives the key (src/score-input/own-keys.ts). */
export const PRESET_COMMAND_KEYS: Record<KeyboardPresetId, Record<string, string>> = {
  nexnote: {},
  musescore: {
    I: 'instruments', F7: 'instruments', F10: 'toggle-mixer', 'Shift+ArrowUp': 'select-staff-up', 'Shift+ArrowDown': 'select-staff-down',
    'Alt+Shift+B': 'insert-bars', 'Cmd+Insert': 'insert-bars',
  },
  sibelius: {},
  'sibelius-laptop': {},
  finale: {},
};

/**
 * The Nex Note key for the pressed key, or null when the preset leaves the key as it is.
 */
export function translatePresetKey(preset: KeyboardPresetId, event: PresetKeyEvent): PresetKeyEvent | null {
  // Read field by field: a native KeyboardEvent exposes these through getters that a spread skips.
  const normalized: PresetKeyEvent = {
    key: event.key,
    code: event.code ?? '',
    shiftKey: Boolean(event.shiftKey),
    altKey: Boolean(event.altKey),
    metaKey: Boolean(event.metaKey),
    ctrlKey: Boolean(event.ctrlKey),
  };
  if (preset === 'musescore') return translateMuseScore(normalized);
  if (preset === 'sibelius') return translateSibelius(normalized, false);
  if (preset === 'sibelius-laptop') return translateSibelius(normalized, true);
  if (preset === 'finale') return translateFinale(normalized);
  return null;
}

const SIBELIUS_SHARED_BINDINGS: KeyboardPresetBinding[] = [
  { keys: 'Alt/Option+1 … 4', action: 'preset.voices' },
  { keys: 'H / Shift+H', action: 'preset.hairpins' },
  { keys: 'Shift+1 … 9', action: 'preset.intervalBelow' },
  { keys: 'T', action: 'preset.time' },
  { keys: 'N, A–G, R, S, X', action: 'preset.sibeliusSame' },
];

const SIBELIUS_KEYPAD_BINDINGS: KeyboardPresetBinding[] = [
  { keys: 'Keypad 1 … 6', action: 'preset.values6' },
  { keys: 'Keypad 7 / 8 / 9', action: 'preset.accidentals' },
  { keys: 'Keypad 0', action: 'preset.rest' },
  { keys: 'Keypad .', action: 'preset.dot' },
  { keys: 'Keypad Enter', action: 'preset.tie' },
  { keys: 'Keypad / * -', action: 'preset.accents' },
];

/** What each preset changes, for the settings tooltip and the documentation. */
export const KEYBOARD_PRESET_BINDINGS: Record<KeyboardPresetId, KeyboardPresetBinding[]> = {
  nexnote: [],
  musescore: [
    { keys: 'I, F7', action: 'preset.instruments' },
    { keys: 'Cmd/Ctrl+D', action: 'preset.dynamics' },
    { keys: 'Shift+ArrowUp / ArrowDown', action: 'preset.extendStaff' },
    { keys: 'F10', action: 'preset.mixer' },
    { keys: 'Alt/Option+Shift+B, Cmd/Ctrl+Insert', action: 'preset.insertBars' },
    { keys: 'Cmd/Ctrl+Shift+H', action: 'preset.insertB' },
  ],
  sibelius: [
    ...SIBELIUS_KEYPAD_BINDINGS,
    { keys: '1 … 9', action: 'preset.intervalAbove' },
    ...SIBELIUS_SHARED_BINDINGS,
  ],
  'sibelius-laptop': [
    { keys: '1 … 6', action: 'preset.values6' },
    { keys: '7 / 8 / 9', action: 'preset.accidentals' },
    { keys: '0', action: 'preset.rest' },
    { keys: 'Keypad', action: 'preset.asKeypad' },
    ...SIBELIUS_SHARED_BINDINGS,
  ],
  finale: [
    { keys: 'Keypad 1 … 8, Cmd/Ctrl+Option+1 … 8', action: 'preset.values8' },
    { keys: '1 … 8', action: 'preset.intervalAbove' },
    { keys: 'Shift+1 … 8', action: 'preset.intervalBelow' },
    { keys: '9', action: 'preset.triplet' },
    { keys: 'Option/Alt+C / T / K', action: 'preset.clefTimeKey' },
    { keys: 'X', action: 'preset.expression' },
    { keys: '= / +, -, N', action: 'preset.sharpFlatNatural' },
    { keys: 'Shift+N', action: 'preset.inputToggle' },
    { keys: 'L', action: 'preset.flipStem' },
    { keys: '\\', action: 'preset.enharmonic' },
    { keys: 'Option/Alt+G', action: 'preset.grace' },
    { keys: 'Shift+Option/Alt+1 … 4', action: 'preset.layers' },
    { keys: 'A–G, R, T, .', action: 'preset.finaleSame' },
  ],
};

/** The keys of a preset, one to a line, in the language of the app. */
export function describeKeyboardPreset(preset: KeyboardPresetId, t: (key: KeyboardPresetTextKey) => string): string {
  const bindings = KEYBOARD_PRESET_BINDINGS[preset];
  if (bindings.length === 0) return t('preset.own');
  return bindings.map((binding) => `${binding.keys.replace(/\bKeypad\b/g, t('preset.keypad'))}: ${t(binding.action)}`).join('\n');
}

export function isKeyboardPreset(value: unknown): value is KeyboardPresetId {
  return typeof value === 'string' && (KEYBOARD_PRESETS as readonly string[]).includes(value);
}

export function readKeyboardPreset(): KeyboardPresetId {
  try {
    const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEYBOARD_PRESET_STORAGE_KEY);
    return isKeyboardPreset(stored) ? stored : DEFAULT_KEYBOARD_PRESET;
  } catch {
    return DEFAULT_KEYBOARD_PRESET;
  }
}

let activeKeyboardPreset: KeyboardPresetId | null = null;

export function getActiveKeyboardPreset(): KeyboardPresetId {
  activeKeyboardPreset ??= readKeyboardPreset();
  return activeKeyboardPreset;
}

/** Told on the window when another preset is chosen: every shown key has to be named anew. */
export const KEYBOARD_PRESET_EVENT = 'nex-note:keyboard-preset';

const range = (from: number, to: number, entry: (digit: number) => [string, string]) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, index) => entry(from + index)));
const SIBELIUS_LABELS: Record<string, string> = {
  T: 'Keypad Enter', '.': 'Keypad .', '<': 'H', '>': 'Shift+H', 'Shift+V': 'Keypad /', 'Shift+S': 'Keypad *', 'Shift+N': 'Keypad -', 'Alt+Shift+M': 'T',
  ...range(1, 4, (digit) => [`Cmd+Alt+${digit}`, `Alt/Option+${digit}`]),
  ...range(1, 9, (digit) => [`Alt+Shift+${digit}`, `Shift+${digit}`]),
};
/** The key of a preset for an action, by the Nex Note key that a tooltip or a list would name. */
const PRESET_LABELS: Record<KeyboardPresetId, Record<string, string>> = {
  nexnote: {},
  musescore: {
    'Alt+Shift+D': 'Cmd/Ctrl+D', 'Shift+ArrowUp': 'Cmd/Ctrl+ArrowUp', 'Shift+ArrowDown': 'Cmd/Ctrl+ArrowDown', 'Shift+ArrowUp / Cmd+ArrowUp': 'Cmd/Ctrl+ArrowUp', 'Shift+ArrowDown / Cmd+ArrowDown': 'Cmd/Ctrl+ArrowDown',
    // Taken by the instruments and the dynamics; the two actions have no key there.
    I: '', 'Cmd+D': '', 'Cmd+Shift+H': '',
  },
  sibelius: {
    ...SIBELIUS_LABELS, 0: 'Keypad 0', '=': 'Keypad 7', '+': 'Keypad 8', '-': 'Keypad 9',
    ...range(2, 7, (digit) => [String(digit), `Keypad ${digit - 1}`]), ...range(1, 9, (digit) => [`Alt+${digit}`, String(digit)]), 'Alt+1–9': '1–9',
  },
  'sibelius-laptop': { ...SIBELIUS_LABELS, '=': '7', '+': '8', '-': '9', ...range(2, 7, (digit) => [String(digit), String(digit - 1)]) },
  finale: {
    '=': 'N', N: 'Shift+N', 'Shift+N': 'Shift+-', X: 'L', J: '\\', '/': 'Alt/Option+G', 'Cmd+3': '9', 'Alt+Shift+C': 'Alt/Option+C', 'Alt+Shift+M': 'Alt/Option+T', 'Alt+Shift+K': 'Alt/Option+K', 'Alt+Shift+D': 'X',
    'Alt+1–9': '1–8', ...range(1, 8, (digit) => [`Alt+${digit}`, String(digit)]), ...range(1, 8, (digit) => [`Alt+Shift+${digit}`, `Shift+${digit}`]),
    ...range(1, 8, (digit) => [String(digit), `Keypad ${digit}`]), ...range(1, 4, (digit) => [`Cmd+Alt+${digit}`, `Shift+Alt/Option+${digit}`]),
  },
};

/** The key of the preset for a Nex Note key, also inside a tooltip: "Tie (T)", "Interval: Alt/Option+1–9". */
export function presetShortcutLabel(shortcut: string, preset: KeyboardPresetId = getActiveKeyboardPreset()): string {
  const labels = PRESET_LABELS[preset];
  const named = (text: string) => labels[
    text.replace(/Cmd\/Ctrl|Ctrl\/Cmd/g, 'Cmd').replace(/Alt\/Option|Option\/Alt|\bOption\b/g, 'Alt').replace(/(?<=\w) (?=[^\s/])/g, '+')
  ];
  return named(shortcut)
    ?? shortcut.replace(/(?<=\()[^()]+(?=\))|(?<=: )\S+$/g, (text) => named(text) ?? text).replace(/\s*\(\)$/, '');
}

/** Calls back when another preset is chosen; returns how to stop. */
export function onKeyboardPresetChange(listener: () => void) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
  window.addEventListener(KEYBOARD_PRESET_EVENT, listener);
  return () => window.removeEventListener(KEYBOARD_PRESET_EVENT, listener);
}

/** Whether somebody has chosen the keys on this device, if only by leaving them as they are. */
export function hasChosenKeyboardPreset() {
  try {
    return typeof localStorage === 'undefined' || isKeyboardPreset(localStorage.getItem(KEYBOARD_PRESET_STORAGE_KEY));
  } catch {
    return true;
  }
}

export function setActiveKeyboardPreset(preset: KeyboardPresetId) {
  activeKeyboardPreset = preset;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEYBOARD_PRESET_STORAGE_KEY, preset);
  } catch {
    // Without storage the choice lasts for this session.
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(KEYBOARD_PRESET_EVENT));
}

function isFormControl(target: EventTarget | null): boolean {
  const element = target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = element?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A'
    || Boolean(element?.isContentEditable);
}

/**
 * The event the note editor should act on. Returns the native event itself for the default preset,
 * for keys the preset leaves alone, and while a form control has the focus; otherwise a stand-in
 * that reads like the Nex Note key and forwards `preventDefault`/`stopPropagation`.
 */
export function applyKeyboardPreset(event: KeyboardEvent, preset: KeyboardPresetId = getActiveKeyboardPreset()): KeyboardEvent {
  if (preset === DEFAULT_KEYBOARD_PRESET || isFormControl(event.target)) return event;
  const translated = translatePresetKey(preset, event);
  if (!translated) return event;
  return {
    ...translated,
    repeat: event.repeat,
    target: event.target,
    type: event.type,
    preventDefault: () => event.preventDefault(),
    stopPropagation: () => event.stopPropagation(),
  } as unknown as KeyboardEvent;
}
