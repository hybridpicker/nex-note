import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { clickFirstEvent, documentIssues, mountEditor, voiceSummary } from './support/entry-harness.ts';
import { BASS, CLARINET_BB, PIANO, TREBLE, scoreXml } from './support/entry-fixtures.ts';

/*
 * Values that begin off the beat (iteration 25, turned round in iteration 84). A note is written with
 * the value that was typed, wherever it begins, as in MuseScore; until then the rhythm speller made
 * tied notes of an off-beat quarter. Ties remain where one note value is not enough and over the
 * barline. A typed rest keeps its value the same way (iteration 85); only the rests that fill up the
 * bar are spelled along the beats.
 * Summary format: m<bar>@<onset in quarters>, ~ = tie.
 */

const quarters = (octave: number, voice = 1) => ['C', 'D', 'E', 'F']
  .map((step) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>${voice}</voice><type>quarter</type></note>`)
  .join('');

function enter(
  xml: string,
  script: string,
  where: { partIndex?: number; staff?: number; voice?: number } = {},
  show: Array<{ partIndex?: number; staff?: number; voice?: number }> = [where],
) {
  const harness = mountEditor(xml);
  clickFirstEvent(harness, where);
  const before = harness.batches.length;
  harness.press(script);
  harness.rerender();
  const result = {
    voices: show.map((lane) => voiceSummary(harness.xml, lane)),
    batches: harness.batches.length - before,
    issues: documentIssues(harness.xml).map((issue) => issue.code),
  };
  harness.unmount();
  return result;
}

const oneBar = (beats = 4, beatType = 4, measures = 1) => scoreXml({ beats, beatType, measures, parts: [TREBLE] });

test('an off-beat quarter stays a quarter and the next note follows it', () => {
  const result = enter(oneBar(), 'N 4 c 5 d e');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 eighth', 'm1@0.5 D5 quarter', 'm1@1.5 E5 quarter', 'm1@2.5 r eighth', 'm1@3 r quarter',
  ]);
  assert.equal(result.batches, 3);
  assert.deepEqual(result.issues, []);
});

test('an off-beat half and the next half crossing the barline keep their full length', () => {
  const result = enter(oneBar(4, 4, 2), 'N 4 c 6 d e');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 eighth', 'm1@0.5 D5 half', 'm1@2.5 E5 quarter.~',
    'm2@0 E5 eighth', 'm2@0.5 r eighth', 'm2@1 r quarter', 'm2@2 r half',
  ]);
  assert.deepEqual(result.issues, []);
});

test('an eighth that crosses a beat after a dotted rhythm stays an eighth', () => {
  const result = enter(oneBar(), 'N 3 c 4 d e f');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 16th', 'm1@0.25 D5 eighth', 'm1@0.75 E5 eighth', 'm1@1.25 F5 eighth', 'm1@1.75 r 16th', 'm1@2 r half',
  ]);
});

test('a quarter after a 16th stays a quarter', () => {
  const result = enter(oneBar(), 'N 3 c 5 d e');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 16th', 'm1@0.25 D5 quarter', 'm1@1.25 E5 quarter', 'm1@2.25 r eighth.', 'm1@3 r quarter',
  ]);
});

test('an off-beat dotted quarter stays one note', () => {
  const result = enter(oneBar(), 'N 4 c 5 . d e');
  assert.deepEqual(result.voices[0], ['m1@0 C5 eighth', 'm1@0.5 D5 quarter.', 'm1@2 E5 quarter.', 'm1@3.5 r eighth']);
});

test('an off-beat quarter rest stays a quarter rest and the next note follows it', () => {
  const result = enter(oneBar(), 'N 4 c 5 0 d');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 eighth', 'm1@0.5 r quarter', 'm1@1.5 D5 quarter', 'm1@2.5 r eighth', 'm1@3 r quarter',
  ]);
});

test('an off-beat dotted quarter rest stays one rest', () => {
  const result = enter(oneBar(), 'N 4 c 5 . 0 d');
  assert.deepEqual(result.voices[0], ['m1@0 C5 eighth', 'm1@0.5 r quarter.', 'm1@2 D5 quarter.', 'm1@3.5 r eighth']);
});

test('after a 16th triplet an off-beat quarter stays a quarter', () => {
  const result = enter(oneBar(), 'N 4 Cmd+3 c d e 5 f g');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 16th', 'm1@0.167 D5 16th', 'm1@0.333 E5 16th', 'm1@0.5 F5 quarter', 'm1@1.5 G5 quarter',
    'm1@2.5 r eighth', 'm1@3 r quarter',
  ]);
});

test('eighth triplet members still advance one slot at a time', () => {
  const result = enter(oneBar(), 'N 5 Cmd+3 c d e 5 f g');
  assert.deepEqual(result.voices[0], ['m1@0 C5 eighth', 'm1@0.333 D5 eighth', 'm1@0.667 E5 eighth', 'm1@1 F5 quarter', 'm1@2 G5 quarter', 'm1@3 r quarter']);
});

test('a note split at the barline continues after its tied tail in the next bar', () => {
  const result = enter(oneBar(4, 4, 2), 'N 5 c d e 4 f 6 g a');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 quarter', 'm1@1 D5 quarter', 'm1@2 E5 quarter', 'm1@3 F5 eighth', 'm1@3.5 G5 eighth~',
    'm2@0 G5 quarter.', 'm2@1.5 A5 half', 'm2@3.5 r eighth',
  ]);
});

test('voice 2 eighths and off-beat quarters under voice 1 quarters', () => {
  const xml = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': quarters(5) } }] });
  const result = enter(xml, 'N Cmd+Alt+2 4 c 5 d e', {}, [{ voice: 1 }, { voice: 2 }]);
  assert.deepEqual(result.voices[0], ['m1@0 C5 quarter', 'm1@1 D5 quarter', 'm1@2 E5 quarter', 'm1@3 F5 quarter']);
  assert.deepEqual(result.voices[1], [
    'm1@0 C5 eighth', 'm1@0.5 D5 quarter', 'm1@1.5 E5 quarter', 'm1@2.5 r eighth', 'm1@3 r quarter',
  ]);
  assert.deepEqual(result.issues, []);
});

test('piano left hand (stored voice 5) sixteenths and eighths across beats', () => {
  const xml = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [PIANO] });
  const result = enter(xml, 'N 3 c 4 d e f 0', { staff: 2, voice: 5 }, [{ staff: 2, voice: 5 }, { staff: 1 }]);
  assert.deepEqual(result.voices[0], [
    'm1@0 C3 16th', 'm1@0.25 D3 eighth', 'm1@0.75 E3 eighth', 'm1@1.25 F3 eighth', 'm1@1.75 r eighth',
    'm1@2.25 r eighth.', 'm1@3 r quarter',
  ]);
  assert.deepEqual(result.voices[1], ['m1@0 r whole']);
});

test('a transposing middle part keeps off-beat values and leaves the other parts alone', () => {
  const xml = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [TREBLE, CLARINET_BB, { ...BASS, id: 'P3' }] });
  const result = enter(xml, 'N 4 c 5 + f g', { partIndex: 1 }, [{ partIndex: 0 }, { partIndex: 1 }, { partIndex: 2 }]);
  assert.deepEqual(result.voices[0], ['m1@0 r whole']);
  assert.deepEqual(result.voices[1], [
    'm1@0 C5 eighth', 'm1@0.5 F#5 quarter', 'm1@1.5 G5 quarter', 'm1@2.5 r eighth', 'm1@3 r quarter',
  ]);
  assert.deepEqual(result.voices[2], ['m1@0 r whole']);
});

test('3/4: an off-beat half and a quarter crossing the barline', () => {
  const result = enter(oneBar(3, 4, 2), 'N 4 c 6 d 5 e');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 eighth', 'm1@0.5 D5 half', 'm1@2.5 E5 eighth~',
    'm2@0 E5 eighth', 'm2@0.5 r eighth', 'm2@1 r quarter', 'm2@2 r quarter',
  ]);
});

test('6/8: quarter inside the beat, dotted quarter crossing the barline', () => {
  const result = enter(oneBar(6, 8, 2), 'N 4 c 5 d 4 e 5 . f');
  assert.deepEqual(result.voices[0], [
    'm1@0 C5 eighth', 'm1@0.5 D5 quarter', 'm1@1.5 E5 eighth', 'm1@2 F5 quarter~',
    // 6/8 beats in dotted quarters: the rest of beat 1 is a quarter, beat 2 a dotted-quarter rest.
    'm2@0 F5 eighth', 'm2@0.5 r quarter', 'm2@1.5 r quarter.',
  ]);
});

test('pitch-before-duration (M) advances past the whole entered value', () => {
  const result = enter(oneBar(), 'N M d 4 e 5 f 5');
  // Onsets and values only: the register of the first M-mode pitch is tracked separately.
  assert.deepEqual(result.voices[0].map((entry) => entry.replace(/ ([A-G][#b]?)\d/, ' $1')), [
    'm1@0 D eighth', 'm1@0.5 E quarter', 'm1@1.5 F quarter', 'm1@2.5 r eighth', 'm1@3 r quarter',
  ]);
});

/** The rests of bar 1 after a script, and that saving and opening the score changes nothing. */
function rests(script: string, beats = 4, beatType = 4) {
  const harness = mountEditor(oneBar(beats, beatType, 2));
  clickFirstEvent(harness, {});
  harness.press(script);
  harness.rerender();
  const lines = voiceSummary(harness.xml, {});
  assert.deepEqual(voiceSummary(buildDocumentState(harness.xml).xml, {}), lines, 'opened again it reads the same');
  assert.deepEqual(documentIssues(harness.xml), []);
  harness.unmount();
  return lines.filter((line) => line.startsWith('m1@'));
}

test('WF199: typed rests keep their value beside the beat and over the half-bar', () => {
  assert.deepEqual(rests('N 4 c 6 0 d'), ['m1@0 C5 eighth', 'm1@0.5 r half', 'm1@2.5 D5 quarter.~']);
  assert.deepEqual(rests('N 5 c 6 0 5 d'), ['m1@0 C5 quarter', 'm1@1 r half', 'm1@3 D5 quarter']);
  assert.deepEqual(rests('N 3 c 5 0 0 d'), ['m1@0 C5 16th', 'm1@0.25 r quarter', 'm1@1.25 r quarter', 'm1@2.25 D5 quarter', 'm1@3.25 r eighth.']);
  assert.deepEqual(rests('N 4 c c 5 0 d', 6, 8), ['m1@0 C5 eighth', 'm1@0.5 C5 eighth', 'm1@1 r quarter', 'm1@2 D5 quarter']);
});

test('WF199: a later entry in the bar leaves typed rests alone', () => {
  assert.deepEqual(rests('N 4 c 5 0 d 4 e f'), ['m1@0 C5 eighth', 'm1@0.5 r quarter', 'm1@1.5 D5 quarter', 'm1@2.5 E5 eighth', 'm1@3 F5 eighth', 'm1@3.5 r eighth']);
  assert.deepEqual(rests('N 5 c 6 0 5 d Escape Cmd+Home N 4 c d'), ['m1@0 C5 eighth', 'm1@0.5 D5 eighth', 'm1@1 r half', 'm1@3 D5 quarter']);
});

test('WF199: a copied rest keeps its value on the beats it was copied from', () => {
  const harness = mountEditor(oneBar(4, 4, 2));
  clickFirstEvent(harness, {});
  harness.press('N 4 c 5 0 d Escape Cmd+Home Cmd+Shift+ArrowRight Cmd+c Cmd+ArrowRight Cmd+v');
  harness.rerender();
  const lines = voiceSummary(harness.xml, {});
  assert.deepEqual(lines.slice(5), lines.slice(0, 5).map((line) => line.replace('m1@', 'm2@')));
  assert.equal(lines[1], 'm1@0.5 r quarter');
  harness.unmount();
});

test('WF199: Delete leaves a rest as long as the note, and a rest as it is', () => {
  const expected = ['m1@0 C5 eighth', 'm1@0.5 r quarter', 'm1@1.5 E5 quarter', 'm1@2.5 r eighth', 'm1@3 r quarter'];
  assert.deepEqual(rests('N 4 c 5 d e Escape Cmd+Home ArrowRight Delete'), expected);
  assert.deepEqual(rests('N 4 c 5 0 e Escape Cmd+Home ArrowRight Delete'), expected);
});

test('WF199: the rests that fill up the bar still show the beats', () => {
  assert.deepEqual(rests('N 4 c'), ['m1@0 C5 eighth', 'm1@0.5 r eighth', 'm1@1 r quarter', 'm1@2 r half']);
  assert.deepEqual(rests('N 4 c 5 0'), ['m1@0 C5 eighth', 'm1@0.5 r quarter', 'm1@1.5 r eighth', 'm1@2 r half']);
});

test('WF199: a rest of a file beside the beat stays when another bar or the bar itself is edited', () => {
  const bar = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>eighth</type></note><note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note><note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>eighth</type></note><note><rest/><duration>8</duration><voice>1</voice><type>half</type></note>';
  const harness = mountEditor(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': bar } }] }));
  clickFirstEvent(harness, {});
  harness.press('ArrowUp');
  harness.rerender();
  assert.deepEqual(voiceSummary(harness.xml, {}).slice(1), ['m1@0.5 r quarter', 'm1@1.5 D5 eighth', 'm1@2 r half']);
  harness.unmount();
});
