import assert from 'node:assert/strict';
import test from 'node:test';

import { encodeWav } from '../lib/wav';

test('a WAV file names its size, rate and channels, and interleaves left and right', () => {
  const file = encodeWav([Float32Array.of(0, 1, -2), Float32Array.of(0.5, -1, 0)], 44100);
  const view = new DataView(file.buffer);
  const text = (from: number) => String.fromCharCode(...file.slice(from, from + 4));
  assert.deepEqual([text(0), text(8), text(12), text(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.deepEqual([view.getUint32(4, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(40, true), file.length], [48, 2, 44100, 12, 56]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((index) => view.getInt16(44 + index * 2, true)), [0, 16384, 32767, -32767, -32767, 0]);
});
