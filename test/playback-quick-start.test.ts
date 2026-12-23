import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { Midi } from '@tonejs/midi';
import { usePlayback } from '../hooks/usePlayback.ts';

const xml = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part></score-partwise>`;

/** The server's rendering has another key than the app's own (60), so that a test can tell them apart. */
function serverMidi() {
  const midi = new Midi();
  midi.addTrack().addNote({ midi: 72, time: 0, duration: 2 });
  return Uint8Array.from(midi.toArray()).buffer;
}

async function withPlayback(run: (tools: { api: () => ReturnType<typeof usePlayback>; started: number[]; answer: () => void }) => Promise<void>) {
  const started: number[] = [];
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  const player = { start(key: number | string) { started.push(Number(key)); return { stop() {} }; }, stop() {} };
  const replacements: Record<string, unknown> = {
    IS_REACT_ACT_ENVIRONMENT: true,
    cancelAnimationFrame() {},
    AudioContext: class { state = 'running'; currentTime = 0; async resume() {} async close() { this.state = 'closed'; } },
    __NEX_NOTE_E2E_INSTRUMENT_LOADER__: () => player,
    fetch: async () => { await answered; return { ok: true, arrayBuffer: async () => serverMidi(), json: async () => ({}) }; },
  };
  const original = Object.fromEntries(Object.keys(replacements).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  let api!: ReturnType<typeof usePlayback>;
  function Harness() { api = usePlayback(); return null; }
  let root!: ReturnType<typeof create>;
  try {
    act(() => { root = create(React.createElement(Harness)); });
    await run({ api: () => api, started, answer });
  } finally {
    act(() => root?.unmount());
    for (const key of Object.keys(replacements)) {
      const descriptor = original[key];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const settle = () => new Promise((resolve) => { setTimeout(resolve, 30); });

test('Play does not wait for a slow server: the app plays its own rendering', async () => {
  await withPlayback(async ({ api, started, answer }) => {
    let ready = false;
    await act(async () => { ready = await api().ensureMidiLoaded(xml); });
    assert.equal(ready, true, 'ready while the server has not answered');
    await act(async () => { await api().play(); });
    assert.equal(api().playbackState, 'playing');
    assert.deepEqual(started, [60]);

    // The answer comes while the music plays: this run keeps what it began with.
    await act(async () => { answer(); await settle(); });
    assert.equal(api().playbackState, 'playing');
    act(() => api().pause());
    await act(async () => { await api().ensureMidiLoaded(xml); await api().play(0); });
    assert.deepEqual(started, [60, 60], 'a paused run goes on with the same rendering');

    act(() => api().stop());
    await act(async () => { await api().ensureMidiLoaded(xml); await api().play(0); });
    assert.deepEqual(started, [60, 60, 72], 'the next start uses the rendering of the server');
  });
});

test('Play during the silent preload does not wait for it either', async () => {
  await withPlayback(async ({ api, started, answer }) => {
    let preload!: Promise<boolean>;
    await act(async () => { preload = api().preloadMidi(xml); await settle(); });
    await act(async () => { await api().ensureMidiLoaded(xml); await api().play(); });
    assert.deepEqual(started, [60]);
    act(() => api().stop());
    await act(async () => { answer(); assert.equal(await preload, true); });
    await act(async () => { await api().play(0); });
    assert.deepEqual(started, [60, 72], 'the rendering that arrives while nothing plays is used at once');
  });
});
