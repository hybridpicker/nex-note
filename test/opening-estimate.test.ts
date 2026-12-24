import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateOpening, openingFraction, openingKind, readOpeningTimes, remainingSeconds, rememberOpeningTime, type OpeningTime } from '../lib/opening-estimate.ts';

test('FB16: earlier files on this device correct the guess, and one that hung does not spoil it', () => {
  const first = estimateOpening('musescore', 300_000, []);
  const slow = (bytes: number, factor: number): OpeningTime => ({ kind: 'musescore', bytes, ms: estimateOpening('musescore', bytes, []) * factor });
  const learned = estimateOpening('musescore', 300_000, [slow(50_000, 2), slow(900_000, 2), slow(100_000, 15)]);
  assert.ok(Math.abs(learned / first - 2) < 0.01, String(learned / first));
  assert.equal(estimateOpening('score', 300_000, [slow(50_000, 9)]), estimateOpening('score', 300_000, []), 'another kind of file');
  assert.ok(estimateOpening('musescore', 3_000_000, []) > first);
});

test('FB16: the bar never runs backwards and is never full before the score stands', () => {
  let last = -1;
  for (let elapsed = 0; elapsed <= 600_000; elapsed += 250) {
    const fraction = openingFraction(elapsed, 4000);
    assert.ok(fraction >= last && fraction < 1, `${elapsed}: ${fraction}`);
    last = fraction;
  }
  assert.deepEqual([0, 3500, 4000, 5000].map((elapsed) => remainingSeconds(elapsed, 4000)), [4, 1, null, null]);
  assert.deepEqual([remainingSeconds(0, 38_000), remainingSeconds(0, 100_000)], [40, 105]);
});

test('FB16: only kind, size and time are kept, and broken storage does no harm', () => {
  let stored: string | null = null;
  const storage = { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } };
  for (let index = 0; index < 40; index += 1) rememberOpeningTime(storage, { kind: 'musescore', bytes: index, ms: 1000.4, name: 'invented.mscz' } as OpeningTime);
  assert.equal(readOpeningTimes(storage).length, 24);
  assert.doesNotMatch(stored!, /invented/);
  stored = '{"broken"';
  assert.deepEqual(readOpeningTimes(storage), []);
  assert.deepEqual(['a.mscz', 'b.mid', 'c.musicxml', 'd.pdf', 'e.gp'].map((name) => openingKind(name)), ['musescore', 'midi', 'score', 'picture', 'musescore']);
});
