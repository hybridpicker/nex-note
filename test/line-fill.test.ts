import assert from 'node:assert/strict';
import test from 'node:test';

import { squeezeOnLine } from '../src/render-bridge/osmd/line-fill-patches';

const bar = (width: number, squeezable: number) => ({ width, fixed: 2, squeezable });

test('a line that is a little too full before a break of the score is squeezed until it fits', () => {
  assert.deepEqual(squeezeOnLine([bar(20, 10), bar(10, 0), bar(20, 10)], 54), [19, 10, 19]);
});

test('a line that fits, or that would have to be squeezed too much, is left as it is', () => {
  assert.equal(squeezeOnLine([bar(20, 10), bar(20, 10)], 44), null);
  assert.equal(squeezeOnLine([bar(20, 10), bar(20, 10)], 37), null);
  assert.equal(squeezeOnLine([bar(20, 0)], 21), null);
});
