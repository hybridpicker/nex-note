import type { KeyboardPresetId, KeyboardPresetTextKey, PresetKeyEvent } from '@/src/score-input/keyboard-preset';

/*
 * Keys that mean something else for a while: the keypad layouts of Sibelius behind F8 to F12, and the letter
 * that follows Finale's key for an articulation. A sheet names the command of the Command Center for each key.
 *
 * Sources, read on 2026-12-27:
 * - Sibelius First 8.7 Reference Guide (resources.avid.com/SupportFiles/Sibelius/8.7), 3.2 Keypad with the picture of all
 *   six layouts (p. 147 f.), 4.11 beams (p. 239 f.), 4.15 accidentals (p. 249), 4.16 arpeggios, 4.17 articulations,
 *   4.19 jazz articulations, 4.23 tremolos, and the list of keys (p. 481 to 488)
 * - Finale for Windows and Mac, "Metatools", table "Articulation Metatools"
 *   (usermanuals.finalemusic.com/FinaleWin/Content/Finale/ht-metatools.htm)
 *
 * What Nex Note has no function for is left out: 256th and 512th notes, triple dots, tremolos of more than three
 * strokes and between two notes, the buzz roll, a beam that ends or is partly joined, accidentals after a natural.
 */
export interface KeySheet {
  id: string;
  title: KeyboardPresetTextKey;
  /** The key that opens it, as it is shown. */
  key: string;
  /** Closes with the next key. */
  once?: boolean;
  /** Cell of the keypad as Windows names it, or the letter. */
  keys: Readonly<Record<string, string>>;
}

export const SIBELIUS_LAYOUTS: readonly KeySheet[] = [
  { id: 'sibelius-2', title: 'preset.layout.notes', key: 'F8', keys: {
    '/': 'note-appoggiatura', '*': 'key-grace', 8: 'key-duration-breve', 4: 'key-duration-64', 5: 'note-duration-128',
    2: 'note-doubleDot', 0: 'key-bar-rest', '.': 'note-mark-glissando', Enter: 'note-cue',
  } },
  { id: 'sibelius-3', title: 'preset.layout.beams', key: 'F9', keys: {
    7: 'beam-break', 8: 'beam-join', '*': 'beam-none', 1: 'note-mark-tremolo-1', 2: 'note-mark-tremolo-2', 3: 'note-mark-tremolo-3',
  } },
  { id: 'sibelius-4', title: 'preset.layout.articulations', key: 'F10', keys: {
    8: 'articulation-marcato', 4: 'note-mark-stopped', 5: 'note-mark-up-bow', 6: 'note-mark-down-bow', 1: 'articulation-fermata',
    0: 'articulation-none', '.': 'note-mark-open-string',
  } },
  { id: 'sibelius-5', title: 'preset.layout.jazz', key: 'F11', keys: {
    '/': 'note-mark-arpeggio', '*': 'note-mark-arpeggio-up', '-': 'note-mark-arpeggio-down',
    7: 'note-mark-scoop', 8: 'note-mark-falloff', 9: 'note-mark-doit', 5: 'note-mark-plop',
    1: 'bar-repeat-1', 2: 'bar-repeat-2', 4: 'bar-repeat-4',
  } },
  { id: 'sibelius-6', title: 'preset.layout.accidentals', key: 'F12', keys: {
    '/': 'key-double-sharp', '*': 'key-double-flat', 7: 'key-natural', 8: 'key-sharp', 9: 'key-flat',
  } },
];

export const FINALE_ARTICULATIONS: KeySheet = {
  id: 'finale-articulations', title: 'preset.layout.articulations', key: 'Alt/Option+A', once: true, keys: {
    S: 'articulation-staccato', A: 'articulation-accent', E: 'articulation-tenuto', V: 'articulation-marcato', X: 'articulation-marcato',
    F: 'articulation-fermata', T: 'note-mark-trill-mark', K: 'note-mark-mordent', J: 'note-mark-turn', U: 'note-mark-up-bow', D: 'note-mark-down-bow',
    O: 'note-mark-open-string', R: 'note-mark-arpeggio', B: 'note-mark-breath-mark', C: 'note-mark-caesura',
  },
};

/** On a Mac the keypad has `=` beside Clear, so the signs stand one key further on (p. 481: "> . — : / * - on Windows, = / * on a Mac"). */
const MAC_OPERATORS: Record<string, string> = { NumpadEqual: '/', NumpadDivide: '*', NumpadMultiply: '-' };
const OPERATORS: Record<string, string> = { NumpadDivide: '/', NumpadMultiply: '*', NumpadSubtract: '-' };

/** The cell of the Sibelius keypad under a key, by the names of the Windows keypad; on the laptop preset the digits stand for it. */
export function sibeliusCell(event: PresetKeyEvent, laptop: boolean, mac: boolean): string | null {
  const digit = /^(Numpad|Digit)([0-9])$/.exec(event.code);
  if (digit) return digit[1] === 'Numpad' || laptop ? digit[2]! : null;
  if (event.code === 'NumpadDecimal') return '.';
  if (event.code === 'NumpadEnter') return 'Enter';
  if (laptop && event.key === '.') return '.';
  return (mac ? MAC_OPERATORS : OPERATORS)[event.code] ?? null;
}

/** What is printed on the key of a cell. */
export function cellLabel(sheet: KeySheet, cell: string, mac = onMac()): string {
  return mac && !sheet.once ? ({ '/': '=', '*': '/', '-': '*' } as Record<string, string>)[cell] ?? cell : cell;
}

/** The sheets of a preset. */
export const sheetsOf = (preset: KeyboardPresetId): readonly KeySheet[] => (
  preset.startsWith('sibelius') ? SIBELIUS_LAYOUTS : preset === 'finale' ? [FINALE_ARTICULATIONS] : []
);

let macKeypad: boolean | undefined;
/** Whether the keypad is one of a Mac. */
export function onMac(): boolean {
  return macKeypad ??= typeof navigator !== 'undefined' && /mac/i.test(navigator.platform ?? '');
}
/** For the tests, which run on every system. */
export function setMacKeypad(mac: boolean | undefined) {
  macKeypad = mac;
}

export type SheetPress =
  /** Another sheet is open from now on, or none. */
  | { sheet: KeySheet | null }
  /** The key belongs to the open sheet: its command, or nothing. */
  | { command: string | null; sheet: KeySheet | null };

const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'AltGraph', 'Control', 'Meta', 'CapsLock', 'Fn', 'Dead']);

/** What a key does to the sheets of a preset, or null when it is none of theirs. */
export function pressOnSheet(preset: KeyboardPresetId, open: KeySheet | null, event: PresetKeyEvent, mac = onMac()): SheetPress | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  const command = event.metaKey || event.ctrlKey;
  if (preset === 'sibelius' || preset === 'sibelius-laptop') {
    if (command || event.altKey) return null;
    const layout = /^F(7|8|9|10|11|12)$/.exec(event.key)?.[1];
    if (layout && !event.shiftKey) return { sheet: SIBELIUS_LAYOUTS[Number(layout) - 8] ?? null };
    if (event.code === 'NumpadAdd') return { sheet: event.shiftKey ? null : SIBELIUS_LAYOUTS[open ? SIBELIUS_LAYOUTS.indexOf(open) + 1 : 0] ?? null };
    if (mac && event.code === 'NumpadSubtract') return { sheet: null };
    const cell = open && !event.shiftKey ? sibeliusCell(event, preset === 'sibelius-laptop', mac) : null;
    return cell ? { command: open!.keys[cell] ?? null, sheet: open } : null;
  }
  if (preset === 'finale') {
    const letter = event.key.length === 1 && /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : /^Key([A-Z])$/.exec(event.code)?.[1] ?? null;
    const asks = !command && !event.shiftKey && (event.altKey ? letter === 'A' : event.code === 'NumpadMultiply');
    if (asks) return { sheet: open ? null : FINALE_ARTICULATIONS };
    if (!open || command || event.altKey) return null;
    if (event.key === 'Escape') return { sheet: null };
    return letter ? { command: open.keys[letter] ?? null, sheet: null } : null;
  }
  return null;
}

/** Told on the window when a sheet opens or closes. */
export const KEY_SHEET_EVENT = 'nex-note:key-sheet';
let openSheet: KeySheet | null = null;

export const getKeySheet = () => openSheet;

export function setKeySheet(sheet: KeySheet | null) {
  if (sheet === openSheet) return;
  openSheet = sheet;
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(KEY_SHEET_EVENT));
}
