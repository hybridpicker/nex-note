import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILT_IN_MAPS, allExpressionMaps, earliestMs, keepExpressionMaps, marksOfName, newSlot, readCubaseExpressionMap, readExpressionMaps, slotFor,
  type ExpressionMap, type PlayingMark,
} from '../lib/expression-map';

const mapOf = (...slots: PlayingMark[][]): ExpressionMap => ({ id: 'm', name: 'm', dynamics: null, slots: slots.map((marks) => newSlot(marks.join('+') || 'none', '', marks)) });

test('the slot with the most telling mark plays a note', () => {
  const map = mapOf(['long'], ['legato'], ['staccato'], ['pizzicato'], ['con-sordino'], ['con-sordino', 'staccato']);
  const chosen = (...marks: PlayingMark[]) => slotFor(map, marks)?.id;
  assert.equal(chosen(), 'long');
  assert.equal(chosen('legato', 'accent'), 'legato');
  assert.equal(chosen('staccato', 'pizzicato'), 'pizzicato', 'a plucked staccato is plucked');
  assert.equal(chosen('staccato', 'con-sordino'), 'con-sordino+staccato');
  assert.equal(chosen('tremolo'), 'long', 'a library without a tremolo plays the notes that are written out');
});

test('a library without the exact mark takes the nearest', () => {
  assert.equal(slotFor(mapOf(['long'], ['spiccato']), ['staccato'])?.id, 'spiccato');
  assert.equal(slotFor(mapOf(['long'], ['staccato']), ['staccatissimo'])?.id, 'staccato');
  assert.equal(slotFor(mapOf(['long'], ['pizzicato']), ['snap-pizzicato'])?.id, 'pizzicato');
  assert.equal(slotFor(mapOf(['long'], ['trill-whole']), ['trill', 'trill-half'])?.id, 'trill-whole');
  assert.equal(slotFor(mapOf([], ['legato']), [])?.id, 'legato', 'something plays, even without a long articulation');
  assert.equal(slotFor(mapOf([]), ['staccato']), null);
});

test('names of articulations are understood as libraries write them', () => {
  const cases: Array<[string, PlayingMark[]]> = [
    ['Long', ['long']], ['Sustain', ['long']], ['Long CS', ['long']], ['Legato', ['legato']], ['con sord.', ['con-sordino']], ['Long Con Sordino', ['con-sordino']],
    ['Con Sord Staccato', ['con-sordino', 'staccato']], ['Spiccato', ['spiccato']], ['Staccatissimo', ['staccatissimo']], ['Short 0\'5', ['staccato']],
    ['Marcato', ['marcato']], ['Sfz', ['accent']], ['Tenuto', ['tenuto']], ['Pizzicato', ['pizzicato']], ['Bartok Snap Pizz', ['snap-pizzicato']], ['Col Legno', ['col-legno']],
    ['Harmonics', ['harmonic']], ['Tremolo', ['tremolo']], ['Flutter', ['tremolo']], ['Trill', ['trill']], ['Trills (Half tone)', ['trill-half']], ['Trill HT', ['trill-half']],
    ['Trill Whole Tone', ['trill-whole']], ['Sul Pont', ['sul-ponticello']], ['Sul tasto', ['sul-tasto']], ['Measured Tremolo', []], ['Runs', []], ['FX 1', []], ['', []],
  ];
  for (const [name, marks] of cases) assert.deepEqual([...marksOfName(name)].sort(), [...marks].sort(), name);
});

const cubaseSlot = (name: string, events: number[][], more = '') => `<obj class="PSoundSlot" ID="1">
  <obj class="PSlotThruTrigger" name="remote" ID="2"><int name="status" value="144"/><int name="data1" value="0"/></obj>
  <obj class="PSlotMidiAction" name="action" ID="3"><int name="version" value="600"/>
    <member name="noteChanger"><int name="ownership" value="1"/><list name="obj" type="obj"><obj class="PSlotNoteChanger" ID="4">${more || '<int name="channel" value="-1"/><float name="velocityFact" value="1"/><float name="lengthFact" value="1"/><int name="minVelocity" value="0"/><int name="maxVelocity" value="127"/><int name="transpose" value="0"/>'}</obj></list></member>
    <member name="midiMessages"><int name="ownership" value="1"/><list name="obj" type="obj">${events.map(([status, data1, data2]) => `<obj class="POutputEvent" ID="5"><int name="status" value="${status}"/><int name="data1" value="${data1}"/><int name="data2" value="${data2}"/></obj>`).join('')}</list></member>
  </obj>
  <member name="sv"><int name="ownership" value="2"/><list name="obj" type="obj"><obj class="USlotVisuals" ID="6"><string name="text" value="pizz." wide="true"/><string name="description" value="Pizzicato" wide="true"/></obj></list></member>
  <member name="name"><string name="s" value="${name}" wide="true"/></member><int name="color" value="1"/></obj>`;
const cubaseFile = (slots: string) => `\uFEFF<?xml version="1.0" encoding="utf-8"?>\n<InstrumentMap><string name="name" value="My &amp; Strings" wide="true"/><member name="slotvisuals"><int name="ownership" value="1"/></member><member name="slots"><int name="ownership" value="1"/><list name="obj" type="obj">${slots}</list></member></InstrumentMap>`;

test('a Cubase file gives its slots, messages and changes to the note', () => {
  const empty = cubaseSlot('', []).replace(/<member name="sv">[\s\S]*?<\/list><\/member>/, '');
  const map = readCubaseExpressionMap(cubaseFile([
    empty,
    cubaseSlot('Legato', [[144, 24, 120]]),
    cubaseSlot('Patch 7', [[176, 58, 40], [192, 3, 0], [224, 1, 1]], '<int name="channel" value="2"/><float name="velocityFact" value="0.5"/><float name="lengthFact" value="1.5"/><int name="minVelocity" value="20"/><int name="maxVelocity" value="90"/><int name="transpose" value="12"/>'),
    cubaseSlot('Legato alt', [[144, 25, 120]]),
  ].join('')), 'x');
  assert.equal(map?.name, 'My & Strings');
  assert.deepEqual(map?.slots.map((slot) => [slot.name, slot.marks]), [['Legato', ['legato']], ['Patch 7', ['pizzicato']], ['Legato alt', []]], 'a name that says nothing is explained by the sign; the first of two keeps the mark');
  assert.deepEqual(map?.slots[0]?.messages, [{ type: 'note', key: 24, velocity: 120 }]);
  const { id: _id, name: _name, marks: _marks, ...second } = map!.slots[1]!;
  assert.deepEqual(second, { messages: [{ type: 'cc', controller: 58, value: 40 }, { type: 'program', program: 3 }], channel: 3, offsetMs: 0, velocityFactor: 0.5, lengthFactor: 1.5, minVelocity: 20, maxVelocity: 90, transpose: 12 });
});

test('a file that is no expression map is refused', () => {
  for (const text of ['', 'no xml', '<score-partwise/>', '<InstrumentMap', cubaseFile('')]) assert.equal(readCubaseExpressionMap(text, 'x'), null, text.slice(0, 20));
});

test('the built-in Spitfire map sends the numbers of the maker on controller 32', () => {
  const map = BUILT_IN_MAPS[0]!;
  const value = (...marks: PlayingMark[]) => slotFor(map, marks)?.messages[0];
  const cc = (number: number) => ({ type: 'cc', controller: 32, value: number });
  assert.deepEqual([value(), value('legato'), value('staccato'), value('pizzicato'), value('marcato'), value('legato', 'con-sordino'), value('trill', 'trill-half')], [1, 20, 40, 56, 52, 26, 70].map(cc));
  const assigned = map.slots.filter((slot) => slot.marks.length).map((slot) => slot.marks.join());
  assert.equal(new Set(assigned).size, assigned.length);
});

test('maps are kept on the device; a changed built-in map takes the place of the original', () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, { window: { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } } } });
  try {
    const changed = { ...BUILT_IN_MAPS[0]!, slots: BUILT_IN_MAPS[0]!.slots.map((slot) => (slot.marks[0] === 'legato' ? { ...slot, offsetMs: -120 } : slot)) };
    const own = mapOf(['long']);
    assert.equal(keepExpressionMaps([changed, own]), true);
    assert.deepEqual(readExpressionMaps(), [changed, own]);
    const all = allExpressionMaps(readExpressionMaps());
    assert.equal(all.length, BUILT_IN_MAPS.length + 1);
    assert.equal(earliestMs(all[0]), 120);
    assert.equal(earliestMs(null), 0);
    store.set('nex-note:expression-maps', JSON.stringify([null, { id: 'a' }, { id: 'b', name: 'B', dynamics: 'x', slots: [{ id: 's', name: 'S', marks: ['nonsense', 'long'], messages: [{ type: 'sysex' }, { type: 'cc', controller: 300, value: -1 }], offsetMs: -9999 }] }]));
    assert.deepEqual(readExpressionMaps(), [{ id: 'b', name: 'B', dynamics: null, slots: [{ ...newSlot('s', 'S', ['long'], [{ type: 'cc', controller: 127, value: 0 }]), offsetMs: -1000 }] }]);
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});
