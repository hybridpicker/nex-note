import { getActiveKeyboardPreset, KEYBOARD_PRESET_EVENT, PRESET_COMMAND_KEYS, presetShortcutLabel, type KeyboardPresetId, type PresetKeyEvent } from '@/src/score-input/keyboard-preset';
import { cellLabel, sheetsOf } from '@/src/score-input/key-sheets';
import { shortcutCharacter, shortcutLetter, type KeyboardLayoutContext } from '@/src/score-input/keyboard-layout';

/**
 * Keys somebody chose for themselves, on top of the preset: a command of the Command Center and its key
 * ("Cmd+Alt+K", "Shift+F5", "Keypad 7"). A key belongs to one command, and it goes before whatever the
 * preset does with it.
 */
export type OwnKeys = Record<string, string>;

export const OWN_KEYS_STORAGE_KEY = 'nex-note.ownKeys';
const FILE_KIND = 'nex-note-keys';

const MODIFIERS = new Set(['Shift', 'Alt', 'AltGraph', 'Control', 'Meta', 'CapsLock', 'Fn', 'Dead', 'Process', 'Unidentified']);
const KEYPAD: Record<string, string> = { Decimal: '.', Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Enter: 'Enter', Equal: '=' };

/** The name of a pressed key, or null while only modifiers are held. */
export function chordOf(event: PresetKeyEvent, layout?: KeyboardLayoutContext): string | null {
  if (MODIFIERS.has(event.key)) return null;
  const held = [event.metaKey || event.ctrlKey ? 'Cmd' : '', event.altKey ? 'Alt' : ''];
  const keypad = /^Numpad(\w+)$/.exec(event.code ?? '')?.[1];
  const digit = /^Digit(\d)$/.exec(event.code ?? '')?.[1];
  const letter = shortcutLetter(event);
  let shift = event.shiftKey;
  let name: string;
  if (keypad) name = `Keypad ${KEYPAD[keypad] ?? keypad}`;
  else if (letter) name = letter;
  else if (digit) name = digit;
  else if (event.key === ' ') name = 'Space';
  else if (event.key.length === 1) {
    // The sign itself says whether Shift was needed, which differs from layout to layout.
    name = shortcutCharacter(event, layout);
    shift = false;
  } else name = event.key;
  return [...held, shift ? 'Shift' : '', name].filter(Boolean).join('+');
}

const SYSTEM = new Set(['Cmd+Q', 'Cmd+W', 'Cmd+H', 'Cmd+M', 'Cmd+C', 'Cmd+V', 'Cmd+X', 'Cmd+Z', 'Cmd+Shift+Z', 'Cmd+A', 'Cmd+S', 'Cmd+O', 'Cmd+N', 'Cmd+P', 'Cmd+R', 'Cmd+K']);

/** Keys that cannot be given away: they close and walk through dialogs, or the system takes them first. */
export function isReservedChord(chord: string) {
  return SYSTEM.has(chord) || /(^|\+)(Escape|Tab)$/.test(chord) || chord === 'Enter' || chord === 'Space';
}

/** The keys a list names for a command, in the spelling of `chordOf`: "Cmd/Ctrl+Shift+Z / Cmd/Ctrl+Y" are two. */
export function chordsOfLabel(label: string): string[] {
  return label.replace(/Cmd\/Ctrl|Ctrl\/Cmd|\bCtrl\b/g, 'Cmd').replace(/Alt\/Option|Option\/Alt|\bOption\b/g, 'Alt')
    .split(/\s+(?:\/|or|,)\s+/).map((part) => {
      const keys = part.trim().replace(/\bKeypad\+/g, 'Keypad ').split(/\+(?=.)/);
      const last = keys.pop() ?? '';
      const order = ['Cmd', 'Alt', 'Shift'].filter((name) => keys.includes(name));
      return [...order, last.length === 1 ? last.toUpperCase() : last].join('+');
    }).filter(Boolean);
}

export interface KeyedCommand {
  id: string;
  title: string;
  shortcut?: string;
  /** The shortcut is the key itself, somebody's own or one of the preset, and not Nex Note's key for the action. */
  literalKey?: boolean;
}

const keysOf = (command: KeyedCommand) => chordsOfLabel(command.literalKey ? command.shortcut ?? '' : presetShortcutLabel(command.shortcut ?? ''));

/** The command a key belongs to: the one somebody gave it to, else the one the preset has it for. */
export function commandOfChord(chord: string, own: OwnKeys, preset: KeyboardPresetId = getActiveKeyboardPreset()): string | null {
  const mine = Object.entries(own).find(([, key]) => key === chord)?.[0];
  if (mine) return mine;
  // A command that got another key gives the one of the preset back.
  const given = PRESET_COMMAND_KEYS[preset][chord];
  return given && !own[given] ? given : null;
}

/** What a key does now: the title of the command that has it, or 'note' for the letters of the notes. */
export function commandWithKey(chord: string, commands: KeyedCommand[], own: OwnKeys, except?: string): string | null {
  const mine = Object.entries(own).find(([id, key]) => key === chord && id !== except);
  if (mine) return commands.find((command) => command.id === mine[0])?.title ?? mine[0];
  if (/^(Shift\+)?[A-H]$/.test(chord) && !commands.some((command) => keysOf(command).includes(chord))) return 'note';
  return commands.find((command) => (
    command.id !== except && !own[command.id] && keysOf(command).includes(chord)
  ))?.title ?? null;
}

/** The commands with the keys that work now: an own key replaces the printed one, and a key given away is no longer named. */
export function withOwnKeys<T extends KeyedCommand>(commands: T[], own: OwnKeys): Array<T & { ownKey?: string }> {
  const ownChords = new Set(Object.values(own));
  const presetKeys = Object.entries(PRESET_COMMAND_KEYS[getActiveKeyboardPreset()]).filter(([chord, id]) => !ownChords.has(chord) && !own[id]);
  const taken = new Set([...ownChords, ...presetKeys.map(([chord]) => chord)]);
  if (taken.size === 0) return commands;
  // What only another keypad layout or letter has: "F10, Keypad 4".
  const onSheets = new Map(sheetsOf(getActiveKeyboardPreset()).flatMap((sheet) => Object.entries(sheet.keys).map(([cell, id]) => (
    [id, `${sheet.key}, ${sheet.once ? '' : 'Keypad '}${cellLabel(sheet, cell)}`] as const
  ))));
  return commands.map((command) => {
    const ownKey = own[command.id];
    if (ownKey) return { ...command, shortcut: ownKey, ownKey, literalKey: true };
    const given = presetKeys.filter(([, id]) => id === command.id).map(([chord]) => chord);
    if (given.length > 0) return { ...command, shortcut: given.join(' / '), literalKey: true };
    const sheetKey = onSheets.get(command.id);
    if (!command.shortcut) return sheetKey ? { ...command, shortcut: sheetKey, literalKey: true } : command;
    const keys = keysOf(command);
    const lost = keys.length > 0 ? keys.every((chord) => taken.has(chord)) : !presetShortcutLabel(command.shortcut);
    return lost ? { ...command, shortcut: sheetKey, literalKey: Boolean(sheetKey) } : command;
  });
}

function clean(value: unknown): OwnKeys {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const seen = new Set<string>();
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => {
    const [id, chord] = entry;
    if (typeof chord !== 'string' || !id || id.length > 80 || !chord || chord.length > 40 || isReservedChord(chord) || seen.has(chord)) return false;
    seen.add(chord);
    return true;
  }));
}

let active: OwnKeys | null = null;

export function getOwnKeys(): OwnKeys {
  if (active) return active;
  try {
    active = clean(JSON.parse((typeof localStorage === 'undefined' ? null : localStorage.getItem(OWN_KEYS_STORAGE_KEY)) ?? '{}'));
  } catch {
    active = {};
  }
  return active;
}

export function setOwnKeys(keys: OwnKeys) {
  active = clean(keys);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(OWN_KEYS_STORAGE_KEY, JSON.stringify(active));
  } catch {
    // Without storage the keys last for this session.
  }
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(KEYBOARD_PRESET_EVENT));
}

/** Gives a command its key and takes it from the command that had it; null gives the printed key back. */
export function assignKey(own: OwnKeys, id: string, chord: string | null): OwnKeys {
  const rest = Object.fromEntries(Object.entries(own).filter(([other, key]) => other !== id && key !== chord));
  return chord ? { ...rest, [id]: chord } : rest;
}

export function ownKeysFile(own: OwnKeys) {
  return JSON.stringify({ kind: FILE_KIND, version: 1, keys: own }, null, 2);
}

/** The keys of a file, or null when it is another file. */
export function readOwnKeysFile(text: string): OwnKeys | null {
  try {
    const file = JSON.parse(text) as { kind?: unknown; keys?: unknown };
    return file?.kind === FILE_KIND ? clean(file.keys) : null;
  } catch {
    return null;
  }
}

let capturing = false;
/** While a new key is being pressed no other handler may act on it. */
export const setCapturingKey = (on: boolean) => { capturing = on; };
export const isCapturingKey = () => capturing;
