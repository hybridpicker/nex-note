import assert from 'node:assert/strict';
import test from 'node:test';
import { riseOfBeam, stemsOfBeam } from '../src/render-bridge/osmd/stem-patches.ts';

test('the note farthest from the middle line decides the stems of a beam, and down wins a draw', () => {
  // D4 A4 D5 F5: the average lies above the lowest note's pull, the D decides.
  assert.equal(stemsOfBeam([0.5, 2.5, 4, 5]), 'up');
  assert.equal(stemsOfBeam([1, 3, 5]), 'down');
  assert.equal(stemsOfBeam([3, 5.5]), 'down');
  // G4 A4 B4 D5: the outer two draw alike, the A decides.
  assert.equal(stemsOfBeam([2, 2.5, 3, 4]), 'up');
  assert.equal(stemsOfBeam([2, 4]), 'down');
});

test('a beam rises by its interval at most, and by less the shorter it is', () => {
  // A4 to G5 with stems down: a seventh.
  assert.equal(riseOfBeam([2.5, 3.5, 4.5, 5.5], 9, 'down'), 1);
  assert.equal(riseOfBeam([2.5, 5.5], 4, 'down'), 0.5);
  assert.equal(riseOfBeam([5.5, 2.5], 2.5, 'down'), -0.25);
  // A second rises by a quarter of a space, however long the beam is.
  assert.equal(riseOfBeam([1, 1.5], 18, 'up'), 0.25);
  assert.equal(riseOfBeam([0, 5], 40, 'up'), 1.75);
});

test('a beam lies flat where its ends are level or a note between them reaches further', () => {
  assert.equal(riseOfBeam([2, 1, 2], 8, 'up'), 0);
  assert.equal(riseOfBeam([0, 4, 1], 8, 'up'), 0);
  // With stems down that same note is far from the beam.
  assert.equal(riseOfBeam([3, 6, 4], 8, 'down'), 0.5);
  // The neighbour of the farther end reaches as far as it does.
  assert.equal(riseOfBeam([0, 2, 2], 8, 'up'), 0.25);
  assert.equal(riseOfBeam([0, 2, 1, 2], 8, 'up'), 0);
});
