import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';

const note = (step: string, duration: number, ornaments = '', { tie = '', extra = '' } = {}) => `<note>${extra}<pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration>${tie && `<tie type="${tie}"/>`}<voice>1</voice>${ornaments || tie ? `<notations>${tie && `<tied type="${tie}"/>`}${ornaments && `<ornaments>${ornaments}</ornaments>`}</notations>` : ''}</note>`;
/** Bars of 4/4 in D major with a quarter of four divisions; bars and keys as MuseScore 4 plays them. */
const play = async (...bars: string[]) => {
  const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>4</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${bar}</measure>`).join('')}</part></score-partwise>`;
  const midi = new Midi((await buildFallbackMidiFromMusicXml(xml)).data);
  return midi.tracks.flatMap((track) => track.notes.map((entry) => ({ midi: entry.midi, at: entry.ticks / midi.header.ppq, for: entry.durationTicks / midi.header.ppq })));
};
const chord = (duration: number, notations = '') => ['C', 'E', 'G'].map((step, index) => note(step, duration, '', { extra: index ? '<chord/>' : '' }).replace('</note>', `${notations && `<notations>${notations}</notations>`}</note>`)).join('');
const short = (notes: Awaited<ReturnType<typeof play>>) => notes.map((entry) => `${entry.midi}:${entry.for}`);

test('mordents and turns play their notes in the key, then hold the note', async () => {
  const notes = await play(
    note('E', 8, '<mordent/>') + note('E', 8, '<inverted-mordent/>'),
    note('E', 8, '<turn/>') + note('B', 8, '<inverted-turn/>'),
  );
  assert.deepEqual(short(notes), [
    '76:0.125', '74:0.125', '76:1.75', '76:0.125', '78:0.125', '76:1.75',
    '78:0.125', '76:0.125', '74:0.125', '76:1.625', '81:0.125', '83:0.125', '85:0.125', '83:1.625',
  ]);
});

test('a trill goes on for the note, its tie and its line, with the accidental written at it', async () => {
  const [tied] = [await play(note('E', 8, '<trill-mark/>', { tie: 'start' }) + note('E', 8, '', { tie: 'stop' }))];
  assert.equal(tied.length, 32);
  assert.deepEqual(tied.slice(0, 4).map((entry) => entry.midi), [76, 78, 76, 78]);
  const line = await play(note('E', 4, '<trill-mark/><wavy-line type="start"/>') + note('G', 4) + note('A', 4, '<wavy-line type="stop"/>') + note('B', 4));
  assert.equal(line.length, 25);
  assert.deepEqual([0, 1, 8, 9, 16, 17, 24].map((index) => line[index]!.midi), [76, 78, 79, 81, 81, 83, 83]);
  const natural = await play(note('E', 16, '<trill-mark/><accidental-mark>natural</accidental-mark>'));
  assert.equal(natural[1]!.midi, 77);
});

test('short notes squeeze the ornament, chords share it, and a wavy line alone is no trill', async () => {
  const quick = await play(note('E', 1, '<turn/>') + note('E', 1) + note('E', 2) + note('E', 4) + note('E', 8));
  assert.deepEqual(short(quick).slice(0, 4), ['78:0.0625', '76:0.0625', '74:0.0625', '76:0.0625']);
  const chord = await play(note('E', 8, '<mordent/>') + note('G', 8, '', { extra: '<chord/>' }) + note('E', 8));
  assert.deepEqual(chord.filter((entry) => entry.at === 0.125).map((entry) => entry.midi).sort(), [74, 78]);
  assert.equal((await play(note('E', 8, '<wavy-line type="start"/>') + note('E', 8, '<wavy-line type="stop"/>'))).length, 2);
  assert.equal((await play(note('E', 8, '<trill-mark/><wavy-line type="start"/>') + note('E', 8))).length, 17, 'a line without an end');
});

test('a cue is what another player has: it is seen and not heard', async () => {
  const notes = await play(note('E', 8, '', { extra: '<cue/>' }) + note('G', 8));
  assert.deepEqual(notes.map((entry) => entry.midi), [79]);
});

test('an arpeggio rolls its notes within a fifth of a second, up or down', async () => {
  const rolled = await play(chord(8, '<arpeggiate/>') + chord(8, '<arpeggiate direction="down"/>'), chord(8, '<non-arpeggiate type="bottom"/>') + chord(8));
  const at = (from: number, to: number) => rolled.filter((entry) => entry.at >= from && entry.at < to).sort((left, right) => left.midi - right.midi).map((entry) => [entry.midi, Number(entry.at.toFixed(2)), Number((entry.at + entry.for).toFixed(2))]);
  assert.deepEqual(at(0, 2), [[72, 0, 2], [76, 0.2, 2], [79, 0.4, 2]]);
  assert.deepEqual(at(2, 4), [[72, 2.4, 4], [76, 2.2, 4], [79, 2, 4]]);
  assert.deepEqual(at(4, 6).map(([, start]) => start), [4, 4, 4]);
});

test('a glissando runs through the semitones in the last third of its note', async () => {
  const line = (type: string) => `<notations><glissando type="${type}" number="1" line-type="wavy"/></notations></note>`;
  const notes = await play(note('G', 6).replace('</note>', line('start')) + note('E', 2).replace('</note>', line('stop')) + note('E', 8));
  assert.deepEqual(notes.map((entry) => [entry.midi, entry.at, entry.for]), [[79, 0, 1], [78, 1, 0.25], [77, 1.25, 0.25], [76, 1.5, 0.5], [76, 2, 2]]);
});

test('a line that never ends does not trill on until the next one', async () => {
  const plain = note('C', 4).repeat(4);
  const open = note('E', 4, '<trill-mark/><wavy-line type="start"/>') + note('G', 4) + note('A', 4) + note('B', 4);
  const closed = note('E', 8, '<trill-mark/><wavy-line type="start"/>') + note('G', 8, '<wavy-line type="stop"/>');
  assert.equal((await play(open, plain, closed)).length, 8 + 3 + 4 + 32);
});

test('a trill on a drum is a roll', async () => {
  const drum = '<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>16</duration><voice>1</voice><type>whole</type><notations><ornaments><trill-mark/></ornaments></notations></note>';
  const notes = await play(drum);
  assert.equal(notes.length, 32);
  assert.equal(new Set(notes.map((entry) => entry.midi)).size, 1);
});
