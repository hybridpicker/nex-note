import test from 'node:test';
import assert from 'node:assert/strict';

import { ScoreAutosave, type SaveState, type ScoreSnapshot } from '../lib/score-autosave.ts';

const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const snap = (id: string, xml: string): ScoreSnapshot => ({ id, name: `${id}.musicxml`, xml });

function autosave(write: (snapshot: ScoreSnapshot) => Promise<void>) {
  const states: SaveState[] = [];
  const saver = new ScoreAutosave({
    write, minGapMs: 50, retryMs: 30, onStateChange: (state) => states.push(state),
  });
  return { saver, states };
}

test('saved is reported after the write has finished, not before', async () => {
  let finish: () => void = () => {};
  const { saver, states } = autosave(() => new Promise((resolve) => { finish = resolve; }));
  saver.offer(snap('a', '1'));
  const flushed = saver.flush();
  await wait(0);
  assert.deepEqual(states, ['unsaved', 'saving']);
  finish();
  assert.equal(await flushed, true);
  assert.deepEqual(states, ['unsaved', 'saving', 'saved']);
});

test('steady editing is written again and again, never more often than the gap allows', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const written: string[] = [];
  const { saver } = autosave(async (snapshot) => { written.push(snapshot.xml); });
  for (let index = 0; index < 20; index += 1) {
    saver.offer(snap('a', String(index)));
    t.mock.timers.tick(10);
  }
  // Every 50 ms the state of that moment: 200 ms of edits, one every 10 ms.
  assert.deepEqual(written, ['0', '5', '10', '15']);
  saver.dispose();
});

test('a failed write keeps the score unsaved and is tried again', async () => {
  let failing = true;
  const { saver, states } = autosave(async () => { if (failing) throw new Error('full'); });
  saver.offer(snap('a', '1'));
  assert.equal(await saver.flush(), false);
  assert.equal(saver.state, 'failed');
  assert.equal(saver.hasUnwrittenMusic, true);
  failing = false;
  await wait(80);
  assert.equal(saver.state, 'saved');
  assert.equal(saver.hasUnwrittenMusic, false);
  assert.ok(states.includes('failed'));
});

test('a change during a write is written after it, and a second score does not drop the first', async () => {
  const written: string[] = [];
  const { saver } = autosave(async (snapshot) => {
    await wait(5);
    written.push(`${snapshot.id}${snapshot.xml}`);
  });
  saver.offer(snap('a', '1'));
  const flushed = saver.flush();
  saver.offer(snap('a', '2'));
  saver.offer(snap('b', '1'));
  assert.equal(await flushed, true);
  assert.deepEqual(written, ['a1', 'a2', 'b1']);
});

test('flush hands the music to the browser before it returns, without waiting for an earlier write', () => {
  const started: string[] = [];
  const { saver } = autosave((snapshot) => { started.push(snapshot.xml); return new Promise(() => {}); });
  saver.offer(snap('a', '1'));
  void saver.flush();
  saver.offer(snap('a', '2'));
  void saver.flush();
  assert.deepEqual(started, ['1', '2']);
});

test('discard drops the unwritten changes of one score', async () => {
  const written: string[] = [];
  const { saver } = autosave(async (snapshot) => { written.push(snapshot.id); });
  saver.offer(snap('a', '1'));
  saver.discard('a');
  await wait(50);
  assert.deepEqual(written, []);
  assert.equal(saver.hasUnwrittenMusic, false);
});

test('a flush also waits for music that was handed over while it waited', async () => {
  const finish: Array<() => void> = [];
  const autosave = new ScoreAutosave({ minGapMs: 0, write: () => new Promise<void>((resolve) => { finish.push(resolve); }) });
  autosave.offer({ id: 'a', name: 'a.musicxml', xml: '<first/>' });
  const flushed = autosave.flush();
  autosave.offer({ id: 'a', name: 'a.musicxml', xml: '<second/>' });
  while (finish.length < 2) await new Promise((resolve) => { setTimeout(resolve, 1); });
  finish[0]!();
  setTimeout(() => finish[1]!(), 5);
  assert.equal(await flushed, true, 'everything is written, so the save is reported');
  autosave.dispose();
});
