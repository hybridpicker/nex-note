import assert from 'node:assert/strict';
import test from 'node:test';

import { barsOnPage, continuousStretches, indexAt, type DrawnBar } from '../src/layout/navigator-entries.ts';

/** Bars of 100 × 50 in rows of four, each drawn on two staves. */
const drawn = (count: number, perRow = 4): DrawnBar[] => Array.from({ length: count }, (_, index) => index).flatMap((index) => [0, 60].map((staff) => ({
  measureNumber: index + 1,
  box: { x: (index % perRow) * 100, y: Math.floor(index / perRow) * 200 + staff, width: 100, height: 50 },
})));

test('a continuous view is offered in stretches of three systems', () => {
  assert.deepEqual(continuousStretches(drawn(18)).map(({ fromBar, toBar }) => [fromBar, toBar]), [[1, 12], [13, 18]]);
  assert.deepEqual(continuousStretches(drawn(18))[0]!.box, { x: 0, y: 0, width: 400, height: 510 });
});

test('one long system is offered in stretches of eight bars', () => {
  assert.deepEqual(continuousStretches(drawn(10, 10)).map(({ fromBar, toBar }) => [fromBar, toBar]), [[1, 8], [9, 10]]);
  assert.deepEqual(continuousStretches([]), []);
});

test('the bars of a page are those drawn on it', () => {
  assert.deepEqual(barsOnPage(drawn(12), { x: 0, y: 200, width: 400, height: 400 }), { fromBar: 5, toBar: 12 });
  assert.equal(barsOnPage(drawn(4), { x: 0, y: 900, width: 400, height: 400 }), null);
});

test('the current page is the one in the middle of the window', () => {
  const pages = [0, 1000, 2000].map((y) => ({ x: 0, y, width: 700, height: 1000 }));
  assert.deepEqual([-20, 999, 1000, 5000].map((y) => indexAt(pages, { x: 0, y }, 'y')), [0, 0, 1, 2]);
});
