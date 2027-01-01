import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';
import { parsePlaybackMidi } from '../hooks/usePlayback';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { guitarNote, guitarScore, TECHNIQUE_BARS as BARS } from './support/guitar-techniques';

const shapes = (xml: string) => parsePlaybackMidi(new Midi(buildFallbackMidiFromMusicXml(xml).data), importMusicXmlToCore(xml)).parsed.notes.map((note) => note.shape);
const near = (actual: number | undefined, expected: number, message?: string) => assert.ok(actual != null && Math.abs(actual - expected) < 0.02, `${message ?? ''} ${actual} is not ${expected}`);

test('notes that are simply struck have no shape', () => {
  assert.deepEqual(shapes(guitarScore(BARS.plain)), [undefined, undefined]);
});

test('a hammer-on and a pull-off leave the pick out of the second note, and the first one ends there', () => {
  for (const [bar, attack] of [[BARS.hammer, 'hammered'], [BARS.pull, 'pulled']] as const) {
    const [first, second] = shapes(guitarScore(bar));
    assert.equal(first?.joined, true);
    near(first?.seconds, 1);
    assert.equal(first?.attack, undefined);
    assert.equal(second?.attack, attack);
    near(second?.sounding, 1);
  }
});

test('a slide reaches the next note at its beat and does not start another one there', () => {
  const [first, second, third] = shapes(guitarScore(BARS.slide, BARS.plain));
  assert.equal(first?.pitch?.[0]?.[1], 0);
  near(first?.pitch?.at(-1)?.[0], 1);
  assert.equal(first?.pitch?.at(-1)?.[1], 3);
  assert.equal(second?.attack, 'slid');
  assert.equal(second?.pitch, undefined);
  assert.equal(third, undefined);
});

test('a slide without a goal leaves the note downwards', () => {
  const [only] = shapes(guitarScore(guitarNote('A3', 8, '', '<slide type="start"/>') + '<note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>'));
  assert.equal(only?.fades, true);
  assert.equal(only?.pitch?.at(-1)?.[1], -5);
});

test('a bend goes up by its size and stays, one from Guitar Pro follows its points', () => {
  const [bend] = shapes(guitarScore(BARS.bend));
  assert.equal(bend?.pitch?.[0]?.[1], 0);
  assert.equal(bend?.pitch?.at(-1)?.[1], 2);
  assert.ok(bend!.pitch!.at(-1)![0] < 0.5);
  const [release] = shapes(guitarScore(guitarNote('A3', 16, '<bend><bend-alter>1</bend-alter></bend><other-technical>gp:bend-points=30:4,60:0</other-technical>')));
  assert.equal(Math.max(...release!.pitch!.map(([, semitones]) => semitones)), 2);
  assert.equal(release?.pitch?.at(-1)?.[1], 0);
});

test('a bend at the second note of a tie begins there', () => {
  const [note] = shapes(guitarScore(guitarNote('A3', 8, '', '<tied type="start"/>') + guitarNote('A3', 8, '<bend><bend-alter>2</bend-alter></bend>', '<tied type="stop"/>')));
  const begins = note!.pitch!.filter(([, semitones]) => semitones === 0).at(-1)![0];
  assert.ok(begins >= 0.95 && begins < 1.2, String(begins));
});

test('a vibrato goes up and back, damped strings are short, a ringing one goes on', () => {
  const [vibrato, palm, dead, ring] = shapes(guitarScore(BARS.vibrato, BARS.palm, BARS.dead, BARS.ring, BARS.plain));
  const waves = vibrato!.pitch!.map(([, semitones]) => semitones);
  assert.ok(Math.min(...waves) >= 0 && Math.max(...waves) > 0.4);
  assert.equal(palm?.damp, 'palm');
  assert.equal(dead?.damp, 'dead');
  assert.ok(dead!.seconds! < 0.1);
  near(ring?.seconds, 2, 'until the string is struck again');
});

test('a grace note that slides or hammers leads into its note', () => {
  const [, slid] = shapes(guitarScore(guitarNote('G3', 0, '', '<slide type="start"/>') + guitarNote('A3', 16)));
  assert.equal(slid?.attack, 'slid');
  assert.equal(slid?.pitch?.[0]?.[1], -2);
  const [, hammered] = shapes(guitarScore(guitarNote('G3', 0, '<hammer-on type="start">H</hammer-on>') + guitarNote('A3', 16)));
  assert.equal(hammered?.attack, 'hammered');
});

test('the end of a slide is not the start of another, and stays in the file', () => {
  const events = importMusicXmlToCore(guitarScore(BARS.slide)).score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
  assert.deepEqual(events.map((event) => (event.kind === 'note' ? event.guitar?.techniques : null)), [['slide'], []]);
  assert.match(events[1]!.preservedXml!.notationChildren!.join(''), /<slide type="stop"/);
});
