import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { Midi } from '@tonejs/midi';
import { parsePlaybackMidi } from '../hooks/usePlayback';
import { guitarTake, kindOf } from '../lib/guitar-samples';
import { LATEST_DELAY_SECONDS, interpretNotes, playedShape, vibratoPitch } from '../lib/interpretation';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export';
import { buildPlaybackTimeline } from '../lib/playback-timeline';
import { planNotes } from '../lib/playing-marks';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { guitarNote, guitarScore } from './support/guitar-techniques';

/** Bars of 4/4 at 120: two seconds each. */
function play(xml: string, soundfont?: string) {
  const document = importMusicXmlToCore(xml);
  const { parsed } = parsePlaybackMidi(new Midi(buildFallbackMidiFromMusicXml(xml).data), document);
  const notes = soundfont ? parsed.notes.map((note) => ({ ...note, soundfont })) : parsed.notes;
  const timeline = buildPlaybackTimeline({
    tempos: parsed.tempos, durationSeconds: parsed.durationSeconds, fallbackTimeSignature: { beats: 4, beatType: 4 },
    ranges: document.score.parts[0]!.staves[0]!.measures.map((measure, index) => ({ measureNumber: measure.measureNumber, startBeat: index * 4, endBeat: index * 4 + 4 })),
  });
  return { notes, played: interpretNotes(notes, planNotes(notes, document, timeline), timeline) };
}
const quarters = (...pitches: string[]) => pitches.map((pitch) => guitarNote(pitch, 4)).join('');

test('a phrase rises to its highest note and falls after it, close to what is written', () => {
  const { notes, played } = play(guitarScore(quarters('A3', 'B3', 'C4', 'D4'), quarters('E4', 'D4', 'C4', 'A3')));
  assert.ok(played[4]!.velocity > played[0]!.velocity && played[4]!.velocity > played[7]!.velocity);
  for (const [index, note] of notes.entries()) {
    const decibels = 40 * Math.log10(played[index]!.velocity / note.velocity);
    assert.ok(Math.abs(decibels) < 4.5, `note ${index}: ${decibels} dB`);
  }
});

test('notes come a little late and never early, and always the same way', () => {
  const score = guitarScore(quarters('A3', 'B3', 'C4', 'D4'), quarters('E4', 'D4', 'C4', 'A3'));
  const { played } = play(score);
  for (const { delay } of played) assert.ok(delay >= 0 && delay <= LATEST_DELAY_SECONDS);
  assert.ok(new Set(played.map(({ delay }) => delay)).size > 4);
  assert.deepEqual(played, play(score).played);
});

test('a slur on a guitar is played by the left hand, on a flute it binds the notes', () => {
  const slurred = guitarScore(guitarNote('A3', 8, '', '<slur type="start" number="1"/>') + guitarNote('B3', 8, '', '<slur type="stop" number="1"/>'));
  const guitar = play(slurred, 'electric_guitar_clean').played;
  assert.equal(guitar[0]!.joined, true);
  assert.equal(guitar[1]!.attack, 'hammered');
  assert.equal(guitar[1]!.delay, guitar[0]!.delay);
  const flute = play(slurred, 'flute').played;
  assert.equal(flute[1]!.attack, undefined);
  assert.ok(flute[0]!.duration > 1);
});

test('only sounds without a vibrato of their own get one, and only on long notes', () => {
  const long = guitarScore(guitarNote('A3', 16));
  assert.equal(play(long, 'electric_guitar_clean').played[0]!.vibrato?.upwards, true);
  assert.equal(play(long, 'violin').played[0]!.vibrato, undefined);
  assert.equal(play(long, 'acoustic_grand_piano').played[0]!.vibrato, undefined);
  assert.equal(play(guitarScore(quarters('A3', 'B3', 'C4', 'D4')), 'electric_guitar_clean').played[0]!.vibrato, undefined);
  const pitch = vibratoPitch({ cents: 22, upwards: true }, 2, 1).map(([, semitones]) => semitones);
  assert.ok(Math.min(...pitch) >= 0 && Math.max(...pitch) > 0.2 && Math.max(...pitch) <= 0.22);
});

test('what a sign asks for stays as it is', () => {
  const shape = { pitch: [[0, 0], [0.3, 2]] as Array<[number, number]> };
  assert.equal(playedShape(shape, { delay: 0, velocity: 0.6, duration: 2 }, 2, 1), shape);
  const bend = play(guitarScore(guitarNote('A3', 16, '<bend><bend-alter>2</bend-alter></bend>')), 'electric_guitar_clean');
  assert.equal(bend.played[0]!.vibrato, undefined);
});

test('the recordings of the guitar cover its range, and the packs hold what the list says', () => {
  const root = 'public/instruments/electric-guitar';
  const pitches = JSON.parse(readFileSync(`${root}/pitches.json`, 'utf8')) as Record<string, Record<string, [number, number]>>;
  for (let midi = 40; midi <= 88; midi += 1) {
    const take = guitarTake(midi, 'mf', 0)!;
    assert.ok(Math.abs(take.semitones) <= 2, String(midi));
    for (const kind of ['p1', 'mf1', 'f1', 'hammer1', 'stac1', 'release1']) assert.ok(pitches[take.pack]![kind], `${midi} ${kind}`);
  }
  assert.equal(guitarTake(30, 'mf', 0), null);
  for (const [key, pack] of Object.entries(pitches)) assert.equal(statSync(`${root}/${key}.bin`).size, Math.max(...Object.values(pack).map(([from, length]) => from + length)));
  assert.deepEqual([49, 80, 96].map((key) => kindOf(key / 127, {})), ['p', 'mf', 'f']);
});
