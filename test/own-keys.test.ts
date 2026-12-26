import assert from 'node:assert/strict';
import test from 'node:test';
import { assignKey, chordOf, chordsOfLabel, commandWithKey, isReservedChord, ownKeysFile, readOwnKeysFile, withOwnKeys } from '../src/score-input/own-keys.ts';

const press = (key: string, code: string, held: Partial<Record<'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey', boolean>> = {}) => chordOf({ key, code, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...held });
const COMMANDS = [
  { id: 'tie', title: 'Tie', shortcut: 'T' },
  { id: 'redo', title: 'Redo', shortcut: 'Cmd/Ctrl+Shift+Z / Cmd/Ctrl+Y' },
  { id: 'breath', title: 'Breath mark' },
];

test('a pressed key has one name on every layout', () => {
  assert.equal(press('k', 'KeyK'), 'K');
  assert.equal(press('z', 'KeyY'), 'Z', 'the printed letter of a German keyboard');
  assert.equal(press('˚', 'KeyK', { altKey: true }), 'Alt+K', 'not the sign Option types on a Mac');
  assert.equal(press('K', 'KeyK', { ctrlKey: true, shiftKey: true }), 'Cmd+Shift+K');
  assert.equal(press('/', 'Digit7', { shiftKey: true }), 'Shift+7');
  assert.equal(press(';', 'Comma', { shiftKey: true }), ';');
  assert.equal(press('7', 'Numpad7'), 'Keypad 7');
  assert.equal(press('F5', 'F5', { shiftKey: true }), 'Shift+F5');
  assert.equal(press('Shift', 'ShiftLeft', { shiftKey: true }), null);
});

test('the printed keys of a list are read the same way', () => {
  assert.deepEqual(chordsOfLabel('Cmd/Ctrl+Shift+Z / Cmd/Ctrl+Y'), ['Cmd+Shift+Z', 'Cmd+Y']);
  assert.deepEqual(chordsOfLabel('Shift+Alt/Option+k'), ['Alt+Shift+K']);
  assert.deepEqual(['+', '/', '<', 'Cmd++'].flatMap(chordsOfLabel), ['+', '/', '<', 'Cmd++']);
});

test('a key that is in use is named, and moves with its command', () => {
  assert.equal(commandWithKey('T', COMMANDS, {}), 'Tie');
  assert.equal(commandWithKey('Cmd+Y', COMMANDS, {}), 'Redo');
  assert.equal(commandWithKey('B', COMMANDS, {}), 'note');
  assert.equal(commandWithKey('F5', COMMANDS, {}), null);
  const own = assignKey({}, 'breath', 'T');
  assert.equal(commandWithKey('T', COMMANDS, own, 'tie'), 'Breath mark');
  assert.deepEqual(withOwnKeys(COMMANDS, own).map((command) => command.shortcut), [undefined, 'Cmd/Ctrl+Shift+Z / Cmd/Ctrl+Y', 'T']);
  assert.deepEqual(assignKey(own, 'tie', 'T'), { tie: 'T' });
  assert.deepEqual(assignKey(own, 'breath', null), {});
});

test('keys of the system stay with it', () => {
  for (const chord of ['Cmd+Q', 'Escape', 'Shift+Tab', 'Space', 'Enter']) assert.ok(isReservedChord(chord), chord);
  for (const chord of ['Shift+Enter', 'Cmd+Alt+Q', 'K']) assert.ok(!isReservedChord(chord), chord);
});

test('keys go into a file and come back; another file is refused', () => {
  const own = { breath: 'Alt+B', tie: 'Keypad Enter' };
  assert.deepEqual(readOwnKeysFile(ownKeysFile(own)), own);
  assert.deepEqual(readOwnKeysFile('{"kind":"nex-note-keys","keys":{"a":"K","b":"K","c":3,"d":"Cmd+Q"}}'), { a: 'K' });
  assert.equal(readOwnKeysFile('{"keys":{"a":"K"}}'), null);
  assert.equal(readOwnKeysFile('no'), null);
});
