import test from 'node:test';
import assert from 'node:assert/strict';

import { keepOnlyMuseScoreBreaks, readMuseScoreBreaks } from '../lib/musescore-breaks';

const bar = (inside = '', id = '') => `<Measure>${id ? `<eid>${id}</eid>` : ''}${inside}<voice><Rest/></voice></Measure>`;
const layoutBreak = (kind: string) => `<LayoutBreak><eid>x</eid><subtype>${kind}</subtype></LayoutBreak>`;
const mscx = (staff: string, more = '') => `<museScore version="4.60"><Score><Part><Staff id="1"><StaffType group="pitched"/></Staff></Part><Staff id="1">${staff}</Staff><Staff id="2">${bar()}</Staff>${more}</Score></museScore>`;
const lists = (text: string) => {
  const found = readMuseScoreBreaks(text);
  return found && { bars: found.measureCount, systems: [...found.systems], pages: [...found.pages] };
};

test('FB3: line, section and page breaks of a MuseScore file are read, automatic ones do not exist there', () => {
  assert.deepEqual(lists(mscx(`<VBox><height>10</height></VBox>${bar()}${bar(layoutBreak('line'))}${bar(layoutBreak('noBreak'))}${bar(layoutBreak('page'))}${bar(layoutBreak('section'))}${bar(layoutBreak('line'))}`)),
    { bars: 6, systems: [2, 5], pages: [4] });
  assert.deepEqual(lists(mscx(bar() + bar())), { bars: 2, systems: [], pages: [] });
});

test('FB3: a frame between bars and locked systems count as breaks; an unknown lock gives no answer', () => {
  assert.deepEqual(lists(mscx(`${bar()}<TBox><Text/></TBox>${bar()}`))?.systems, [1]);
  const bars = ['a', 'b', 'c', 'd'].map((id) => bar('', id)).join('');
  const lock = (start: string, end: string) => `<SystemLocks><systemLock><startMeasure>${start}</startMeasure><endMeasure>${end}</endMeasure></systemLock></SystemLocks>`;
  assert.deepEqual(lists(mscx(bars, lock('b', 'c')))?.systems, [1, 3]);
  assert.equal(lists(mscx(bars, lock('b', 'z'))), null);
});

test('FB3: only the breaks of the file stay in the export, a line break stays a line break', () => {
  const measures = [
    '<print><measure-layout/></print>', '<print new-system="yes"/>', '<print new-page="yes" page-number="2"><system-layout/></print>', '',
  ].map((print, index) => `<measure number="${index + 1}">\n  ${print}<note/></measure>`).join('');
  const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${measures}</part><part id="P2">${measures}</part></score-partwise>`;
  const kept = keepOnlyMuseScoreBreaks(xml, readMuseScoreBreaks(mscx(bar() + bar(layoutBreak('line')) + bar(layoutBreak('page')) + bar())));
  const found = [...kept.matchAll(/<measure number="(\d)">\s*(<print[^>]*>)?/g)].map((match) => `${match[1]}${match[2] ?? ''}`);
  const part = ['1<print>', '2<print/>', '3<print new-system="yes">', '4<print new-page="yes"/>'];
  assert.deepEqual(found, [...part, ...part]);
  assert.equal(keepOnlyMuseScoreBreaks(xml, readMuseScoreBreaks(mscx(bar()))), xml, 'other bars: nothing is moved');
  assert.equal(keepOnlyMuseScoreBreaks(xml, null), xml);
});
