import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { corpusNames } from '../scripts/build-page-corpus.mjs';
import { surveyMusic } from '../scripts/music-survives.ts';
import { compareMusic } from '../scripts/page-report/music-facts.mjs';
import { chordSuffixText, parseChordSuffix } from '../src/musicxml-adapter/chord-symbol.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { quarterTempo } from '../src/score-core/model/direction-source.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });
const corpus = (name: string) => readFileSync(new URL(`./fixtures/page-corpus/${name}.musicxml`, import.meta.url), 'utf8');

// Accepted: MuseScore writes "Più mosso ♪ = 184" as text with a glyph of its own font; here it becomes the
// tempo mark it stands for.
// It also writes segno and coda as text with the sign of that font; here they become the signs (MU28).
const ACCEPTED: Record<string, RegExp> = {
  'j1.musescore': /(bar 1 @0 staff 1 (words\(\ue047\)|segno)|bar 17 @0 staff 1 (words\(\ue048\)|coda))$/,
  'j2.musescore': /bar 9 @0 staff 1 (words\((\ueca7|= 184)\)|metronome\(beat-unit\(eighth\) per-minute\(184\)\))$/,
  'pg9-crowded.musescore': /(bar 1 @0 staff 1 (words\(\ue047\)|segno)|bar 4 @0 staff 1 (words\(\ue048\)|coda))$/,
};

for (const name of corpusNames as string[]) {
  for (const file of [name, `${name}.musescore`]) {
    test(`${file}: opening, saving and changing one note keep the rest of the music`, () => {
      const { lost, added, strangers } = surveyMusic(corpus(file));
      const left = (list: { what: string }[]) => list.map((entry) => entry.what).filter((what) => !ACCEPTED[file]?.test(what));
      assert.deepEqual({ lost: left(lost), added: left(added), strangers: left(strangers) }, { lost: [], added: [], strangers: [] });
    });
  }
}

const quality = (suffix: string) => {
  const { kind, degrees } = parseChordSuffix(suffix);
  return [kind, ...degrees.map(({ value, alter, type }) => `${type} ${alter < 0 ? 'b' : alter > 0 ? '#' : ''}${value}`)].join(', ');
};

test('chord suffixes become MusicXML kinds with their degrees', () => {
  for (const [suffix, expected] of [
    ['7b9', 'dominant, add b9'], ['7(b9)', 'dominant, add b9'], ['7♭9', 'dominant, add b9'], ['7#9#5', 'dominant, add #9, alter #5'], ['7(b9,#11)', 'dominant, add b9, add #11'],
    ['maj7#11', 'major-seventh, add #11'], ['9b5', 'dominant-ninth, alter b5'], ['13b9', 'dominant-13th, alter b9'], ['add9', 'major, add 9'], ['madd9', 'minor, add 9'],
    ['m7b5', 'half-diminished'], ['m7(b5)', 'half-diminished'], ['m9b5', 'minor-ninth, alter b5'], ['7sus4', 'suspended-fourth, add 7'], ['7sus', 'suspended-fourth, add 7'],
    ['9sus4', 'suspended-fourth, add 7, add 9'], ['7b9sus4', 'suspended-fourth, add 7, add b9'], ['sus2', 'suspended-second'], ['6/9', 'major-sixth, add 9'],
    ['5', 'power'], ['no3', 'major, subtract 3'], ['7alt', 'dominant'], ['M7', 'major-seventh'], ['m7', 'minor-seventh'], ['mM7', 'major-minor'], ['Δ7', 'major-seventh'], ['nonsense', 'other'],
  ] as const) assert.equal(quality(suffix), expected, suffix);
});

test('a chord suffix reads the same after writing', () => {
  for (const suffix of ['', 'm', 'm7', 'maj7', '7b9', '7#9', '7#11', '7b9#11', 'maj7#11', '9b5', '13b9', 'add9', 'madd9', 'm7b5', '7sus4', '9sus4', '7b9sus4', 'sus4', 'sus2', '6', '6/9', 'm6/9', '7alt', 'no3', 'dim7', '7#5', '7(b9)', '7(b9,#11)', 'm(maj7)', 'maj7(#11)', 'm7(add11)']) {
    const { kind, text, degrees, bracketed } = parseChordSuffix(suffix);
    assert.equal(chordSuffixText(kind, text || null, degrees, bracketed), suffix);
  }
  // Without a text of its own, as MuseScore writes altered chords.
  assert.equal(chordSuffixText('dominant', null, [{ value: '9', alter: -1, type: 'add' }]), '7b9');
  assert.equal(chordSuffixText('suspended-fourth', null, [{ value: '7', alter: 0, type: 'add' }]), '7sus4');
});

test('a chord symbol stands at the cursor plus its offset', () => {
  const chords = importMusicXmlToCore(corpus('mu2-chord-between-notes.musescore')).score.parts[0]!.staves[0]!.measures
    .map((measure) => measure.directions.filter((direction) => direction.kind === 'harmony')
      .map((direction) => `${direction.value}@${((direction.timestampNum ?? 0) / (direction.timestampDen ?? 1)) * 4}`).join(' '));
  assert.deepEqual(chords.slice(0, 2), ['Gm7@0 C7@2', 'F@0 Dm7@1 Gm7@2 C7@3']);
});

test('a tempo keeps the note it counts, and playback counts quarters', () => {
  const tempos = (name: string) => importMusicXmlToCore(corpus(name)).score.parts[0]!.staves[0]!.measures
    .flatMap((measure) => measure.directions.filter((direction) => direction.kind === 'metronome'));
  for (const name of ['j2', 'j2.musescore']) {
    const mark = tempos(name)[1]!;
    assert.deepEqual([mark.text, mark.beatUnit, mark.value, quarterTempo(mark)], ['Più mosso', 'eighth', '184', 92]);
  }
  assert.equal(quarterTempo(tempos('pg1-tempo')[1]!), 90);
  const core = importMusicXmlToCore(corpus('j2.musescore'));
  assert.match(exportCoreToMusicXml(corpus('j2.musescore'), core), /<beat-unit>eighth<\/beat-unit><per-minute>184<\/per-minute><\/metronome><\/direction-type><staff>1<\/staff><sound tempo="92"\/>/);
});

test('a changed text keeps its style, a transposed chord its alterations', () => {
  const xml = corpus('mu1-chord-degrees');
  const up = applyDocumentCommands(buildDocumentState(xml), [{ type: 'transposeDocumentChromatic', semitones: 2 }]).xml;
  assert.match(up, /<root-step>D<\/root-step><\/root><kind text="7">dominant<\/kind><degree><degree-value>9<\/degree-value><degree-alter>-1<\/degree-alter><degree-type>add<\/degree-type><\/degree>/);
  const styled = corpus('mu6-text-styles');
  const core = importMusicXmlToCore(styled);
  const word = core.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.directions).find((direction) => direction.value === 'dolce')!;
  word.value = 'cantabile';
  assert.match(exportCoreToMusicXml(styled, core), /<words[^>]*font-style="italic"[^>]*>cantabile<\/words>/);
});

test('a note typed into a collected rest shortens it to the empty bars before', () => {
  const state = buildDocumentState(corpus('mu7-multiple-rest'));
  const rest = state.coreDocument!.score.parts[0]!.staves[0]!.measures[4]!.voices[0]!.events[0]!;
  const xml = applyDocumentCommands(state, [{
    type: 'insertNoteAt', corePartId: state.coreDocument!.score.parts[0]!.id, measureNumber: 5, staffIndex: 1, voiceId: 1,
    timestampNum: rest.timestampNum, timestampDen: rest.timestampDen, step: 'C', alter: 0, octave: 5, durationType: 'whole', isDotted: false,
  }]).xml;
  assert.match(xml, /<multiple-rest>3<\/multiple-rest>/);
});

test('beams change only where the rhythm changed', () => {
  // Eighths beamed in pairs by hand, against the default of four.
  const pair = (a: string, b: string) => [[a, 'begin'], [b, 'end']].map(([step, beam]) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type><beam number="1">${beam}</beam></note>`).join('');
  const xml = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${pair('C', 'D')}${pair('E', 'F')}${pair('G', 'A')}${pair('B', 'C')}</measure></part></score-partwise>`;
  const state = buildDocumentState(xml);
  const event = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[6]!;
  const at = { coreEntityId: event.id, measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: event.timestampNum, timestampDen: event.timestampDen, step: 'B', alter: 0, octave: 5 } as const;
  const sizes = (document: NonNullable<typeof state.coreDocument>) => document.beams.filter((beam) => beam.number === 1).map((beam) => beam.eventIds.length);
  assert.deepEqual(sizes(applyDocumentCommands(state, [{ type: 'changeNotePitch', ...at, step: 'D', octave: 5 }]).coreDocument!), [2, 2, 2, 2]);
  const shorter = applyDocumentCommands(state, [{ type: 'changeNoteDuration', ...at, durationType: '16th', isDotted: false }]);
  assert.deepEqual(sizes(shorter.coreDocument!).slice(0, 2), [2, 2]);
  assert.deepEqual((compareMusic(xml, shorter.xml) as { lost: { what: string }[] }).lost.filter((entry) => /@[01](\.5)? /.test(entry.what)), []);
});
