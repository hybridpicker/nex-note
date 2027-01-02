import assert from 'node:assert/strict';
import test from 'node:test';

import { atLastView, halfTurn, stageActionOf, stageTurn } from '../lib/stage-view.ts';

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

test('half a turn shows the next view above and leaves what is being played below', () => {
  const ends = [200, 400, 600, 800, 1000];
  assert.deepEqual(halfTurn(ends, 0, 450), { next: 400, height: 200, shown: 200 });
  assert.deepEqual(halfTurn([200, 400, 600, 800, 1000, 1200, 1400, 1600], 0, 850), { next: 800, height: 400, shown: 400 });
  assert.equal(halfTurn(ends, 600, 450), null, 'nothing comes after the last view');
  assert.equal(halfTurn([400, 800], 0, 500), null, 'one system in the view cannot be cut');
  assert.equal(halfTurn([200, 400, 900], 0, 450), null, 'the next system does not fit in the free half');
});

test('the last view is known', () => {
  assert.equal(atLastView([200, 400, 600], 0, 500), false);
  assert.equal(atLastView([200, 400, 600], 200, 500), true);
});
