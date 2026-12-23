import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPrint, comparePage } from '../scripts/page-report/checks.mjs';
import { normalizeChord, readExpected } from '../scripts/page-report/expected.mjs';

// One bar of 4/4 with two voices on one staff, and everything the checks look at. The drawing beside it
// is clean; each test plants one defect of one kind and expects exactly that kind to report it.
const note = (step: string, voice: number, duration: number, extra = '', lyric = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>x</type>${extra}${lyric}</note>`;
const direction = (type: string) => `<direction><direction-type>${type}</direction-type></direction>`;
const file = `<score-partwise><part id="P1"><measure number="1"><attributes><divisions>2</divisions></attributes>
${direction('<words>Calm</words></direction-type><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>72</per-minute></metronome>')}
${direction('<rehearsal>A</rehearsal>')}${direction('<dynamics><p/></dynamics>')}${direction('<wedge type="crescendo" number="1"/>')}
${direction('<octave-shift type="down" number="1"/>')}${direction('<pedal type="start"/>')}
<harmony><root><root-step>C</root-step></root><kind>dominant</kind><degree><degree-value>9</degree-value><degree-alter>-1</degree-alter><degree-type>add</degree-type></degree></harmony>
${note('C', 1, 1, '<beam number="1">begin</beam><notations><slur type="start" number="1"/><articulations><accent/></articulations></notations>', '<lyric><text>La</text></lyric>')}
${note('D', 1, 1, '<beam number="1">end</beam>')}${note('E', 1, 2)}${note('F', 1, 4, '<notations><slur type="stop" number="1"/></notations>')}
${direction('<wedge type="stop" number="1"/>')}${direction('<octave-shift type="stop" number="1"/>')}${direction('<pedal type="stop"/>')}
<backup><duration>8</duration></backup>${note('A', 2, 8)}<barline location="left"><ending number="1" type="start">1.</ending></barline><barline location="right"><repeat direction="backward"/></barline></measure></part></score-partwise>`;

const X = [100, 140, 180, 260];
function clean() {
  const at = { bar: 0, staff: 0, system: 0, page: 0 };
  const line = () => [{ segments: [{ ...at, x: 100, end: 300, y: 260, bottom: 268 }] }];
  const upper = [0, 0.5, 1, 2].map((time, index) => ({ ...at, time, voice: 1, instrument: 0, grace: false, rest: false, tab: false, stem: 1, x: X[index] }));
  const text = (value: string, x: number, y: number) => ({ value, page: 0, x, y, w: 30, h: 10 });
  return {
    notes: [...upper, { ...at, time: 0, voice: 2, instrument: 0, grace: false, rest: false, tab: false, stem: -1, x: 100 }],
    beams: [{ bar: 0, staff: 0, voice: 1, instrument: 0, tab: false, times: [0, 0.5] }],
    wedges: line(), ottavas: line(), pedals: line(),
    slurs: [{ segments: [{ ...at, x: 100, end: 260 }] }],
    dynamics: [{ ...at, x: 60, y: 260, w: 10, h: 10 }],
    multiRests: [] as { value: string }[],
    barlines: [{ ...at, value: 'repeat end' }], endings: [{ ...at, value: '1' }],
    signs: [] as { value: string }[], tempos: [{ ...at, value: '72' }],
    noteMarks: [{ ...at, value: 'accent' }],
    chords: [{ ...at, value: 'C7(♭9)', x: 100, y: 120, w: 30, h: 10 }],
    barNumbers: [] as { value: string; system: number }[],
    systems: [{ page: 0, x: 60, y: 150, w: 260, h: 100, firstBar: 1, lastBar: 1 }],
    bars: [{ bar: 0, staff: 0, system: 0, x: 60, end: 310 }],
    texts: [text('Calm', 60, 60), text('A', 60, 90), text('C7(♭9)', 100, 120), text('La', 100, 300), text('= 72', 95, 60)],
    boxes: [{ kind: 'notehead', page: 0, x: 100, y: 180, w: 11, h: 10 }] as { kind: string; page: number; x: number; y: number; w: number; h: number; points?: number[][] }[],
    curves: [] as { kind: string; page: number; points: number[][] }[],
  };
}
type Drawn = ReturnType<typeof clean>;

const expected = readExpected(file);
const findings = (plant: (drawn: Drawn) => void) => {
  const drawn = clean();
  plant(drawn);
  return Object.fromEntries(Object.entries(comparePage(expected, drawn) as unknown as Record<string, string[]>).filter(([, list]) => list.length));
};

test('a clean page gives no finding', () => {
  assert.deepEqual(findings(() => {}), {});
});

test('a text above a slanted beam is clear of it, though it is inside the box around the beam', () => {
  const beam = { kind: 'beam', page: 0, x: 95, y: 295, w: 60, h: 40, points: [[95, 335], [125, 318], [155, 295]] };
  assert.deepEqual(findings((drawn) => { drawn.boxes.push(beam); }), {});
  assert.match(findings((drawn) => { drawn.boxes.push({ ...beam, points: [[95, 335], [110, 305], [155, 295]] }); }).overlaps!.join(), /"La" on a beam/);
});

const planted: [string, string, RegExp, (drawn: Drawn) => void][] = [
  ['a tempo', 'missing', /tempo "72"/, (drawn) => { drawn.tempos = []; drawn.texts.pop(); }],
  ['a text', 'missing', /text "Calm"/, (drawn) => { drawn.texts.splice(0, 1); }],
  ['a rehearsal mark', 'missing', /rehearsal mark "A"/, (drawn) => { drawn.texts.splice(1, 1); }],
  ['an alteration of a chord symbol', 'missing', /chord symbol "C7b9"/, (drawn) => { drawn.chords[0].value = 'C7'; }],
  ['a dynamic', 'missing', /dynamics on staff 1: 0 of 1/, (drawn) => { drawn.dynamics = []; }],
  ['a mark on a note', 'missing', /mark "accent"/, (drawn) => { drawn.noteMarks = []; }],
  ['a syllable', 'missing', /lyric "La"/, (drawn) => { drawn.texts.splice(3, 1); }],
  ['a note', 'missing', /note at bar 1/, (drawn) => { drawn.notes.splice(2, 1); }],
  ['a beam', 'beams', /no beam bar 1/, (drawn) => { drawn.beams = []; }],
  ['a beam over other notes', 'beams', /extra beam bar 1/, (drawn) => { drawn.beams[0].times = [0, 0.5, 1]; }],
  ['a hairpin over its first beat only', 'lines', /hairpin .* ends before/, (drawn) => { drawn.wedges[0].segments[0].end = 120; }],
  ['a hairpin past its end', 'lines', /hairpin .* runs/, (drawn) => { drawn.wedges[0].segments[0].end = 380; }],
  ['a lost octave line', 'lines', /octave line .* not drawn/, (drawn) => { drawn.ottavas = []; }],
  ['a pedal that starts late', 'lines', /pedal .* starts/, (drawn) => { drawn.pedals[0].segments[0].x = 200; }],
  ['a slur to the wrong note', 'lines', /slur .* ends before/, (drawn) => { drawn.slurs[0].segments[0].end = 140; }],
  ['a stem down in the upper voice', 'stems', /stem down in upper voice/, (drawn) => { drawn.notes[1].stem = -1; }],
  ['a stem up in the lower voice', 'stems', /stem up in lower voice/, (drawn) => { drawn.notes[4].stem = 1; }],
  ['a text on a chord symbol', 'overlaps', /"A" on "C7/, (drawn) => { Object.assign(drawn.texts[1], { x: 110, y: 122 }); }],
  ['a text on a note', 'overlaps', /"La" on a notehead/, (drawn) => { drawn.texts[3].y = 182; }],
  ['a hairpin on a dynamic', 'overlaps', /hairpin on a dynamic/, (drawn) => { drawn.dynamics[0].x = 95; }],
  ['a slur through a syllable', 'overlaps', /"La" on a slur/, (drawn) => { drawn.curves.push({ kind: 'slur', page: 0, points: [[110, 305]] }); }],
  ['letters for accidentals', 'spelling', /letters for its accidentals/, (drawn) => { drawn.chords[0].value = 'C7b9'; }],
  ['letters in the name of an instrument', 'spelling', /"Clarinet in Bb" has letters/, (drawn) => { drawn.texts.push({ value: 'Clarinet in Bb', page: 0, x: 10, y: 10, w: 30, h: 10 }); }],
  ['another barline', 'barlines', /no barline "repeat end" .*\nextra barline "double"/, (drawn) => { drawn.barlines[0].value = 'double'; }],
  ['a barline the score does not have', 'barlines', /extra barline "double"/, (drawn) => { drawn.barlines.push({ ...drawn.barlines[0], value: 'double' }); }],
  ['a lost ending', 'barlines', /no ending "1"/, (drawn) => { drawn.endings = []; }],
  ['a tempo word under its number', 'placement', /"Calm" .* not on one line with its number/, (drawn) => { drawn.texts.find((entry) => entry.value === '= 72')!.y = 40; }],
  ['a chord symbol on another beat', 'placement', /stands \d+ spaces from its beat/, (drawn) => { drawn.chords[0].x = 180; }],
  ['a bar number inside a system', 'placement', /bar numbers inside: 3/, (drawn) => { drawn.barNumbers.push({ value: '3', system: 0 }); }],
];
for (const [name, kind, message, plant] of planted) {
  test(`the page checks find ${name}`, () => {
    const found = findings(plant);
    assert.deepEqual(Object.keys(found), [kind]);
    assert.match(found[kind].join('\n'), message);
  });
}

test('the print check finds empty pages, lost words, cut systems and losses against the screen', () => {
  const layout = { width: 210, height: 297, pages: [['Calm', 'A']], texts: ['Calm', 'A'], systems: [{ top: 20, bottom: 60, left: 10, right: 200 }] };
  const report = { missing: [], lines: [] };
  assert.deepEqual(checkPrint(report, report, layout), []);
  assert.match(checkPrint(report, report, { ...layout, pages: [[], ['Calm', 'A']] }).join(), /page 1 is empty/);
  assert.match(checkPrint(report, report, { ...layout, pages: [['Calm']] }).join(), /1 words are cut off: A/);
  assert.match(checkPrint(report, report, { ...layout, systems: [{ top: 280, bottom: 310, left: 10, right: 200 }] }).join(), /cut by a page break/);
  assert.match(checkPrint(report, report, { ...layout, systems: [{ top: 20, bottom: 60, left: 10, right: 230 }] }).join(), /wider than the page/);
  assert.match(checkPrint(report, { ...report, missing: ['tempo "72"'] }, layout).join(), /only in the PDF: tempo/);
});

test('one spelling for chord symbols from different programs', () => {
  for (const [a, b] of [['C7(♭9)', 'C7b9'], ['E♭maj7', 'Ebmaj7'], ['C7sus', 'C7sus4'], ['A°7', 'Adim7'], ['F♯m7♭5', 'F#ø7']]) assert.equal(normalizeChord(a), normalizeChord(b));
  assert.notEqual(normalizeChord('Fmaj6'), normalizeChord('F6'));
});
