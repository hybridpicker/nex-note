import assert from 'node:assert/strict';
import test from 'node:test';

import { stageActionOf, stageTurn } from '../lib/stage-view.ts';

test('a turn begins between two systems and skips none', () => {
  const ends = [200, 400, 600, 800, 1000];
  assert.equal(stageTurn(ends, 0, 500, 'next'), 400, 'two whole systems were seen, the third begins the next view');
  assert.equal(stageTurn(ends, 400, 500, 'next'), 800);
  assert.equal(stageTurn(ends, 800, 500, 'next'), 800, 'the last system is in sight');
  assert.equal(stageTurn(ends, 800, 500, 'previous'), 400);
  assert.equal(stageTurn(ends, 400, 500, 'previous'), 0);
  assert.equal(stageTurn(ends, 0, 500, 'previous'), 0);
});

test('a system higher than the view is turned by most of a view', () => {
  assert.equal(stageTurn([1000, 2000], 0, 500, 'next'), 450);
  assert.equal(stageTurn([1000, 2000], 1900, 500, 'previous'), 1450);
  assert.equal(stageTurn([], 0, 500, 'next'), 450);
});

test('pedals and arrows turn, Space plays, Cmd and Ctrl stay with the menus', () => {
  const key = (name: string, extra = {}) => stageActionOf({ key: name, metaKey: false, ctrlKey: false, altKey: false, ...extra });
  assert.deepEqual(['ArrowRight', 'ArrowDown', 'PageDown', 'ArrowLeft', 'PageUp', ' ', 'Escape', '+', '-', 'a'].map((name) => key(name)),
    ['next', 'next', 'next', 'previous', 'previous', 'play', 'leave', 'bigger', 'smaller', null]);
  assert.equal(key('ArrowRight', { metaKey: true }), null);
});
