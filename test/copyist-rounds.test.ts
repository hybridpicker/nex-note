import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { Midi } from '@tonejs/midi';
import { act } from 'react-test-renderer';

import { parsePlaybackMidi } from '../hooks/usePlayback.ts';
import { buildFallbackMidiFromMusicXml, sanitizeXmlForMidiExport } from '../lib/midi-export.ts';
import { swingMidiFile } from '../lib/midi-swing.ts';
import { byNameMatch, createDefaultNewScoreDraft, createNewScoreXml, INSTRUMENT_DEFINITIONS, instrumentSearchText } from '../lib/new-score.ts';
import { extractPartMusicXml } from '../lib/part-extraction.ts';
import { resolveLibraryScoreId, saveLibraryScore } from '../lib/score-library.ts';
import { buildPlaybackMeasureOrder, buildScorePlaybackOrder } from '../lib/playback-measure-order.ts';
import { pitchRanges } from '../lib/pitch-range.ts';
import { chordSymbolProblem, parseChordSuffix } from '../src/musicxml-adapter/chord-symbol.ts';
import { engravedXml } from '../src/render-bridge/osmd/engraved-xml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { pageSetupOfPart, partViewOf } from '../src/score-core/part-view.ts';
import { lyricNeighbour } from '../src/score-input/inline-entry-navigation.ts';
import { parseInlineEntry } from '../src/score-input/inline-entry.ts';
import { DEFAULT_PAGE_SETUP } from '../src/layout/page-setup.ts';
import { writtenBreaksOf } from '../src/layout/written-breaks.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { scoreXml } from './support/entry-fixtures.ts';
import { mountApp } from './support/app-harness.ts';
import { mountEditor, type EntryHarness } from './support/entry-harness.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

/* WF52 to WF64 and PG71, PG72 of docs/first-class-editor-ledger.md: what two copyists found in rounds 2 and 3. */
const blank = (instrumentIds: string[], more = {}) => createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds, measureCount: 8, ...more });
const run = (xml: string, ...commands: unknown[]) => applyDocumentCommands(buildDocumentState(xml), commands as ScoreCommand[]);
const note = (step: string, octave: number, duration: number, type: string, voice = 1, staff = 1) => (
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>${type}</type><staff>${staff}</staff></note>`
);
const run4 = (steps: string, octave: number, voice = 1, staff = 1) => [...steps].map((step) => note(step, octave, 4, 'quarter', voice, staff)).join('');
/** Two bars for the piano: a half and a whole on top, quarters below, and a second voice in the right hand of bar 1. */
const PIANO = scoreXml({
  beats: 4, beatType: 4, measures: 4, parts: [{
    id: 'P1', name: 'Piano', clefs: [{ sign: 'G', line: 2 }, { sign: 'F', line: 4 }],
    content: {
      '1:1': `${note('C', 5, 8, 'half')}${note('D', 5, 8, 'half')}<backup><duration>16</duration></backup>${note('E', 4, 16, 'whole', 2)}`,
      '1:2': run4('CDEF', 3, 5, 2),
    },
  }],
});
const down = (editor: EntryHarness) => { act(() => editor.current.extendSelection('down')); editor.rerender(); };
const names = (editor: EntryHarness) => editor.current.selectedNotes.map((entry) => `${entry.step}${entry.octave}`).sort().join(' ');

test('WF52: a range that goes down a staff reaches to the end of its last note', () => {
  const editor = mountEditor(PIANO);
  editor.press('Cmd+Home Shift+ArrowRight');
  down(editor);
  assert.equal(names(editor), 'C3 C5 D3 D5 E3 E4 F3');
});

test('WF62: bars marked with the keys hold every voice, also when the range goes on', () => {
  const editor = mountEditor(PIANO);
  editor.press('Cmd+Home Cmd+Shift+ArrowRight');
  assert.equal(names(editor), 'C5 D5 E4');
  editor.press('Shift+ArrowLeft');
  assert.equal(names(editor), 'C5 E4');
});

test('WF53: the final barline stands at the end when a new meter needs more bars', () => {
  for (const instruments of [['flute'], ['flute', 'piano']]) {
    const { coreDocument } = run(blank(instruments), { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 5 });
    for (const part of coreDocument!.score.parts) for (const staff of part.staves) {
      assert.ok(staff.measures.length > 8);
      assert.deepEqual(staff.measures.filter((bar) => bar.rightBarline === 'final').map((bar) => bar.measureNumber), [staff.measures.length]);
    }
  }
});

test('WF54: a part taken out has its own breaks, page and collected rests, and no name in the place of the poet', () => {
  const { xml } = run(
    blank(['flute', 'cello'], { lyricist: 'A Poet' }),
    { type: 'setMeasureLayoutHint', measureNumber: 3, hint: 'newSystem', value: true },
    { type: 'setPartLayout', partId: 'P2', layout: { systemBreaks: [5] } },
  );
  const part = extractPartMusicXml(xml, 'P2');
  const bar = (number: number) => new RegExp(`<measure number="${number}"[\\s\\S]*?</measure>`).exec(part)![0];
  assert.match(bar(5), /new-system="yes"/);
  assert.doesNotMatch(bar(3), /new-system="yes"/);
  assert.match(bar(1), /<multiple-rest>4<\/multiple-rest>/);
  assert.match(bar(5), /<multiple-rest>4<\/multiple-rest>/);
  assert.match(part, /<creator type="lyricist">A Poet<\/creator>/);
  // It is a score of its own that can be written into.
  const typed = run(part, { type: 'insertNoteAt', measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 32, step: 'C', octave: 3, alter: 0, durationType: 'quarter', isDotted: false, mode: 'overwrite' });
  assert.match(typed.xml, /<step>C<\/step>/);
  assert.match(typed.xml, /<multiple-rest>1?<\/multiple-rest>|<multiple-rest>4<\/multiple-rest>/);
});

test('WF60: a grace note with a stroke is short in the MIDI file, one without keeps its value', () => {
  const grace = (slash: string) => blank(['flute']).replace(/<note>/, `<note><grace${slash}/><pitch><step>E</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type></note><note>`);
  const typeOf = (xml: string) => /<grace[\s\S]*?<type>(.*?)<\/type>/.exec(sanitizeXmlForMidiExport(xml).xml)![1];
  assert.equal(typeOf(grace(' slash="yes"')), '32nd');
  assert.equal(typeOf(grace('')), 'eighth');
});

test('WF63: a copy of both hands pasted on the left hand leaves out the staff that has no place', () => {
  const editor = mountEditor(PIANO);
  editor.press('Cmd+Home Shift+ArrowRight');
  down(editor);
  editor.press('Cmd+c Escape');
  const { coreDocument } = buildDocumentState(PIANO);
  const target = coreDocument!.score.parts[0]!.staves[1]!.measures[2]!;
  assert.equal(target.voices.length, 1);
  editor.press('Cmd+Home Alt+ArrowDown Alt+ArrowDown Cmd+ArrowRight Cmd+ArrowRight');
  assert.deepEqual([editor.current.selectedNote?.staffIndex, editor.current.selectedNote?.measureNumber], [2, 3]);
  editor.press('Cmd+v');
  const [right, left] = buildDocumentState(editor.xml).coreDocument!.score.parts[0]!.staves;
  const written = (staff: typeof left) => staff!.measures[2]!.voices.map((voice) => voice.events.map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}` : 'rest')).join(' '));
  assert.deepEqual(written(right), ['rest']);
  assert.deepEqual(written(left), ['C5 D5', 'E4']);
  assert.match(editor.current.editorError ?? '', /has no staff here/);
});

test('WF64: a system text stands once in the file and in every part, and goes from there', () => {
  const words = { type: 'addWords', text: 'poco meno mosso', measureNumber: 3, staffIndex: 1, placement: 'above', system: true, timestampNum: 0, timestampDen: 32 };
  const state = run(blank(['flute', 'piano', 'cello']), words);
  assert.equal(state.xml.match(/poco meno mosso/g)?.length, 1);
  assert.match(state.xml, /<direction placement="above" system="only-top">/);
  const again = buildDocumentState(state.xml);
  for (const id of ['P1', 'P2', 'P3']) assert.equal(extractPartMusicXml(again.xml, id).match(/poco meno mosso/g)?.length, 1, id);
  const view = partViewOf(again.coreDocument!, again.xml, 'P3', { collectRests: false })!;
  const shown = view.document.score.parts[0]!.staves[0]!.measures[2]!.directions.find((direction) => direction.kind === 'words')!;
  const gone = applyDocumentCommands(again, [{ type: 'removeDirection', directionId: shown.id, kind: 'words', text: shown.value!, corePartId: view.document.score.parts[0]!.id, measureNumber: 3, staffIndex: 1 }] as ScoreCommand[]);
  assert.doesNotMatch(gone.xml, /poco meno mosso/);
});

test('PG71: a text above the staff looks the same whatever it says; tempo words and jumps keep their style', () => {
  const page = (text: string, look = '') => engravedXml(blank(['flute']).replace(/<note>/, `<direction placement="above"><direction-type><words${look}>${text}</words></direction-type><staff>1</staff></direction><note>`));
  const plain = (text: string, look = '') => page(text, look).includes(`>\u2060${text}<`);
  for (const text of ['a little faster', 'poco meno mosso', 'slower', 'With energy', 'dolce']) assert.ok(plain(text), text);
  for (const text of ['rit.', 'accel.', 'a tempo', 'Allegro', 'Andante con moto', 'D.S. al Coda', 'Fine']) assert.ok(!plain(text), text);
  assert.match(page('faster', ' font-weight="bold"'), /<words font-weight="bold">\u2060?faster\u2060*</, 'the file asks for bold');
});

test('PG72: a new score has the brackets of its families and numbers for two of a kind', () => {
  const quartet = blank(['violin', 'violin', 'viola', 'cello']);
  assert.deepEqual([...quartet.matchAll(/<part-abbreviation>(.*?)</g)].map((match) => match[1]).slice(0, 2), ['Vln. 1', 'Vln. 2']);
  assert.deepEqual(buildDocumentState(quartet).coreDocument!.score.partGroups, [{ startPartId: 'P1', endPartId: 'P4', symbol: 'bracket', barlines: true }]);
  assert.equal(buildDocumentState(blank(['flute', 'piano'])).coreDocument!.score.partGroups, undefined);
  assert.deepEqual(buildDocumentState(blank(['soprano', 'alto', 'tenor', 'bass', 'piano'])).coreDocument!.score.partGroups, [{ startPartId: 'P1', endPartId: 'P4', symbol: 'bracket', barlines: false }]);
});

/* WF72 to WF85, PG79 and PG80: what the copyists of rounds 4 and 5 found. */
const eventsOf = (xml: string, bar: number, part = 0) => buildDocumentState(xml).coreDocument!.score.parts[part]!.staves[0]!.measures[bar - 1]!.voices
  .map((voice) => voice.events.map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}${event.tieStart ? '~' : ''}` : 'rest')).join(' '));

test('WF72: 0 writes a rest, the zoom key Cmd+0 writes nothing', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 c d e f Escape Cmd+Home');
  const before = editor.xml;
  editor.press('Cmd+0');
  assert.equal(editor.xml, before);
  assert.equal(editor.current.noteInputMode, false);
  editor.press('0');
  assert.deepEqual(eventsOf(editor.xml, 1), ['rest D5 E5 F5']);
});

test('WF73: a tempo word stands in every part, whichever part it was typed in', () => {
  const words = (text: string, measureNumber: number) => ({ type: 'addTempoText', text, measureNumber, timestampNum: 0, timestampDen: 32 });
  const state = run(blank(['flute', 'cello']), words('Allegro', 3), words('rit.', 5), words('Im Zeitmaß', 7));
  const view = partViewOf(state.coreDocument!, state.xml, 'P2', { collectRests: true })!;
  const bars = view.document.score.parts[0]!.staves[0]!.measures;
  for (const [bar, text] of [[3, 'Allegro'], [5, 'rit.'], [7, 'Im Zeitmaß']] as const) assert.ok(bars[bar - 1]!.directions.some((direction) => direction.value === text), text);
  assert.deepEqual(bars.map((bar) => bar.multiMeasureRest ?? 0), [2, 0, 2, 0, 2, 0, 2, 0]);
  // A file of another program marks nothing: the words say it.
  const plain = state.xml.replace(/ system="only-top"/g, '');
  const part = extractPartMusicXml(plain, 'P2');
  assert.match(part, />Allegro</);
  assert.match(part, />rit\.</);
});

test('WF74: a tempo line stands over the score and in every part, with its end', () => {
  const editor = mountEditor(blank(['flute', 'cello']));
  const line = { type: 'addTextLine', text: 'rit.', startMeasureNumber: 3, startTimestampNum: 0, startTimestampDen: 32, stopMeasureNumber: 4, stopTimestampNum: 32, stopTimestampDen: 32, staffIndex: 1, placement: 'above', system: true, corePartId: buildDocumentState(editor.xml).coreDocument!.score.parts[1]!.id };
  const state = run(editor.xml, line);
  const kinds = (parts: NonNullable<typeof state.coreDocument>['score']['parts']) => parts.map((part) => part.staves[0]!.measures.flatMap((bar) => bar.directions.filter((direction) => ['words', 'dashes'].includes(direction.kind)).map((direction) => `${bar.measureNumber}:${direction.kind}:${direction.value}`)).join(' '));
  assert.deepEqual(kinds(state.coreDocument!.score.parts), ['3:words:rit. 3:dashes:start 4:dashes:stop', '']);
  const again = buildDocumentState(state.xml);
  for (const id of ['P1', 'P2']) assert.deepEqual(kinds(partViewOf(again.coreDocument!, again.xml, id, { collectRests: false })!.document.score.parts), ['3:words:rit. 3:dashes:start 4:dashes:stop'], id);
});

test('WF75: a note typed over a cue note is a normal note', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 c d e f Escape Cmd+Home');
  const at = { measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 32 };
  const cued = run(editor.xml, { type: 'setCueNote', isCue: true, ...at });
  assert.match(cued.xml, /<cue\/>/);
  const again = mountEditor(cued.xml);
  again.press('Cmd+Home N 5 g Escape');
  assert.deepEqual(eventsOf(again.xml, 1), ['G4 D5 E5 F5']);
  assert.doesNotMatch(again.xml, /<cue\/>/);
});

test('WF76: T ties a second voice into a bar where it has no notes yet', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 c d e f g a b c Escape Cmd+Home N Cmd+Alt+2 6 e f 5 t');
  assert.equal(editor.current.editorError ?? null, null);
  assert.deepEqual(eventsOf(editor.xml, 1)[1], 'E5 F5~');
  assert.match(eventsOf(editor.xml, 2)[1] ?? '', /^F5 rest/);
});

test('WF77: a hairpin keeps its place over the bars that are left when its first or last bar goes', () => {
  const at = (startMeasureNumber: number, stopMeasureNumber: number) => ({ startMeasureNumber, startTimestampNum: 0, startTimestampDen: 32, stopMeasureNumber, stopTimestampNum: 32, stopTimestampDen: 32, staffIndex: 1 });
  const start = run(blank(['flute']), { type: 'addWedge', kind: 'crescendo', placement: 'below', ...at(3, 4) }, { type: 'addPedalSpan', ...at(3, 4) });
  const marks = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.directions.filter((direction) => ['wedge', 'pedal'].includes(direction.kind)).map((direction) => `${bar.measureNumber}:${direction.kind}:${direction.value}`)).sort();
  assert.equal(marks(start.xml).length, 4);
  for (const gone of [3, 4]) {
    const left = marks(run(start.xml, { type: 'deleteMeasure', measureNumber: gone }).xml);
    assert.deepEqual(left, ['3:pedal:start', '3:pedal:stop', '3:wedge:crescendo', '3:wedge:stop'], `bar ${gone}`);
  }
  const whole = run(start.xml, { type: 'deleteMeasure', measureNumber: 4 }, { type: 'deleteMeasure', measureNumber: 3 });
  assert.deepEqual(marks(whole.xml), [], 'a line whose bars are all gone goes too');
});

test('WF74: a tempo change typed with dashes is a line for everyone', () => {
  const editor = mountEditor(blank(['flute', 'cello']));
  editor.press('Cmd+Home');
  const place = editor.current.selectedNote!;
  const line = (text: string) => {
    const result = parseInlineEntry('line', text, { anchor: place, rangeStop: { measureNumber: 2, timestampNum: 0, timestampDen: 32 } });
    assert.ok(result.ok, text);
    const [command] = result.commands;
    return command?.type === 'addTextLine' ? [command.text, command.system] : [];
  };
  assert.deepEqual(line('rit. ---'), ['rit.', true]);
  assert.deepEqual(line('cresc. ---'), ['cresc.', undefined]);
});

test('WF78: a part without a page of its own has the paper of the score, not its staff size', () => {
  const { coreDocument, xml } = run(blank(['flute', 'cello']), { type: 'setPageSetup', setup: { ...DEFAULT_PAGE_SETUP, staffSize: 5 } });
  const document = coreDocument!;
  const view = partViewOf(document, xml, 'P2', { collectRests: true })!;
  assert.deepEqual(pageSetupOfPart(document, 'P2'), view.document.pageSetup);
  assert.equal(pageSetupOfPart(document, 'P2')?.staffSize, DEFAULT_PAGE_SETUP.staffSize);
});

test('WF81: J changes a black key between its sharp and its flat only', () => {
  const xml = run(blank(['flute']), { type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'C', octave: 5, alter: 1, durationType: 'quarter' }).xml;
  const editor = mountEditor(xml);
  editor.press('Cmd+Home');
  const seen = [];
  for (let press = 0; press < 3; press += 1) { editor.press('j'); const note = editor.current.selectedNote!; seen.push(`${note.step}${note.alter}`); }
  assert.deepEqual(seen, ['D-1', 'C1', 'D-1']);
});

test('WF83: the score still ends with its final barline when its last bar goes', () => {
  for (const instruments of [['flute'], ['flute', 'piano']]) {
    const { coreDocument } = run(blank(instruments), { type: 'deleteMeasure', measureNumber: 8 });
    for (const part of coreDocument!.score.parts) for (const staff of part.staves) assert.deepEqual(staff.measures.map((bar) => bar.rightBarline === 'final'), [false, false, false, false, false, false, true]);
  }
});

test('WF84: the value a note already has is no error', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 c d e f Escape Cmd+Home');
  const before = editor.xml;
  editor.press('5');
  assert.equal(editor.xml, before);
  assert.equal(editor.current.editorError ?? null, null);
});

test('WF85: the arrow keys visit the grace notes before their main note', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 g a b c Escape Cmd+Home ArrowRight / E Escape Cmd+Home ArrowRight ArrowRight / F');
  editor.press('Escape Cmd+Home');
  const seen = [];
  for (let press = 0; press < 5; press += 1) { seen.push(editor.current.selectedNote!.step); editor.press('ArrowRight'); }
  const back = [];
  editor.press('Cmd+Home ArrowRight ArrowRight ArrowRight ArrowRight');
  for (let press = 0; press < 5; press += 1) { back.push(editor.current.selectedNote!.step); editor.press('ArrowLeft'); }
  assert.deepEqual(back, [...seen].reverse());
  assert.equal(seen.length, 5);
  assert.deepEqual([seen[0], seen[3], seen[4]], ['G', 'A', 'B']);
});

test('PG80: the command for beams on a grace note says that they are joined on their own', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 g a b c Escape Cmd+Home ArrowRight / /');
  const before = editor.xml;
  act(() => editor.current.setBeam('join'));
  assert.equal(editor.xml, before);
  assert.equal(editor.current.editorError, 'Short grace notes in a row are joined on their own.');
});

test('PG79: an expression under the staff says that it is in italics, a staff text does not', () => {
  const at = { measureNumber: 1, staffIndex: 1, timestampNum: 0, timestampDen: 32 };
  const { xml } = run(blank(['flute']), { type: 'addExpressionText', text: 'pizz.', placement: 'above', ...at }, { type: 'addExpressionText', text: 'dolce', placement: 'below', ...at });
  assert.match(xml, /<words font-style="italic">dolce</);
  assert.match(xml, /<words>pizz\.</);
});

test('PG80: short grace notes before one note are drawn under a beam, unless the file has its own', () => {
  const grace = (step: string, type: string, beam = '') => `<note><grace slash="yes"/><pitch><step>${step}</step><octave>4</octave></pitch><voice>1</voice><type>${type}</type>${beam}<staff>1</staff></note>`;
  const beams = (notes: string) => [...engravedXml(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ id: 'P1', name: 'Flute', clefs: [{ sign: 'G', line: 2 }], content: { '1:1': `${notes}${note('C', 5, 16, 'whole')}` } }] })).matchAll(/<beam number="(\d)">(\w+)</g)].map((match) => `${match[1]}${match[2]}`);
  assert.deepEqual(beams(grace('E', 'eighth') + grace('F', 'eighth')), ['1begin', '1end']);
  assert.deepEqual(beams(grace('E', '16th') + grace('F', '16th') + grace('G', '16th')), ['1begin', '2begin', '1continue', '2continue', '1end', '2end']);
  assert.deepEqual(beams(grace('E', 'eighth')), []);
  assert.deepEqual(beams(grace('E', 'eighth') + grace('F', 'quarter')), []);
});

test('WF82: the arrow keys change the selected one of two grace notes alone', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 g a b c Escape Cmd+Home ArrowRight / E Escape Cmd+Home ArrowRight ArrowRight / F Escape Cmd+Home ArrowRight');
  const before = eventsOf(editor.xml, 1)[0]!;
  assert.match(before, /^G4 [EF][45] [EF][45] A4 B4 C5$/);
  editor.press('ArrowUp');
  const [old, now] = [before.split(' '), eventsOf(editor.xml, 1)[0]!.split(' ')];
  assert.equal(now.length, 6);
  assert.deepEqual(now.slice(2), old.slice(2), 'the other notes stay');
});

test('WF82: grace notes of a file belong to no chord with each other or with their main note', () => {
  const grace = (step: string, chord = '') => `<note><grace slash="yes"/>${chord}<pitch><step>${step}</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type><staff>1</staff></note>`;
  const chords = (notes: string) => buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ id: 'P1', name: 'Flute', clefs: [{ sign: 'G', line: 2 }], content: { '1:1': notes } }] })).coreDocument!.chordGroups.map((chord) => chord.eventIds.length);
  assert.deepEqual(chords(grace('E') + grace('F') + note('A', 4, 16, 'whole')), []);
  assert.deepEqual(chords(grace('E') + grace('G', '<chord/>') + grace('F') + note('A', 4, 16, 'whole')), [2]);
});

/* WF87 to WF94: what the copyists of rounds 6 and 7 found. */
const writtenBars = (xml: string, count = 6) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.slice(0, count).map((measure) => (
  measure.voices.filter((voice) => voice.events.length).map((voice) => `v${voice.voiceId} ${voice.events.map((event) => (
    `${event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter ? '#' : ''}${event.pitch.octave}` : 'r'}/${event.durationType}${event.kind === 'note' && event.tieStart ? '~' : ''}`
  )).join(' ')}`).join(' | ')
));

test('WF87, WF88: a second voice is typed into a bar without one, and the second voice of later bars stays', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press(`N 5 ${'G '.repeat(16)}Escape Cmd+Home ${'ArrowRight '.repeat(8)}N Cmd+Alt+2 5 E D C 0 Escape`);
  const third = writtenBars(editor.xml)[2]!;
  assert.match(third, /v2 E\d\/quarter D/);
  editor.press('Cmd+Home N Cmd+Alt+2 5 E F Escape');
  const now = writtenBars(editor.xml);
  assert.match(now[0]!, /^v1 G4\/quarter G4\/quarter G4\/quarter G4\/quarter \| v2 E\d\/quarter F\d\/quarter r\/half$/);
  assert.equal(now[2], third);
});

test('WF89: a tied note takes its other half along when its pitch changes', () => {
  const tied = () => { const editor = mountEditor(blank(['flute'])); editor.press('N 4 G T Escape Cmd+Home'); return editor; };
  const first = (editor: EntryHarness) => writtenBars(editor.xml, 1)[0]!.split(' ').slice(1, 3).map((entry) => entry.replace(/\/\w+/, ''));
  for (const [keys, pitch] of [['ArrowUp', 'G#4'], ['A', 'A4'], ['Cmd+ArrowUp', 'G5'], ['Shift+Alt+ArrowUp', null]] as const) {
    const editor = tied();
    assert.deepEqual(first(editor), ['G4~', 'G4']);
    editor.press(keys);
    const [one, two] = first(editor);
    assert.equal(one, `${two}~`, keys);
    if (pitch) assert.equal(two, pitch, keys);
  }
});

test('WF90: repeats, endings, keys and jumps go with their music into the new meter', () => {
  const start = run(blank(['flute', 'piano']),
    { type: 'setKey', fifths: 2, measureNumber: 4 }, { type: 'addStartRepeat', measureNumber: 4 }, { type: 'setBarline', measureNumber: 6, barline: 'repeat-end' },
    { type: 'addSegno', measureNumber: 4 }, { type: 'addDalsegno', measureNumber: 6, al: 'coda' }, { type: 'addCoda', measureNumber: 7 });
  const marks = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts.map((part) => part.staves[0]!.measures.flatMap((measure) => [
    ...measure.attributes.filter((entry) => entry.keyFifths != null && measure.measureNumber > 1).map(() => `${measure.measureNumber} key`),
    ...(measure.leftBarline ? [`${measure.measureNumber} |:`] : []),
    ...(measure.rightBarline && measure.rightBarline !== 'final' ? [`${measure.measureNumber} :|`] : []),
    ...measure.directions.filter((direction) => /segno|coda|words/.test(direction.kind)).map((direction) => `${measure.measureNumber} ${direction.value || direction.kind}`),
  ]));
  assert.deepEqual(marks(start.xml)[0], ['4 key', '4 |:', '4 segno', '6 :|', '6 D.S. al Coda', '7 coda']);
  const { xml } = applyDocumentCommands(start, [{ type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 }] as ScoreCommand[]);
  // Bar 4 began at the 13th quarter and bar 7 at the 25th: bars 5 and 9 of three quarters.
  assert.deepEqual(marks(xml)[0], ['5 key', '5 |:', '5 segno', '8 :|', '8 D.S. al Coda', '9 coda']);
  assert.deepEqual(marks(xml)[1], ['5 key', '5 |:', '8 :|']);
  const back = applyDocumentCommands(buildDocumentState(xml), [{ type: 'setTimeSignature', beats: 4, beatType: 4, measureNumber: 1 }] as ScoreCommand[]);
  assert.deepEqual(marks(back.xml)[0], marks(start.xml)[0]);
});

test('WF90: a new meter reaches as far as the next one, whose bars keep their music', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 c d e f g a b c c d e f g a b c 7 g a Escape');
  const { xml } = run(run(editor.xml, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 7 }).xml, { type: 'setTimeSignature', beats: 2, beatType: 4, measureNumber: 1 });
  const measures = buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures;
  assert.deepEqual(measures.filter((measure) => measure.attributes.some((entry) => entry.time)).map((measure) => measure.measureNumber), [1, 13]);
  const five = run(run(editor.xml, { type: 'setTimeSignature', beats: 4, beatType: 4, measureNumber: 5 }).xml, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 });
  // Sixteen quarters are five bars and a quarter: the sixth is filled with rests, and 4/4 begins with its own music.
  const bars = writtenBars(five.xml, 7);
  assert.match(bars[5]!, /^v1 C\d\/quarter r/);
  assert.match(bars[6]!, /^v1 G\d\/whole$/);
});

test('WF91: a letter on a selected note goes to the nearest octave', () => {
  for (const [from, letter, to] of [['c d', 'A', 'A4'], ['g b c', 'G', 'G4'], ['g a b c d', 'A', 'A4']] as const) {
    const editor = mountEditor(blank(['flute']));
    const at = from.split(' ').length;
    editor.press(`N 5 ${from} Escape Cmd+Home${' ArrowRight'.repeat(at - 1)}`);
    editor.press(letter);
    assert.equal(writtenBars(editor.xml, 2).join(' ').replace(/v\d /g, '').split(' ')[at - 1], `${to}/quarter`, `${from} + ${letter}`);
  }
});

test('WF92: a copy on the same beats keeps the written values and their ties', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 6 G 5 T A 5 B T 6 C Escape');
  const [one, two] = writtenBars(editor.xml, 2);
  assert.match(one!, /~/);
  editor.press('Cmd+Home Cmd+Shift+ArrowRight Cmd+Shift+ArrowRight Cmd+C Escape Cmd+Home Cmd+ArrowRight Cmd+ArrowRight Cmd+V');
  assert.deepEqual(writtenBars(editor.xml, 4).slice(2), [one, two]);
});

test('WF93: Delete on the rests of a second voice takes that voice out of the bar', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 g a b c Escape Cmd+Home N Cmd+Alt+2 6 e f Escape');
  assert.match(writtenBars(editor.xml, 1)[0]!, /v2/);
  const of = (kind: 'note' | 'rest') => buildDocumentState(editor.xml).coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices.find((voice) => voice.voiceId === 2)!.events.filter((event) => event.kind === kind);
  const remove = (event: { timestampNum: number; timestampDen: number }, isRest: boolean) => run(editor.xml, { type: 'deleteNote', measureNumber: 1, staffIndex: 1, voiceId: 2, timestampNum: event.timestampNum, timestampDen: event.timestampDen, isRest });
  const once = remove(of('note')[0]!, false);
  assert.match(writtenBars(once.xml, 1)[0]!, /v2 r/, 'a note leaves a rest');
  const silent = applyDocumentCommands(once, [{ type: 'deleteNote', measureNumber: 1, staffIndex: 1, voiceId: 2, timestampNum: of('note')[1]!.timestampNum, timestampDen: of('note')[1]!.timestampDen }] as unknown as ScoreCommand[]);
  assert.match(writtenBars(silent.xml, 1)[0]!, /v2 r/);
  const gone = applyDocumentCommands(silent, [{ type: 'deleteNote', measureNumber: 1, staffIndex: 1, voiceId: 2, timestampNum: 0, timestampDen: 4, isRest: true }] as unknown as ScoreCommand[]);
  assert.equal(writtenBars(gone.xml, 1)[0], writtenBars(editor.xml, 1)[0]!.split(' | ')[0]);
});

test('WF94: / on a grace note adds another one before the same note', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 g a b c Escape Cmd+Home ArrowRight / / /');
  const { graceNotes } = buildDocumentState(editor.xml).coreDocument!;
  assert.equal(graceNotes.length, 3);
  assert.deepEqual(eventsOf(editor.xml, 1)[0]!.split(' ').filter((entry) => /^[GABC]\d$/.test(entry)).length, 7);
});

test('WF95: a tuplet begun in a new second voice leaves the first voice alone', () => {
  const editor = mountEditor(blank(['flute']));
  editor.press('N 5 g a b c Escape Cmd+Home N Cmd+Alt+2 5 Cmd+3 c d e Escape');
  const [one, two] = writtenBars(editor.xml, 1)[0]!.split(' | ');
  assert.equal(one, 'v1 G4/quarter A4/quarter B4/quarter C5/quarter');
  assert.match(two!, /^v2 C\d\/eighth D\d\/eighth E\d\/eighth/);
});

test('WF103: swing counts the beats from the first full bar, not from the pickup', async () => {
  const pickup = { ...createDefaultNewScoreDraft().pickup, enabled: true, beats: 1, beatType: 8 };
  const score = buildDocumentState(blank(['flute'], { pickup })).coreDocument!;
  Object.assign(score, { swingRatio: 2 / 3, swingUnit: 'eighth' });
  // An eighth of pickup, then eight eighths: the pickup and every second note after it are off the beat.
  const even = new Midi();
  even.header.setTempo(60);
  const track = even.addTrack();
  for (let index = 0; index < 9; index += 1) track.addNote({ midi: 60 + index, ticks: index * even.header.ppq / 2, durationTicks: even.header.ppq / 2 });
  const expected = [2 / 3 - 0.5, ...[1, 2, 3, 4].flatMap((beat) => [beat - 0.5, beat - 0.5 + 2 / 3])];
  const near = (found: number[], what: string) => expected.forEach((beat, index) => assert.ok(Math.abs(found[index]! - beat) < 0.01, `${what}, note ${index}: ${found[index]} for ${beat}`));

  const { parsed } = parsePlaybackMidi(new Midi(even.toArray()), score, 2 / 3, 'eighth');
  near(parsed.rawNotes.map((note) => note.time), 'playback');
  const file = new Midi(await swingMidiFile(even.toArray().slice().buffer as ArrayBuffer, score));
  near(file.tracks[0]!.notes.map((note) => note.ticks / file.header.ppq), 'file');
});

/* WF104 to WF111 and PG84 to PG88: what a copyist found in round 8. */
test('WF104: after a jump to a bar with its own tempo mark the bars before it keep theirs', () => {
  const tempo = { ...createDefaultNewScoreDraft().tempo, bpm: 60, beatUnit: 'quarter', showMarking: false };
  const editor = mountEditor(blank(['flute'], { measureCount: 4, tempo }));
  editor.press('N 7 c d e f Escape');
  const { xml } = run(editor.xml,
    { type: 'addTempoText', measureNumber: 2, staffIndex: 1, timestampNum: 0, timestampDen: 1, text: 'q=120', bpm: 120, beatUnit: 'quarter' },
    { type: 'addSegno', measureNumber: 2 }, { type: 'addDalsegno', measureNumber: 4 });
  const bars = sanitizeXmlForMidiExport(xml).xml.match(/<measure\b[\s\S]*?<\/measure>/g)!;
  const tempi = bars.map((bar) => [...bar.matchAll(/<sound\b[^>]*\btempo="([^"]+)"/g)].map(([, value]) => Number(value)));
  assert.equal(bars.length, 7, 'bars 1 to 4, then 2 to 4');
  assert.deepEqual([...new Set(tempi[0])], [60]);
  assert.deepEqual([...new Set(tempi[1])], [120]);
  assert.ok(tempi.slice(2).flat().every((bpm) => bpm === 120), JSON.stringify(tempi));
});

test('WF105: a bar deleted at the edge of an ending leaves the ending and the repeat to its neighbour', () => {
  const barline = (location: string, inner: string) => `<barline location="${location}">${inner}</barline>`;
  const ending = (number: number, type: string) => `<ending number="${number}" type="${type}"/>`;
  const repeat = (direction: string) => `<repeat direction="${direction}"/>`;
  const left: Record<number, string> = { 1: repeat('forward'), 3: ending(1, 'start'), 5: ending(2, 'start') };
  const right: Record<number, string> = { 4: `${ending(1, 'stop')}${repeat('backward')}`, 6: ending(2, 'discontinue') };
  let bar = 0;
  const xml = blank(['flute']).replace(/(<measure\b[^>]*>)([\s\S]*?)(<\/measure>)/g, (_, open, inner, close) => {
    bar += 1;
    return `${open}${left[bar] ? barline('left', left[bar]!) : ''}${inner}${right[bar] ? barline('right', right[bar]!) : ''}${close}`;
  });
  const signs = (from: string) => buildDocumentState(from).coreDocument!.score.parts[0]!.staves[0]!.measures.map((measure) => [
    measure.leftBarline === 'repeat-start' ? '|:' : '', measure.leftEnding ? `[${measure.leftEnding.number}` : '',
    measure.rightEnding ? `${measure.rightEnding.number}]` : '', measure.rightBarline === 'repeat-end' ? ':|' : '',
  ].join(''));
  const after = (measureNumber: number, from = xml) => run(from, { type: 'deleteMeasure', measureNumber }).xml;
  assert.deepEqual(signs(xml).slice(0, 6), ['|:', '', '[1', '1]:|', '[2', '2]']);
  assert.deepEqual(signs(after(1)).slice(0, 5), ['|:', '[1', '1]:|', '[2', '2]']);
  assert.deepEqual(signs(after(3)).slice(0, 5), ['|:', '', '[11]:|', '[2', '2]']);
  assert.deepEqual(signs(after(4)).slice(0, 5), ['|:', '', '[11]:|', '[2', '2]']);
  assert.deepEqual(signs(after(5)).slice(0, 5), ['|:', '', '[1', '1]:|', '[22]']);
  assert.deepEqual(signs(after(6)).slice(0, 5), ['|:', '', '[1', '1]:|', '[22]']);
});

test('WF107: chord symbols with German names, signs of print and a ninth are transposed, root and bass', () => {
  for (const [typed, stored, up] of [
    ['H7', 'B7', 'C#7'], ['Es7', 'Eb7', 'F7'], ['B♭m7', 'Bbm7', 'Cm7'], ['C6/9', 'C6/9', 'D6/9'], ['C6/9/E', 'C6/9/E', 'D6/9/F#'], ['F♯m/Cis', 'F#m/C#', 'G#m/D#'], ['Am7/G', 'Am7/G', 'Bm7/A'],
  ] as const) {
    const symbol = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions.find((direction) => direction.kind === 'harmony')?.value;
    const entered = run(blank(['flute']), { type: 'setHarmonyAt', measureNumber: 1, staffIndex: 1, timestampNum: 0, timestampDen: 1, value: typed });
    assert.equal(symbol(entered.xml), stored, typed);
    for (const command of [{ type: 'transposeDocumentChromatic', semitones: 2 }, { type: 'transposeByInterval', diatonic: 1, chromatic: 2, chordSymbols: true }]) {
      assert.equal(symbol(run(entered.xml, command).xml), up, `${typed} a tone up by ${command.type}`);
    }
  }
});

test('WF108: the triangle of a major seventh is read in each of its three forms', () => {
  for (const sign of ['Δ', '△', '∆']) {
    assert.equal(parseChordSuffix(`${sign}7`).kind, 'major-seventh', sign);
    assert.equal(parseChordSuffix(`m${sign}7`).kind, 'major-minor', `m${sign}`);
  }
});

test('WF111: cue notes are not judged by the range of the instrument they stand in', () => {
  const { xml } = mountedNote();
  const cue = xml.replace(/<note>(?=<pitch>)/, '<note><cue/>');
  const faultOf = (from: string) => {
    const document = buildDocumentState(from).coreDocument!;
    const part = document.score.parts[0]!;
    const event = part.staves[0]!.measures[0]!.voices[0]!.events.find((entry) => entry.kind === 'note')!;
    return event.kind === 'note' ? pitchRanges(document)(part.id, 1, { ...event.pitch, coreEntityId: event.id }) : undefined;
  };
  assert.notEqual(cue, xml);
  assert.equal(faultOf(xml), 'tooHigh');
  assert.equal(faultOf(cue), null);
});
function mountedNote() {
  return run(blank(['tuba']), { type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 1, step: 'C', octave: 7, alter: 0, durationType: 'quarter', isDotted: false });
}

/* WF112 to WF122: what the copyists of rounds 9 and 10 found. */
const written = (xml: string) => [...xml.matchAll(/<note\b[\s\S]*?<\/note>/g)].map(([entry]) => [
  /<grace/.test(entry) ? 'g' : '', /<chord/.test(entry) ? '+' : '', /<step>(.)/.exec(entry)?.[1] ?? 'r', /<octave>(.)/.exec(entry)?.[1] ?? '', ' ', /<type>(.*?)</.exec(entry)?.[1] ?? '', '.'.repeat((entry.match(/<dot/g) ?? []).length), /<tie type="start"/.test(entry) ? '~' : '',
].join(''));
const type = (xml: string, keys: string) => { const editor = mountEditor(xml); editor.press(keys); const result = written(editor.xml); editor.unmount(); return result; };

test('WF112: a note is written over a chord and over a note with a grace note', () => {
  const overChord = type(blank(['piano']), 'N 5 c Shift+e Shift+g d Escape Cmd+Home N 5 a');
  assert.deepEqual(overChord.slice(0, 3), ['A4 quarter', 'D5 quarter', 'r half']);
  const longer = type(blank(['flute']), 'N 5 c Shift+e d e f Escape Cmd+Home N 6 a');
  assert.deepEqual(longer.slice(0, 3), ['A4 half', 'E5 quarter', 'F5 quarter']);
});

test('WF112: a grace note that is repeated goes before the same note and takes no time', () => {
  const xml = run(blank(['flute']), { type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 1, step: 'D', octave: 5, alter: 0, durationType: 'quarter', isDotted: false }).xml;
  const editor = mountEditor(xml);
  editor.press('Cmd+Home / ArrowLeft r');
  const notes = written(editor.xml);
  assert.equal(notes.filter((entry) => entry.startsWith('g')).length, 2, notes.join(' '));
  assert.ok(notes.includes('D5 quarter'), notes.join(' '));
  editor.unmount();
});

test('WF115: pasting over the first part of a long note leaves a rest behind it, and a chord cut short keeps its notes', () => {
  const pasted = type(blank(['flute']), 'N 5 c d 7 g Escape Cmd+Home Cmd+c ArrowRight ArrowRight Cmd+v');
  assert.deepEqual(pasted.slice(0, 4), ['C5 quarter', 'D5 quarter', 'C5 quarter', 'r quarter']);
  const chord = type(blank(['flute']), 'N 5 c c 6 e Shift+g Escape Cmd+Home Cmd+c ArrowRight ArrowRight Cmd+v');
  assert.deepEqual(chord.slice(0, 4), ['C5 quarter', 'C5 quarter', 'C5 quarter', 'r quarter']);
});

test('WF116: a note added to a value written in tied pieces goes into every piece, a tie of your own stays', () => {
  const split = type(blank(['flute']), 'N 5 c c c 6 c Shift+e');
  assert.deepEqual(split.slice(3, 7), ['C5 quarter~', '+E5 quarter~', 'C5 quarter', '+E5 quarter']);
  const own = type(blank(['flute']), 'N 5 c t Shift+g');
  assert.deepEqual(own.slice(0, 3), ['C5 quarter~', 'C5 quarter', '+G5 quarter']);
});

test('WF119: swing is a way of playing and no text, and a text "Swing" stays one', () => {
  const swung = run(blank(['flute']), { type: 'setSwing', ratio: 0.667 }).xml;
  assert.match(swung, /<swing>/);
  assert.doesNotMatch(swung, /<words[^>]*>Swing</);
  const text = run(swung, { type: 'addWords', text: 'Swing', measureNumber: 1, staffIndex: 1 }).xml;
  assert.equal(text.match(/<words[^>]*>Swing</g)?.length, 1);
  assert.equal(buildDocumentState(text).xml.match(/<words[^>]*>Swing</g)?.length, 1);
  assert.equal(text.match(/<swing>/g)?.length, 1);
});

test('WF120: rests of plain meters are not spelled with a dot of a beat or more', () => {
  const lateNote = { type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 3, timestampDen: 4, step: 'C', octave: 5, alter: 0, durationType: 'quarter', isDotted: false };
  assert.deepEqual(written(run(blank(['flute']), lateNote).xml).slice(0, 3), ['r half', 'r quarter', 'C5 quarter']);
});

test('WF122: at the end of the score a value longer than the bar goes on in a new one, in one step', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 1 }));
  const bars = () => editor.xml.match(/<measure /g)!.length;
  const before = bars();
  editor.press('N 5 c c c 6 g');
  assert.deepEqual(written(editor.xml).slice(0, 5), ['C5 quarter', 'C5 quarter', 'C5 quarter', 'G4 quarter~', 'G4 quarter']);
  assert.equal(bars(), before + 1);
  assert.equal(editor.batches.length, 4);
  editor.unmount();
});

test('WF114: a text gets other words and keeps its place, its font and its number line', () => {
  const xml = run(blank(['flute', 'cello']), { type: 'addWords', text: 'pizz.', measureNumber: 2, staffIndex: 1 }).xml.replace('<words>pizz.</words>', '<words font-weight="bold" font-size="14">pizz.</words>');
  const state = buildDocumentState(xml);
  const mark = state.coreDocument!.score.parts[0]!.staves[0]!.measures[1]!.directions.find((entry) => entry.value === 'pizz.')!;
  const changed = applyDocumentCommands(state, [{ type: 'setDirectionText', directionId: mark.id, text: 'arco & <sul tasto>', measureNumber: 2 }] as ScoreCommand[]);
  assert.equal(changed.xml, xml.replace('>pizz.<', '>arco &amp; &lt;sul tasto&gt;<').replace('&gt;<', changed.xml.includes('&gt;<') ? '&gt;<' : '><'));
  const refused = applyDocumentCommands(state, [{ type: 'setDirectionText', directionId: 'nothing', text: 'x', measureNumber: 2 }] as ScoreCommand[]);
  assert.equal(refused.xml, state.xml);
  assert.ok(refused.diagnostics.some((entry) => entry.code === 'set_direction_text_rejected'));
});

/* WF125 to WF133, MU32 and MU33: rounds 11 and 12. */
const lineXml = (first: string, second = '', bars = 4) => scoreXml({
  beats: 4, beatType: 4, measures: bars, parts: [{ id: 'P1', name: 'Flute', clefs: [{ sign: 'G', line: 2 }], content: { '1:1': first, ...(second ? { '2:1': second } : {}) } }],
});
const sign = (type: string) => `<direction placement="above"><direction-type>${type}</direction-type></direction>`;
/** Each start and end of a line: the bar, how much of the bar is before it, in quarters, and what it says. */
const linesIn = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.directions
  .filter((entry) => ['octave-shift', 'pedal', 'dashes', 'wedge'].includes(entry.kind)).map((entry) => `${bar.measureNumber}:${(entry.timestampNum ?? 0) * 4 / (entry.timestampDen ?? 1)} ${entry.kind} ${entry.value}`));
const span = (stopBar = 1) => ({ staffIndex: 1, startMeasureNumber: 1, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: stopBar, stopTimestampNum: 4, stopTimestampDen: 4 });

test('WF125: chord names are spelled in the new key when a part gets a transposing instrument', () => {
  const xml = run(blank(['flute'], { keyFifths: -5 }), { type: 'setHarmonyAt', value: 'Gbmaj7', measureNumber: 1, staffIndex: 1, timestampNum: 0, timestampDen: 4 }).xml;
  const changed = run(xml, { type: 'arrangeParts', parts: [{ partId: 'P1', instrumentId: 'sax-alto-eb' }] });
  const names = changed.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions.filter((entry) => entry.kind === 'harmony').map((entry) => entry.value);
  assert.deepEqual(names, ['Ebmaj7']);
});

test('WF126: the line and page breaks of a part move with their bars', () => {
  const state = run(blank(['flute', 'cello']), { type: 'setPartLayout', partId: 'P1', layout: { systemBreaks: [3, 5], pageBreaks: [7] } });
  const after = (...commands: unknown[]) => { const { systemBreaks, pageBreaks } = applyDocumentCommands(state, commands as ScoreCommand[]).coreDocument!.partLayouts!.P1!; return [systemBreaks, pageBreaks]; };
  assert.deepEqual(after({ type: 'insertMeasureAfter', measureNumber: 1 }), [[4, 6], [8]]);
  assert.deepEqual(after({ type: 'deleteMeasure', measureNumber: 4 }), [[3, 4], [6]]);
  // Eight empty bars of four quarters in halves: the break stands before the same beat.
  const notes = [3, 5, 7].map((measureNumber) => ({ type: 'insertNoteAt', measureNumber, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'C', octave: 5, alter: 0, durationType: 'quarter', isDotted: false }));
  assert.deepEqual(after(...notes, { type: 'setTimeSignature', beats: 2, beatType: 4, measureNumber: 1 }), [[5, 9], [13]]);
});

test('WF127: pasted lines end in the bar they end in, and an octave line comes along', () => {
  for (const [start, stop, kind] of [
    ['<octave-shift type="down" size="8" number="1"/>', '<octave-shift type="stop" size="8" number="1"/>', 'octave-shift'],
    ['<pedal type="start" line="yes" number="1"/>', '<pedal type="stop" line="yes" number="1"/>', 'pedal'],
  ] as const) {
    const editor = mountEditor(lineXml(`${sign(start)}${run4('CDEF', 5)}${sign(stop)}`, run4('GABG', 4)));
    editor.press('Cmd+Home Cmd+Shift+ArrowRight Cmd+c Escape Cmd+Home Cmd+ArrowRight Cmd+ArrowRight Cmd+v');
    const lines = linesIn(editor.xml).filter((line) => !line.startsWith('1:'));
    assert.equal(lines.length, 2, `${kind}: ${linesIn(editor.xml).join(', ')}`);
    assert.match(lines[0]!, new RegExp(`^3:0 ${kind}`));
    assert.match(lines[1]!, new RegExp(`^3:4 ${kind} stop`));
    editor.unmount();
  }
});

test('WF128: a line goes with both of its ends, its ends are moved, and one typed again takes its place', () => {
  const plain = lineXml(run4('CDEF', 5), run4('GABG', 4));
  const pedal = run(plain, { type: 'addPedalSpan', ...span(2) }, { type: 'addOttava', kind: '8va', ...span(1) });
  assert.deepEqual(linesIn(pedal.xml).sort(), ['1:0 octave-shift down:8', '1:0 pedal start', '1:4 octave-shift stop:8', '2:4 pedal stop']);
  const again = applyDocumentCommands(pedal, [{ type: 'addOttava', kind: '15ma', ...span(2) }] as ScoreCommand[]);
  assert.deepEqual(linesIn(again.xml).filter((line) => line.includes('octave')).sort(), ['1:0 octave-shift down:15', '2:4 octave-shift stop:15']);
  const directions = pedal.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions;
  const id = (kind: string) => directions.find((entry) => entry.kind === kind)!.id;
  const shorter = applyDocumentCommands(pedal, [{ type: 'moveSpanEnd', kind: 'pedal', spanId: id('pedal'), end: 'stop', measureNumber: 1, timestampNum: 4, timestampDen: 4 }] as ScoreCommand[]);
  assert.ok(linesIn(shorter.xml).includes('1:4 pedal stop'), linesIn(shorter.xml).join(', '));
  const gone = applyDocumentCommands(pedal, [{ type: 'removeDirection', kind: 'octave-shift', text: '8va', directionId: id('octave-shift'), measureNumber: 1 }] as ScoreCommand[]);
  assert.deepEqual(linesIn(gone.xml).sort(), ['1:0 pedal start', '2:4 pedal stop']);
});

test('WF128: the start of a text line takes its words along, and a pedal that is changed on the way goes as a whole', () => {
  const text = run(lineXml(run4('CDEF', 5), run4('GABG', 4)), { type: 'addTextLine', text: 'dolce', ...span(2) });
  const words = text.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions.find((entry) => entry.value === 'dolce')!;
  const later = applyDocumentCommands(text, [{ type: 'moveSpanEnd', kind: 'words', spanId: words.id, end: 'start', measureNumber: 1, timestampNum: 1, timestampDen: 4 }] as ScoreCommand[]);
  assert.deepEqual(later.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions.filter((entry) => ['words', 'dashes'].includes(entry.kind)).map((entry) => [entry.kind, entry.timestampNum! * 4 / entry.timestampDen!]), [['words', 1], ['dashes', 1]]);
  const changed = buildDocumentState(lineXml(`${sign('<pedal type="start" line="yes"/>')}${run4('CD', 5)}${sign('<pedal type="change" line="yes"/>')}${run4('EF', 5)}${sign('<pedal type="stop" line="yes"/>')}`));
  const start = changed.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions[0]!;
  assert.deepEqual(linesIn(applyDocumentCommands(changed, [{ type: 'removeDirection', kind: 'pedal', text: 'Ped.', directionId: start.id, measureNumber: 1 }] as ScoreCommand[]).xml), []);
});

test('WF133: a new instrument between two that share a bracket stands inside it', () => {
  const state = buildDocumentState(blank(['flute', 'clarinet-bb', 'cello']));
  const [group] = state.coreDocument!.score.partGroups ?? [];
  assert.deepEqual([group?.startPartId, group?.endPartId], ['P1', 'P2']);
  const more = applyDocumentCommands(state, [{ type: 'arrangeParts', parts: [{ partId: 'P1' }, { instrumentId: 'horn-f' }, { partId: 'P2' }, { partId: 'P3' }] }] as ScoreCommand[]).coreDocument!.score;
  assert.deepEqual(more.partGroups?.map((entry) => [entry.startPartId, entry.endPartId]), [['P1', 'P2']]);
  const moved = applyDocumentCommands(state, [{ type: 'arrangeParts', parts: [{ partId: 'P1' }, { partId: 'P3' }, { partId: 'P2' }] }] as ScoreCommand[]).coreDocument!.score;
  assert.equal(moved.partGroups?.length ?? 0, 0);
});

/** What MusicXML wants to stand in this order inside a note. */
const NOTE_ORDER = ['grace', 'cue', 'chord', 'pitch', 'unpitched', 'rest', 'duration', 'tie', 'instrument', 'voice', 'type', 'dot', 'accidental', 'time-modification', 'stem', 'notehead', 'staff', 'beam', 'notations', 'lyric'];

test('MU32: the parts of a note are written in the order of the format', () => {
  const editor = mountEditor(blank(['piano']));
  editor.press('N 5 c t t Shift+e 4 g a Escape Cmd+Home');
  const place = editor.current.selectedNote!;
  const xml = run(editor.xml, { type: 'setLyricLine', text: 'light', verseNumber: 1, measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, coreEntityId: place.coreEntityId }).xml;
  editor.unmount();
  assert.match(xml, /<lyric/);
  assert.match(xml, /<tie /);
  for (const [, inside] of xml.matchAll(/<note\b[^>]*>([\s\S]*?)<\/note>/g)) {
    const element = new DOMParser().parseFromString(`<note>${inside}</note>`, 'application/xml').documentElement!;
    const places = Array.from(element.childNodes).filter((child) => child.nodeType === 1).map((child) => NOTE_ORDER.indexOf((child as unknown as { tagName: string }).tagName));
    assert.deepEqual(places, [...places].sort((a, b) => a - b), inside);
  }
});

test('MU33: a tempo that is only heard has a sign in its direction, and a file with swing says version 4.0', () => {
  const draft = createDefaultNewScoreDraft();
  const xml = createNewScoreXml({ ...draft, instrumentIds: ['flute'], tempo: { ...draft.tempo, enabled: true, showMarking: false, bpm: 90 } } as typeof draft);
  const state = buildDocumentState(xml);
  const written = run(xml, { type: 'setTitle', title: 'Harbour' }).xml;
  for (const file of [xml, written, state.xml]) for (const [direction] of file.matchAll(/<direction\b[\s\S]*?<\/direction>/g)) assert.match(direction, /<direction-type>/);
  assert.match(written, /<sound tempo="90"/);
  assert.doesNotMatch(written, /<(words|metronome)/);
  assert.match(run(xml, { type: 'setSwing', ratio: 0.667 }).xml, /<score-partwise[^>]*version="4\.0"/);
});

/* WF135 to WF141: rounds 13 and 14. */
const barsOf = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.map((bar) => bar.voices.flatMap((voice) => voice.events
  .map((event) => `${event.isChord ? '+' : ''}${event.kind === 'note' ? event.pitch?.step : 'r'} ${event.durationType}${event.isDotted ? '.' : ''}${event.tieStart ? '~' : ''}`)).join(', '));

test('WF135: a note beside the beat is written over two rests, whatever stands in later bars', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 3 }));
  editor.press('Cmd+Home Cmd+ArrowRight N 6 c d Escape Cmd+Home N 4 g 5 a b');
  assert.deepEqual(barsOf(editor.xml).slice(0, 2), ['G eighth, A eighth~, A eighth, B eighth~, B eighth, r eighth, r quarter', 'C half, D half']);
  editor.unmount();
});

test('WF135: after Undo behind the last note of the score the same letter adds a bar again', () => {
  const app = mountApp(blank(['flute'], { measureCount: 1 }));
  app.press('N 7 d d');
  assert.equal(barsOf(app.xml).length, 2);
  app.press('Cmd+z');
  assert.deepEqual(barsOf(app.xml), ['D whole']);
  app.press('d');
  assert.deepEqual(barsOf(app.xml), ['D whole', 'D whole']);
  app.unmount();
});

test('WF135: the last note of the score written once more is passed like any other', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 1 }));
  editor.press('N 6 c d ArrowLeft c d');
  assert.deepEqual(barsOf(editor.xml), ['C half, D half']);
  editor.press('d');
  assert.deepEqual(barsOf(editor.xml), ['C half, D half', 'D half, r half']);
  editor.unmount();
});

test('WF136: Cmd+Shift and a letter inserts a note at the cursor and moves the music on', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 3 }));
  editor.press('N 5 g a b c d Escape Cmd+Home ArrowRight N 5 Cmd+Shift+e');
  assert.deepEqual(barsOf(editor.xml).slice(0, 2), ['G quarter, E quarter, A quarter, B quarter', 'C quarter, D quarter, r half']);
  editor.unmount();
});

test('WF137: the input goes on with the unit of the tuplet, also after a dotted value', () => {
  for (const [count, notes] of [['2', 'c d'], ['4', 'c d e f']] as const) {
    const editor = mountEditor(blank(['flute'], { timeBeats: 6, timeBeatType: 8, measureCount: 2 }));
    editor.press(`N 5 . Cmd+${count} ${notes} 4 g a b`);
    const [bar] = buildDocumentState(editor.xml).coreDocument!.score.parts[0]!.staves[0]!.measures;
    assert.equal(bar!.voices[0]!.events.map((event) => (event.kind === 'note' ? event.pitch!.step : 'r')).join(' '), `${notes.toUpperCase()} G A B`);
    assert.ok(bar!.voices[0]!.events.every((event) => event.durationType === (count === '4' && 'CDEF'.includes(event.kind === 'note' ? event.pitch!.step : '') ? event.durationType : 'eighth')), barsOf(editor.xml)[0]);
    assert.doesNotMatch(editor.xml, /<tuplet[^>]*bracket="yes"/);
    editor.unmount();
  }
});

test('WF138: "al Fine" passes the coda by, "al Coda" passes Fine by', () => {
  const words = (text: string) => `<direction placement="above"><direction-type><words>${text}</words></direction-type></direction>`;
  const order = (marks: Record<number, string>) => {
    const content = Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`${index + 1}:1`, `${run4('CDEF', 5)}${marks[index + 1] ?? ''}`]));
    const xml = scoreXml({ beats: 4, beatType: 4, measures: 8, parts: [{ id: 'P1', name: 'Voice', clefs: [{ sign: 'G', line: 2 }], content }] });
    return buildScorePlaybackOrder(buildDocumentState(xml).coreDocument!.score.parts)!.map((index) => index + 1).join(' ');
  };
  const coda = '<direction placement="above"><direction-type><coda/></direction-type></direction>';
  assert.equal(order({ 2: words('To Coda'), 4: words('Fine'), 6: words('D.C. al Fine'), 7: coda }), '1 2 3 4 5 6 1 2 3 4');
  assert.equal(order({ 1: words('Fine'), 2: words('To Coda'), 6: words('D.C. al Coda'), 7: coda }), '1 2 3 4 5 6 1 2 7 8');
});

test('WF139: chord symbols and texts move with their notes when a note is deleted with its time', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 2 }));
  editor.press('N 5 c d e f g a b c Escape');
  const chord = (value: string, measureNumber: number, beat: number) => ({ type: 'setHarmonyAt', value, measureNumber, staffIndex: 1, timestampNum: beat, timestampDen: 4 });
  const state = run(editor.xml, chord('C', 1, 0), chord('G', 1, 1), chord('Am', 1, 2), chord('F', 2, 0), { type: 'addWords', text: 'solo', measureNumber: 2, staffIndex: 1, timestampNum: 1, timestampDen: 4 }, { type: 'addRehearsalMark', text: 'A', measureNumber: 2 });
  editor.unmount();
  const after = applyDocumentCommands(state, [{ type: 'rippleDelete', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 1, timestampDen: 4 }] as ScoreCommand[]);
  const marks = after.coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.directions.filter((entry) => ['harmony', 'words', 'rehearsal'].includes(entry.kind))
    .map((entry) => `${bar.measureNumber}:${(entry.timestampNum ?? 0) * 4 / (entry.timestampDen ?? 1)} ${entry.value}`)).sort();
  assert.deepEqual(marks, ['1:0 C', '1:1 Am', '1:3 F', '2:0 A', '2:0 solo']);
});

test('WF140: any words of a tempo mark are bold in the file, and a new score counts dotted beats', () => {
  const xml = run(blank(['flute']), { type: 'addTempoText', text: 'Slow & easy', measureNumber: 1 }).xml;
  assert.match(xml, /<words font-weight="bold">Slow &amp; easy<\/words>/);
  const draft = createDefaultNewScoreDraft();
  const counted = createNewScoreXml({ ...draft, instrumentIds: ['flute'], tempo: { ...draft.tempo, enabled: true, showMarking: true, bpm: 66, beatUnit: 'quarter.' } } as typeof draft);
  assert.match(counted, /<beat-unit>quarter<\/beat-unit><beat-unit-dot\/><per-minute>66/);
  assert.match(counted, /<sound tempo="99"/);
});

test('WF141: without a selection Cmd+A selects the notes of all parts', () => {
  const editor = mountEditor(blank(['flute', 'cello'], { measureCount: 1 }));
  editor.press('N 6 c d Escape Escape');
  act(() => editor.current.clearSelection()); editor.rerender();
  editor.press('Cmd+a');
  assert.equal(names(editor), 'C5 D5');
  editor.unmount();
});

/** What stands at the bars: meters, clefs, repeats and brackets, as "bar:sign". */
const signs = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar, index) => [
  ...bar.attributes.flatMap(({ time, clefs }) => [time && `${time.beats}/${time.beatType}`, ...clefs.map((clef) => (index ? clef.sign : null))]),
  bar.leftBarline === 'repeat-start' ? '|:' : null, bar.leftEnding && `[${bar.leftEnding.number}`, bar.rightEnding && `${bar.rightEnding.number}]`, bar.rightBarline === 'repeat-end' ? ':|' : null,
].filter(Boolean).map((sign) => `${bar.measureNumber}:${sign}`)).join(' ');

test('WF147: a start repeat goes to the start of its bar, from the palette too, and can be taken away', () => {
  const app = mountApp(blank(['flute'], { measureCount: 6 }));
  app.press('N 6 c d e f Escape');
  const state = run(app.xml, { type: 'setBarline', measureNumber: 3, barline: 'repeat-start' });
  assert.equal(signs(state.xml), '1:4/4 3:|:');
  assert.match(state.xml, /<barline location="left">(?:(?!<\/barline>)[\s\S])*direction="forward"/);
  assert.equal(signs(run(state.xml, { type: 'setBarline', measureNumber: 3, barline: 'regular', side: 'left' }).xml), '1:4/4');
  app.unmount();
});

test('WF148: a needless meter, key or clef leaves no sign, and an ending goes with both its ends', () => {
  const xml = blank(['flute'], { measureCount: 8 });
  const time = (measureNumber: number, beats: number) => ({ type: 'setTimeSignature', beats, beatType: 4, measureNumber });
  assert.equal(signs(run(xml, time(1, 3), time(6, 4), time(5, 4)).xml), '1:3/4 5:4/4');
  assert.equal(signs(run(xml, time(4, 3), time(4, 4)).xml), '1:4/4');
  const clef = (measureNumber: number, sign: string, line: number) => ({ type: 'setClef', sign, line, measureNumber, staffIndex: 1 });
  assert.equal(signs(run(xml, clef(3, 'F', 4)).xml), '1:4/4 3:F');
  assert.equal(signs(run(xml, clef(3, 'F', 4), clef(3, 'G', 2)).xml), '1:4/4');
  const keys = (from: string) => buildDocumentState(from).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.attributes.flatMap(({ keyFifths }) => (keyFifths == null ? [] : `${bar.measureNumber}:${keyFifths}`))).join(' ');
  const key = (measureNumber: number, fifths: number) => ({ type: 'setKey', fifths, measureNumber });
  const inD = run(xml, key(1, 2), key(4, -3), key(6, 1)).xml;
  assert.equal(keys(inD), '1:2 4:-3 6:1');
  assert.equal(keys(run(inD, key(4, 2)).xml), '1:2 6:1');
  assert.equal(keys(run(inD, key(4, 1)).xml), '1:2 4:1');
  const ending = (measureNumber: number, number: string, endingType: string) => ({ type: 'setEnding', measureNumber, number, endingType });
  const both = run(xml, ending(3, '1', 'start'), ending(4, '1', 'stop'), ending(5, '2', 'start'), ending(5, '2', 'stop')).xml;
  assert.equal(signs(both), '1:4/4 3:[1 4:1] 5:[2 5:2]');
  assert.equal(signs(run(both, ending(4, '1', 'none')).xml), '1:4/4 5:[2 5:2]');
  assert.equal(signs(run(both, ending(6, '1', 'none')).xml), signs(both));
});

test('WF148: Undo brings back the sign that a new meter made needless', () => {
  const app = mountApp(run(blank(['flute'], { measureCount: 6 }), { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 4 }).xml);
  const before = signs(app.xml);
  app.press('N 5 c Escape');
  act(() => { app.doc.applyCommands([{ type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 2 }] as ScoreCommand[]); });
  app.rerender();
  assert.equal(signs(app.xml), '1:4/4 2:3/4');
  app.press('Cmd+z');
  assert.equal(signs(app.xml), before);
  app.unmount();
});

test('WF149: the marks of deleted bars go with them, what is for all staves stays', () => {
  const xml = blank(['flute', 'cello'], { measureCount: 4 });
  const editor = mountEditor(xml);
  editor.press('N 5 c d e f g a b c d e f g Escape');
  const at = (measureNumber: number, beat: number) => ({ measureNumber, staffIndex: 1, timestampNum: beat, timestampDen: 4 });
  const partId = buildDocumentState(xml).coreDocument!.score.parts[0]!.id;
  const { xml: marked } = run(editor.xml,
    ...[1, 2, 3].map((bar) => ({ type: 'setHarmonyAt', value: 'C', corePartId: partId, ...at(bar, 0) })),
    { type: 'addDynamic', dynamic: 'mf', placement: 'below', corePartId: partId, voiceId: 1, ...at(2, 0) },
    { type: 'addWords', text: 'solo', corePartId: partId, placement: 'above', ...at(2, 1) },
    { type: 'addRehearsalMark', text: 'A', measureNumber: 2 },
    { type: 'addWedge', kind: 'crescendo', corePartId: partId, placement: 'below', staffIndex: 1, voiceId: 1, startMeasureNumber: 1, startTimestampNum: 2, startTimestampDen: 4, stopMeasureNumber: 1, stopTimestampNum: 3, stopTimestampDen: 4 },
    { type: 'addWedge', kind: 'diminuendo', corePartId: partId, placement: 'below', staffIndex: 1, voiceId: 1, startMeasureNumber: 2, startTimestampNum: 2, startTimestampDen: 4, stopMeasureNumber: 2, stopTimestampNum: 3, stopTimestampDen: 4 });
  editor.unmount();
  const marks = (from: string) => buildDocumentState(from).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.directions.filter((entry) => entry.kind !== 'metronome').map((entry) => `${bar.measureNumber}:${entry.value}`)).join(' ');
  const cursor = (bar: number, beat: number) => ({ corePartId: partId, voiceId: 1, ...at(bar, beat) });
  const all = marks(marked);
  assert.match(all, /2:mf/);
  const bar2 = run(marked, { type: 'deleteRange', range: { start: cursor(2, 0), end: cursor(2, 3) } }).xml;
  const left = marks(bar2);
  assert.match(left, /1:C/); assert.match(left, /1:crescendo/); assert.match(left, /3:C/); assert.match(left, /2:A/);
  assert.doesNotMatch(left, /2:(C|mf|solo|diminuendo|stop)/);
  // A single note keeps them, as in MuseScore.
  assert.match(marks(run(marked, { type: 'deleteNote', ...cursor(2, 0) }).xml), /2:C.*2:mf|2:mf.*2:C/);
});

test('WF150: "Remove all breaks" looks at the part on the page', () => {
  const xml = run(blank(['flute', 'cello']), { type: 'setSystemBreak', measureNumber: 3, value: true }).xml;
  const { coreDocument } = buildDocumentState(xml);
  const cello = coreDocument!.score.parts[1]!.sourcePartId;
  assert.equal(writtenBreaksOf(coreDocument).length, 1);
  assert.deepEqual(writtenBreaksOf(coreDocument, cello), []);
  const own = applyDocumentCommands(buildDocumentState(xml), [{ type: 'setPartLayout', partId: cello, layout: { systemBreaks: [5], pageBreaks: [] } }] as ScoreCommand[]);
  assert.deepEqual(writtenBreaksOf(own.coreDocument, cello), [{ measureNumber: 5, kind: 'system' }]);
});

test('WF152: the rests of a cue are small with its notes, and a note typed over one is an ordinary note', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 2 }));
  editor.press('N 5 c d 0 e Escape Cmd+a');
  act(() => { editor.current.toggleCueNotes(); }); editor.rerender();
  const cues = () => (editor.xml.match(/<note><cue\/><(?:rest|pitch)/g) ?? []).map((text) => text.slice(13)).join(' ');
  assert.equal(cues(), 'pitch pitch rest pitch');
  editor.press('Escape Cmd+Home ArrowRight ArrowRight N 5 g');
  assert.equal(cues(), 'pitch pitch pitch');
  assert.deepEqual(barsOf(editor.xml)[0], 'C quarter, D quarter, G quarter, E quarter');
  editor.unmount();
});

/* WF154 to WF164 and PG104 to PG110: what the copyists of rounds 17 and 18 found. */
const lanes = (xml: string, bar = 1) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves.map((staff) => staff.measures[bar - 1]!.voices.map((voice) => `${voice.voiceId}:${voice.events
  .filter((event) => !(event.kind === 'rest' && event.gap)).map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}` : 'rest')).join(' ')}`).join(' | '));

test('WF154: a note of the right hand goes to an empty left hand, which keeps its rest and its own voice', () => {
  const editor = mountEditor(blank(['piano'], { measureCount: 2 }));
  editor.press('N 5 c d e f Escape');
  const part = buildDocumentState(editor.xml).coreDocument!.score.parts[0]!;
  const [corePartId, coreEntityId] = [part.id, part.staves[0]!.measures[0]!.voices[0]!.events[3]!.id];
  const crossed = run(editor.xml, { type: 'moveToStaff', eventIds: [coreEntityId], direction: 1 }).xml;
  assert.deepEqual(lanes(crossed), ['1:C5 D5 E5', '1:F5 | 5:rest']);
  // The left hand writes its bar full; the line of the right hand stays whole.
  const written = run(crossed, { type: 'insertNoteAt', corePartId, measureNumber: 1, staffIndex: 2, voiceId: 5, timestampNum: 0, timestampDen: 4, step: 'C', alter: 0, octave: 3, durationType: 'half' }).xml;
  assert.match(lanes(written)[1]!, /^1:F5 \| 5:C3/);
  assert.equal(lanes(written)[0], '1:C5 D5 E5');
  editor.unmount();
});

const tied = (keys: string) => { const editor = mountEditor(blank(['flute'], { measureCount: 5 })); editor.press(keys); const { xml } = editor; editor.unmount(); return xml; };
const withTies = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.map((bar) => bar.voices.flatMap((voice) => voice.events
  .map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.durationType![0]}${event.tieStart ? '~' : ''}` : 'r'))).join(' '));

test('WF155: a tie ends with the note it led to, whichever way that goes', () => {
  // C5 tied over the barline into bar 2, and another C5 at the beginning of bar 3.
  const xml = tied('N 6 g c T g c Escape');
  assert.deepEqual(withTies(xml).slice(0, 3), ['Gh Ch~', 'Ch Gh', 'Ch r']);
  assert.deepEqual(withTies(run(xml, { type: 'deleteMeasure', measureNumber: 2 }).xml).slice(0, 2), ['Gh Ch', 'Ch r']);
  const next = tied('N 6 g c T c Escape');
  assert.deepEqual(withTies(next).slice(0, 2), ['Gh Ch~', 'Ch Ch']);
  const pulled = withTies(run(next, { type: 'rippleDelete', measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 }).xml);
  assert.deepEqual(pulled.slice(0, 2), ['Gh Ch', 'Ch r']);
});

test('WF156: deleting with the music pulled up leaves the tied notes before the place as they are written', () => {
  const xml = tied('N 6 c T 5 d e f g Escape');
  assert.deepEqual(withTies(xml).slice(0, 2), ['Ch~ Ch', 'Dq Eq Fq Gq']);
  const after = withTies(run(xml, { type: 'rippleDelete', measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 1, timestampDen: 4 }).xml);
  assert.deepEqual(after.slice(0, 2), ['Ch~ Ch', 'Dq Fq Gq r']);
});

test('WF157: a new meter leaves the ends of lines in the bars before it where they are', () => {
  const lines = run(blank(['flute'], { measureCount: 7 }), { type: 'addWedge', kind: 'crescendo', placement: 'below', staffIndex: 1, voiceId: 1, startMeasureNumber: 1, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: 2, stopTimestampNum: 4, stopTimestampDen: 4 }).xml;
  const wedges = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((bar) => bar.directions.filter((entry) => entry.kind === 'wedge').map((entry) => `${bar.measureNumber}:${entry.value}`));
  assert.deepEqual(wedges(lines), ['1:crescendo', '2:stop']);
  assert.deepEqual(wedges(run(lines, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 6 }).xml), ['1:crescendo', '2:stop']);
});

test('WF158: the score ends with a final barline when its last bars go, also behind a double one', () => {
  const xml = run(blank(['flute'], { measureCount: 4 }), { type: 'setBarline', measureNumber: 3, barline: 'double' }, { type: 'deleteMeasure', measureNumber: 4 }).xml;
  assert.equal(buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.at(-1)!.rightBarline, 'final');
});

test('PG111: the dynamic stands before the words of its note, whichever was typed first', () => {
  const page = (offset: string) => engravedXml(blank(['flute']).replace(/<note>/, `<direction placement="below"><direction-type><words font-style="italic">dolce</words></direction-type>${offset}<staff>1</staff></direction><direction placement="below"><direction-type><dynamics><p/></dynamics></direction-type>${offset}<staff>1</staff></direction><note>`));
  for (const offset of ['', '<offset>0</offset>']) assert.ok(page(offset).indexOf('<p/>') < page(offset).indexOf('dolce'), offset);
});

/* WF165 to WF173: what the copyists of rounds 19 and 20 found. */
test('WF165: a gap is not closed inside a tuplet, a whole one goes', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 4 }));
  editor.press('N 5 Cmd+3 c d e 5 f g a b a g f Escape Escape');
  const { xml } = editor;
  const second = buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[1]!;
  const place = { staffIndex: 1, voiceId: 1, measureNumber: 1, timestampDen: second.timestampDen };
  const refused = run(xml, { type: 'rippleDelete', ...place, timestampNum: second.timestampNum });
  assert.match(refused.diagnostics.map(({ message }) => message).join(), /inside a tuplet/);
  assert.equal(refused.xml, buildDocumentState(xml).xml);
  const gone = run(xml, { type: 'rippleDeleteRange', range: { start: { ...place, timestampNum: 0 }, end: { ...place, timestampNum: second.timestampNum * 2 } } }).xml;
  assert.deepEqual(barsOf(gone)[0], 'F quarter, G quarter, A quarter, B quarter');
  editor.unmount();
});

test('WF166: a paste leaves the rests around it as they are written, the hidden ones hidden', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 8 }));
  editor.press('N 5 c d e f g a b c 5 c 4 0 0 5 d 4 0 0 5 e d 0 0 Escape Escape');
  editor.press('Cmd+Home Cmd+ArrowRight Cmd+ArrowRight Cmd+ArrowRight ArrowLeft v');
  const hiddenXml = editor.xml; editor.unmount();
  assert.match(hiddenXml, /<note print-object="no"[^>]*><rest/);
  const values = (from: string) => buildDocumentState(from).coreDocument!.score.parts[0]!.staves[0]!.measures.slice(1, 4).map((bar) => bar.voices[0]!.events.map((event) => `${event.kind[0]}${event.durationType}${event.hidden ? '*' : ''}`).join(' '));
  const pasted = mountEditor(hiddenXml);
  pasted.press('Cmd+Home Cmd+c ArrowRight Cmd+v');
  assert.equal(barsOf(pasted.xml)[0], 'C quarter, C quarter, E quarter, F quarter');
  assert.deepEqual(values(pasted.xml), values(hiddenXml));
  pasted.unmount();
});

test('WF167: the tempo and the mode a score begins with stay at its beginning', () => {
  const draft = createDefaultNewScoreDraft();
  const slow = blank(['flute'], { measureCount: 4, tempo: { ...draft.tempo, bpm: 72, showMarking: false }, keySignatureId: 'd-minor' });
  const tempoOf = (xml: string) => [...xml.matchAll(/<measure\b[\s\S]*?<\/measure>/g)].map(([bar]) => /<sound[^>]*tempo="(\d+)"/.exec(bar)?.[1] ?? '').join(',');
  assert.equal(tempoOf(slow), '72,,,');
  for (const command of [{ type: 'deleteMeasure', measureNumber: 1 }, { type: 'insertMeasureBefore', measureNumber: 1 }]) {
    const { xml } = run(slow, command);
    assert.match(tempoOf(xml), /^72,+$/, command.type);
    assert.equal(xml.match(/<mode>minor<\/mode>/g)?.length, 1, command.type);
    assert.match(xml, /<measure number="1"[\s\S]*?<mode>minor[\s\S]*?<\/measure>/);
  }
  // A mark on the page stays over its music, and the bar before it is played at the same speed.
  const marked = run(blank(['flute'], { measureCount: 4 }), { type: 'setTempo', bpm: 66 }).xml;
  assert.equal(tempoOf(run(marked, { type: 'insertMeasureBefore', measureNumber: 1 }).xml), '66,66,,,');
});

test('WF168: an emptied syllable takes the end of its line along', () => {
  const at = (timestampNum: number) => ({ measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 4, verseNumber: 1 });
  const sung = run(tied('N 6 c d Escape'), { type: 'setLyricLine', text: 'one', syllabic: 'single', extend: 'start', ...at(0) }, { type: 'setLyricLine', text: '', extend: 'stop', ...at(2) }).xml;
  assert.match(sung, /<extend type="stop"/);
  assert.doesNotMatch(run(sung, { type: 'removeLyricLine', ...at(0) }).xml, /<lyric/);
});

test('WF169: endings "1.2." and "3." are played three times, and the file says so', () => {
  const bars = Array.from({ length: 6 }, () => ({}) as Record<string, unknown>);
  bars[1]!.leftBarline = 'repeat-start';
  Object.assign(bars[3]!, { leftEnding: { number: '1,2', type: 'start' }, rightEnding: { number: '1,2', type: 'stop' }, rightBarline: 'repeat-end' });
  Object.assign(bars[4]!, { leftEnding: { number: '3', type: 'start' }, rightEnding: { number: '3', type: 'discontinue' } });
  assert.deepEqual(buildPlaybackMeasureOrder(bars as never)!.map((bar) => bar + 1), [1, 2, 3, 4, 2, 3, 4, 2, 3, 5, 6]);
  // Every ending with a repeat of its own.
  Object.assign(bars[3]!, { leftEnding: { number: '1', type: 'start' }, rightEnding: { number: '1', type: 'stop' } });
  Object.assign(bars[4]!, { leftEnding: { number: '2', type: 'start' }, rightEnding: { number: '2', type: 'stop' }, rightBarline: 'repeat-end' });
  Object.assign(bars[5]!, { leftEnding: { number: '3', type: 'start' }, rightEnding: { number: '3', type: 'discontinue' } });
  assert.deepEqual(buildPlaybackMeasureOrder(bars as never)!.map((bar) => bar + 1), [1, 2, 3, 4, 2, 3, 5, 2, 3, 6]);
  const { xml } = run(tied('N 5 c d e f g a b c c d e f g a b c c d e f Escape'),
    { type: 'setBarline', measureNumber: 3, barline: 'repeat-end' }, { type: 'setEnding', measureNumber: 3, number: '1,2', endingType: 'start' }, { type: 'setEnding', measureNumber: 3, number: '1,2', endingType: 'stop' }, { type: 'setEnding', measureNumber: 4, number: '3', endingType: 'start' });
  assert.match(xml, /<repeat [^>]*times="3"/);
});

const crossed = () => {
  const editor = mountEditor(blank(['piano'], { measureCount: 5 }));
  editor.press('N 5 c d e f Escape');
  const part = buildDocumentState(editor.xml).coreDocument!.score.parts[0]!;
  const note = (measureNumber: number, eighth: number, durationType: string, step: string) => ({ type: 'insertNoteAt', corePartId: part.id, measureNumber, staffIndex: 2, voiceId: 1, timestampNum: eighth, timestampDen: 8, step, alter: 0, octave: 3, durationType });
  const { xml } = run(editor.xml, ...[...'CEGCEGCE'].map((step, index) => note(1, index, 'eighth', step)), note(2, 0, 'whole', 'C'));
  editor.unmount();
  const ids = buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[1]!.measures[0]!.voices[0]!.events.slice(4).map(({ id }) => id);
  return { xml: run(xml, { type: 'moveToStaff', eventIds: ids, direction: -1 }).xml, partId: part.id };
};
/** What is printed on each staff of a bar. */
const printed = (xml: string, bar: number) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves.map((staff) => staff.measures[bar - 1]!.voices.map((voice) => `${voice.voiceId}:${voice.events
  .filter((event) => !event.hidden).map((event) => (event.kind === 'note' ? event.pitch.step : 'r')).join('')}`).filter((text) => !text.endsWith(':')).join(' '));

test('WF170: a bar with a line over both staves is pasted as it was, and a new meter prints no rests in it', () => {
  const { xml } = crossed();
  assert.deepEqual(printed(xml, 1), ['1:CDEF 5:EGCE', '5:CEGC']);
  const editor = mountEditor(xml);
  editor.press('Cmd+Home Cmd+Shift+ArrowRight');
  down(editor);
  editor.press('Cmd+c Escape');
  editor.press('Cmd+Home Cmd+ArrowRight Cmd+ArrowRight Cmd+ArrowRight Cmd+v');
  assert.deepEqual(printed(editor.xml, 4), ['1:CDEF 5:EGCE', '5:CEGC']);
  editor.unmount();
  const three = run(xml, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 }).xml;
  assert.deepEqual(printed(three, 1), ['1:CDE 5:EG', '5:CEGC']);
  assert.deepEqual(printed(three, 2), ['1:Frr 5:CE'.replace('rr', printed(three, 2)[0]!.match(/^1:F(r+)/)![1]!), '5:C']);
});

test('WF171: a note that goes to the other staff and back leaves nothing behind', () => {
  const { xml } = crossed();
  const whole = buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[1]!.measures[1]!.voices[0]!.events[0]!;
  const up = run(xml, { type: 'moveToStaff', eventIds: [whole.id], direction: -1 }).xml;
  const moved = buildDocumentState(up).coreDocument!.score.parts[0]!.staves[0]!.measures[1]!.voices.flatMap((voice) => voice.events).find((event) => event.kind === 'note')!;
  assert.deepEqual(printed(run(up, { type: 'moveToStaff', eventIds: [moved.id], direction: 1 }).xml, 2), printed(xml, 2));
});

test('WF172: an instrument is found by its other names', () => {
  const find = (query: string) => INSTRUMENT_DEFINITIONS.filter((entry) => instrumentSearchText(entry, entry.name).includes(query)).sort(byNameMatch(query))[0]?.id;
  assert.deepEqual(['contrabass', 'kontrabass', 'french horn', 'cor anglais', 'contrabassoon'].map(find), ['double-bass', 'double-bass', 'horn-f', 'english-horn', 'contrabassoon']);
});

test('WF164: a tuplet that would cross a barline is named by its bar', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 4 }));
  editor.press('N 5 c d e f Cmd+3 c d e Escape Escape');
  const place = { staffIndex: 1, voiceId: 1, measureNumber: 1, timestampNum: 0, timestampDen: 4 };
  assert.match(run(run(editor.xml, { type: 'changeNoteDuration', ...place, durationType: 'eighth' }).xml, { type: 'rippleDelete', ...place }).diagnostics.map(({ message }) => message).join(), /The tuplet in bar 2 would cross/);
  editor.unmount();
});

/** A right hand G, F E D C on the lower staff, D and a half G; the left hand rests. */
const visiting = () => {
  const editor = mountEditor(blank(['piano'], { measureCount: 6 }));
  editor.press('N 5 g 4 f e d c 5 d Escape');
  const state = buildDocumentState(editor.xml).coreDocument!;
  const ids = state.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events.slice(1, 5).map(({ id }) => id);
  const { xml } = run(editor.xml, { type: 'moveToStaff', eventIds: ids, direction: 1 });
  editor.unmount();
  return xml;
};

test('WF175: a line that goes to the other staff is one voice for the arrow keys, a copy, a change of pitch and a mark', () => {
  const xml = visiting();
  assert.deepEqual(printed(xml, 1), ['1:GD', '1:FEDC 5:r']);
  const after = (...presses: string[]) => {
    const editor = mountEditor(xml);
    editor.press('Cmd+Home');
    presses.forEach((keys) => editor.press(keys));
    const result = { xml: editor.xml, names: names(editor), step: editor.current.selectedNote?.step, rest: editor.current.selectedNote?.isRest };
    editor.unmount();
    return result;
  };
  assert.deepEqual([1, 2, 3, 4, 5].map((count) => after(Array(count).fill('ArrowRight').join(' '))).map(({ step, rest }) => (rest ? 'r' : step)).join(''), 'FEDCD');
  assert.equal(after('Cmd+Shift+ArrowRight').names, 'C4 D4 D4 E4 F4 G4');
  assert.deepEqual(printed(after('Cmd+Shift+ArrowRight Cmd+c Escape', 'Cmd+Home Cmd+ArrowRight Cmd+ArrowRight Cmd+v').xml, 3), ['1:GD', '1:FEDC 5:r']);
  assert.deepEqual(printed(after('Cmd+a ArrowUp ArrowUp').xml, 1), ['1:AE', '1:GFED 5:r']);
  assert.equal((after('Cmd+Shift+ArrowRight Shift+s').xml.match(/<staccato/g) ?? []).length, 6);
});

test('WF176: what is deleted on the other staff leaves its rest where the line comes from', () => {
  const editor = mountEditor(visiting());
  editor.press('Cmd+Home ArrowRight Delete');
  assert.deepEqual(printed(editor.xml, 1), ['1:GrD', '1:EDC 5:r']);
  editor.press('Escape Cmd+Home Cmd+Shift+ArrowRight Delete');
  assert.deepEqual(printed(editor.xml, 1), ['1:r', '5:r']);
  editor.unmount();
});

test('WF177: the syllables follow a line to the other staff', () => {
  const document = buildDocumentState(visiting()).coreDocument!;
  const first = document.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
  const place = { corePartId: document.score.parts[0]!.id, staffIndex: 1, voiceId: 1, measureNumber: 1, timestampNum: first.timestampNum, timestampDen: first.timestampDen };
  const staves: number[] = [];
  for (let at = lyricNeighbour(document, place, 1); at; at = lyricNeighbour(document, at, 1)) staves.push(at.staffIndex);
  assert.deepEqual(staves, [2, 2, 2, 2, 1]);
});

const midiOf = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(xml).data);
const spelled = (xml: string, part: number) => buildDocumentState(xml).coreDocument!.score.parts[part]!.staves[0]!.measures.flatMap((measure) => measure.voices[0]!.events)
  .flatMap((event) => (event.kind === 'note' ? [`${event.pitch.step}${'#'.repeat(Math.max(0, event.pitch.alter))}${'b'.repeat(Math.max(0, -event.pitch.alter))}`] : [])).join(' ');

test('WF178: music in B major is written with flats for an instrument that reads four flats', () => {
  const editor = mountEditor(blank(['flute', 'sax-alto-eb'], { measureCount: 2, keySignatureId: 'b-major' }));
  editor.press('N 5 b c d e f g a b Escape');
  const xml = editor.xml;
  assert.equal(spelled(xml, 0), 'B C# D# E F# G# A# B');
  editor.press('Cmd+Home Cmd+Shift+ArrowRight Cmd+Shift+ArrowRight Cmd+c Escape Cmd+Home Alt+ArrowDown Cmd+v');
  assert.equal(spelled(editor.xml, 1), 'Ab Bb C Db Eb F G Ab');
  const concert = run(editor.xml, { type: 'setConcertPitch', enabled: true }).xml;
  assert.equal(spelled(concert, 1), 'B C# D# E F# G# A# B');
  assert.equal(buildDocumentState(concert).coreDocument!.score.parts[1]!.staves[0]!.measures[0]!.attributes[0]!.keyFifths, 5);
  assert.equal(spelled(run(concert, { type: 'setConcertPitch', enabled: false }).xml, 1), 'Ab Bb C Db Eb F G Ab');
  editor.unmount();
});

test('WF179: what is no chord is refused, and the file never names a root that is no note', () => {
  const editor = mountEditor(blank(['voice'], { measureCount: 2 }));
  editor.press('N 5 c d e f Escape Cmd+Home');
  for (const text of ['(D7)', '/G', 'xyz', 'Am7 D7']) {
    let taken: boolean | undefined;
    act(() => { taken = editor.current.setHarmonyAtSelection(text); });
    editor.rerender();
    assert.equal(taken, false, text);
  }
  assert.doesNotMatch(editor.xml, /<harmony/);
  assert.deepEqual(['Am7', 'C maj7', 'N.C.', 'H7', 'Es7', 'C6/9', 'D/F#', 'G7 sus4'].map(chordSymbolProblem), Array(8).fill(null));
  editor.unmount();
});

test('WF180: slashes make no sound', () => {
  const editor = mountEditor(blank(['voice'], { measureCount: 2 }));
  editor.press('N 5 c d e f Escape Cmd+Home Cmd+ArrowRight Cmd+/');
  assert.match(editor.xml, /<notehead[^>]*>slash/);
  const midi = midiOf(editor.xml);
  assert.deepEqual(midi.tracks.flatMap((track) => track.notes.map((note) => note.name)), ['C5', 'D5', 'E5', 'F5']);
  editor.unmount();
});

test('WF181: Duplicate writes over what follows, as Repeat does', () => {
  const editor = mountEditor(blank(['piano'], { measureCount: 4 }));
  editor.press('N 5 c d e f g a b c Escape Cmd+Home ArrowRight Cmd+d');
  assert.equal(spelled(editor.xml, 0), 'C D D F G A B C');
  assert.equal(buildDocumentState(editor.xml).coreDocument!.score.parts[0]!.staves[0]!.measures.length, 4);
  editor.unmount();
});

test('WF183: "cresc." with dashes grows like a hairpin', () => {
  const editor = mountEditor(blank(['flute'], { measureCount: 3 }));
  editor.press('N 5 c d e f g a b c Escape');
  const { xml } = run(editor.xml,
    { type: 'addDynamic', dynamic: 'p', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 },
    { type: 'addTextLine', text: 'cresc.', staffIndex: 1, startMeasureNumber: 1, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: 2, stopTimestampNum: 4, stopTimestampDen: 4 });
  const midi = midiOf(xml);
  const loudness = midi.tracks.flatMap((track) => track.notes.map((note) => note.velocity));
  assert.equal(loudness.length, 8);
  assert.ok(loudness.every((value, index) => index === 0 || value >= loudness[index - 1]!) && loudness[7]! > loudness[0]!, loudness.join(' '));
  editor.unmount();
});

test('WF184: a file that is opened again belongs to its entry, also when this app writes it in another order', async () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { window: globalThis, localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) } });
  const file = blank(['flute'], { measureCount: 2 });
  const held = `${file}<!-- as written -->`;
  const { id } = await saveLibraryScore({ name: 'lead.mxl', xml: held });
  assert.equal(resolveLibraryScoreId({ name: 'lead.mxl', xml: file, written: () => held }), id);
  assert.notEqual(resolveLibraryScoreId({ name: 'lead.mxl', xml: file, written: () => file }), id);
  assert.notEqual(resolveLibraryScoreId({ name: 'other.mxl', xml: file, written: () => held }), id);
});
