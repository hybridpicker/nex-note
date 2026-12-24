import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';
import {
  activatePlaybackAudioContext,
  loadPlaybackMidiBuffer,
  parsePlaybackMidi,
} from '../hooks/usePlayback';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';

test('activatePlaybackAudioContext resumes suspended iPad Web Audio during the tap', async () => {
  let state: AudioContextState = 'suspended';
  let resumeCalls = 0;
  const audioContext = {
    get state() {
      return state;
    },
    async resume() {
      resumeCalls += 1;
      state = 'running';
    },
  };

  await activatePlaybackAudioContext(audioContext);
  assert.equal(resumeCalls, 1);
  assert.equal(state, 'running');
});

test('activatePlaybackAudioContext leaves an active context running', async () => {
  let resumeCalls = 0;
  await activatePlaybackAudioContext({
    state: 'running',
    async resume() {
      resumeCalls += 1;
    },
  });

  assert.equal(resumeCalls, 0);
});

test('activatePlaybackAudioContext reports a closed output', async () => {
  await assert.rejects(
    activatePlaybackAudioContext({
      state: 'closed',
      async resume() {},
    }),
    /audio output is closed/,
  );
});

const ONE_NOTE_XML = `<?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="4.0">
      <part-list>
        <score-part id="P1"><part-name>Piano</part-name></score-part>
      </part-list>
      <part id="P1">
        <measure number="1">
          <attributes>
            <divisions>4</divisions>
            <key><fifths>0</fifths></key>
            <time><beats>4</beats><beat-type>4</beat-type></time>
            <clef><sign>G</sign><line>2</line></clef>
          </attributes>
          <note>
            <pitch><step>C</step><octave>4</octave></pitch>
            <duration>4</duration><voice>1</voice><type>quarter</type>
          </note>
        </measure>
      </part>
    </score-partwise>`;

test('loadPlaybackMidiBuffer creates playable MIDI when the Mac server is offline', async () => {
  const xml = ONE_NOTE_XML;

  const payload = await loadPlaybackMidiBuffer(xml, async () => {
    throw new TypeError('Mac server is offline');
  });
  const midi = new Midi(payload.buffer);

  assert.equal(payload.renderer, 'client-fallback');
  assert.equal(midi.tracks.flatMap((track) => track.notes).length, 1);
  assert.equal(midi.tracks[0]?.notes[0]?.midi, 60);
});

// The bundled iPad app has no server: its scheme handler answers every path without a file
// extension, `/api/midi` included, with the app's own index.html and status 200.
test('loadPlaybackMidiBuffer renders in the app when a page answers in place of the MIDI', async () => {
  const page = new TextEncoder().encode('<!DOCTYPE html><html><body>Nex Note</body></html>');
  const payload = await loadPlaybackMidiBuffer(ONE_NOTE_XML, async () => ({
    ok: true,
    arrayBuffer: async () => Uint8Array.from(page).buffer,
    json: async () => { throw new SyntaxError('not JSON'); },
  }));

  assert.equal(payload.renderer, 'client-fallback');
  assert.deepEqual(new Midi(payload.buffer).tracks.flatMap((track) => track.notes).map((note) => note.midi), [60]);
});

test('loadPlaybackMidiBuffer renders in the app when the MIDI of the server is cut off', async () => {
  const whole = (await loadPlaybackMidiBuffer(ONE_NOTE_XML, async () => { throw new TypeError('offline'); })).buffer;
  const payload = await loadPlaybackMidiBuffer(ONE_NOTE_XML, async () => ({
    ok: true,
    arrayBuffer: async () => whole.slice(0, whole.byteLength - 6),
    json: async () => ({}),
  }));

  assert.equal(payload.renderer, 'client-fallback');
});

test('loadPlaybackMidiBuffer keeps the MIDI a server rendered', async () => {
  const whole = (await loadPlaybackMidiBuffer(ONE_NOTE_XML, async () => { throw new TypeError('offline'); })).buffer;
  const payload = await loadPlaybackMidiBuffer(ONE_NOTE_XML, async () => ({
    ok: true,
    arrayBuffer: async () => whole,
    json: async () => ({}),
  }));

  assert.equal(payload.renderer, 'server');
  assert.equal(payload.buffer, whole);
});

test('a score of rests alone plays in silence for its whole length', async () => {
  const xml = ONE_NOTE_XML.replace(/<note>[\s\S]*<\/note>/, '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>');
  const payload = await loadPlaybackMidiBuffer(xml, async () => { throw new TypeError('offline'); });
  const { parsed } = parsePlaybackMidi(new Midi(payload.buffer), importMusicXmlToCore(xml));

  assert.equal(parsed.notes.length, 0);
  assert.equal(parsed.durationSeconds, 2);
});
