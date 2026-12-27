import type { KeyScript } from './reference-tasks.ts';

/*
 * A script of keys for Nex Note (job-keys.ts) as somebody types it who knows Sibelius or Finale. The tables
 * are written from the documentation and not from `keyboard-preset.ts`, so that a wrong key there shows.
 *
 * - Sibelius First 8.7 Reference Guide, 3.2 Keypad (p. 147 to 149) and "Keyboard shortcuts" (p. 481 to 488)
 * - Finale for Windows and Mac, "Keyboard shortcuts and special mouse clicks" (Simple Entry) and "Metatools"
 *
 * What a program has no documented key for stays Nex Note's key: the search of commands, repeats, lyrics
 * of the second verse, the way to the next staff.
 */
export type ProgramKeys = 'sibelius' | 'sibelius-laptop' | 'finale' | 'finale-laptop';
export const PRESET_OF = { sibelius: 'sibelius', 'sibelius-laptop': 'sibelius-laptop', finale: 'finale', 'finale-laptop': 'finale' } as const;

type Table = Record<string, KeyScript>;
const rows = (from: number, to: number, row: (digit: number) => [string, KeyScript]): Table => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, index) => row(from + index)));

const SIBELIUS_FIELDS: Table = {
  'Alt+Shift+m': ['t'], 'Alt+Shift+k': ['k'], 'Alt+Shift+c': ['q'], 'Alt+Shift+o': ['l'], 'Alt+Shift+t': ['Cmd+Alt+t'], 'Alt+Shift+d': ['Cmd+e'], 'Cmd+m': ['Cmd+r'], 'Cmd+f': ['Cmd+Alt+g'],
  '<': ['h'], '>': ['Shift+h'], 'Alt+Shift+ArrowDown': ['ArrowDown'], ...rows(1, 4, (voice) => [`Cmd+Alt+${voice}`, [`Alt+${voice}`]]),
  // The keypad behind F10, and back.
  'search fermata': ['F10', 'Numpad1', 'F7'],
};
const TABLES: Record<ProgramKeys, Table> = {
  sibelius: {
    ...SIBELIUS_FIELDS, ...rows(2, 7, (value) => [String(value), [`Numpad${value - 1}`]]), 0: ['Numpad0'], '.': ['NumpadDecimal'], '+': ['Numpad8'], '-': ['Numpad9'], '=': ['Numpad7'], t: ['NumpadEnter'],
    'Shift+v': ['NumpadDivide'], 'Shift+s': ['NumpadMultiply'], '/': ['F8', 'NumpadMultiply', 'F7'], ...rows(2, 9, (interval) => [`Alt+${interval}`, [String(interval)]]),
  },
  'sibelius-laptop': {
    // Fn+Enter is the Enter of the keypad on a Mac.
    ...SIBELIUS_FIELDS, ...rows(2, 7, (value) => [String(value), [String(value - 1)]]), '+': ['8'], '-': ['9'], '=': ['7'], t: ['NumpadEnter'],
    'Shift+v': ['Cmd+Shift+k', ...'accent', 'Enter'], 'Shift+s': ['Cmd+Shift+k', ...'staccato', 'Enter'], '/': ['Cmd+Shift+k', ...'grace', 'Enter'],
    'search fermata': ['F10', '1', 'F7'], ...rows(2, 9, (interval) => [`Alt+${interval}`, [`Shift+${interval}`]]),
  },
  finale: {
    n: ['Shift+n'], '+': ['='], 'Alt+ArrowDown': ['Cmd+ArrowDown'], 'Alt+ArrowUp': ['Cmd+ArrowUp'], 'Cmd+e': ['x'], ...rows(1, 8, (value) => [String(value), [`Numpad${value}`]]), 0: ['Numpad0'], '.': ['NumpadDecimal'], '=': ['n'], 'Cmd+3': ['9'],
    ...rows(2, 8, (interval) => [`Alt+${interval}`, [String(interval)]]), ...rows(1, 4, (layer) => [`Cmd+Alt+${layer}`, [`Shift+Alt+${layer}`]]),
    'Alt+Shift+m': ['Alt+t'], 'Alt+Shift+k': ['Alt+k'], 'Alt+Shift+c': ['Alt+c'], 'Alt+Shift+d': ['x'], '<': ['x', '<', 'Enter'], '>': ['x', '>', 'Enter'], 'Cmd+f': ['Cmd+Shift+g'],
    '/': ['Alt+g'], 'Alt+Shift+ArrowDown': ['ArrowDown'], 'Shift+v': ['Alt+a', 'a'], 'Shift+s': ['Alt+a', 's'],
    'Cmd+ArrowUp': ['Shift+ArrowUp'], 'Cmd+ArrowDown': ['Shift+ArrowDown'],
    'search fermata': ['Alt+a', 'f'], 'search trill': ['Alt+a', 't'], 'search mordent': ['Alt+a', 'k'], 'search turn': ['Alt+a', 'j'],
  },
  'finale-laptop': {},
};
TABLES['finale-laptop'] = { ...TABLES.finale, ...rows(1, 8, (value) => [String(value), [`Cmd+Alt+${value}`]]), 0: ['Shift+Enter'], '.': ['.'] };

/** Keys after which text is typed, up to Enter. */
const OPENS = /^(Cmd\+[nfklmet]|Cmd\+Shift\+k|Alt\+Shift\+[a-z])$/;

export function inProgram(script: KeyScript, program: ProgramKeys): KeyScript {
  const table = TABLES[program];
  const out: KeyScript = [];
  for (let index = 0; index < script.length; index += 1) {
    const token = script[index]!;
    if (!OPENS.test(token)) { out.push(...(table[token] ?? [token])); continue; }
    const end = script.indexOf(token === 'Cmd+n' ? 'Cmd+Enter' : 'Enter', index);
    const typed = script.slice(index + 1, end);
    const shortcut = token === 'Cmd+Shift+k' ? table[`search ${typed.join('')}`] : undefined;
    out.push(...(shortcut ?? [...(table[token] ?? [token]), ...typed, script[end]!]));
    index = end;
  }
  return out;
}
