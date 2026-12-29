import assert from 'node:assert/strict';
import test from 'node:test';

import { createAudibleClock, declaredOutputLatencySeconds } from '../lib/playback-clock.ts';

const close = (actual: number, expected: number, epsilon = 1e-6) => {
  assert.ok(Math.abs(actual - expected) < epsilon, `expected ${expected}, got ${actual}`);
};

test('the audible clock follows the output timestamp and extrapolates it smoothly', () => {
  let nowMs = 1_000;
  const ac = {
    currentTime: 10.04,
    baseLatency: 0.005,
    outputLatency: 0.016,
    // Sample 10.0 leaves the speaker at performance time 990 ms.
    getOutputTimestamp: () => ({ contextTime: 10, performanceTime: 990 }),
  };
  const clock = createAudibleClock(ac, { now: () => nowMs });
  close(clock.audibleTime(), 10.01);
  close(clock.audibleTime(1_016.7), 10.0267);
  assert.equal(clock.source(), 'output-timestamp');
  close(clock.latencySeconds(), 0.03);
  nowMs = 1_005;
  close(clock.audibleTime(), 10.015);
});

test('without an output timestamp the clock subtracts the declared latency', () => {
  const ac = { currentTime: 5, baseLatency: 0.01, outputLatency: 0.02 };
  const clock = createAudibleClock(ac, { now: () => 0 });
  close(clock.audibleTime(), 4.97);
  assert.equal(clock.source(), 'declared-latency');
  close(declaredOutputLatencySeconds({ baseLatency: Number.NaN, outputLatency: undefined }), 0);
});

test('an implausible output timestamp falls back to the declared latency', () => {
  const ac = {
    currentTime: 5,
    baseLatency: 0.01,
    outputLatency: 0,
    // WebKit before the first render callback, or a timestamp ahead of the render clock.
    getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
  };
  const clock = createAudibleClock(ac, { now: () => 100 });
  close(clock.audibleTime(), 4.99);
  const ahead = createAudibleClock({ ...ac, getOutputTimestamp: () => ({ contextTime: 6, performanceTime: 100 }) }, { now: () => 100 });
  close(ahead.audibleTime(), 4.99);
});

test('the render clock is extrapolated between its callback steps', () => {
  let nowMs = 0;
  const ac = { currentTime: 1, baseLatency: 0, outputLatency: 0 };
  const clock = createAudibleClock(ac, { now: () => nowMs });
  close(clock.audibleTime(), 1);
  nowMs = 8; // currentTime has not advanced yet
  close(clock.audibleTime(), 1.008);
  nowMs = 500; // a stalled context is not extrapolated forever
  close(clock.audibleTime(), 1.1);
});

test('a latency calibration delays the picture by the calibrated amount', () => {
  const ac = { currentTime: 2, getOutputTimestamp: () => ({ contextTime: 1.98, performanceTime: 50 }) };
  const clock = createAudibleClock(ac, { now: () => 50, calibrationSeconds: () => 0.15 });
  close(clock.audibleTime(), 1.83);
  close(clock.latencySeconds(), 0.17);
});

test('the picture does not wander with an output that is still looking for its delay', () => {
  // As measured on Linux: the sound runs evenly in blocks, the time stamps say 70 to 100 ms and end at 50.
  const BLOCK = 512 / 48_000;
  const reported = (seconds: number) => (seconds < 3 ? 0.073 + seconds * 0.01 : Math.max(0.05, 0.103 - (seconds - 3) * 0.006)) + (Math.floor(seconds * 2) % 2 ? 0.012 : 0);
  let nowMs = 0;
  const ac = {
    get currentTime() { return Math.floor(nowMs / 1000 / BLOCK) * BLOCK; },
    getOutputTimestamp: () => ({ contextTime: nowMs / 1000 - reported(nowMs / 1000), performanceTime: nowMs }),
  };
  const clock = createAudibleClock(ac, { now: () => nowMs });
  let before: number | null = null;
  let largestStepMs = 0;
  for (nowMs = 500; nowMs < 40_000; nowMs += 16.7) {
    const behindMs = nowMs - clock.audibleTime() * 1000;
    if (before != null && nowMs > 1_500) largestStepMs = Math.max(largestStepMs, Math.abs(behindMs - before));
    before = behindMs;
  }
  assert.ok(largestStepMs < 1.5, `a step of ${largestStepMs} ms`);
  assert.ok(Math.abs(before! - 56) < 4, `settled at ${before}`);
});

test('a settled delay is kept and used by the next start until the engine has settled again', () => {
  let nowMs = 0;
  let reported = 0.09;
  let kept: number | null = null;
  const settledDelay = { read: () => kept, write: (seconds: number) => { kept = seconds; } };
  const ac = { get currentTime() { return nowMs / 1000; }, getOutputTimestamp: () => ({ contextTime: nowMs / 1000 - reported, performanceTime: nowMs }) };
  const run = (clock: ReturnType<typeof createAudibleClock>, seconds: number, report: (elapsed: number) => number) => {
    const from = nowMs;
    for (; nowMs < from + seconds * 1000; nowMs += 16) { reported = report((nowMs - from) / 1000); clock.audibleTime(); }
  };
  nowMs = 1_000;
  const searching = (elapsed: number) => 0.09 + 0.01 * Math.sin(elapsed * 6);
  const first = createAudibleClock(ac, { now: () => nowMs, settledDelay });
  run(first, 5, searching);
  assert.equal(kept, null, 'a wandering report is not kept');
  run(first, 4, () => 0.05);
  close(kept!, 0.05);
  const second = createAudibleClock(ac, { now: () => nowMs, settledDelay });
  run(second, 5, searching);
  close(second.latencySeconds(), 0.05);
  // Another output with a similar delay: its settled report wins over the kept one.
  run(second, 25, () => 0.09);
  close(second.latencySeconds(), 0.09, 1e-3);
  close(kept!, 0.09, 0.0021);
});

test('another output is taken over within seconds, and a suspended context does not carry the picture ahead', () => {
  let nowMs = 0;
  let contextStartMs = 0;
  let latency = 0.02;
  const ac = {
    get currentTime() { return (nowMs - contextStartMs) / 1000; },
    getOutputTimestamp: () => ({ contextTime: (nowMs - contextStartMs) / 1000 - latency, performanceTime: nowMs }),
  };
  const clock = createAudibleClock(ac, { now: () => nowMs });
  for (nowMs = 1_000; nowMs < 4_000; nowMs += 16) clock.audibleTime();
  close(clock.latencySeconds(), 0.02);
  latency = 0.2;
  for (; nowMs < 5_200; nowMs += 16) clock.audibleTime();
  close(clock.latencySeconds(), 0.2);
  // Suspended for three seconds: the context goes on where it stood.
  nowMs += 3_000;
  contextStartMs += 3_000;
  close(clock.audibleTime(), ac.currentTime - 0.2);
});
