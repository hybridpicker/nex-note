import assert from 'node:assert/strict';
import test from 'node:test';

import type { ScoreDocumentModel, TimedEvent } from '../src/score-core/model/types';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { buildClipboardPayloadFromSelection } from '../src/score-core/query/clipboard';
import { mountApp } from './support/app-harness';
import { BASS, CLARINET_BB, scoreXml, TREBLE } from './support/entry-fixtures';
import { selectableNotes } from './support/entry-harness';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const q = (step: string, octave: number, { notations = '', after = '', staff = 0, technical = '' } = {}) => (
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type>${staff ? `<staff>${staff}</staff>` : ''}${notations || technical ? `<notations>${notations}${technical ? `<technical>${technical}</technical>` : ''}</notations>` : ''}${after}</note>`
);
const chord = (root: string) => `<harmony><root><root-step>${root}</root-step></root><kind text="m7">minor-seventh</kind></harmony>`;
const words = (text: string) => `<direction placement="above"><direction-type><words>${text}</words></direction-type></direction>`;
const dynamic = (mark: string) => `<direction placement="below"><direction-type><dynamics><${mark}/></dynamics></direction-type></direction>`;
const lyric = (text: string, extend = '') => `<lyric number="1"><syllabic>single</syllabic><text>${text}</text>${extend}</lyric>`;

const bars = (document: ScoreDocumentModel, part: number, staff = 0) => document.score.parts[part]!.staves[staff]!.measures;
const music = (events: TimedEvent[]) => events.map((event) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter ? '#' : ''}${event.pitch.octave}` : '-')).join(' ');
const bar = (document: ScoreDocumentModel, part: number, index: number, staff = 0) => music(bars(document, part, staff)[index]!.voices[0]?.events ?? []);
const signs = (document: ScoreDocumentModel, part: number, index: number) => bars(document, part)[index]!.directions
  .map((direction) => `${direction.kind} ${direction.value} @${(direction.timestampNum ?? 0) / (direction.timestampDen ?? 1)}`).sort();

/** Copies whole bars of some instruments and pastes them at a bar, as the app does. */
function copyBar(app: ReturnType<typeof mountApp>, parts: string[], from: number) {
  const notes = selectableNotes(app.xml).filter((note) => note.measureNumber === from && parts.includes(note.corePartId ?? ''));
  app.click(notes[0]!);
  notes.slice(1).forEach((note) => app.click(note, { additive: true }));
}

const DUO = () => scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [
  { ...TREBLE, content: { '1:1': q('C', 5) + q('D', 5) + q('E', 5) + q('F', 5) } },
  { ...CLARINET_BB, content: { '1:1': q('A', 4) + q('B', 4) + q('A', 4) + q('G', 4) } },
] });

test('a bar of two instruments is pasted into both, and one undo takes it back', () => {
  const app = mountApp(DUO());
  const before = app.xml;
  const ids = app.doc.coreDocument!.score.parts.map((part) => part.id);
  copyBar(app, ids, 1);
  app.press('Cmd+c');
  app.click(selectableNotes(app.xml).find((note) => note.measureNumber === 2 && note.corePartId === ids[0])!);
  app.press('Cmd+v');
  assert.equal(bar(app.doc.coreDocument!, 0, 1), 'C5 D5 E5 F5');
  assert.equal(bar(app.doc.coreDocument!, 1, 1), 'A4 B4 A4 G4');
  assert.equal(app.editor.selectedNotes.length, 8, 'the pasted notes are selected');
  app.press('r');
  assert.equal(bar(app.doc.coreDocument!, 0, 2), 'C5 D5 E5 F5', 'R repeats both instruments after themselves');
  assert.equal(bar(app.doc.coreDocument!, 1, 2), 'A4 B4 A4 G4');
  app.undo();
  app.undo();
  assert.equal(app.xml, before);
  app.unmount();
});

test('what has no instrument below the target is left out', () => {
  const app = mountApp(DUO());
  const ids = app.doc.coreDocument!.score.parts.map((part) => part.id);
  copyBar(app, ids, 1);
  app.press('Cmd+c');
  app.click(selectableNotes(app.xml).find((note) => note.measureNumber === 2 && note.corePartId === ids[1])!);
  app.press('Cmd+v');
  assert.equal(bar(app.doc.coreDocument!, 0, 1), '-');
  assert.equal(bar(app.doc.coreDocument!, 1, 1), 'D5 E5 F#5 G5', 'written for the clarinet');
  app.unmount();
});

const MARKED = () => buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [
  { ...TREBLE, content: {
    '1:1': chord('D') + dynamic('mf') + words('dolce') + q('D', 5, { after: lyric('la', '<extend/>'), notations: '<glissando type="start" number="1" line-type="wavy"/>' })
      + q('E', 5, { notations: '<glissando type="stop" number="1" line-type="wavy"/><ornaments><tremolo type="single">2</tremolo></ornaments>' })
      + chord('G') + words('D.C. al Fine') + q('F', 5, { notations: '<arpeggiate/>' }) + q('G', 5, { notations: '<fermata/>' }),
    '2:1': chord('A') + dynamic('pp') + q('C', 5) + q('C', 5) + q('C', 5) + chord('B') + q('C', 5),
  } },
  CLARINET_BB,
] }));

function paste(state: ReturnType<typeof MARKED>, notes: number, part: number, measureNumber: number) {
  const document = state.coreDocument!;
  const source = document.score.parts[0]!;
  const clipboardData = buildClipboardPayloadFromSelection(document, source.staves[0]!.measures[0]!.voices[0]!.events.slice(0, notes)
    .map((event) => ({ ...event, corePartId: source.id, coreEntityId: event.id })))!;
  const pasted = applyDocumentCommands(state, [{ type: 'pasteContent', targetPartId: document.score.parts[part]!.id, targetStaffIndex: 1, targetOffset: { measureNumber, timestampNum: 0, timestampDen: 1 }, clipboardData, mode: 'overwrite' }]);
  assert.deepEqual(pasted.diagnostics.filter((entry) => entry.code.endsWith('_rejected')), []);
  return pasted;
}

test('a copied bar brings its chord symbols, texts, dynamics and the marks of its notes', () => {
  const pasted = paste(MARKED(), 4, 0, 2);
  const document = buildDocumentState(pasted.xml).coreDocument!;
  assert.deepEqual(signs(document, 0, 1), ['dynamics mf @0', 'harmony Dm7 @0', 'harmony Gm7 @0.5', 'words dolce @0'], 'they replace what stood there; the jump is of the whole score');
  const ids = bars(document, 0)[1]!.voices[0]!.events.map((event) => event.id);
  const at = (list: Array<{ eventId: string }>) => list.map((mark) => ids.indexOf(mark.eventId)).filter((index) => index >= 0);
  assert.deepEqual(at(document.lyricLines), [0]);
  assert.equal(document.lyricLines.filter((line) => line.extend).length, 2);
  assert.deepEqual(at(document.tremolos), [1]);
  assert.deepEqual(at(document.arpeggios), [2]);
  assert.ok(document.fermataEventIds.has(ids[3]!));
  assert.ok(document.glissandos.some((line) => line.startEventId === ids[0] && line.stopEventId === ids[1] && line.lineType === 'wavy'));
});

test('chord symbols are written for the instrument they go to', () => {
  assert.deepEqual(signs(paste(MARKED(), 4, 1, 1).coreDocument!, 1, 0).filter((sign) => sign.startsWith('harmony')), ['harmony Am7 @0.5', 'harmony Em7 @0']);
});

test('one copied note brings no chord symbol and no lyric', () => {
  const document = paste(MARKED(), 1, 0, 3).coreDocument!;
  assert.deepEqual(signs(document, 0, 2), ['dynamics mf @0']);
  assert.equal(document.lyricLines.length, 1);
});

const clef = (number: number, sign: string, line: number) => `<clef number="${number}"><sign>${sign}</sign><line>${line}</line></clef>`;
const string = (number: number, fret: number) => `<string>${number}</string><fret>${fret}</fret>`;
const rest = (staff: number) => `<note><rest measure="yes"/><duration>16</duration><voice>1</voice><staff>${staff}</staff></note>`;
const back = '<backup><duration>16</duration></backup>';
/** Bar 1 with E on the fourth string and not on the open first one, bar 2 empty; and a flute. */
const GUITAR = () => buildDocumentState(`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part><score-part id="P2"><part-name>Flute</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>${clef(1, 'G', 2)}${clef(2, 'TAB', 5)}</attributes>
${q('E', 5, { staff: 1 })}${q('F', 5, { staff: 1 })}${q('G', 5, { staff: 1 })}${q('A', 5, { staff: 1 })}${back}
${q('E', 4, { staff: 2, technical: string(4, 14) })}${q('F', 4, { staff: 2, technical: string(4, 15) })}${q('G', 4, { staff: 2, technical: string(3, 12) })}${q('A', 4, { staff: 2, technical: string(3, 14) })}</measure>
<measure number="2">${rest(1)}${back}${rest(2)}</measure></part>
<part id="P2"><measure number="1"><attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${q('C', 5)}${q('E', 5)}${q('G', 5)}${q('C', 6)}</measure><measure number="2"><note><rest measure="yes"/><duration>16</duration><voice>1</voice></note></measure></part></score-partwise>`);

for (const [name, sourceStaff, targetStaff] of [['the notes', 0, 1], ['the tablature', 1, 2], ['the notes, aimed at the tablature', 0, 2]] as const) {
  test(`linked guitar staves: a copy of ${name} goes into both, on its strings`, () => {
    const state = GUITAR();
    const part = state.coreDocument!.score.parts[0]!;
    const clipboardData = buildClipboardPayloadFromSelection(state.coreDocument, part.staves[sourceStaff]!.measures[0]!.voices[0]!.events.map((event) => ({ ...event, corePartId: part.id, coreEntityId: event.id })))!;
    const pasted = applyDocumentCommands(state, [{ type: 'pasteContent', targetPartId: part.id, targetStaffIndex: targetStaff, targetOffset: { measureNumber: 2, timestampNum: 0, timestampDen: 1 }, clipboardData, mode: 'overwrite' }]);
    const document = buildDocumentState(pasted.xml).coreDocument!;
    assert.equal(bar(document, 0, 1), 'E5 F5 G5 A5');
    assert.equal(bar(document, 0, 1, 1), 'E4 F4 G4 A4');
    const frets = bars(document, 0, 1)[1]!.voices[0]!.events.map((event) => event.kind === 'note' && `${event.guitar?.string}/${event.guitar?.fret}`);
    assert.deepEqual(frets, ['4/14', '4/15', '3/12', '3/14']);
    assert.ok(bars(document, 0)[1]!.voices[0]!.events.every((event) => event.kind === 'note' && !event.guitar));
  });
}

test('music of another instrument gets strings and frets, and guitar music leaves without them', () => {
  const state = GUITAR();
  const [guitar, flute] = state.coreDocument!.score.parts;
  const copy = (part: NonNullable<typeof guitar>, staff: number) => buildClipboardPayloadFromSelection(state.coreDocument, part.staves[staff]!.measures[0]!.voices[0]!.events.map((event) => ({ ...event, corePartId: part.id, coreEntityId: event.id })))!;
  const targetOffset = { measureNumber: 2, timestampNum: 0, timestampDen: 1 };
  const pasted = applyDocumentCommands(state, [
    { type: 'pasteContent', targetPartId: guitar!.id, targetStaffIndex: 1, targetOffset, clipboardData: copy(flute!, 0), mode: 'overwrite' },
    { type: 'pasteContent', targetPartId: flute!.id, targetStaffIndex: 1, targetOffset, clipboardData: copy(guitar!, 1), mode: 'overwrite' },
  ]);
  const document = buildDocumentState(pasted.xml).coreDocument!;
  assert.equal(bar(document, 0, 1), 'C5 E5 G5 C6');
  assert.equal(bar(document, 0, 1, 1), 'C4 E4 G4 C5');
  assert.ok(bars(document, 0, 1)[1]!.voices[0]!.events.every((event) => event.kind === 'note' && event.guitar));
  assert.equal(bar(document, 1, 1), 'E5 F5 G5 A5');
  assert.ok(bars(document, 1)[1]!.voices[0]!.events.every((event) => event.kind === 'note' && !event.guitar));
});

test('music below the lowest string is refused as a whole', () => {
  const state = GUITAR();
  const low = buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...BASS, content: { '1:1': q('C', 2) + q('C', 2) + q('C', 2) + q('C', 2) } }] })).coreDocument!;
  const part = low.score.parts[0]!;
  const clipboardData = buildClipboardPayloadFromSelection(low, part.staves[0]!.measures[0]!.voices[0]!.events.map((event) => ({ ...event, corePartId: part.id, coreEntityId: event.id })))!;
  const refused = applyDocumentCommands(state, [{ type: 'setTitle', title: 'Not applied' }, { type: 'pasteContent', targetPartId: state.coreDocument!.score.parts[0]!.id, targetStaffIndex: 1, targetOffset: { measureNumber: 2, timestampNum: 0, timestampDen: 1 }, clipboardData, mode: 'overwrite' }]);
  assert.equal(refused.xml, state.xml);
  assert.ok(refused.diagnostics.some((entry) => entry.code === 'clipboard_command_rejected'));
});
