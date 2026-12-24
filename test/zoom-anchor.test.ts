import test from 'node:test';
import assert from 'node:assert/strict';

import { captureZoomAnchor, readZoomWheel, resolveZoomScroll, widerSheet } from '../src/score-input/zoom-anchor.ts';

const bar = (measureId: string, x: number, y: number, width: number, height = 40) => ({ measureId, domRect: { x, y, width, height } });

test('the point of the bar under the pointer stays there, also when the lines break elsewhere', () => {
  const pointer = { clientX: 500, clientY: 300 };
  const before = { canvas: { left: 100, top: 50 }, measures: [bar('1', 0, 200, 300), bar('2', 300, 200, 200), bar('3', 0, 400, 300)], zoom: 100 };
  const anchor = captureZoomAnchor(pointer, before)!;
  assert.equal(anchor.measureId, '2');
  assert.equal(anchor.alongBar, 0.5);
  const after = { canvas: { left: 100, top: 50 }, measures: [bar('1', 0, 300, 450), bar('2', 0, 700, 300)], zoom: 150 };
  // Half of bar 2 is at 150, and 50 px below its top have become 75.
  assert.deepEqual(resolveZoomScroll(anchor, after), { left: 100 + 150 - 500, top: 50 + 775 - 300 });
  assert.deepEqual(resolveZoomScroll(anchor, before), { left: 0, top: 0 }, 'an unchanged drawing stays');
});

test('without the bar the place on the sheet scales; a zoom of 0 is refused', () => {
  const anchor = captureZoomAnchor({ clientX: 200, clientY: 120 }, { canvas: { left: 0, top: 0 }, measures: [], zoom: 100 })!;
  assert.deepEqual(resolveZoomScroll(anchor, { canvas: { left: 0, top: 0 }, measures: [], zoom: 150 }), { left: 100, top: 60 });
  assert.equal(captureZoomAnchor({ clientX: 0, clientY: 0 }, { canvas: { left: 0, top: 0 }, measures: [], zoom: 0 }), null);
});

test('FB5: a notch is one step, a pinch scales by what the fingers did', () => {
  assert.deepEqual(readZoomWheel({ deltaY: -100, deltaMode: 0, ctrlKey: true }), { step: 1 });
  assert.deepEqual(readZoomWheel({ deltaY: 3, deltaMode: 1, ctrlKey: true }), { step: -1 });
  assert.deepEqual(readZoomWheel({ deltaY: -4.000244140625, deltaMode: 0, ctrlKey: true }), { step: 1 }, 'a slow notch on macOS');
  const scale = Array.from({ length: 20 }, () => readZoomWheel({ deltaY: -Math.log(1.3) * 5, deltaMode: 0, ctrlKey: true }))
    .reduce((product, { factor }) => product * factor!, 1);
  assert.ok(Math.abs(scale - 1.3) < 1e-9, 'twenty events of one pinch to 1.3');
});

test('FB7: the sheet grows with the zoom instead of crushing the music', () => {
  // At 100 % one unit is about two thirds of a pixel.
  const at = (width: number, zoom: number) => widerSheet(width, zoom, 0.66 * zoom / 100);
  assert.equal(at(760, 100), null);
  assert.equal(at(760, 170), null);
  assert.equal(at(760, 300), 1268);
  assert.equal(at(300, 100), null, 'a narrow window is not made to scroll at 100 %');
  assert.equal(at(300, 120), 360);
  assert.equal(at(1600, 300), null);
});
