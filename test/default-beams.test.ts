import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { defaultBeamGroups } from '../src/score-core/default-beams.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

/*
 * Random rhythms (made for this test) and the beams MuseScore Studio 4.7.3 gave them in its export.
 * A note is [onset, duration, beams, tuplet] in quarters.
 */
type Bar = { notes: [number, number, number, number?][]; groups: number[][] };
const reference = JSON.parse(readFileSync(new URL('./fixtures/musescore-default-beams.json', import.meta.url), 'utf8')) as Record<string, Bar[]>;

// MuseScore has no table for these and beams whole bars; here they follow the beat.
const OWN_GROUPS = ['4/8', '6/16', '7/4', '8/8'];
// Accepted, by bar number: an eighth triplet right after a 16th in 3/2 starts a group of its own here.
const DIFFERENT: Record<string, number[]> = { '3/2': [69] };

for (const [meter, bars] of Object.entries(reference)) {
  if (OWN_GROUPS.includes(meter)) continue;
  test(`default beams in ${meter} are MuseScore's`, () => {
    const [beats, beatType] = meter.split('/').map(Number) as [number, number];
    const different = bars.flatMap(({ notes, groups }, index) => {
      const mine = defaultBeamGroups(notes.map(([onset, duration, level, tuplet]) => ({ onset, duration, level, ...(tuplet ? { tuplet: String(tuplet) } : {}) })), { beats, beatType });
      return JSON.stringify(mine) === JSON.stringify(groups) ? [] : [index + 1];
    });
    assert.deepEqual(different, DIFFERENT[meter] ?? []);
  });
}

test('meters without a table in MuseScore are beamed by the beat', () => {
  const eighths = (count: number) => Array.from({ length: count }, (_, index) => ({ onset: index / 2, duration: 0.5, level: 1 }));
  const sizes = (count: number, meter: Parameters<typeof defaultBeamGroups>[1]) => defaultBeamGroups(eighths(count), meter).map((group) => group.length);
  assert.deepEqual(sizes(14, { beats: 7, beatType: 4 }), [2, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(sizes(8, { beats: 8, beatType: 8 }), [4, 4]);
  assert.deepEqual(sizes(8, { beats: 8, beatType: 8, beatGroups: [3, 3, 2] }), [3, 3, 2]);
});

const bar = (number: number, content: string, attributes = '') => `<measure number="${number}">${attributes}${content}</measure>`;
const score = (bars: string) => `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">${bars}</part></score-partwise>`;
const attributes = '<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
const note = (step: string, beam = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type>${beam ? `<beam number="1">${beam}</beam>` : ''}</note>`;
const flags = [...'CDEFGABC'].map((step) => note(step)).join('');

test('a file without beams gets the default groups, a file with beams keeps its flags', () => {
  const sizes = (xml: string) => importMusicXmlToCore(xml).beams.map((beam) => beam.eventIds.length);
  assert.deepEqual(sizes(score(bar(1, flags, attributes))), [4, 4]);
  const oneBeam = `${note('C', 'begin')}${note('D', 'end')}${[...'EFGABC'].map((step) => note(step)).join('')}`;
  assert.deepEqual(sizes(score(bar(1, oneBeam, attributes))), [2]);
});

test('FB8: a beam over a rest comes only from the file, as in MuseScore', () => {
  const rest = (beam = '') => `<note><rest/><duration>1</duration><voice>1</voice><type>eighth</type>${beam ? `<beam number="1">${beam}</beam>` : ''}</note>`;
  /** The beamed notes of every group; `r` for a rest. */
  const groups = (xml: string) => {
    const { beams, score: { parts } } = importMusicXmlToCore(xml);
    const events = parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
    return beams.map((beam) => beam.eventIds.map((id) => events.find((event) => event.id === id)!).map((event) => (event.kind === 'note' ? event.pitch.step : 'r')).join(''));
  };
  const tail = [...'CDEF'].map((step) => note(step)).join('');
  const plain = score(bar(1, note('C') + rest() + note('G') + note('A') + tail, attributes));
  assert.deepEqual(groups(plain), ['GA', 'CDEF']);
  // MuseScore writes the beam on the rest too; other programs leave it out.
  for (const middle of ['', 'continue']) {
    const beamed = score(bar(1, note('C', 'begin') + rest(middle) + note('G', 'end') + note('A') + tail, attributes));
    const kept = applyDocumentCommands(buildDocumentState(beamed), [{ type: 'setTitle', title: 'Invented' }]).xml;
    assert.deepEqual(groups(kept).map((group) => group.replace('r', '')), ['CG'], middle || 'rest without a beam');
  }
  // A beamed note that is deleted leaves a rest, and the beam ends there.
  const deleted = applyDocumentCommands(buildDocumentState(score(bar(1, flags, attributes))), [
    { type: 'deleteNote', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 1, timestampDen: 8 },
  ]);
  assert.deepEqual(groups(deleted.xml), ['EF', 'GABC']);
});

const barRest = (number: number, type = '') => bar(number, `<note><rest measure="yes"/><duration>8</duration><voice>1</voice>${type}</note>`);
const restAt = (measureNumber: number, timestampNum: number) => ({
  type: 'insertRestAt', measureNumber, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 8, durationType: 'quarter', isDotted: false,
} as const);

test('a rest typed into an empty bar leaves its whole-bar rest as it was', () => {
  for (const type of ['', '<type>whole</type>']) {
    const state = buildDocumentState(score(`${bar(1, flags, attributes)}${barRest(2, type)}`));
    const after = applyDocumentCommands(state, [restAt(2, 2)]);
    const rests = after.coreDocument!.score.parts[0]!.staves[0]!.measures[1]!.voices[0]!.events;
    assert.equal(rests.length, 1);
    assert.match(after.xml, new RegExp(`<rest measure="yes"/><duration>\\d+</duration><voice>1</voice>${type ? '<type>whole</type>' : '(?!<type>)'}`));
  }
});
