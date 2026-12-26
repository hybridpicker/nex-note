import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { validateScoreDocument } from '../src/score-core/validation/validate-score-document';
import { BASS, scoreXml, TREBLE } from './support/entry-fixtures';
import { summarizeScore } from './support/score-summary';

const note = (step: string, type: string, duration: number, voice = 1, extra = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>${type}</type>${extra}</note>`;
const q = (steps: string, voice = 1) => steps.split('').map((step) => note(step, 'quarter', 4, voice)).join('');
const score = (first: string, lower?: string) => buildDocumentState(scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': first, '2:1': q('GGGG') } }, ...(lower ? [{ ...BASS, content: { '1:1': lower } }] : [])] }));
const split = (beat: number) => ({ type: 'splitMeasure', measureNumber: 1, timestampNum: beat, timestampDen: 4 });
const run = (state: ReturnType<typeof score>, ...commands: object[]) => applyDocumentCommands(state, commands as never);
const sound = (state: ReturnType<typeof score>) => summarizeScore(state.xml);
const problems = (state: ReturnType<typeof score>) => validateScoreDocument(buildDocumentState(state.xml).coreDocument!).filter((entry) => entry.level === 'error');

test('a bar is split before a beat in every staff, and joined again', () => {
  const whole = score(q('CDEF'), note('C', 'whole', 16));
  const halves = run(whole, split(3));
  const bars = halves.coreDocument!.score.parts.map((part) => part.staves[0]!.measures.map((measure) => [measure.measureNumber, Boolean(measure.implicit), measure.voices[0]!.events.map((event) => event.durationDivisions / 4).join(' ')]));
  assert.deepEqual(bars[0], [[1, true, '1 1 1'], [2, true, '1'], [3, false, '1 1 1 1']]);
  assert.deepEqual(bars[1]!.slice(0, 2), [[1, true, '3'], [2, true, '1']]);
  assert.match(halves.xml, /<tie type="start"\/>/);
  assert.deepEqual(problems(halves), []);
  assert.deepEqual(sound(run(buildDocumentState(halves.xml), { type: 'joinMeasures', measureNumber: 1 })), sound(whole));
});

test('repeats and marks stay on their side of the new barline', () => {
  const marked = run(score(q('CDEF')), { type: 'addEndRepeat', measureNumber: 1 }, { type: 'setHarmonyAt', measureNumber: 1, staffIndex: 1, timestampNum: 12, timestampDen: 16, value: 'G7' });
  const [first, second] = run(marked, split(2)).coreDocument!.score.parts[0]!.staves[0]!.measures;
  assert.deepEqual([first!.rightBarline, second!.rightBarline], [undefined, 'repeat-end']);
  assert.deepEqual([first!.directions.length, second!.directions.map((direction) => [direction.value, direction.timestampNum])], [0, [['G7', 4]]]);
});

test('what cannot be split or joined says why and stays as it is', () => {
  const triplet = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
  const tuplets = score(`${note('C', 'half', 8)}${['start', '', 'stop'].map((type) => note('D', 'quarter', 8 / 3, 1, `${triplet}${type ? `<notations><tuplet type="${type}"/></notations>` : ''}`)).join('')}`.replace(/2\.6666666666666665/g, '3'));
  const cases: Array<[ReturnType<typeof score>, object, RegExp]> = [
    [tuplets, split(3), /tuplet/],
    [score(q('CDEF')), split(0), /inside the bar/],
    [score(q('CDEF')), { type: 'joinMeasures', measureNumber: 1 }, /longer than the time signature/],
    [score(q('CDEF')), { type: 'joinMeasures', measureNumber: 2 }, /no bar after/],
  ];
  for (const [state, command, reason] of cases) {
    const result = run(state, command);
    assert.match(result.diagnostics.find((entry) => entry.code === 'measure_command_rejected')?.message ?? '', reason);
    assert.deepEqual(sound(result), sound(state));
  }
});

test('a voice of one half alone gets a gap in the other', () => {
  const state = score(`${q('CDEF')}<backup><duration>8</duration></backup>${q('AA', 2)}`);
  const joined = run(run(state, split(2)), { type: 'joinMeasures', measureNumber: 1 });
  assert.deepEqual(problems(joined), []);
  assert.deepEqual(sound(joined).filter((line) => / v2 /.test(line) && !/rest/.test(line)), sound(state).filter((line) => / v2 /.test(line) && !/rest/.test(line)));
});

test('bars with a repeat between them stay apart, and a divided note keeps its notehead and cue size', () => {
  const state = score(note('C', 'half', 8) + note('E', 'half', 8));
  const repeat = run(state, { type: 'addStartRepeat', measureNumber: 2 });
  assert.match(repeat.xml, /<repeat direction="forward"/);
  const joined = run(run(repeat, split(2)), { type: 'joinMeasures', measureNumber: 2 });
  assert.match(joined.diagnostics.map((entry) => entry.message).join(), /A repeat or an ending stands between/);
  const small = score(note('C', 'whole', 16, 1, '<notehead>x</notehead><notations><technical><fingering>3</fingering></technical></notations>').replace('<note>', '<note><cue/>'));
  const [first, second] = [...run(small, split(1)).xml.matchAll(/<note\b[\s\S]*?<\/note>/g)].map(([entry]) => entry);
  for (const part of [first!, second!]) assert.ok(part.includes('<cue/>') && part.includes('<notehead>x</notehead>'), part);
  assert.ok(first!.includes('<fingering>') && !second!.includes('<fingering>'));
});
