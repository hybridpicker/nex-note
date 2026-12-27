import assert from 'node:assert/strict';
import test from 'node:test';

import { attributesBefore, openSpansBefore, readScoreBars, type ScoreBars } from '../src/render-bridge/osmd/score-bars';
import { planSplice, readLines, sliceFrom, sliceXml, type SplicePlan } from '../src/render-bridge/osmd/system-splice';

/** Bars of one part as text; the test edits them by number, counted from 0. */
const score = (bars: string[], parts = 1) => `<score-partwise><part-list/>${Array.from({ length: parts }, (_, part) => (
  `<part id="P${part + 1}">${bars.map((bar, index) => `<measure number="${index + 1}">${bar}</measure>`).join('')}</part>`
)).join('')}</score-partwise>`;
const note = (step: string, inner = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch>${inner}</note>`;
const BARS = Array.from({ length: 12 }, (_, index) => (index === 0
  ? `<attributes><divisions>1</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef number="1"><sign>G</sign></clef><clef number="2"><sign>F</sign></clef></attributes>${note('C')}`
  : note('C')));
const SYSTEMS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11]];
const read = (bars: string[], previous?: ScoreBars) => readScoreBars(score(bars), previous)!;
const edited = (changes: Record<number, string>, from = BARS) => from.map((bar, index) => changes[index] ?? bar);
const plan = (before: string[], after: string[], pages = false) => {
  const old = read(before);
  const found = planSplice(old, read(after, old), SYSTEMS, { pages });
  return typeof found === 'string' ? null : found;
};

test('a bar with the same text is the same object, so nothing is parsed twice', () => {
  const before = read(BARS);
  const after = read(edited({ 4: note('D') }), before);
  assert.deepEqual(after.parts[0]!.bars.map((bar, index) => bar === before.parts[0]!.bars[index]), BARS.map((_, index) => index !== 4));
  assert.equal(readScoreBars('<score-partwise/>'), null);
});

test('one bar in the middle: its system, with a bar before and behind it', () => {
  const found = plan(BARS, edited({ 4: note('D') }))!;
  assert.deepEqual(found.region, { from: 3, to: 5 });
  assert.deepEqual(found.slice, { from: 2, to: 6 });
  assert.equal(found.firstSystem, 1);
});

test('the first bar of a line may fit on the line above, so that line is drawn again too', () => {
  assert.deepEqual(plan(BARS, edited({ 6: note('D') }))!.region, { from: 3, to: 8 });
  const broken = edited({ 6: `<print new-system="yes"/>${note('C')}` });
  assert.deepEqual(plan(broken, edited({ 6: `<print new-system="yes"/>${note('D')}` }, broken))!.region, { from: 6, to: 8 });
});

test('the whole score is drawn when more than notes changed', () => {
  assert.equal(plan(BARS, BARS), null);
  assert.equal(plan(BARS, [...BARS, note('C')]), null, 'another number of bars');
  assert.equal(plan(BARS, edited({ 4: `<attributes><clef><sign>F</sign></clef></attributes>${note('C')}` })), null, 'a clef holds on');
  assert.equal(plan(BARS, edited({ 4: `<print new-system="yes"/>${note('C')}` })), null, 'a line break');
  assert.equal(plan(BARS, edited({ 1: note('D'), 10: note('D') })), null, 'bars far apart');
});

test('lines over the edge of a system need the whole score, ties do not unless their bar changed', () => {
  const slur = edited({ 5: note('C', '<slur type="start" number="1"/>'), 6: note('C', '<slur type="stop" number="1"/>') });
  assert.equal(plan(slur, edited({ 4: note('D') }, slur)), null);
  assert.ok(plan(slur, edited({ 10: note('D') }, slur)), 'a slur that ended before does not matter');
  const tie = edited({ 5: note('C', '<tie type="start"/>'), 6: note('C', '<tie type="stop"/>') });
  assert.ok(plan(tie, edited({ 4: note('D') }, tie)));
  assert.equal(plan(tie, edited({ 5: note('D', '<tie type="start"/>') }, tie)), null);
  const words = edited({ 5: note('C', '<lyric><syllabic>begin</syllabic></lyric>'), 6: note('C', '<lyric><syllabic>end</syllabic></lyric>') });
  assert.equal(plan(words, edited({ 4: note('D') }, words)), null, 'a hyphen between two lines');
});

test('a slice begins with what the bars before it say, without printing the time signature again', () => {
  const before = read(BARS);
  const after = read(edited({ 4: note('D') }), before);
  const found = planSplice(before, after, SYSTEMS, { pages: false }) as SplicePlan;
  const xml = sliceXml(after, found.slice, 3, { pages: false });
  const bars = [...xml.matchAll(/<measure number="(\d+)">(.*?)<\/measure>/g)].map(([, number, content]) => [Number(number), content]);
  assert.deepEqual(bars.map(([number]) => number), [3, 4, 5, 6, 7]);
  assert.equal(bars[0]![1], '<attributes><divisions>1</divisions><key><fifths>2</fifths></key><time print-object="no"><beats>4</beats><beat-type>4</beat-type></time><clef number="1"><sign>G</sign></clef><clef number="2"><sign>F</sign></clef></attributes>' + note('C'));
  assert.equal(bars[1]![1], `<print new-system="yes"/>${note('C')}`);
  assert.equal(attributesBefore(after.parts[0]!, 0), '');
  assert.deepEqual([...openSpansBefore(after.parts[0]!, 12)], []);
});

test('on pages a page break begins a new line of the slice, and none may stand inside it', () => {
  const page = edited({ 6: `<print new-page="yes"/>${note('C')}` });
  const after = edited({ 4: note('D') }, page);
  const old = read(page);
  const now = read(after, old);
  assert.match(sliceXml(now, (planSplice(old, now, SYSTEMS, { pages: true }) as SplicePlan).slice, 3, { pages: true }), /<measure number="7"><print new-system="yes"\/><print new-page="yes"\/>/);
  assert.equal(plan(page, edited({ 5: note('D'), 7: note('D') }, page), true), null);
});

test('lines that break elsewhere are followed until a bar begins a line as before', () => {
  const old = read(BARS);
  const now = read(edited({ 4: note('D') }), old);
  const found = planSplice(old, now, SYSTEMS, { pages: false }) as SplicePlan;
  const lines = (engraved: number[][], start: number) => readLines(old, now, SYSTEMS, found, engraved, start);
  assert.deepEqual(lines([[2], [3, 4, 5], [6]], 3), { from: 1, count: 1, joins: 2, next: 6 }, 'nothing moved');
  assert.deepEqual(lines([[2], [3, 4], [5, 6]], 3), { from: 1, count: 1, joins: null, next: 5 }, 'the last line of a slice is not full');
  assert.deepEqual(sliceFrom(now, SYSTEMS, 5, 1, { pages: false }), { from: 4, to: 8 });
  assert.deepEqual(lines([[4], [5, 6, 7], [8]], 5), { from: 1, count: 1, joins: null, next: 8 });
  assert.deepEqual(lines([[4], [5, 6], [7, 8], [9]], 5), { from: 1, count: 2, joins: 3, next: 9 }, 'they meet again');
  assert.deepEqual(lines([[7], [8, 9], [10, 11]], 8), { from: 1, count: 2, joins: 4, next: 12 }, 'or the score ends');
  assert.equal(lines([[2], [3, 4, 5, 6]], 3), null, 'not one full line');
});

test('a slice ends where a line may be cut', () => {
  const slur = edited({ 6: note('C', '<slur type="start" number="1"/>'), 7: note('C', '<slur type="stop" number="1"/>') });
  const old = read(slur);
  const now = read(edited({ 4: note('D') }, slur), old);
  const found = planSplice(old, now, SYSTEMS, { pages: false }) as SplicePlan;
  assert.deepEqual(readLines(old, now, SYSTEMS, found, [[2], [3, 4], [5, 6], [7]], 3), { from: 1, count: 1, joins: null, next: 5 }, 'not through the slur');
  const page = read(edited({ 6: `<print new-page="yes"/>${note('C')}` }));
  assert.deepEqual(sliceFrom(page, SYSTEMS, 5, 3, { pages: true }), { from: 4, to: 6 }, 'behind a page break the lines begin anew');
});

test('a line may be squeezed up to a break of the score, so the slice reaches that break', () => {
  const broken = (bar: number, changes: Record<number, string> = {}) => edited({ ...changes, [bar]: `<print new-system="yes"/>${note('C')}` });
  // Bars 3 to 8 are two lines of the page and one run up to the break: made narrower, they may fit on one line.
  assert.deepEqual(plan(broken(9), broken(9, { 4: note('D') }))!.slice, { from: 2, to: 9 });
  assert.deepEqual(plan(broken(9), broken(9, { 7: note('D') }))!.region, { from: 3, to: 8 });
  assert.deepEqual(plan(broken(6), broken(6, { 4: note('D') }))!.slice, { from: 0, to: 6 }, 'the line above may take this one in');
  assert.deepEqual(sliceFrom(read(broken(9)), SYSTEMS, 3, 1, { pages: false }), { from: 2, to: 9 });
});
