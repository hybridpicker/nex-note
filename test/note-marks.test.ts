import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import type { NoteMark } from '../lib/note-marks.ts';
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
