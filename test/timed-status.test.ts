import assert from 'node:assert/strict';
import test from 'node:test';
import { clearAfterReading } from '../lib/timed-status.ts';

test('WF29: a message has its whole time from the moment nothing covers it', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let covered = true;
  let cleared = false;
  clearAfterReading(() => { cleared = true; }, 1_200, { isCovered: () => covered });
  const pass = (ms: number) => { for (let at = 0; at < ms; at += 100) context.mock.timers.tick(100); };
  pass(3_000);
  assert.equal(cleared, false, 'gone before anyone could see it');
  // In view just before the next tick: the message still gets all of its 1.2 s.
  context.mock.timers.tick(99);
  covered = false;
  context.mock.timers.tick(1);
  pass(1_100);
  assert.equal(cleared, false);
  pass(100);
  assert.equal(cleared, true);
});

test('WF29: a later message ends the clock of the one before', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let cleared = false;
  const cancel = clearAfterReading(() => { cleared = true; }, 300);
  context.mock.timers.tick(100);
  cancel();
  context.mock.timers.tick(1_000);
  assert.equal(cleared, false);
});
