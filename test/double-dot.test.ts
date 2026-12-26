import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const quarter = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>';
const tone = '<note><chord/><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>';
const score = (bar: string) => scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': bar } }] });
const at = (timestampNum: number) => ({ measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 4 });
const run = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands(buildDocumentState(xml), commands);
const value = (timestampNum: number, durationType: string, dotCount?: 2) => ({ type: 'changeNoteDuration', ...at(timestampNum), durationType, isDotted: Boolean(dotCount), ...(dotCount ? { dotCount } : {}) }) as ScoreCommand;
/** "quarter.." for every note and rest of the first bar, rests in brackets. */
const row = (xml: string) => [...xml.match(/<measure number="1".*?<\/measure>/s)![0].matchAll(/<note\b.*?<\/note>/gs)].map(([note]) => {
  const text = `${/<type>(.*?)<\/type>/.exec(note)?.[1] ?? 'bar'}${'.'.repeat((note.match(/<dot\/>/g) ?? []).length)}`;
  return note.includes('<rest') ? `(${text})` : note.includes('<chord') ? `+${text}` : text;
});

test('a second dot takes its time from what follows, and a single value takes both dots away', () => {
  const twice = run(score(quarter.repeat(4)), value(0, 'half', 2));
  assert.deepEqual(row(twice.xml), ['half..', '(eighth)']);
  assert.deepEqual(row(run(twice.xml, { type: 'addWords', text: 'x', measureNumber: 2, staffIndex: 1 }).xml), ['half..', '(eighth)'], 'the file keeps it');
  assert.equal(row(run(twice.xml, value(0, 'half')).xml)[0], 'half');
});

test('a grid too coarse for the second dot is made finer', () => {
  assert.deepEqual(row(run(score(quarter.repeat(4)), value(0, 'eighth', 2)).xml), ['eighth..', '(32nd)', 'quarter', 'quarter', 'quarter']);
});

test('all notes of a chord get it; past the barline it is refused', () => {
  assert.deepEqual(row(run(score(quarter + tone + quarter.repeat(3)), value(0, 'quarter', 2)).xml).slice(0, 2), ['quarter..', '+quarter..']);
  const refused = run(score(quarter.repeat(4)), value(3, 'quarter', 2));
  assert.deepEqual(row(refused.xml), ['quarter', 'quarter', 'quarter', 'quarter']);
  assert.ok(refused.diagnostics.some((entry) => entry.code === 'double_dot_rejected'));
});

test('a cue chord is small as a whole, and normal again', () => {
  const cue = run(score(quarter + tone + quarter.repeat(3)), { type: 'setCueNote', ...at(0), isCue: true });
  assert.equal((cue.xml.match(/<cue\/>/g) ?? []).length, 2);
  assert.doesNotMatch(run(cue.xml, { type: 'setCueNote', ...at(0), isCue: false }).xml, /<cue/);
});
