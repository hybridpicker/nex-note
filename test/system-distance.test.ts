import assert from 'node:assert/strict';
import test from 'node:test';
import { gapsThatFit } from '../src/render-bridge/osmd/system-distance.ts';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

test('PG25: systems stand at the wanted distance where the page has room', () => {
  assert.deepEqual(gapsThatFit([20, 22], [24, 27], 60), [24, 27]);
});

test('PG25: on a full page every gap gives way by the same share, and none below the least', () => {
  const gaps = gapsThatFit([20, 22, 30], [24, 27, 30], 76);
  assert.ok(Math.abs(sum(gaps) - 76) < 1e-9);
  assert.ok(Math.abs((gaps[0]! - 20) / 4 - (gaps[1]! - 22) / 5) < 1e-9);
  assert.equal(gaps[2], 30);
  assert.deepEqual(gapsThatFit([20, 22], [24, 27], 30), [20, 22]);
  assert.deepEqual(gapsThatFit([], [], 10), []);
});
