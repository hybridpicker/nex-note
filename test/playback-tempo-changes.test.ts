import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { loadPlaybackMidiBuffer } from '../hooks/usePlayback.ts';
import { buildFallbackMidiFromMusicXml, sanitizeXmlForMidiExport } from '../lib/midi-export.ts';
import { gradualTempoFactor } from '../lib/playback-tempo-changes.ts';

const words = (text: string) => `<direction placement="above"><direction-type><words>${text}</words></direction-type></direction>`;
const tempo = (bpm: number) => `<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
const note = (duration: number, type: string) => `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`;
const QUARTERS = note(1, 'quarter').repeat(4);

function score(marks: Record<number, string>, bars = 5, music: Record<number, string> = {}) {
  const measures = Array.from({ length: bars }, (_, index) => `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${marks[index + 1] ?? ''}${music[index + 1] ?? QUARTERS}</measure>`);
  return `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`;
}
const tempi = (xml: string) => {
  const written = sanitizeXmlForMidiExport(xml);
  const { header } = new Midi(buildFallbackMidiFromMusicXml(written.xml).data);
  return header.tempos.map((entry) => `${entry.ticks / header.ppq}:${Math.round(entry.bpm)}`);
};

test('words that change the tempo by degrees', () => {
  assert.equal(gradualTempoFactor('rit.'), 0.75);
  assert.equal(gradualTempoFactor('Rallentando'), 0.75);
  assert.equal(gradualTempoFactor('accel.'), 1.33);
  assert.equal(gradualTempoFactor('poco rit.'), 0.875);
  assert.equal(gradualTempoFactor('molto rit.'), 0.625);
  for (const other of ['ritmico', 'dolce', 'Allegro', 'a tempo', 'accelerated feel']) assert.equal(gradualTempoFactor(other), null, other);
});

test('rit. slows down until "a tempo", which brings the old tempo back', () => {
  assert.deepEqual(tempi(score({ 1: tempo(120), 2: words('rit.'), 4: words('a tempo') })), [
    '0:120', '4:120', '5:116', '6:111', '7:107', '8:103', '9:99', '10:94', '11:90', '12:120',
  ]);
});

test('rit. ends at the next tempo mark, and Tempo I is the first tempo of the score', () => {
  const marks = tempi(score({ 1: tempo(100), 2: tempo(140) + words('accel.'), 3: tempo(160), 4: words('Tempo I') }));
  assert.deepEqual(marks.slice(-3), ['7:186', '8:160', '12:100']);
});

test('rit. with a dashed line ends where the line ends, and the tempo stays there', () => {
  const dashes = (type: string) => `<direction><direction-type><dashes type="${type}" number="1"/></direction-type></direction>`;
  assert.deepEqual(tempi(score({ 1: tempo(120), 2: words('rit.') + dashes('start'), 3: dashes('stop'), 6: words('a tempo') }, 7)), ['0:120', '4:120', '5:110', '6:100', '7:90', '20:120']);
});

test('at the end of the score it reaches the last note; far from it only the next bar', () => {
  assert.equal(tempi(score({ 1: tempo(120), 4: words('rit.') })).at(-1), '19:90');
  const far = tempi(score({ 1: tempo(120), 2: words('rit.') }, 20));
  assert.deepEqual(far.slice(-2), ['11:90', '12:120']);
});

test('only places where a note begins get a tempo, and nothing is written without a change', () => {
  const xml = score({ 1: tempo(120), 2: words('rit.') }, 5, { 3: `${note(2, 'half')}${words('a tempo')}${note(2, 'half')}`, 4: note(4, 'whole') });
  assert.deepEqual(tempi(xml).slice(-2), ['8:96', '10:120']);
  assert.equal(sanitizeXmlForMidiExport(score({ 1: tempo(120), 3: words('a tempo') })).tempoSteps, 0);
});

// WF117: right after an edit the sound comes from the app itself, until MuseScore's rendering is there.
test('the first Play after an edit slows down as the later ones do', async () => {
  const xml = score({ 1: tempo(120), 2: words('rit.'), 4: words('a tempo') });
  const noServer = async () => { throw new Error('offline'); };
  const { buffer, renderer } = await loadPlaybackMidiBuffer(xml, noServer);
  assert.equal(renderer, 'client-fallback');
  const { header } = new Midi(buffer);
  assert.deepEqual(header.tempos.map((entry) => `${entry.ticks / header.ppq}:${Math.round(entry.bpm)}`), tempi(xml));
});
