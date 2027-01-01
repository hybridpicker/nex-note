import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { documentToAbc, musicXmlToAbc } from '@/lib/abc-export';
import { abcToMusicXml, looksLikeAbc } from '@/lib/abc-import';
import { abcKey, readAbcKey } from '@/lib/abc-notation';
import { readMeasures } from '@/src/nex-note/agent/read-measures';
import { buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import { isTabStaff } from '@/src/score-core/guitar-octave';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

const open = (abc: string) => { const read = abcToMusicXml(abc); return { ...read, document: buildDocumentState(read.xml).coreDocument! }; };
type Bar = { measureNumber: number; barOnThePage?: number; staves: Array<Record<string, unknown> & { voices: Record<string, string>; signs?: Array<Record<string, string>> }> };
const barsOf = (document: ScoreDocumentModel) => readMeasures(document, { startMeasureNumber: 1, endMeasureNumber: 999 }).measures as unknown as Bar[];
const tune = (music: string, head = 'M:4/4\nL:1/8\nK:C') => `X:1\nT:Test\n${head}\n${music}\n`;
const voice = (abc: string, bar = 0) => Object.values(barsOf(open(abc).document)[bar]!.staves[0]!.voices)[0];

/** Every sounding note of the staves that are no tablature: where, how long, how high. */
function notes(document: ScoreDocumentModel) {
  return document.score.parts.flatMap((part, partIndex) => part.staves.filter((staff) => part.staves.length === 1 || !isTabStaff(part, staff.staffIndex)).flatMap((staff, staffIndex) => staff.measures.flatMap((measure, bar) => measure.voices.flatMap((lane) => lane.events
    .filter((event) => event.kind === 'note' && !event.gap)
    .map((event) => `${partIndex}.${staffIndex} bar ${bar + 1} at ${(event.timestampNum / event.timestampDen).toFixed(4)} for ${(event.durationDivisions / event.timestampDen).toFixed(4)}: ${event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter}/${event.pitch.octave}` : ''}${event.tieStart ? '~' : ''}`))))).sort();
}

test('every fixture goes to ABC and back with all its notes, in time and in pitch', () => {
  const walk = (folder: string): string[] => readdirSync(folder).flatMap((name) => { const path = join(folder, name); return statSync(path).isDirectory() ? walk(path) : /\.(musicxml|xml)$/.test(name) ? [path] : []; });
  let count = 0;
  const wrong: string[] = [];
  for (const file of walk('test/fixtures')) {
    const before = buildDocumentState(readFileSync(file, 'utf8')).coreDocument;
    if (!before || !notes(before).length) continue;
    const abc = documentToAbc(before, file);
    const after = open(abc).document;
    // This file ties its first C to nothing; ABC cannot write that, and the export leaves it out.
    const loose = file.endsWith('guitar-technique-roundtrip.musicxml') ? 'bar 1 at 0.0000 for 0.2500: C0/4~' : null;
    const [old, now] = [notes(before).map((note) => (loose && note.endsWith(loose) ? note.slice(0, -1) : note)), notes(after)];
    const lost = old.filter((note) => !now.includes(note));
    const added = now.filter((note) => !old.includes(note));
    if (lost.length || added.length) wrong.push(`${file}: lost ${lost.length} ${lost.slice(0, 3).join(' | ')}; new ${added.length} ${added.slice(0, 3).join(' | ')}`);
    count += 1;
  }
  assert.ok(count > 30, `${count} files`);
  assert.deepEqual(wrong, []);
});

test('the export writes what the old one got wrong: naturals, chords, voices together, every instrument', () => {
  const abc = musicXmlToAbc(abcToMusicXml('X:1\nM:4/4\nL:1/8\n%%score {(1 2) 3} 4\nV:1 name="Piano"\nV:2\nV:3 clef=bass\nV:4 name="Clarinet" transpose=-2\nK:G\nV:1\n=F2 F2 ^F2 [GBd]2 |\nV:2\nD8 |\nV:3\nG,,8 |\nV:4\nA8 |\n').xml);
  assert.match(abc, /^=F2 =F2 \^F2 \[GBd\]2 \|\]$/m);
  assert.match(abc, /^%%score \{\(1 2\) 3\} 4$/m);
  assert.match(abc, /^V:4 clef=treble name="Clarinet" transpose=-2$/m);
});

test('the import reads lengths, broken rhythm, tuplets, ties and accidentals as ABC means them', () => {
  assert.equal(voice(tune('A>B c/2d/2e f2 z2 |')), '0/4 dotted eighth A4, 3/16 16th B4, 1/4 16th C5, 5/16 16th D5, 3/8 eighth E5, 2/4 quarter F5, 3/4 quarter rest'.replace('dotted eighth', 'eighth.'));
  assert.equal(voice(tune('(3ABc d6 |')), '0/4 eighth A4 tuplet 3:2, 1/12 eighth B4 tuplet 3:2, 1/6 eighth C5 tuplet 3:2, 1/4 half. D5');
  assert.equal(voice(tune('^F2 F2 =F2 F2 | F8 |', 'M:4/4\nL:1/8\nK:C')), '0/4 quarter F#4, 1/4 quarter F#4, 2/4 quarter F4, 3/4 quarter F4');
  assert.equal(voice(tune('^F8- | F4 F4 |'), 1), '0/4 half F#4, 2/4 half F4');
  assert.equal(voice(tune('C5 z3 |')), '0/4 half C4~, 2/4 eighth C4, 5/8 eighth. rest'.replace('5/8 eighth. rest', '5/8 quarter. rest'));
  assert.equal(voice(tune('[CEG]4 .c2 !f!Hd2 |')), '0/4 half C4+E4+G4, 2/4 quarter C5 staccato, 3/4 quarter D5 fermata');
});

test('keys, modes, a pickup, endings, chord symbols and lyrics', () => {
  const { document, title } = open('X:1\nT:My Tune\nC:Somebody\nM:3/4\nL:1/4\nQ:1/4=90\nK:Dm\nA | "Dm"d2 e | "Bb/D"f2 "N.C."e |1 d3 :|2 d2 z |]\nw: O my love is | like a | rose *\n');
  const bars = barsOf(document);
  assert.equal(title, 'My Tune');
  assert.deepEqual([bars[0]!.barOnThePage, bars[1]!.barOnThePage], [0, 1]);
  assert.equal(bars[0]!.staves[0]!.keyFifths, -1);
  assert.match(JSON.stringify(bars[2]!.staves[0]!.signs), /"Bb\/D".*N\.C\./);
  assert.deepEqual([bars[3]!.staves[0]!.endingStarts, bars[3]!.staves[0]!.rightBarline, bars[4]!.staves[0]!.endingStarts], ['1', 'repeat-end', '2']);
  assert.match(bars[1]!.staves[0]!.voices[1]!, /D5 "my", 2\/4 quarter E5 "love"/);
  for (const [text, fifths] of [['C', 0], ['Am', 0], ['Dmix', 1], ['Edor', 2], ['F#m', 3], ['Bb', -2], ['G minor', -2], ['Ebmaj', -3]] as const) assert.equal(readAbcKey(text)?.fifths, fifths, text);
  for (let fifths = -7; fifths <= 7; fifths += 1) for (const mode of ['major', 'minor', 'dorian', 'mixolydian']) assert.equal(readAbcKey(abcKey(fifths, mode))?.fifths, fifths, `${fifths} ${mode}`);
});

test('a chord symbol between the notes keeps its beat on the way through ABC', () => {
  const abc = musicXmlToAbc(abcToMusicXml('X:1\nM:4/4\nL:1/8\n%%score (1 2)\nV:1\nV:2\nK:C\nV:1\nc8 | d8 |\nV:2\n"C"x4 "G7"x4 | "Am"x8 |\n').xml);
  const signs = barsOf(open(abc).document)[0]!.staves[0]!.signs;
  assert.deepEqual(signs!.map((sign) => [sign.at ?? '0/4', sign.value]), [['0/4', 'C'], ['2/4', 'G7']]);
});

test('what a chat answers is understood: fences, words around it, bars of the wrong length', () => {
  const answer = 'Sure! Here is a short tune for you:\n\n```abc\nX:1\nT:Chat Tune\nM:4/4\nL:1/4\nK:G\nG A B c | d e f | g2 d2 c2 B2 | G4 |]\n```\n\nI hope you like it, tell me if you want changes!';
  assert.equal(looksLikeAbc(answer), true);
  const { document, warnings, unevenBars } = open(answer);
  const bars = barsOf(document);
  assert.equal(bars.length, 5, 'the double bar became two');
  assert.match(bars[1]!.staves[0]!.voices[1]!, /F#5, 3\/4 quarter rest$/);
  assert.equal(warnings.length, 2);
  assert.deepEqual(unevenBars, [2, 3]);
  assert.match(warnings.join(), /Bar 2 is shorter.*Bar 3 is longer/);
  for (const text of ['Hello world', '<score-partwise/>', 'T: my list\nM: milk', '']) assert.equal(looksLikeAbc(text), false, text);
  assert.throws(() => abcToMusicXml('X:1\nK:C\n'), /no notes/);
});

test('broken text ends, and quickly', () => {
  for (const music of ['[[[', '(((((', '{{{', '"""', '!!!', '|:|:|:', '[1[2[3', '(9', 'C/0 C0 z0 |', '>>>>', 'C99999999 |', 'Z999999 |', '&&&', '[V:', '\u0000\uffff']) {
    const began = Date.now();
    try { abcToMusicXml(tune(music)); } catch (error) { assert.match(String(error), /no notes|too long/, music); }
    assert.ok(Date.now() - began < 2_000, music);
  }
});

test('an instrument that sounds more than an octave lower counts that octave once', () => {
  const read = (transpose: number) => /<transpose>.*?<\/transpose>/.exec(abcToMusicXml(tune('V:1 transpose=' + transpose + '\nC8 |')).xml)?.[0];
  assert.equal(read(-14), '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>');
  assert.equal(read(-21), '<transpose><diatonic>-5</diatonic><chromatic>-9</chromatic><octave-change>-1</octave-change></transpose>');
  assert.equal(read(-12), '<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>');
  assert.equal(read(-7), '<transpose><diatonic>-4</diatonic><chromatic>-7</chromatic></transpose>');
});
