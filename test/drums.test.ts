import assert from 'node:assert/strict';
import test from 'node:test';

import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml } from '../lib/midi-export';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { drumKeyOf } from '../src/score-core/drums';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';

const newDrums = (instrumentIds = ['drum-set']) => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds, measureCount: 2, timeBeats: 4, timeBeatType: 4 });
const at = (beat: number, extra: object = {}) => ({ measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: beat * 8, timestampDen: 32, ...extra });
const write = (beat: number, step: string, octave: number, extra: object = {}) => ({ type: 'insertNoteAt', ...at(beat), step, octave, alter: 0, durationType: 'quarter', ...extra });
const run = async (xml: string, commands: object[]) => applyDocumentCommands(buildDocumentState(xml, 'drums.musicxml', 1), commands as never);
const played = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(xml).data).tracks.flatMap((track) => track.notes.map((note) => note.midi));
const elements = (xml: string) => [...xml.matchAll(/<note\b[\s\S]*?<\/note>/g)].map((match) => match[0]).filter((note) => note.includes('<unpitched>'));

test('a note on a drum staff is the drum of its place: instrument, notehead, stem, no accidental', async () => {
  const result = await run(newDrums(), [write(0, 'F', 4), write(1, 'G', 5, { alter: 1, writtenAccidental: 'sharp' }), write(2, 'C', 5), write(3, 'A', 5)]);
  assert.equal(result.error ?? null, null);
  const notes = elements(result.xml);
  assert.equal(notes.length, 4);
  assert.match(notes[0]!, /<display-step>F<\/display-step>\s*<display-octave>4</);
  assert.match(notes[0]!, /<instrument id="P1-I37"\/>/);
  assert.doesNotMatch(notes[0]!, /<notehead>/);
  assert.match(notes[1]!, /<notehead>x<\/notehead>/);
  assert.doesNotMatch(notes[1]!, /<accidental>/);
  assert.match(notes[1]!, /<stem>up<\/stem>/);
  assert.deepEqual(played(result.xml), [36, 42, 38, 49]);
  assert.doesNotMatch(result.xml, /<pitch>/);
});

test('two drums on one place are told apart by the key, and the arrow goes from drum to drum', async () => {
  const written = await run(newDrums(), [write(0, 'G', 5, { drumKey: 46 }), write(1, 'C', 5, { drumKey: 37 })]);
  assert.deepEqual(played(written.xml), [46, 37]);
  assert.match(elements(written.xml)[0]!, /<notehead>circle-x<\/notehead>/);
  assert.match(elements(written.xml)[1]!, /<notehead>slashed<\/notehead>/);
  const down = await run(written.xml, [{ type: 'transposeChromatic', ...at(0), semitones: -1 }, { type: 'transposeChromatic', ...at(1), semitones: 1 }]);
  assert.deepEqual(played(down.xml), [42, 47]);
  assert.doesNotMatch(elements(down.xml)[1]!, /<notehead>/);
  const moved = await run(down.xml, [{ type: 'changeNotePitch', ...at(0), step: 'F', octave: 5, alter: 0, drumKey: 53 }]);
  assert.deepEqual(played(moved.xml), [53, 47]);
});

test('a chord of drums, the feet in the second voice, and a rest in place of a drum', async () => {
  const result = await run(newDrums(), [write(0, 'G', 5), write(0, 'C', 5, { asChord: true }), write(0, 'F', 4, { voiceId: 2 })]);
  assert.deepEqual(played(result.xml).sort(), [36, 38, 42]);
  const foot = elements(result.xml).find((note) => note.includes('P1-I37'))!;
  assert.match(foot, /<stem>down<\/stem>/);
  assert.match(foot, /<voice>2<\/voice>/);
  const removed = await run(result.xml, [{ type: 'replaceWithRest', ...at(0, { voiceId: 2 }), durationType: 'quarter' }]);
  assert.deepEqual(played(removed.xml).sort(), [38, 42]);
  assert.doesNotMatch(removed.xml.match(/<note\b(?:(?!<\/note>)[\s\S])*<rest[\s\S]*?<\/note>/g)!.join(''), /<instrument |<notehead>/);
});

test('transposing leaves the drums where they are and moves the others', async () => {
  const start = await run(newDrums(['flute', 'drum-set']), [
    { type: 'insertNoteAt', corePartId: 'part:P1', ...at(0), step: 'C', octave: 5, alter: 0, durationType: 'quarter' },
    write(0, 'C', 5, { corePartId: 'part:P2' }),
  ]);
  const result = await run(start.xml, [{ type: 'transposeDocumentChromatic', semitones: 2 }]);
  assert.deepEqual(played(result.xml), [74, 38]);
  assert.match(result.xml, /<display-step>C<\/display-step>/);
});

test('a file keeps its own drums: a new note takes the instrument and head the staff already uses', async () => {
  const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Kit</part-name>
    <score-instrument id="X1"><instrument-name>Ride Cymbal</instrument-name></score-instrument><score-instrument id="X2"><instrument-name>Snare</instrument-name></score-instrument>
    <midi-instrument id="X1"><midi-channel>10</midi-channel><midi-unpitched>52</midi-unpitched></midi-instrument></score-part></part-list>
    <part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>
    <note><unpitched><display-step>G</display-step><display-octave>5</display-octave></unpitched><duration>8</duration><instrument id="X1"/><voice>1</voice><type>quarter</type><notehead>diamond</notehead></note>
    <note><rest/><duration>24</duration><voice>1</voice><type>half</type><dot/></note></measure></part></score-partwise>`;
  const result = await run(xml, [write(1, 'G', 5), write(2, 'C', 5), write(3, 'F', 4)]);
  const notes = elements(result.xml);
  assert.match(notes[1]!, /<instrument id="X1"\/>[\s\S]*<notehead>diamond<\/notehead>/);
  assert.match(notes[2]!, /<instrument id="X2"\/>/);
  assert.match(notes[3]!, /<instrument id="P1-I37"\/>/);
  assert.match(result.xml, /<score-instrument id="P1-I37">\s*<instrument-name>Bass Drum 1<\/instrument-name>/);
  assert.ok(result.xml.lastIndexOf('<score-instrument') < result.xml.indexOf('<midi-instrument'), 'the order the schema asks for');
  const part = importMusicXmlToCore(result.xml).score.parts[0]!;
  assert.deepEqual(part.staves[0]!.measures[0]!.voices[0]!.events.map((event) => (event.kind === 'note' ? drumKeyOf(event, part.drums) : null)), [51, 51, 38, 36]);
});

test('notes with a pitch on a staff with a percussion clef stay what the file says', async () => {
  const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Kit</part-name></score-part></part-list>
    <part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>
    <note><pitch><step>C</step><octave>2</octave></pitch><duration>8</duration><voice>1</voice><type>quarter</type></note>
    <note><rest/><duration>24</duration><voice>1</voice><type>half</type><dot/></note></measure></part></score-partwise>`;
  const result = await run(xml, [write(1, 'D', 2)]);
  assert.equal(elements(result.xml).length, 0);
  assert.deepEqual(played(result.xml), [36, 38]);
});

test('a triangle stays a triangle when another drum joins its part', async () => {
  const triangle = '<note><unpitched><display-step>E</display-step><display-octave>4</display-octave></unpitched><duration>1</duration><voice>1</voice><type>quarter</type></note>';
  const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Triangle</part-name><score-instrument id="P1-I1"><instrument-name>Triangle</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-channel>10</midi-channel><midi-unpitched>82</midi-unpitched></midi-instrument></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>${triangle.repeat(3)}<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type></note></measure></part></score-partwise>`;
  assert.deepEqual(played(xml), [81, 81, 81]);
  assert.deepEqual(played((await run(xml, [{ ...write(3, 'C', 5), timestampNum: 3, timestampDen: 4 }])).xml), [81, 81, 81, 38]);
});

test('an open hi-hat over the barline stays open', async () => {
  const hat = await run(newDrums(), [write(0, 'G', 5, { drumKey: 46, durationType: 'half' })]);
  const short = await run(hat.xml, [{ type: 'setTimeSignature', beats: 1, beatType: 4 }]);
  assert.deepEqual(elements(short.xml).map((note) => /circle-x/.test(note)), [true, true]);
});
