import assert from 'node:assert/strict';
import test from 'node:test';

import { FUZZ_FIXTURES, generateSequence, replayScript, runSequence, shrink } from './support/entry-fuzz.ts';

/*
 * Entry fuzzer, note-entry-mastery gate 1. `npm test` runs a small fixed set. The gate run uses
 * fresh seeds and the full count:
 *
 *   NEX_FUZZ_SEQUENCES=2000 NEX_FUZZ_SEED=$RANDOM npx tsx --test test/entry-fuzz.test.ts
 *
 * NEX_FUZZ_SEQUENCES is the total over all fixtures, NEX_FUZZ_LENGTH the actions per sequence.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fixtures = Object.keys(FUZZ_FIXTURES);
const total = Number(process.env.NEX_FUZZ_SEQUENCES ?? fixtures.length * 2);
const length = Number(process.env.NEX_FUZZ_LENGTH ?? 40);
const baseSeed = Number(process.env.NEX_FUZZ_SEED ?? 20261110);

for (const [fixtureIndex, fixture] of fixtures.entries()) {
  const count = Math.floor(total / fixtures.length) + (fixtureIndex < total % fixtures.length ? 1 : 0);
  test(`entry fuzzer: ${fixture} (${count} sequences of ${length} actions, base seed ${baseSeed})`, { timeout: 0 }, () => {
    for (let index = 0; index < count; index += 1) {
      const seed = baseSeed + fixtureIndex * 100_000 + index;
      const failure = runSequence(fixture, seed, generateSequence(seed, length));
      if (failure) assert.fail(replayScript(shrink(failure)));
    }
  });
}

test('entry fuzzer, kept: a triplet asked for on a leftover inside a triplet is refused, not written with impossible lengths', () => {
  assert.equal(runSequence('tuplets and graces', 1391013, ['click:558', 'R', 'Cmd+3']), null);
});

test('entry fuzzer, kept: a rest without a note value stays as it is when another voice needs a finer grid', () => {
  assert.equal(runSequence('three parts', 5620049, ['N', 'Cmd+3', 'a', 'Cmd+Alt+2', 'a', 'e', 'b', 'g', 'Cmd+Alt+1', 'a', 'e', 'Q']), null);
});

test('MU30: a unit of a tuplet made shorter and longer again keeps the other rests of the tuplet', () => {
  assert.equal(runSequence('tuplets and graces', 682004, ['click:528', 'Cmd+3', '4', '3', '4']), null);
});

test('MU31: a letter that goes to octave 9 is written in a tuplet as it is outside one', () => {
  assert.equal(runSequence('pickup bar', 811000, ['N', 'T', '0', 'J', 'e', 'a', 'b', 'Cmd+3', 'e', 'Shift+ArrowUp', 'a', 'd']), null);
});
