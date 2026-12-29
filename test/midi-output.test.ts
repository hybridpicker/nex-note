import assert from 'node:assert/strict';
import test from 'node:test';
import { createMidiClock, createMidiOutputPlayer, defaultChannel, findOutput, isMidiEcho, keepRouting, readRouting, type MidiOutputPort } from '../lib/midi-output';
import { newSlot } from '../lib/expression-map';

type Sent = { at: number; data: number[] };

function stage() {
  let time = 1000;
  const sent: Sent[] = [];
  const port: MidiOutputPort = { id: 'out', name: 'Bus 1', send: (data, at) => { sent.push({ at: at ?? time, data }); } };
  const player = createMidiOutputPlayer(() => time);
  /** What the other program receives, in the order of time. */
  const heard = () => [...sent].map((entry, index) => ({ ...entry, index })).sort((a, b) => a.at - b.at || a.index - b.index).map(({ at, data }) => [at, ...data]);
  return { port, player, sent, heard, set time(value: number) { time = value; }, run(until: number) { for (; time < until; time += 25) player.flush(); } };
}
const note = (port: MidiOutputPort, key: number, onMs: number, offMs: number, more = {}) => ({ port, part: 'P1', channel: 1, key, velocity: 80, onMs, offMs, ...more });

test('notes go out at their exact time, and no sooner than needed', () => {
  const s = stage();
  s.player.note(note(s.port, 60, 1200, 1700));
  s.player.flush();
  assert.deepEqual(s.sent, [], 'a note that is due later can still be taken back');
  s.run(2000);
  assert.deepEqual(s.heard(), [[1200, 0x90, 60, 80], [1700, 0x80, 60, 0]]);
});

test('stop ends every note that has begun or was handed over, and forgets the rest', () => {
  const s = stage();
  s.player.note(note(s.port, 60, 1000, 3000));
  s.player.note(note(s.port, 64, 1050, 3000));
  s.player.note(note(s.port, 67, 2000, 3000));
  s.player.flush();
  s.time = 1010;
  s.player.stop();
  s.run(4000);
  assert.deepEqual(s.heard(), [[1000, 0x90, 60, 80], [1010, 0x80, 60, 0], [1050, 0x90, 64, 80], [1051, 0x80, 64, 0]]);
});

test('one part can be silenced alone', () => {
  const s = stage();
  s.player.note(note(s.port, 60, 1000, 1500));
  s.player.note(note(s.port, 48, 1000, 1500, { part: 'P2', channel: 2 }));
  s.player.flush();
  s.time = 1100;
  s.player.stop('P2');
  s.run(2000);
  assert.deepEqual(s.heard().filter((entry) => (entry[1]! & 0xf0) === 0x80), [[1100, 0x81, 48, 0], [1500, 0x80, 60, 0]]);
});

test('a repeated key is let go before it is struck again', () => {
  const s = stage();
  s.player.note(note(s.port, 60, 1000, 1500));
  s.player.note(note(s.port, 60, 1400, 1900));
  s.run(2200);
  assert.deepEqual(s.heard(), [[1000, 0x90, 60, 80], [1399, 0x80, 60, 0], [1400, 0x90, 60, 80], [1900, 0x80, 60, 0]]);
});

test('the articulation is switched before the first note that needs it, and only then', () => {
  const s = stage();
  const long = newSlot('long', 'Long', ['long'], [{ type: 'note', key: 24, velocity: 100 }]);
  const short = newSlot('short', 'Short', ['staccato'], [{ type: 'cc', controller: 32, value: 40 }, { type: 'program', program: 5 }]);
  for (const [index, slot] of [long, long, short].entries()) s.player.note(note(s.port, 60 + index, 1200 + index * 200, 1390 + index * 200, { slot }));
  s.run(2000);
  assert.deepEqual(s.heard(), [
    [1190, 0x90, 24, 100], [1195, 0x80, 24, 0], [1200, 0x90, 60, 80], [1390, 0x80, 60, 0],
    [1400, 0x90, 61, 80], [1590, 0x80, 61, 0], [1590, 0xb0, 32, 40], [1590, 0xc0, 5], [1600, 0x90, 62, 80], [1790, 0x80, 62, 0],
  ]);
});

test('two articulations at the same moment do not take each other’s switch', () => {
  const s = stage();
  const long = newSlot('long', 'Long', ['long'], [{ type: 'cc', controller: 32, value: 1 }]);
  const short = newSlot('short', 'Short', ['staccato'], [{ type: 'cc', controller: 32, value: 40 }]);
  s.player.note(note(s.port, 60, 1200, 1700, { slot: long }));
  s.player.note(note(s.port, 72, 1200, 1300, { slot: short }));
  s.run(2000);
  assert.deepEqual(s.heard().slice(0, 4), [[1190, 0xb0, 32, 1], [1200, 0x90, 60, 80], [1201, 0xb0, 32, 40], [1202, 0x90, 72, 80]]);
});

test('an offset sends the note early and leaves its end; the factors, limits, channel and transposition of the slot apply', () => {
  const s = stage();
  s.player.note(note(s.port, 60, 1500, 2000, { slot: { ...newSlot('legato', 'Legato'), offsetMs: -330, channel: 4, transpose: 12, velocityFactor: 2, maxVelocity: 100 } }));
  s.player.note(note(s.port, 60, 2500, 3000, { slot: { ...newSlot('short', 'Short'), lengthFactor: 0.5 } }));
  s.run(3200);
  assert.deepEqual(s.heard(), [[1170, 0x93, 72, 100], [2000, 0x83, 72, 0], [2500, 0x90, 60, 80], [2750, 0x80, 60, 0]]);
});

test('a controller is sent when its value changes, and again after a stop', () => {
  const s = stage();
  for (const value of [80, 80, 81]) s.player.controller(s.port, 1, 1, value);
  s.player.stop();
  s.player.controller(s.port, 1, 1, 81);
  assert.deepEqual(s.sent.map(({ data }) => data), [[0xb0, 1, 80], [0xb0, 1, 81], [0xb0, 1, 81]]);
});

test('a port that is gone does not end the playback', () => {
  const player = createMidiOutputPlayer(() => 1000);
  const port: MidiOutputPort = { id: 'gone', name: 'Gone', send: () => { throw new Error('InvalidStateError'); } };
  player.note(note(port, 60, 1000, 1100));
  assert.doesNotThrow(() => { player.flush(); player.stop(); });
});

test('what comes back over a virtual cable is known as an echo for a moment', () => {
  const s = stage();
  s.player.note(note(s.port, 60, 1000, 1010));
  s.player.flush();
  assert.equal(isMidiEcho('Bus 1', 1050), true);
  assert.equal(isMidiEcho('Bus 1', 1500), false);
  assert.equal(isMidiEcho('Another', 1050), false);
});

test('an output is found by its id, else by its name; a disconnected one is not there', () => {
  const route = { portId: 'a', portName: 'Apple Bus 1', channel: 1 };
  assert.equal(findOutput([{ id: 'a', name: 'x' }], route)?.id, 'a');
  assert.equal(findOutput([{ id: 'new', name: 'Bus 1', manufacturer: 'Apple' }], route)?.id, 'new');
  assert.equal(findOutput([{ id: 'a', name: 'x', state: 'disconnected' }], route), null);
});

test('parts get one channel after the other and leave 10 to the drums', () => {
  assert.deepEqual(Array.from({ length: 17 }, (_, index) => defaultChannel(index, false)), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 1, 2]);
  assert.equal(defaultChannel(3, true), 10);
});

test('the routing of a score is kept on the device, and nonsense in the storage is dropped', () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { window: { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } } } });
  try {
    const routing = { P1: { portId: 'a', portName: 'Bus 1', channel: 3, mapId: 'm' } };
    keepRouting('score', routing);
    keepRouting('other', { P1: { portId: 'b', portName: 'Bus 2', channel: 1 } });
    assert.deepEqual(readRouting('score'), routing);
    assert.deepEqual(readRouting(null), {});
    keepRouting('score', {});
    assert.deepEqual(readRouting('score'), {});
    store.set('nex-note:midi-routing', JSON.stringify([['score', { P1: { portId: 'a', portName: 'x', channel: 99 }, P2: null, P3: { channel: 1 } }]]));
    assert.deepEqual(readRouting('score'), { P1: { portId: 'a', portName: 'x', channel: 16 } });
    store.set('nex-note:midi-routing', '{broken');
    assert.deepEqual(readRouting('score'), {});
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

test('the clock of the messages is steady although the audio time moves in blocks and the heard time wanders', () => {
  const clock = createMidiClock();
  assert.equal(clock.messageMs(1), null);
  const BLOCK = 512 / 48_000;
  const contextAt = (nowMs: number) => Math.floor((nowMs - 1000) / 1000 / BLOCK) * BLOCK;
  let now = 5000;
  for (let reading = 0; reading < 8; reading += 1, now += 4.7) clock.read(contextAt(now), now);
  clock.setHeard((now - 1000 - 40) / 1000, now);
  const first = clock.messageMs(10)!;
  assert.ok(Math.abs(first - (11_000 + 40)) < 3, `heard at ${first}`);
  for (let tick = 0; tick < 400; tick += 1, now += 25.3) {
    clock.read(contextAt(now), now);
    assert.ok(Math.abs(clock.messageMs(10)! - first) < 3);
  }
  // The sound stood still for 100 ms: the messages follow it within a second.
  for (let tick = 0; tick < 30; tick += 1, now += 25) clock.read(contextAt(now - 100), now);
  assert.ok(Math.abs(clock.messageMs(10)! - first - 100) < 3);
  clock.clear();
  assert.equal(clock.messageMs(10), null);
});
