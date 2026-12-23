import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const eighth = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>eighth</type></note>`;
const sixteenth = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>16th</type></note>`;
const rest = '<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note>';
const bar = (content: string) => scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': content } }] });
const EIGHTHS = bar('CDEFGABC'.split('').map(eighth).join(''));
const setBeam = (mode: string, eighths: number) => ({ type: 'setBeam', mode, measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: eighths, timestampDen: 8 }) as ScoreCommand;
const edit = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands(buildDocumentState(xml), commands);
/** The first beam of every note: `[` begins, `-` goes on, `]` ends, `.` has none. */
const beams = (xml: string) => xml.match(/<note[ >][\s\S]*?<\/note>/g)!.map((note) => ({ begin: '[', continue: '-', end: ']' })[/<beam number="1">(\w+)/.exec(note)?.[1] as 'end'] ?? '.').join('');

test('a beam is broken before a note, joined again, and taken off a note', () => {
  assert.equal(beams(edit(EIGHTHS, { type: 'setTitle', title: 'x' } as ScoreCommand).xml), '[--][--]');
  const broken = edit(EIGHTHS, setBeam('break', 2)).xml;
  assert.equal(beams(broken), '[][][--]');
  assert.equal(beams(edit(broken, setBeam('join', 2)).xml), '[--][--]');
  assert.equal(beams(edit(EIGHTHS, setBeam('join', 4)).xml), '[------]');
  assert.equal(beams(edit(EIGHTHS, setBeam('none', 1)).xml), '..[][--]');
  assert.equal(beams(edit(broken, setBeam('auto', 6)).xml), '[--][--]');
});

test('beams set by hand stay when pitches change, and only the beat with a new rhythm is grouped anew', () => {
  const byHand = edit(EIGHTHS, setBeam('break', 2), setBeam('break', 6)).xml;
  assert.equal(beams(byHand), '[][][][]');
  const pitch = edit(byHand, { type: 'transposeChromatic', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 1, timestampDen: 8, semitones: 1 } as ScoreCommand).xml;
  assert.equal(beams(pitch), '[][][][]');
  const rhythm = edit(byHand, { type: 'changeNoteDuration', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 6, timestampDen: 8, durationType: 'quarter', isDotted: false } as ScoreCommand).xml;
  assert.equal(beams(rhythm), '[][][].');
});

test('sixteenths keep their second beam when groups are joined', () => {
  const xml = bar('CDEF'.split('').map(sixteenth).join('') + eighth('G') + eighth('A') + rest + rest);
  const joined = edit(xml, setBeam('join', 2)).xml;
  assert.equal(beams(joined), '[----]..');
  assert.equal((joined.match(/<beam number="2">/g) ?? []).length, 4);
});

test('what cannot be beamed is refused with a reason and changes nothing', () => {
  const { xml } = buildDocumentState(bar(rest + eighth('C') + eighth('D') + rest + rest));
  for (const [command, message] of [
    [setBeam('join', 2), /no eighth note or shorter one right before/], [setBeam('join', 3), /joined to the one before it already/],
    [setBeam('break', 2), /no beam between/], [setBeam('none', 0), /Only eighth notes/],
  ] as const) {
    const result = edit(xml, command);
    assert.equal(result.xml, xml);
    assert.match(result.diagnostics.map((entry) => entry.message).join(), message);
  }
});
