import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { chordOnPage, engravedXml, instrumentNameOnPage } from '../src/render-bridge/osmd/engraved-xml.ts';
import { barsWithSystemBreak, leaveRhythmToTheStaff } from '../src/render-bridge/osmd/engraving-rules.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

const measure = (content: string) => `<score-partwise><part id="P1"><measure number="1">${content}</measure></part></score-partwise>`;
const engraved = (content: string) => /<measure number="1">([\s\S]*)<\/measure>/.exec(engravedXml(measure(content)))![1]!;
const direction = (shown: string, staff = 1) => `<direction placement="below"><direction-type>${shown}</direction-type><staff>${staff}</staff></direction>`;
const words = (text: string, staff = 1) => direction(`<words>${text}</words>`, staff);
const piano = (staff = 1) => direction('<dynamics><p/></dynamics>', staff);
const note = (step: string, duration: number, voice = 1, more = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration><voice>${voice}</voice>${more}<staff>1</staff></note>`;
const backup = (duration: number) => `<backup><duration>${duration}</duration></backup>`;
const forward = (duration: number) => `<forward><duration>${duration}</duration></forward>`;
const stems = (xml: string) => [...xml.matchAll(/<note>(?:(?!<\/note>).)*<\/note>/g)].map((match) => /<stem>(\w+)<\/stem>/.exec(match[0])?.[1] ?? null);

test('a dynamic is drawn before the words of the same time', () => {
  assert.equal(engraved(`${words('dolce')}${piano()}${note('C', 4)}`), `${piano()}${words('dolce')}${note('C', 4)}`);
  assert.equal(engraved(`${piano()}${words('dolce')}`), `${piano()}${words('dolce')}`);
});

test('PG35: a jump written before the notes of its bar stands at the end of the bar', () => {
  for (const jump of ['To Coda', 'Fine', 'D.C.', 'D.S. al Coda']) {
    assert.equal(engraved(`${words(jump)}${piano()}${note('C', 4)}<barline location="right"/>`), `${piano()}${note('C', 4)}${words(jump)}<barline location="right"/>`, jump);
    assert.equal(engraved(`${note('C', 2)}${words(jump)}${note('C', 2)}`), `${note('C', 2)}${words(jump)}${note('C', 2)}`);
  }
  assert.equal(engraved(`${words('Finely')}${note('C', 4)}`), `${words('Finely')}${note('C', 4)}`);
});

test('drums struck together stay one chord', () => {
  const drum = (step: string, chord = '') => `<note>${chord}<unpitched><display-step>${step}</display-step><display-octave>4</display-octave></unpitched><duration>1</duration><voice>1</voice><staff>1</staff></note>`;
  const struck = `${drum('G')}${drum('F', '<chord/>')}`;
  assert.equal(engraved(struck), struck);
});

test('words that modify the dynamic, or stand elsewhere, keep their place', () => {
  for (const content of [
    `${words('più')}${piano()}`,
    `${words('sempre')}${piano()}`,
    `${words('dolce')}${note('C', 4)}${piano()}`,
    `${words('dolce', 1)}${piano(2)}`,
  ]) assert.equal(engraved(content), content);
});

test('the end of a hairpin or an octave line stands behind the note it belongs to', () => {
  for (const stop of [direction('<wedge type="stop"/>'), direction('<octave-shift type="stop" size="8"/>')]) {
    const [first, second] = [note('C', 2), note('D', 2)];
    assert.equal(engraved(`${forward(4)}${stop}${backup(4)}${first}${second}`), `${forward(4)}${backup(4)}${first}${second}${stop}`);
    assert.equal(engraved(`${forward(2)}${stop}${backup(2)}${first}${second}`), `${forward(2)}${backup(2)}${first}${stop}${second}`);
    // No note ends there: the end keeps its time.
    const between = `${forward(3)}${stop}${backup(3)}${first}${second}`;
    assert.equal(engraved(between), between);
  }
  const start = `${forward(2)}${direction('<wedge type="crescendo"/>')}${backup(2)}${note('C', 2)}${note('D', 2)}`;
  assert.equal(engraved(start), start);
});

test('two voices that sound together have their stems apart', () => {
  // A dotted quarter and an eighth over two quarters: the eighth has no note of the other voice at its start.
  assert.deepEqual(stems(engraved(`${note('G', 3)}${note('A', 1)}${backup(4)}${note('C', 2, 2)}${note('D', 2, 2)}`)), ['up', 'up', 'down', 'down']);
  // Alone in its half of the bar, a note keeps the stem of its place on the staff.
  assert.deepEqual(stems(engraved(`${note('G', 2)}${note('A', 2)}${backup(4)}${note('C', 2, 2)}`)), ['up', null, 'down']);
  assert.deepEqual(stems(engraved(`${note('G', 2)}${note('A', 2)}`)), [null, null]);
  // A stem that the file sets stays.
  assert.deepEqual(stems(engraved(`${note('G', 4, 1, '<stem>down</stem>')}${backup(4)}${note('C', 4, 2)}`)), ['down', 'down']);
});

test('a line that ends where a bar begins ends with the bar before', () => {
  const stop = direction('<wedge type="stop"/>');
  const bars = (first: string, second: string) => `<score-partwise><part id="P1"><measure number="1">${first}</measure><measure number="2">${second}</measure></part></score-partwise>`;
  assert.equal(engravedXml(bars(note('C', 4), `${stop}${piano()}${note('D', 4)}`)), bars(`${note('C', 4)}${stop}`, `${piano()}${note('D', 4)}`));
});

test('chord symbols are written out as the page shows them', () => {
  const chord = (step: string, alter: number, kind: string, text: string | null, more = '') => chordOnPage(new DOMParser().parseFromString(
    `<harmony><root><root-step>${step}</root-step><root-alter>${alter}</root-alter></root><kind${text === null ? '' : ` text="${text}"`}>${kind}</kind>${more}</harmony>`, 'text/xml',
  ).documentElement as unknown as Element);
  const degree = (value: number, alter: number, type: string) => `<degree><degree-value>${value}</degree-value><degree-alter>${alter}</degree-alter><degree-type>${type}</degree-type></degree>`;
  assert.equal(chord('E', -1, 'dominant', '7', degree(11, 1, 'add')), 'E♭7♯11');
  assert.equal(chord('F', 0, 'dominant', '7b9#11', degree(9, -1, 'add') + degree(11, 1, 'add')), 'F7♭9♯11');
  assert.equal(chord('C', 0, 'major', null, degree(9, 0, 'add')), 'Cadd9');
  assert.equal(chord('G', 0, 'dominant-ninth', null, degree(5, -1, 'alter')), 'G9♭5');
  assert.equal(chord('F', 0, 'major-sixth', '6'), 'F6');
  assert.equal(chord('A', 0, 'half-diminished', null), 'Am7♭5');
  assert.equal(chord('D', 0, 'minor', null), 'Dm');
  assert.equal(chord('B', -1, 'major', '', '<bass><bass-step>E</bass-step><bass-alter>-1</bass-alter></bass>'), 'B♭/E♭');
  assert.equal(chord('C', 0, 'none', 'N.C.'), 'N.C.');
});

test('the key of an instrument is written with its sign, other names stay', () => {
  for (const [name, shown] of [['Clarinet in Bb', 'Clarinet in B♭'], ['Bb Trumpet 1', 'B♭ Trumpet 1'], ['Alto Sax (Eb)', 'Alto Sax (E♭)'], ['F# Pipe', 'F♯ Pipe'], ['Horn in F', 'Horn in F'], ['Abt Vogler', 'Abt Vogler'], ['Glockenspiel', 'Glockenspiel'], ['Db.', 'Db.']]) assert.equal(instrumentNameOnPage(name), shown);
  const xml = '<score-partwise><part-list><score-part id="P1"><part-name>Clarinet in Bb</part-name><part-abbreviation>Bb Cl.</part-abbreviation></score-part></part-list></score-partwise>';
  assert.match(engravedXml(xml), /<part-name>Clarinet in B♭<\/part-name><part-abbreviation>B♭ Cl\.</);
});

test('tablature has beams only where no staff above it has the rhythm', () => {
  const beams = (...instruments: boolean[][]) => {
    const osmd = { EngravingRules: { TabBeamsRendered: true }, Sheet: { Instruments: instruments.map((tabs) => ({ Staves: tabs.map((isTab) => ({ isTab })) })) } };
    leaveRhythmToTheStaff(osmd as never);
    return osmd.EngravingRules.TabBeamsRendered;
  };
  assert.equal(beams([false, true]), false);
  assert.equal(beams([true]), true);
  assert.equal(beams([false], [true]), true);
});

test('a tempo change below the staff keeps its place and style, one above stays a tempo word', () => {
  const at = (placement: string, text: string) => `<direction placement="${placement}"><direction-type><words font-style="italic">${text}</words></direction-type></direction>`;
  assert.equal(engraved(at('below', 'rit.')), at('below', '\u2060rit.'));
  assert.equal(engraved(at('above', 'rit.')), at('above', 'rit.'));
  assert.equal(engraved(at('below', 'dolce')), at('below', 'dolce'));
});

test('a tempo mark without a placement stands above, whatever its word', () => {
  const mark = (placement: string) => `<score-partwise><part-list/><part id="P1"><measure number="1"><direction${placement}><direction-type><words>Più mosso</words></direction-type><direction-type><metronome><beat-unit>eighth</beat-unit><per-minute>184</per-minute></metronome></direction-type></direction></measure></part></score-partwise>`;
  assert.match(engravedXml(mark('')), /<direction placement="above">/);
  assert.match(engravedXml(mark(' placement="below"')), /<direction placement="below">/);
});

test('PG18: the bars with a system break are counted in every part', () => {
  const xml = '<part-list/><part id="P1"><measure number="1"><print new-page="yes"/></measure><measure number="2"><print  new-system="yes"/></measure></part>'
    + '<part id="P2"><measure number="1"/><measure number="2"/><measure number="3"><print new-page="no" new-system="yes"></print></measure></part>';
  assert.deepEqual([...barsWithSystemBreak(xml)], [1, 2]);
});

test('a beam over two staves lies between them', () => {
  const beamed = (staff: number, value: string) => `<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>${staff}</staff><beam number="1">${value}</beam></note>`;
  assert.deepEqual(stems(engraved(`${beamed(2, 'begin')}${beamed(2, 'continue')}${beamed(1, 'continue')}${beamed(1, 'end')}${beamed(1, 'begin')}${beamed(1, 'end')}`)), ['up', 'up', 'down', 'down', null, null]);
});
