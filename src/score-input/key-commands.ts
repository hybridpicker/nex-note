import type { PresetKeyEvent } from '@/src/score-input/keyboard-preset';

/** What so far could only be done with a key: it gets a name, so that it can be found and given another key. */
const command = (id: string, title: string, shortcut: string, key: string, code = '', held: Partial<PresetKeyEvent> = {}) => ({
  id: `key-${id}`, title, shortcut,
  event: { key, code, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...held },
});
const letter = (id: string, title: string, name: string) => command(id, title, name, name.toLowerCase(), `Key${name}`);

export const KEY_COMMANDS = [
  ...(['64', '32', '16', '8', '4', '2', '1', 'breve'] as const).map((value, index) => command(`duration-${value}`, `note.duration.${value}`, String(index + 1), String(index + 1), `Digit${index + 1}`)),
  command('dot', 'note.dotted', '.', '.', 'Period'),
  letter('halve', 'command.key.halve', 'Q'),
  letter('double', 'command.key.double', 'W'),
  command('flat', 'note.flat', '-', '-'),
  command('natural', 'note.natural', '=', '='),
  command('sharp', 'note.sharp', '+', '+'),
  command('double-flat', 'note.doubleFlat', 'Alt+-', '-', '', { altKey: true }),
  command('double-sharp', 'note.doubleSharp', 'Alt+=', '=', '', { altKey: true }),
  letter('respell', 'command.key.respell', 'J'),
  letter('flip-stem', 'command.key.flipStem', 'X'),
  letter('hide', 'command.key.hide', 'V'),
  command('grace', 'note.grace', '/', '/'),
  letter('repeat', 'command.key.repeat', 'R'),
  command('bar-rest', 'command.key.barRest', 'Cmd+Shift+Delete', 'Delete', 'Delete', { metaKey: true, shiftKey: true }),
  command('octave-up', 'insp.octaveUp', 'Cmd+ArrowUp', 'ArrowUp', 'ArrowUp', { metaKey: true }),
  command('octave-down', 'insp.octaveDown', 'Cmd+ArrowDown', 'ArrowDown', 'ArrowDown', { metaKey: true }),
  command('row-start', 'command.key.rowStart', 'Shift+Home', 'Home', 'Home', { shiftKey: true }),
  command('row-end', 'command.key.rowEnd', 'Shift+End', 'End', 'End', { shiftKey: true }),
  command('chord-top', 'command.key.chordTop', 'Cmd+Alt+ArrowUp', 'ArrowUp', 'ArrowUp', { metaKey: true, altKey: true }),
  command('chord-bottom', 'command.key.chordBottom', 'Cmd+Alt+ArrowDown', 'ArrowDown', 'ArrowDown', { metaKey: true, altKey: true }),
];
