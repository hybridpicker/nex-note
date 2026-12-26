import assert from 'node:assert/strict';
import test from 'node:test';
import { channelGainFactor, formatDecibels, keepMixer, meterFill, ofParts, readMixer, updateChannel, type MixerState } from '../lib/playback-mixer.ts';

test('unknown parts play at unity and volume is clamped', () => {
  let state: MixerState = {};
  assert.equal(channelGainFactor(state, 'P1'), 1);
  state = updateChannel(state, 'P1', { volume: 9 });
  assert.equal(channelGainFactor(state, 'P1'), 1.5);
  state = updateChannel(state, 'P1', { volume: -3 });
  assert.equal(channelGainFactor(state, 'P1'), 0);
  assert.equal(channelGainFactor(updateChannel({}, 'P1', { volume: Number.NaN }), 'P1'), 1);
});

test('mute silences a part and solo silences all other parts', () => {
  let state: MixerState = updateChannel({}, 'P1', { mute: true });
  assert.equal(channelGainFactor(state, 'P1'), 0);
  assert.equal(channelGainFactor(state, 'P2'), 1);
  state = updateChannel(state, 'P2', { solo: true });
  assert.equal(channelGainFactor(state, 'P2'), 1);
  assert.equal(channelGainFactor(state, 'P3'), 0);
  assert.equal(channelGainFactor(state, null), 0);
  state = updateChannel(state, 'P1', { solo: true });
  assert.equal(channelGainFactor(state, 'P1'), 0, 'mute still wins over solo');
});

test('volumes read in decibels and a meter covers the last 48 of them', () => {
  assert.deepEqual([1, 0.5, 1.5, 0].map(formatDecibels), ['0 dB', '−6 dB', '+4 dB', '−∞ dB']);
  assert.deepEqual([0, 1, 4, 0.001].map(meterFill), [0, 1, 1, 0]);
  assert.ok(Math.abs(meterFill(10 ** (-24 / 20)) - 0.5) < 1e-9);
});

test('every score keeps its own mixer, and a score that was never mixed has nothing muted', () => {
  const store = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } } });
  try {
    const muted = updateChannel({}, 'part:P1', { mute: true, volume: 0.5 });
    keepMixer('first', muted);
    assert.deepEqual(readMixer('first'), muted);
    assert.deepEqual(readMixer('second'), {});
    assert.deepEqual(readMixer(null), {});
    keepMixer('first', updateChannel(muted, 'part:P1', { mute: false, volume: 1 }));
    assert.deepEqual(readMixer('first'), {});
    store.set('nex-note:mixers', '[["first",{"part:P1":{"volume":"x"}}],7]');
    assert.deepEqual(readMixer('first'), { 'part:P1': { volume: 1, mute: false, solo: false } });
  } finally {
    if (before) Object.defineProperty(globalThis, 'window', before);
    else delete (globalThis as { window?: unknown }).window;
  }
});

test('the solo of a part that was removed does not silence the others', () => {
  const state = updateChannel(updateChannel({}, 'P2', { solo: true }), 'P1', { volume: 0.5 });
  assert.equal(channelGainFactor(state, 'P1'), 0);
  assert.equal(channelGainFactor(ofParts(state, ['P1']), 'P1'), 0.5);
});
