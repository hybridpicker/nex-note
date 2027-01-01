import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/takes/route';
import { buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import { listAmpBenchTakes, writeDownAmpBenchTake } from '@/lib/ampbench-takes';
import { fingerMelody } from '@/src/take/fingering';
import { hearMelody } from '@/src/take/hear-melody';
import { readWav } from '@/src/take/wav';
import { writeDownTake } from '@/src/take/write-down-take';
import { inventMelody, playMelody } from './support/played-melody';
import { wav24 } from './support/wav24';

const bufferOf = (file: Buffer) => file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;

/** The share of the notes that were heard with the right pitch at the right time. */
function share(options: Partial<Parameters<typeof playMelody>[1]>, seeds = [1, 2, 3]) {
  let right = 0; let all = 0; let heardCount = 0;
  for (const seed of seeds) {
    const bpm = 80 + seed * 10;
    const melody = inventMelody(seed, { bars: 4 });
    const heard = hearMelody(playMelody(melody, { bpm, offset: 0.5, seed, ...options }));
    heardCount += heard.length; all += melody.length;
    right += melody.filter((note) => heard.some((other) => other.midi === note.midi && Math.abs(other.start - 0.5 - (note.beat * 60) / bpm) < 0.06)).length;
  }
  return { right: right / all, heard: heardCount / all };
}

test('a melody played to the metronome is heard note by note', () => {
  const clean = share({});
  assert.ok(clean.right >= 0.97, `clean ${clean.right}`);
  assert.ok(clean.heard <= 1.03, `too many notes: ${clean.heard}`);
  const ringing = share({ ringing: true });
  assert.ok(ringing.right >= 0.85, `ringing ${ringing.right}`);
});

test('a WAV of 24 bits is read, also when its end is cut off, and anything else is refused', () => {
  const samples = Float32Array.from({ length: 4410 }, (_, index) => Math.sin(index / 10) * 0.5);
  const file = wav24(samples, 44100);
  const sound = readWav(bufferOf(file));
  assert.deepEqual([sound.sampleRate, sound.samples.length], [44100, 4410]);
  assert.ok(Math.abs(sound.samples[100]! - samples[100]!) < 1e-5);
  assert.equal(readWav(bufferOf(file.subarray(0, 44 + 3000))).samples.length, 1000);
  assert.throws(() => readWav(new ArrayBuffer(100)));
});

test('a take becomes a readable score', () => {
  const melody = inventMelody(2, { bars: 4 });
  const sound = playMelody(melody, { bpm: 100, offset: 0.5, seed: 2 });
  const notation = writeDownTake(bufferOf(wav24(sound.samples, sound.sampleRate)), { bpm: 100, beatsPerBar: 4, offset: 0.5 }, { title: 'Evening' });
  const document = buildDocumentState(notation.xml).coreDocument;
  assert.ok(document && document.score.parts.length === 1);
  assert.equal(notation.bars, 4);
  assert.match(notation.xml, /Evening/);
});

test('AmpBench takes are listed without names, and only this computer gets them', async (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'takes-'));
  const before = process.env.NEX_NOTE_AMPBENCH_DIR;
  t.after(() => {
    if (before === undefined) delete process.env.NEX_NOTE_AMPBENCH_DIR; else process.env.NEX_NOTE_AMPBENCH_DIR = before;
    rmSync(folder, { recursive: true, force: true });
  });
  process.env.NEX_NOTE_AMPBENCH_DIR = folder;
  const handsBefore = process.env.NEX_NOTE_HANDS_DIR;
  process.env.NEX_NOTE_HANDS_DIR = folder;
  t.after(() => { if (handsBefore === undefined) delete process.env.NEX_NOTE_HANDS_DIR; else process.env.NEX_NOTE_HANDS_DIR = handsBefore; });
  assert.equal(await listAmpBenchTakes(), null);
  const sound = playMelody(inventMelody(1, { bars: 2 }), { bpm: 100, offset: 0.5, seed: 1 });
  writeFileSync(path.join(folder, 'secret name.wav'), wav24(sound.samples, sound.sampleRate));
  const grid = { bpm: 100, beatsPerBar: 4, offset: 0.5, firstBar: 1 };
  writeFileSync(path.join(folder, 'Library.json'), JSON.stringify({ recordings: [
    { id: 'a', fileName: 'secret name.wav', createdAt: '2026-01-01T10:00:00Z', duration: 6, note: 'private', grid },
    { id: 'free', fileName: 'free.wav', createdAt: '2026-01-02T10:00:00Z', duration: 6 },
    { id: 'outside', fileName: '../outside.wav', createdAt: '2026-01-03T10:00:00Z', duration: 6, grid },
  ] }));

  const request = (init: { method?: string; body?: string; headers?: Record<string, string> } = {}, host = 'localhost:3000') => new NextRequest(`http://${host}/api/takes`, { ...init, headers: { host, ...init.headers } });
  const list = await GET(request());
  assert.deepEqual(await list.json(), { takes: [{ id: 'a', createdAt: '2026-01-01T10:00:00Z', duration: 6, bpm: 100, beatsPerBar: 4, hand: false }] });
  assert.equal((await GET(request({}, 'nex-note.example'))).status, 403);
  assert.equal((await GET(request({ headers: { 'sec-fetch-site': 'cross-site' } }))).status, 403);

  const post = (id: string) => POST(request({ method: 'POST', body: JSON.stringify({ id, title: 'Evening' }) }));
  const { notation } = await (await post('a')).json();
  assert.ok(notation.noteCount > 2);
  assert.equal((await post('outside')).status, 404);
  assert.ok((await writeDownAmpBenchTake('a', 'Evening'))!.xml.includes('Evening'));
  assert.ok(!notation.xml.includes('<fret>'));

  writeFileSync(path.join(folder, 'a.json'), JSON.stringify({ version: 1, hand: Array.from({ length: 300 }, (_, index) => [index / 30, 7]) }));
  assert.equal((await listAmpBenchTakes())![0]!.hand, true);
  const seen = (await writeDownAmpBenchTake('a', 'Evening'))!;
  assert.equal(seen.tablature!.notesWithHand, seen.noteCount);
  assert.match(seen.xml, /<fret>/);
  assert.ok(!(await writeDownAmpBenchTake('a', 'Evening', false))!.xml.includes('<fret>'));
});

test('the tablature follows the hand that the camera saw, and every bar stays full', () => {
  const melody = [64, 65, 67, 69].map((midi, index) => ({ start: index * 0.5, midi, legato: index === 1 }));
  const at = (fret: number) => Array.from({ length: 80 }, (_, index) => [index / 30, fret] as [number, number]);
  assert.ok(fingerMelody(melody, at(12)).every((grip) => grip!.fret >= 11), 'high on the neck');
  assert.ok(fingerMelody(melody, at(1)).every((grip) => grip!.fret <= 5), 'near the nut');
  const slurred = fingerMelody(melody);
  assert.equal(slurred[0]!.string, slurred[1]!.string);
  assert.deepEqual(fingerMelody([{ start: 0, midi: 30, legato: false }]), [null]);

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const sound = playMelody(inventMelody(seed, { bars: 4 }), { bpm: 100, offset: 0.5, seed });
    const notation = writeDownTake(bufferOf(wav24(sound.samples, sound.sampleRate)), { bpm: 100, beatsPerBar: 4, offset: 0.5 }, { tablature: {} });
    const part = buildDocumentState(notation.xml).coreDocument!.score.parts[0]!;
    assert.equal(part.staves.length, 2);
    const events = (staff: number) => part.staves[staff]!.measures.map((measure) => measure.voices.flatMap((voice) => voice.events).map((event) => `${event.timestampNum}/${event.timestampDen} ${event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter}${event.pitch.octave}` : event.kind}`));
    assert.deepEqual(events(1), events(0), `seed ${seed}`);
    const open = [0, 64, 59, 55, 50, 45, 40];
    for (const event of part.staves[1]!.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events))) {
      if (event.kind !== 'note') continue;
      const midi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[event.pitch.step]! + event.pitch.alter + 12 * (event.pitch.octave + 1);
      assert.equal(open[event.guitar!.string!]! + event.guitar!.fret!, midi);
    }
  }
});

test('a hand that damps the strings makes a rest, not a note', () => {
  const grid = { bpm: 100, offset: 0.5, seed: 4 };
  const melody = [0, 2, 3, 4, 6, 7].map((beat, index) => ({ beat, length: 1, midi: [45, 47, 48, 50, 47, 45][index]! }));
  const sound = playMelody(melody, grid);
  const touches = playMelody([1.25, 5.25].map((beat) => ({ beat, length: 0.4, midi: 63 })), grid);
  touches.samples.forEach((value, index) => { if (index < sound.samples.length) sound.samples[index]! += value * 0.13; });
  const heard = hearMelody(sound);
  assert.deepEqual(heard.map((note) => note.midi), melody.map((note) => note.midi));
  const events = buildDocumentState(writeDownTake(bufferOf(wav24(sound.samples, sound.sampleRate)), { bpm: 100, beatsPerBar: 4, offset: 0.5 }).xml)
    .coreDocument!.score.parts[0]!.staves[0]!.measures.map((measure) => measure.voices.flatMap((voice) => voice.events).map((event) => event.kind));
  assert.deepEqual(events, [['note', 'rest', 'note', 'note'], ['note', 'rest', 'note', 'note']]);
});
