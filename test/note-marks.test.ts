import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import type { NoteMark } from '../lib/note-marks.ts';
import { buildClipboardPayloadFromSelection } from '../src/score-core/query/clipboard.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const note = (step: string, chord = false, notations = '') => `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type>${notations}</note>`;
const score = (first = note('C')) => scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': first + note('E', true) + note('G', true) + note('D') + note('E') + note('F') } }] });
const toggle = (mark: NoteMark, timestampNum = 0): ScoreCommand => ({ type: 'toggleNoteMark', mark, measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 4 });
const run = (xml: string, ...marks: ScoreCommand[]) => {
  const result = applyDocumentCommands(buildDocumentState(xml), marks);
  assert.deepEqual(result.diagnostics.filter((entry) => entry.level === 'error'), []);
  return result.xml.replace(/>\s+</g, '><');
};
const notes = (xml: string) => xml.match(/<note[ >][\s\S]*?<\/note>/g)!;

test('an ornament is set, exchanged for another and taken away by the same command', () => {
  const trill = run(score(), toggle('trill-mark'));
  assert.match(notes(trill)[0]!, /<ornaments><trill-mark\/><\/ornaments>/);
  assert.doesNotMatch(notes(trill).slice(1).join(''), /ornaments/);
  const turn = run(trill, toggle('turn'));
  assert.match(notes(turn)[0]!, /<ornaments><turn\/><\/ornaments>/);
  assert.doesNotMatch(run(turn, toggle('turn')), /<ornaments/);
});

test('other ornaments of a file stay when one is set, and its other notations too', () => {
  const xml = score(note('C', false, '<notations><articulations><staccato/></articulations><ornaments><schleifer/><mordent default-x="1"/></ornaments></notations>'));
  const trill = run(xml, toggle('trill-mark', 0));
  assert.match(notes(trill)[0]!, /<ornaments><trill-mark\/><schleifer\/><\/ornaments>/);
  assert.match(notes(trill)[0]!, /<staccato\/>/);
});

test('a tremolo takes its number of strokes, an arpeggio every note of the chord', () => {
  const tremolo = run(score(), toggle('tremolo-2', 1));
  assert.match(notes(tremolo)[3]!, /<ornaments><tremolo type="single">2<\/tremolo><\/ornaments>/);
  assert.match(notes(run(tremolo, toggle('tremolo-3', 1)))[3]!, /<tremolo type="single">3<\/tremolo>/);
  assert.doesNotMatch(run(tremolo, toggle('tremolo-2', 1)), /<tremolo/);

  const up = run(score(), toggle('arpeggio-up'));
  assert.equal(notes(up).slice(0, 3).filter((entry) => /<arpeggiate direction="up"\/>/.test(entry)).length, 3);
  assert.equal((up.match(/<arpeggiate/g) ?? []).length, 3);
  assert.equal((run(up, toggle('arpeggio')).match(/<arpeggiate\/>/g) ?? []).length, 3);
  assert.doesNotMatch(run(up, toggle('arpeggio-up')), /<arpeggiate/);
});

test('a tremolo of another program beside an ornament is written once', () => {
  const xml = score(note('C', false, '<notations><ornaments><trill-mark/><tremolo type="single">3</tremolo></ornaments></notations>'));
  const edited = run(xml, toggle('mordent', 1));
  assert.equal((edited.match(/<tremolo/g) ?? []).length, 1);
  assert.match(notes(edited)[0]!, /<ornaments><tremolo type="single">3<\/tremolo><\/ornaments>/);
  assert.match(notes(edited)[0]!, /<trill-mark\/>/);
});

test('several marks on one note come back from the file', () => {
  const xml = run(score(), toggle('mordent'), toggle('tremolo-1'), toggle('arpeggio-down'));
  const again = run(xml, toggle('mordent', 1));
  assert.match(notes(again)[0]!, /<mordent\/>/);
  assert.match(notes(again)[0]!, /<tremolo type="single">1</);
  assert.match(notes(again)[0]!, /<arpeggiate direction="down"\/>/);
});

test('an unknown mark is refused', () => {
  assert.throws(() => applyDocumentCommands(buildDocumentState(score()), [{ ...toggle('turn'), mark: 'shake' } as never]), /Invalid command/);
});

test('a breath mark or caesura belongs to the chord and there is one of them; a fall can stand beside it', () => {
  const breath = run(score(), toggle('breath-mark'));
  assert.equal((breath.match(/<breath-mark\/>/g) ?? []).length, 1);
  const caesura = run(breath, toggle('caesura'), toggle('falloff'));
  assert.doesNotMatch(caesura, /<breath-mark/);
  assert.match(notes(caesura)[0]!, /<articulations><caesura\/><falloff\/><\/articulations>/);
  assert.doesNotMatch(run(caesura, toggle('doit'), toggle('doit')), /<falloff|<doit/);
});

test('bowing is a technical mark: the bows exclude each other, other technique stays', () => {
  const fingered = score(note('C', false, '<notations><technical><fingering>2</fingering></technical></notations>'));
  const down = run(fingered, toggle('down-bow'));
  assert.match(notes(down)[0]!, /<technical><down-bow\/><fingering>2<\/fingering><\/technical>/);
  const up = run(down, toggle('up-bow'));
  assert.match(notes(up)[0]!, /<technical><up-bow\/><fingering>2<\/fingering><\/technical>/);
  assert.match(run(up, toggle('up-bow')), /<technical><fingering>2<\/fingering><\/technical>/);
});

test('a glissando leads to the next note and is taken away by the same command', () => {
  const line = run(score(), toggle('glissando', 1));
  assert.match(notes(line)[3]!, /<glissando[^>]*type="start"[^>]*line-type="solid"|<glissando[^>]*line-type="solid"[^>]*type="start"/);
  assert.match(notes(line)[4]!, /<glissando[^>]*type="stop"/);
  const chain = run(line, toggle('glissando-wavy', 2));
  const again = run(chain, toggle('trill-mark'));
  assert.equal((again.match(/<glissando[^>]*type="start"/g) ?? []).length, 2, 'a note may end one line and begin the next');
  assert.equal((again.match(/<glissando[^>]*type="stop"/g) ?? []).length, 2);
  const wavy = run(line, toggle('glissando-wavy', 1));
  assert.equal((wavy.match(/type="start"/g) ?? []).length, 1);
  assert.doesNotMatch(run(wavy, toggle('glissando-wavy', 1)), /<glissando/);
});

test('a trill line goes from the first to the last selected note, and both ends leave together', () => {
  const line = { ...toggle('trill-line'), until: { measureNumber: 1, timestampNum: 2, timestampDen: 4 } } as ScoreCommand;
  const drawn = run(score(), line);
  assert.match(notes(drawn)[0]!, /<ornaments><trill-mark\/><wavy-line type="start" number="1"\/><\/ornaments>/);
  assert.match(notes(drawn)[4]!, /<ornaments><wavy-line type="stop" number="1"\/><\/ornaments>/);
  for (const away of [line, toggle('trill-line'), toggle('trill-mark')]) assert.doesNotMatch(run(drawn, away), /<ornaments|wavy-line/);
  // Over one note alone the line begins and ends there; another trill later keeps its own line.
  const alone = run(score(), toggle('trill-line'));
  assert.match(notes(alone)[0]!, /type="start"[^>]*><wavy-line type="stop"/);
  const two = run(drawn, toggle('trill-line', 3), toggle('trill-line'));
  assert.equal((two.match(/<wavy-line/g) ?? []).length, 2);
});

test('a trill line ends one note earlier when its last note is deleted, and goes with its first', () => {
  const line = { ...toggle('trill-line'), until: { measureNumber: 1, timestampNum: 2, timestampDen: 4 } } as ScoreCommand;
  const drop = (timestampNum: number): ScoreCommand => ({ type: 'deleteNote', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 4 });
  const shorter = run(run(score(), line), drop(2));
  assert.match(notes(shorter)[3]!, /<step>D<[\s\S]*<wavy-line type="stop"/);
  assert.equal((shorter.match(/<wavy-line/g) ?? []).length, 2);
  assert.doesNotMatch(run(run(score().replace(/<note><chord\/>[\s\S]*?<\/note>/g, ''), line), drop(0)), /<wavy-line/);
});

test('two trill lines never run at once, and another ornament ends the line of the one it replaces', () => {
  const line = (from: number, to: number) => ({ ...toggle('trill-line', from), until: { measureNumber: 1, timestampNum: to, timestampDen: 4 } }) as ScoreCommand;
  const kinds = (xml: string) => notes(xml).flatMap((entry, index) => [...entry.matchAll(/<(trill-mark|mordent|wavy-line type="(?:start|stop)")/g)].map((match) => `${index} ${match[1]!.replace('wavy-line type=', '')}`));
  assert.deepEqual(kinds(run(score(), line(0, 3), line(1, 2))), ['0 trill-mark', '3 trill-mark', '3 "start"', '4 "stop"']);
  assert.deepEqual(kinds(run(score(), line(1, 2), line(0, 3))), ['0 trill-mark', '0 "start"', '5 "stop"']);
  assert.deepEqual(kinds(run(score(), line(0, 1), line(2, 3))), ['0 trill-mark', '0 "start"', '3 "stop"', '4 trill-mark', '4 "start"', '5 "stop"']);
  assert.deepEqual(kinds(run(score(), line(0, 3), toggle('mordent'))), ['0 mordent']);
});

test('a trill line keeps its end when bars are cleared or deleted, and half a line is never pasted', () => {
  const bars = (count: number) => scoreXml({ beats: 4, beatType: 4, measures: count, parts: [{ ...TREBLE, content: Object.fromEntries(Array.from({ length: count }, (_, bar) => [`${bar + 1}:1`, note('C') + note('D') + note('E') + note('F')])) }] });
  const at = (measureNumber: number, timestampNum: number) => ({ measureNumber, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 4 });
  const lined = run(bars(4), { type: 'toggleNoteMark', mark: 'trill-line', ...at(1, 2), until: { measureNumber: 3, timestampNum: 1, timestampDen: 4 } });
  const place = (xml: string) => notes(xml).flatMap((entry, index) => [...entry.matchAll(/wavy-line type="(start|stop)"/g)].map((match) => `${index}${match[1]}`)).join();
  assert.equal(place(lined), '2start,9stop');
  assert.equal(place(run(lined, { type: 'clearMeasureVoice', measureNumber: 3, staffIndex: 1, voiceId: 1 })), '2start,7stop');
  assert.equal(place(run(lined, { type: 'deleteMeasure', measureNumber: 3 })), '2start,7stop');
  assert.equal(place(run(lined, { type: 'deleteMeasure', measureNumber: 1 })), '');
  const second = run(lined.replace(/(<wavy-line[^>]*?)number="1"/g, '$1number="2"'), { type: 'clearMeasureVoice', measureNumber: 3, staffIndex: 1, voiceId: 1 });
  assert.match(second, /<wavy-line type="stop" number="2"/);
  const open = lined.replace(/<wavy-line type="stop"[^>]*\/>/, '');
  assert.equal(place(run(open, { type: 'toggleNoteMark', mark: 'trill-line', ...at(4, 0), until: { measureNumber: 4, timestampNum: 2, timestampDen: 4 } })), '2start,12start,14stop', 'an open line of the file stays');
  const state = buildDocumentState(lined);
  const first = state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[2]!;
  const clipboardData = buildClipboardPayloadFromSelection(state.coreDocument!, [{ ...at(1, 2), coreEntityId: first.id }])!;
  const pasted = run(lined, { type: 'pasteContent', targetPartId: state.coreDocument!.score.parts[0]!.id, targetStaffIndex: 1, targetOffset: { measureNumber: 4, timestampNum: 0, timestampDen: 1 }, clipboardData, mode: 'overwrite' });
  assert.equal(place(pasted), '2start,9stop');
});

test('a mark at an onset with a grace note is for the main note, unless the grace note is named', () => {
  const grace = '<note><grace/><pitch><step>B</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type></note>';
  const xml = score(grace + note('C'));
  for (const mark of ['mordent', 'glissando'] as const) {
    const marked = notes(run(xml, toggle(mark)));
    assert.doesNotMatch(marked[0]!, /notations/, mark);
    assert.match(marked[1]!, /<notations>/, mark);
  }
  const id = buildDocumentState(xml).coreDocument!.graceNotes[0]!.eventId;
  assert.match(notes(run(xml, { ...toggle('mordent'), coreEntityId: id } as ScoreCommand))[0]!, /<mordent\/>/);
});
