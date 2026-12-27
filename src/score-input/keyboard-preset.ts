// Keyboard presets for people who come from another notation program.
//
// A preset does not own any editing behaviour. It translates the key somebody presses in their
// familiar scheme into the key Nex Note's own scheme uses for the same action, before the existing
// handlers see the event. The default preset (`nexnote`, MuseScore-like) is the identity, so nothing
// changes for it. Keys a preset does not name keep their Nex Note meaning.
//
// This is a different axis from `keyboard-layout.ts`, which handles the physical layout
// (US, UK, QWERTZ) of the keyboard.

import { KEY_COMMANDS } from '@/src/score-input/key-commands';
import { onMac, SIBELIUS_LAYOUTS, sibeliusCell, type KeySheet } from '@/src/score-input/key-sheets';

export const KEYBOARD_PRESET_STORAGE_KEY = 'nex-note.keyboardPreset';

export const KEYBOARD_PRESETS = ['nexnote', 'musescore', 'sibelius', 'sibelius-laptop', 'finale', 'finale-speedy'] as const;
export type KeyboardPresetId = (typeof KEYBOARD_PRESETS)[number];

export const DEFAULT_KEYBOARD_PRESET: KeyboardPresetId = 'nexnote';

export const KEYBOARD_PRESET_LABELS: Record<KeyboardPresetId, string> = {
  nexnote: 'Nex Note',
  musescore: 'MuseScore 4',
  sibelius: 'Sibelius (keypad)',
  'sibelius-laptop': 'Sibelius (laptop)',
  finale: 'Finale (Simple Entry)',
  'finale-speedy': 'Finale (Speedy Entry)',
};

export interface PresetKeyEvent {
  key: string;
  code: string;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}

export type KeyboardPresetTextKey = 'preset.own' | 'preset.keypad' | 'preset.instruments' | 'preset.dynamics' | 'preset.extendStaff' | 'preset.mixer' | 'preset.insertBars' | 'preset.insertB' | 'preset.voices' | 'preset.hairpins' | 'preset.intervalBelow' | 'preset.intervalAbove' | 'preset.time' | 'preset.sibeliusSame' | 'preset.values6' | 'preset.values8' | 'preset.accidentals' | 'preset.sharpFlatNatural' | 'preset.rest' | 'preset.dot' | 'preset.tie' | 'preset.accents' | 'preset.asKeypad' | 'preset.triplet' | 'preset.clefTimeKey' | 'preset.expression' | 'preset.inputToggle' | 'preset.flipStem' | 'preset.enharmonic' | 'preset.grace' | 'preset.layers' | 'preset.finaleSame'
  | 'preset.keypadLayouts' | 'preset.lineLonger' | 'preset.clefKeyLine' | 'preset.instrumentsMixer' | 'preset.tempoRehearsal' | 'preset.respell' | 'preset.transpose' | 'preset.voicesSwap' | 'preset.scorePart' | 'preset.goToBar' | 'preset.pageSetup'
  | 'preset.concertPitch' | 'preset.hide' | 'preset.panorama' | 'preset.singleBar' | 'preset.bend' | 'preset.selectMore'
  | 'preset.articulationLetter' | 'preset.doubles' | 'preset.halfStep' | 'preset.step' | 'preset.inChord' | 'preset.beam' | 'preset.toRest' | 'preset.changeValue'
  | 'preset.speedyStart' | 'preset.speedyPitch' | 'preset.speedyValue' | 'preset.speedySigns' | 'preset.speedyLeave' | 'preset.nextBar' | 'preset.otherStaff' | 'preset.tuplets' | 'preset.deleteEntry' | 'preset.beamAuto'
  | 'preset.layout.notes' | 'preset.layout.beams' | 'preset.layout.articulations' | 'preset.layout.jazz' | 'preset.layout.accidentals';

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
const typed = (name: 'K' | 'M' | 'C' | 'D' | 'O' | 'T') => canonical(name, `Key${name}`, { altKey: true, shiftKey: true });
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
/** Words, and dynamics and hairpins too. */
const EXPRESSION = letter('e', { metaKey: true });
const TO_REST = canonical('Clear', 'NumLock');
const DOUBLE_FLAT = canonical('-', '', { altKey: true });
const DOUBLE_SHARP = canonical('=', '', { altKey: true });
const arrow = (direction: 'Up' | 'Down' | 'Left' | 'Right', modifiers: Modifiers = {}) => canonical(`Arrow${direction}`, `Arrow${direction}`, modifiers);
/** A key the program uses for something Nex Note has not: it must not do what Nex Note has it for. */
export const NO_KEY = canonical('Unidentified', '');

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

/** The other cells of that layout, by the names of the Windows keypad. */
const SIBELIUS_KEYPAD_SIGNS: Record<string, PresetKeyEvent> = { '.': DOT, Enter: TIE, '/': ACCENT, '*': STACCATO, '-': TENUTO };

// Sibelius First 8.7 Reference Guide, list of keys (p. 481 to 488); see key-sheets.ts.
function translateSibelius(event: PresetKeyEvent, laptop: boolean): PresetKeyEvent | null {
  const name = printedLetter(event);
  const vertical = /^Arrow(Up|Down)$/.exec(event.key)?.[1] as 'Up' | 'Down' | undefined;
  if (command(event)) {
    // To the staff above or below.
    if (event.altKey && !event.shiftKey && vertical) return arrow(vertical, { altKey: true });
    if (event.altKey) return name === 'T' && !event.shiftKey ? typed('T') : null;
    if (event.key === 'Backspace' && !event.shiftKey) return canonical('Delete', 'Delete', { metaKey: true });
    if (name === 'B' && event.shiftKey) return canonical('Insert', 'Insert');
    return name === 'R' && !event.shiftKey ? letter('M', { metaKey: true }) : null;
  }

  // By step; Shift+Page Up and Down go by half-step (p. 153).
  if (vertical && plain(event)) return arrow(vertical, { altKey: true, shiftKey: true });
  if (event.shiftKey && !event.altKey && (event.key === 'PageUp' || event.key === 'PageDown')) return arrow(event.key === 'PageUp' ? 'Up' : 'Down');

  const row = digitRow(event);
  if (row !== null) {
    // Alt/Option+1..4 chooses the voice.
    if (event.altKey && !event.shiftKey) return row >= 1 && row <= 4 ? voice(row) : null;
    if (event.altKey || (row === 0 && (!laptop || event.shiftKey))) return null;
    // Laptop: the digit row is the keypad, and Shift adds the interval above (p. 149). Desktop: the row adds it, and Shift the one below.
    if (laptop) return event.shiftKey ? intervalAbove(row) : SIBELIUS_KEYPAD_DIGITS[row] ?? null;
    return event.shiftKey ? intervalBelow(row) : intervalAbove(row);
  }

  if (plain(event)) {
    const cell = sibeliusCell(event, laptop, onMac());
    if (cell) return /^[0-9]$/.test(cell) ? SIBELIUS_KEYPAD_DIGITS[Number(cell)] ?? null : SIBELIUS_KEYPAD_SIGNS[cell] ?? null;
    if (event.key === 'Enter') return ENHARMONIC;
    // T is the time signature; the tie is on the keypad.
    const field = ({ T: 'M', Q: 'C', K: 'K', L: 'O' } as const)[name as 'T'];
    if (field) return typed(field);
  }
  if (!event.altKey && name === 'H') return event.shiftKey ? DIMINUENDO : CRESCENDO;
  return null;
}

// Finale for Windows and Mac, "Keyboard shortcuts and special mouse clicks", table "Simple Entry tool"
// (usermanuals.finalemusic.com/FinaleWin/Content/Finale/Keyboard_Shortcuts_and_Special_Mouse_Clicks.htm).
function translateFinale(event: PresetKeyEvent): PresetKeyEvent | null {
  // The printed sign first: on a German keyboard = is Shift+0.
  if (!command(event) && !event.altKey) {
    if (event.code === 'NumpadAdd' || event.code === 'NumpadSubtract') return arrow(event.code === 'NumpadAdd' ? 'Up' : 'Down');
    if (event.code === 'NumpadDivide') return TIE;
    if (event.code === 'Numpad9' && !event.shiftKey) return tuplet(3);
    if (event.key === '=') return SHARP;
    if (event.key === '+') return event.shiftKey ? DOUBLE_SHARP : SHARP;
    // Shift+plus, which a German keyboard prints as a star.
    if (event.key === '*' && event.code === 'BracketRight') return DOUBLE_SHARP;
    if (event.key === '_') return DOUBLE_FLAT;
    if (event.key === '\\') return ENHARMONIC;
  }
  const row = digitRow(event);
  if (row !== null) {
    // Laptop duration keys: Cmd/Ctrl+Option+1..8. The keypad digits already select durations.
    if (command(event)) {
      if (event.altKey && !event.shiftKey) return row >= 1 && row <= 8 ? duration(row) : null;
      return event.shiftKey && !event.altKey && row === 9 ? intervalAbove(9) : null;
    }
    if (event.altKey) {
      // Layers: Shift+Option+1..4. Alt+1..8 gives the selected entry another value.
      if (event.shiftKey) return row >= 1 && row <= 4 ? voice(row) : null;
      return row >= 1 && row <= 8 ? duration(row) : null;
    }
    if (event.shiftKey) return row >= 1 ? intervalBelow(row) : null;
    return row === 0 ? null : row === 9 ? tuplet(3) : intervalAbove(row);
  }

  const vertical = event.key === 'ArrowUp' ? 'Up' : event.key === 'ArrowDown' ? 'Down' : null;
  if (vertical) {
    if (event.shiftKey || (command(event) && event.altKey)) return null;
    return command(event) ? arrow(vertical, { altKey: true }) : arrow(vertical, { altKey: true, shiftKey: true });
  }
  if (event.key === 'Enter' && event.code !== 'NumpadEnter') return command(event) ? null : event.shiftKey || event.altKey ? REST : NO_KEY;
  if (command(event)) return null;
  const name = printedLetter(event);
  if (event.altKey) {
    if (event.shiftKey) return null;
    // The tools for the next note; with Option a Mac prints other signs.
    if (event.key === '=' || event.key === '≠') return SHARP;
    if (event.key === '-' || event.key === '–') return FLAT;
    if (name === 'N') return NATURAL;
    if (name === 'G') return GRACE_NOTE;
    if (name === 'E') return ENHARMONIC;
    return name === 'C' ? typed('C') : name === 'T' ? typed('M') : name === 'K' ? typed('K') : name === 'X' ? EXPRESSION : null;
  }
  if (name === 'N') return event.shiftKey ? NOTE_INPUT : NATURAL;
  if (name === 'T' && event.shiftKey) return NO_KEY;
  if (event.shiftKey) return null;
  if (name === 'X') return EXPRESSION;
  if (name === 'L') return FLIP_STEM;
  return name === 'R' ? TO_REST : null;
}

// The same page, table "Speedy Entry tool". The crossbar is Nex Note's input by duration: arrows choose the pitch, a value writes it.
const SPEEDY_LETTERS: Record<string, PresetKeyEvent> = {
  S: SHARP, F: FLAT, N: NATURAL, X: DOUBLE_SHARP, V: DOUBLE_FLAT, G: GRACE_NOTE, L: FLIP_STEM, T: TIE, R: TO_REST,
};
function translateSpeedy(event: PresetKeyEvent): PresetKeyEvent | null {
  const row = digitRow(event) ?? numpadDigit(event);
  if (command(event)) return null;
  // The crossbar goes by lines and spaces.
  if (plain(event) && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return arrow(event.key === 'ArrowUp' ? 'Up' : 'Down', { altKey: true, shiftKey: true });
  if (!event.altKey) {
    if (event.key === '+' || event.code === 'NumpadAdd') return arrow('Up');
    if (event.key === '-' || event.code === 'NumpadSubtract') return arrow('Down');
    if (event.key === '=') return TIE;
    if (event.key === ';') return GRACE_NOTE;
    if (event.key === '[') return arrow('Left', { metaKey: true });
    if (event.key === ']') return arrow('Right', { metaKey: true });
  }
  if (row !== null && plain(event)) return row === 0 ? canonical('Escape', 'Escape') : row === 9 ? ENHARMONIC : null;
  if (row !== null && event.altKey && !event.shiftKey) return row >= 2 && row <= 8 ? tuplet(row) : null;
  if (event.shiftKey && !event.altKey) {
    const direction = /^Arrow(Up|Down|Left|Right)$/.exec(event.key)?.[1] as 'Up' | 'Down' | 'Left' | 'Right' | undefined;
    // To the staff above or below, to the bar before or after.
    if (direction) return arrow(direction, direction === 'Up' || direction === 'Down' ? { altKey: true } : { metaKey: true });
  }
  if (event.key === 'Backspace' && plain(event)) return TO_REST;
  if (event.key === 'Delete' && plain(event)) return canonical('Delete', 'Delete', { shiftKey: true });
  if (event.key === 'Enter' && plain(event)) return NO_KEY;
  const name = printedLetter(event);
  if (!name || event.altKey) return null;
  // Letters are signs here, never pitches; what is left does nothing.
  if (event.shiftKey) return name === 'N' ? letter('m') : NO_KEY;
  return SPEEDY_LETTERS[name] ?? NO_KEY;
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

const SIBELIUS_COMMAND_KEYS: Record<string, string> = {
  I: 'instruments', M: 'toggle-mixer', 'Cmd+Alt+M': 'toggle-mixer', P: 'playback-toggle', W: 'view-part-toggle', J: 'guitar-bend-2',
  'Shift+T': 'transpose', 'Shift+V': 'voices-exchange-1-2', 'Shift+P': 'view-page-toggle', 'Shift+ArrowUp': 'select-staff-up', 'Shift+ArrowDown': 'select-staff-down',
  'Cmd+D': 'page-setup', 'Cmd+Shift+T': 'concert-pitch', 'Cmd+Shift+H': 'note-hidden', 'Cmd+Alt+G': 'focus-find', 'Cmd+Shift+A': 'select-more',
};
/** Keys of a preset for commands of the Command Center, by the name `chordOf` gives the key (src/score-input/own-keys.ts). */
export const PRESET_COMMAND_KEYS: Record<KeyboardPresetId, Record<string, string>> = {
  nexnote: {},
  musescore: {
    I: 'instruments', F7: 'instruments', F10: 'toggle-mixer', 'Shift+ArrowUp': 'select-staff-up', 'Shift+ArrowDown': 'select-staff-down',
    'Alt+Shift+B': 'insert-bars', 'Cmd+Insert': 'insert-bars',
  },
  sibelius: SIBELIUS_COMMAND_KEYS,
  'sibelius-laptop': SIBELIUS_COMMAND_KEYS,
  finale: { H: 'note-hidden', '/': 'beam-break', 'Alt+0': 'note-duration-128', 'Cmd+Shift+G': 'focus-find', 'Cmd+E': 'view-page-toggle' },
  'finale-speedy': {
    H: 'note-hidden', O: 'note-hidden', '/': 'beam-break', B: 'beam-break', 'Shift+B': 'beam-auto', 'Cmd+Shift+G': 'focus-find', 'Cmd+E': 'view-page-toggle',
  },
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
  if (preset === 'finale-speedy') return translateSpeedy(normalized);
  return null;
}

const SIBELIUS_SHARED_BINDINGS: KeyboardPresetBinding[] = [
  { keys: 'F8 … F12, F7', action: 'preset.keypadLayouts' },
  { keys: 'Alt/Option+1 … 4', action: 'preset.voices' },
  { keys: 'Shift+V', action: 'preset.voicesSwap' },
  { keys: 'H / Shift+H', action: 'preset.hairpins' },
  { keys: 'Space (S, H)', action: 'preset.lineLonger' },
  { keys: 'ArrowUp / ArrowDown', action: 'preset.step' },
  { keys: 'Shift+PageUp / PageDown', action: 'preset.halfStep' },
  { keys: 'T', action: 'preset.time' },
  { keys: 'Q / K / L', action: 'preset.clefKeyLine' },
  { keys: 'I / M', action: 'preset.instrumentsMixer' },
  { keys: 'Cmd/Ctrl+Alt/Option+T / Cmd/Ctrl+R', action: 'preset.tempoRehearsal' },
  { keys: 'Enter', action: 'preset.respell' },
  { keys: 'J', action: 'preset.bend' },
  { keys: 'Shift+T', action: 'preset.transpose' },
  { keys: 'Cmd/Ctrl+Shift+B / Cmd/Ctrl+Backspace', action: 'preset.singleBar' },
  { keys: 'Cmd/Ctrl+Shift+H', action: 'preset.hide' },
  { keys: 'Cmd/Ctrl+Shift+A', action: 'preset.selectMore' },
  { keys: 'Shift+ArrowUp / ArrowDown', action: 'preset.extendStaff' },
  { keys: 'W', action: 'preset.scorePart' },
  { keys: 'Shift+P', action: 'preset.panorama' },
  { keys: 'Cmd/Ctrl+Shift+T', action: 'preset.concertPitch' },
  { keys: 'Cmd/Ctrl+Alt/Option+G', action: 'preset.goToBar' },
  { keys: 'Cmd/Ctrl+D', action: 'preset.pageSetup' },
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
    { keys: 'Shift+1 … 9', action: 'preset.intervalBelow' },
    ...SIBELIUS_SHARED_BINDINGS,
  ],
  'sibelius-laptop': [
    { keys: '1 … 6', action: 'preset.values6' },
    { keys: '7 / 8 / 9', action: 'preset.accidentals' },
    { keys: '0', action: 'preset.rest' },
    { keys: 'Shift+1 … 9', action: 'preset.intervalAbove' },
    { keys: 'Keypad', action: 'preset.asKeypad' },
    ...SIBELIUS_SHARED_BINDINGS,
  ],
  finale: [
    { keys: 'Keypad 1 … 8, Cmd/Ctrl+Option+1 … 8', action: 'preset.values8' },
    { keys: 'Alt/Option+1 … 8', action: 'preset.changeValue' },
    { keys: '1 … 8', action: 'preset.intervalAbove' },
    { keys: 'Shift+1 … 9', action: 'preset.intervalBelow' },
    { keys: '9', action: 'preset.triplet' },
    { keys: '= / +, -, N', action: 'preset.sharpFlatNatural' },
    { keys: 'Shift+= / Shift+-', action: 'preset.doubles' },
    { keys: '\\ / Alt/Option+E', action: 'preset.enharmonic' },
    { keys: 'ArrowUp / ArrowDown', action: 'preset.step' },
    { keys: 'Keypad + / -', action: 'preset.halfStep' },
    { keys: 'Cmd/Ctrl+ArrowUp / ArrowDown', action: 'preset.inChord' },
    { keys: 'Shift+Enter', action: 'preset.rest' },
    { keys: 'R', action: 'preset.toRest' },
    { keys: '/', action: 'preset.beam' },
    { keys: 'L', action: 'preset.flipStem' },
    { keys: 'H', action: 'preset.hide' },
    { keys: 'Option/Alt+G', action: 'preset.grace' },
    { keys: 'Alt/Option+A / Keypad *', action: 'preset.articulationLetter' },
    { keys: 'X / Alt/Option+X', action: 'preset.expression' },
    { keys: 'Option/Alt+C / T / K', action: 'preset.clefTimeKey' },
    { keys: 'Shift+Option/Alt+1 … 4', action: 'preset.layers' },
    { keys: 'Shift+N', action: 'preset.inputToggle' },
    { keys: 'Cmd/Ctrl+Shift+G', action: 'preset.goToBar' },
    { keys: 'Cmd/Ctrl+E', action: 'preset.panorama' },
    { keys: 'A–G, T, .', action: 'preset.finaleSame' },
  ],
  'finale-speedy': [
    { keys: 'Shift+N', action: 'preset.speedyStart' },
    { keys: 'ArrowUp / ArrowDown', action: 'preset.speedyPitch' },
    { keys: '1 … 8', action: 'preset.speedyValue' },
    { keys: 'S / F / N / X / V', action: 'preset.speedySigns' },
    { keys: '+ / -', action: 'preset.halfStep' },
    { keys: '9', action: 'preset.enharmonic' },
    { keys: 'T / =', action: 'preset.tie' },
    { keys: '.', action: 'preset.dot' },
    { keys: 'R / Backspace', action: 'preset.toRest' },
    { keys: 'Delete', action: 'preset.deleteEntry' },
    { keys: '; / G', action: 'preset.grace' },
    { keys: 'Cmd/Ctrl+2 … 8', action: 'preset.tuplets' },
    { keys: '/ / B', action: 'preset.beam' },
    { keys: 'Shift+B', action: 'preset.beamAuto' },
    { keys: 'L', action: 'preset.flipStem' },
    { keys: 'H / O', action: 'preset.hide' },
    { keys: '[ / ]', action: 'preset.nextBar' },
    { keys: 'Shift+ArrowUp / ArrowDown', action: 'preset.otherStaff' },
    { keys: '0', action: 'preset.speedyLeave' },
  ],
};

/** The signs of a Mac keypad stand one key further on in Sibelius, and minus goes back to the first layout. */
const ofMac = (preset: KeyboardPresetId, keys: string) => (preset.startsWith('sibelius') && onMac()
  ? keys.replace('Keypad / * -', 'Keypad = / *').replace(/Keypad ([/*-])/g, (_, sign: string) => `Keypad ${({ '/': '=', '*': '/', '-': '*' } as Record<string, string>)[sign]}`)
  : keys);

/** The keys of a preset, one to a line, in the language of the app. */
export function describeKeyboardPreset(preset: KeyboardPresetId, t: (key: KeyboardPresetTextKey) => string): string {
  const bindings = KEYBOARD_PRESET_BINDINGS[preset];
  if (bindings.length === 0) return t('preset.own');
  return bindings.map((binding) => `${ofMac(preset, binding.keys).replace(/\bKeypad\b/g, t('preset.keypad'))}: ${t(binding.action)}`).join('\n');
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
const lostKeys = (names: string) => Object.fromEntries(names.split(' ').map((name) => [name, '']));
/** Keys of Nex Note that a preset uses for a command, and those behind another sheet of the preset: "F8, Keypad 4". */
const behind = (preset: KeyboardPresetId, sheets: readonly KeySheet[], cell: (name: string) => string): Record<string, string> => ({
  ...Object.fromEntries(Object.keys(PRESET_COMMAND_KEYS[preset]).map((chord) => [chord, ''])),
  ...Object.fromEntries(sheets.flatMap((sheet) => Object.entries(sheet.keys).flatMap(([name, id]) => {
    const found = KEY_COMMANDS.find((entry) => entry.id === id);
    return found ? [[found.shortcut, `${sheet.key}, ${cell(name)}`]] : [];
  }))),
});
const laptopCell = (name: string) => (/^[0-9.]$/.test(name) ? name : `Keypad ${name}`);
const SIBELIUS_LABELS: Record<string, string> = {
  T: 'Keypad Enter', '.': 'Keypad .', '<': 'H', '>': 'Shift+H', 'Shift+V': 'Keypad /', 'Shift+S': 'Keypad *', 'Shift+N': 'Keypad -', J: 'Enter',
  'Alt+Shift+M': 'T', 'Alt+Shift+C': 'Q', 'Alt+Shift+K': 'K', 'Alt+Shift+O': 'L', 'Alt+Shift+T': 'Cmd/Ctrl+Alt/Option+T', 'Cmd+M': 'Cmd/Ctrl+R', 'Cmd+Delete': 'Cmd/Ctrl+Backspace', Insert: 'Cmd/Ctrl+Shift+B',
  ArrowUp: 'Shift+PageUp', ArrowDown: 'Shift+PageDown', 'Alt+Shift+ArrowUp': 'ArrowUp', 'Alt+Shift+ArrowDown': 'ArrowDown',
  ...lostKeys('F8 F9 Q Cmd+Alt+ArrowUp Cmd+Alt+ArrowDown'),
  ...range(1, 4, (digit) => [`Cmd+Alt+${digit}`, `Alt/Option+${digit}`]),
};
const NEX_OCTAVES = (up: string, down: string) => ({
  'Cmd+ArrowUp': up, 'Shift+ArrowUp': up, 'Shift+ArrowUp / Cmd+ArrowUp': up, 'Cmd+ArrowDown': down, 'Shift+ArrowDown': down, 'Shift+ArrowDown / Cmd+ArrowDown': down,
});
/** The key of a preset for an action, by the Nex Note key that a tooltip or a list would name. */
const PRESET_LABELS: Record<KeyboardPresetId, Record<string, string>> = {
  nexnote: {},
  musescore: {
    'Alt+Shift+D': 'Cmd/Ctrl+D', ...NEX_OCTAVES('Cmd/Ctrl+ArrowUp', 'Cmd/Ctrl+ArrowDown'),
    // Taken by the instruments and the dynamics; the two actions have no key there.
    I: '', 'Cmd+D': '', 'Cmd+Shift+H': '',
  },
  sibelius: {
    ...behind('sibelius', SIBELIUS_LAYOUTS, (name) => `Keypad ${name}`), ...SIBELIUS_LABELS, ...NEX_OCTAVES('Cmd/Ctrl+ArrowUp', 'Cmd/Ctrl+ArrowDown'),
    0: 'Keypad 0', '=': 'Keypad 7', '+': 'Keypad 8', '-': 'Keypad 9',
    ...range(2, 7, (digit) => [String(digit), `Keypad ${digit - 1}`]),
    ...range(1, 9, (digit) => [`Alt+${digit}`, String(digit)]), ...range(1, 9, (digit) => [`Alt+Shift+${digit}`, `Shift+${digit}`]), 'Alt+1–9': '1–9',
  },
  'sibelius-laptop': {
    ...behind('sibelius-laptop', SIBELIUS_LAYOUTS, laptopCell), ...SIBELIUS_LABELS, ...NEX_OCTAVES('Cmd/Ctrl+ArrowUp', 'Cmd/Ctrl+ArrowDown'),
    '.': '.', '=': '7', '+': '8', '-': '9', ...range(2, 7, (digit) => [String(digit), String(digit - 1)]),
    ...range(1, 9, (digit) => [`Alt+${digit}`, `Shift+${digit}`]), 'Alt+1–9': 'Shift+1–9',
  },
  finale: {
    ...behind('finale', [], String), ...NEX_OCTAVES('Shift+ArrowUp', 'Shift+ArrowDown'), ...lostKeys('R Enter'),
    '=': 'N', 'Alt+=': 'Shift+=', 'Alt+-': 'Shift+-', N: 'Shift+N', 'Shift+N': 'Alt/Option+A, E', X: 'L', J: '\\', '/': 'Alt/Option+G', 'Cmd+3': '9', 'Alt+Shift+C': 'Alt/Option+C', 'Alt+Shift+M': 'Alt/Option+T', 'Alt+Shift+K': 'Alt/Option+K', 'Alt+Shift+D': 'X', 'Cmd+E': 'X',
    ArrowUp: 'Keypad +', ArrowDown: 'Keypad -', 'Alt+Shift+ArrowUp': 'ArrowUp', 'Alt+Shift+ArrowDown': 'ArrowDown', 'Alt+ArrowUp': 'Cmd/Ctrl+ArrowUp', 'Alt+ArrowDown': 'Cmd/Ctrl+ArrowDown',
    'Alt+1–9': '1–8', ...range(1, 8, (digit) => [`Alt+${digit}`, String(digit)]), 'Alt+9': 'Cmd/Ctrl+Shift+9', ...range(1, 9, (digit) => [`Alt+Shift+${digit}`, `Shift+${digit}`]),
    ...range(1, 8, (digit) => [String(digit), `Keypad ${digit}`]), ...range(1, 4, (digit) => [`Cmd+Alt+${digit}`, `Shift+Alt/Option+${digit}`]),
  },
  'finale-speedy': {
    ...behind('finale-speedy', [], String), ...lostKeys('A B C D E F G H I K N P Q R S V W 0 Enter Shift+S Shift+V Shift+O Shift+N Alt+2 Alt+3 Alt+4 Alt+5 Alt+6 Alt+7 Alt+8 Alt+1–9'),
    '+': 'S', '-': 'F', '=': 'N', 'Alt+=': 'X', 'Alt+-': 'V', '/': 'G', X: 'L', J: '9', M: 'Shift+N', Delete: '', Del: '', 'Shift+Delete': 'Delete',
    ArrowUp: '+', ArrowDown: '-', 'Alt+Shift+ArrowUp': 'ArrowUp', 'Alt+Shift+ArrowDown': 'ArrowDown', 'Alt+ArrowUp': 'Shift+ArrowUp', 'Alt+ArrowDown': 'Shift+ArrowDown',
    ...NEX_OCTAVES('Cmd/Ctrl+ArrowUp', 'Cmd/Ctrl+ArrowDown'),
  },
};

/** The key of the preset for a Nex Note key, also inside a tooltip: "Tie (T)", "Interval: Alt/Option+1–9". */
export function presetShortcutLabel(shortcut: string, preset: KeyboardPresetId = getActiveKeyboardPreset()): string {
  const labels = PRESET_LABELS[preset];
  const named = (text: string) => {
    const label = labels[text.replace(/Cmd\/Ctrl|Ctrl\/Cmd/g, 'Cmd').replace(/Alt\/Option|Option\/Alt|\bOption\b/g, 'Alt').replace(/(?<=\w) (?=[^\s/])/g, '+')];
    return label && ofMac(preset, label);
  };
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

export function isFormControl(target: EventTarget | null): boolean {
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
