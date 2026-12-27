import assert from 'node:assert/strict';
import test from 'node:test';

import { tieHeight } from '../src/render-bridge/osmd/tie-patches.ts';

/* PG67 of docs/first-class-editor-ledger.md: a tie over a bar was flat and lay on a line of the staff. */
test('a short tie keeps its height, a long one rises further', () => {
  assert.equal(tieHeight(4, 1.3, true), 0.6);
  assert.ok(tieHeight(12, -2, true) > 0.9);
  assert.equal(tieHeight(60, -2, true), 1.3);
});

test('the middle of a long tie keeps off the lines of the staff', () => {
  for (const up of [true, false]) {
    for (let length = 6; length < 40; length += 1) {
      for (const ends of [-0.7, 0.3, 0.8, 1.3, 1.8, 2.7, 3.7, 4.7]) {
        const middle = ends + (up ? -1 : 1) * (tieHeight(length, ends, up) - 0.1);
        const line = Math.round(middle);
        if (line < 0 || line > 4) continue;
        assert.ok(Math.abs(middle - line) > 0.249, `length ${length}, ends ${ends}: ${middle.toFixed(2)}`);
      }
    }
  }
});
