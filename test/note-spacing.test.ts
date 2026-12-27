import assert from 'node:assert/strict';
import test from 'node:test';
import { shareOut, shareOutWithTexts, weightsOfOnsets, widthOfNotes } from '../src/render-bridge/osmd/note-spacing.ts';

const round = (values: number[]) => values.map((value) => Math.round(value * 1000) / 1000);

test('a note of twice the duration gets half as much room again', () => {
  const [eighth, quarter, half] = weightsOfOnsets([{ ticks: 1, shortest: 1 }, { ticks: 2, shortest: 2 }, { ticks: 4, shortest: 4 }]);
  assert.deepEqual(round([quarter! / eighth!, half! / quarter!]), [1.5, 1.5]);
});

test('a note that another voice cuts short gets a part of the room it would have', () => {
  // A dotted quarter with an eighth behind it, over quarters: the second quarter is cut in two.
  const [first, cut, eighth] = weightsOfOnsets([{ ticks: 2, shortest: 2 }, { ticks: 1, shortest: 2 }, { ticks: 1, shortest: 1 }]);
  assert.deepEqual(round([first!, cut!, eighth!]), [1.5, 0.75, 1]);
});

test('the room is shared by weight, and what needs more takes it from the others', () => {
  assert.deepEqual(round(shareOut([1, 1, 1], [1, 1, 2], 12)!), [3, 3, 6]);
  assert.deepEqual(round(shareOut([1, 6, 1], [1, 1, 1], 12)!), [3, 6, 3]);
  assert.deepEqual(round(shareOut([2, 2], [1, 1], 4)!), [2, 2]);
  assert.equal(shareOut([3, 3], [1, 1], 5), null);
});

test('notes give way to the syllables under them, also over a note without one', () => {
  assert.deepEqual(round(shareOutWithTexts([1, 1, 1], [1, 1, 1], 12, [{ from: 0, to: 1, need: 6 }])!), [6, 3, 3]);
  assert.deepEqual(round(shareOutWithTexts([1, 1, 1], [1, 1, 1], 12, [{ from: 0, to: 2, need: 10 }])!), [5, 5, 2]);
  // No room: the notes keep their own distances.
  assert.deepEqual(round(shareOutWithTexts([1, 1, 1], [1, 1, 1], 12, [{ from: 0, to: 1, need: 20 }])!), [4, 4, 4]);
});

test('the width of a bar follows from its notes, so that a quarter asks for the same in every bar', () => {
  const eighth = { ticks: 2048, shortest: 2048 };
  const quarter = { ticks: 4096, shortest: 4096 };
  const none = [0, 0, 0, 0, 0, 0, 0, 0];
  const width = (onsets: Array<typeof eighth>, least = none, pairs = [] as Parameters<typeof widthOfNotes>[2]) => Math.round(widthOfNotes(least.slice(0, onsets.length), weightsOfOnsets(onsets), pairs, 2) * 1000) / 1000;
  assert.equal(width([eighth]), 2);
  assert.equal(width([quarter]), 3);
  assert.equal(width([quarter, eighth, eighth]), 7);
  assert.equal(width([eighth, eighth], [5, 0]), 7);
  assert.equal(width([eighth, eighth], none, [{ from: 0, to: 1, need: 6 }]), 8);
});
