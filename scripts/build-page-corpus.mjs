#!/usr/bin/env node
// Writes the synthetic scores of test/fixtures/page-corpus/ and, beside each, the file MuseScore
// writes when it opens and exports it (`<name>.musescore.musicxml`): files from the wild look like that.
//
//   node scripts/build-page-corpus.mjs [name…] [--no-musescore] [--out <dir>]
//
// The end scores of the jobs are j1 to j6, the small ones carry the row of the ledger they belong to.
// j6 (twelve staves, 120 bars) is large and is written only on request, never committed.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIVISIONS = 48;
const TYPES = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd' };
const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

/** "eb5+g5/8.~" : pitches joined by +, value, dots, "~" for a tie to the next note. "r/4" is a rest. */
function parseNote(token) {
  const [, names, value, dots, tie] = /^([^/]+)\/(\d+)(\.*)(~?)$/.exec(token) ?? [];
  if (!names) throw new Error(`Bad note "${token}"`);
  const base = (DIVISIONS * 4) / Number(value);
  const duration = base * (2 - 1 / 2 ** dots.length);
  const pitches = names === 'r' ? [] : names.split('+').map((name) => {
    const [, step, sign, octave] = /^([a-g])(bb|b|##|#|)(\d)$/.exec(name) ?? [];
    if (!step) throw new Error(`Bad pitch "${name}"`);
    return { step: step.toUpperCase(), alter: { bb: -2, b: -1, '#': 1, '##': 2 }[sign] ?? 0, octave: Number(octave) };
  });
  return { pitches, type: TYPES[value], dots: dots.length, tie: Boolean(tie), duration };
}

function harmony(symbol, offset = 0) {
  // root, kind, text, bass, degrees [value, alter, type]
  const { root, kind, text, bass, degrees = [] } = symbol;
  const note = (tag, name) => `<${tag}><${tag}-step>${name[0]}</${tag}-step>${name[1] ? `<${tag}-alter>${name[1] === 'b' ? -1 : 1}</${tag}-alter>` : ''}</${tag}>`;
  return `<harmony print-frame="no">${note('root', root)}<kind${text != null ? ` text="${escape(text)}"` : ''}>${kind}</kind>${
    bass ? note('bass', bass) : ''}${degrees.map(([value, alter, type]) => (
    `<degree><degree-value>${value}</degree-value><degree-alter>${alter}</degree-alter><degree-type>${type}</degree-type></degree>`)).join('')}${
    offset ? `<offset>${offset * DIVISIONS}</offset>` : ''}</harmony>`;
}

function direction(content, { staff, voice, placement = 'above', sound = '', offset = 0 } = {}) {
  return `<direction placement="${placement}">${[content].flat().map((part) => `<direction-type>${part}</direction-type>`).join('')}${
    offset ? `<offset>${offset * DIVISIONS}</offset>` : ''}${voice ? `<voice>${voice}</voice>` : ''}${staff ? `<staff>${staff}</staff>` : ''}${sound}</direction>`;
}

const directions = {
  tempo: ([word, unit, bpm], at) => direction([
    ...(word ? [`<words font-weight="bold">${escape(word)}</words>`] : []),
    `<metronome parentheses="no"><beat-unit>${unit.replace('.', '')}</beat-unit>${unit.endsWith('.') ? '<beat-unit-dot/>' : ''}<per-minute>${bpm}</per-minute></metronome>`,
  ], { ...at, sound: `<sound tempo="${bpm * ({ half: 2, quarter: 1, 'quarter.': 1.5, eighth: 0.5 }[unit] ?? 1)}"/>` }),
  text: (value, at) => direction(`<words>${escape(value)}</words>`, at),
  italic: (value, at) => direction(`<words font-style="italic">${escape(value)}</words>`, { ...at, placement: 'below' }),
  bold: (value, at) => direction(`<words font-weight="bold">${escape(value)}</words>`, at),
  mark: (value, at) => direction(`<rehearsal>${escape(value)}</rehearsal>`, at),
  dyn: (value, at) => direction(`<dynamics><${value}/></dynamics>`, { ...at, placement: 'below' }),
  wedge: (value, at) => direction(`<wedge type="${{ '<': 'crescendo', '>': 'diminuendo', '!': 'stop' }[value]}" number="1"/>`, { ...at, placement: 'below' }),
  ottava: (value, at) => direction(`<octave-shift type="${value}" size="8" number="1"/>`, at),
  pedal: (value, at) => direction(`<pedal type="${value}" line="yes" sign="no"/>`, { ...at, placement: 'below' }),
  segno: (_value, at) => direction('<segno/>', { ...at, sound: '<sound segno="segno"/>' }),
  coda: (_value, at) => direction('<coda/>', { ...at, sound: '<sound coda="coda"/>' }),
  toCoda: (_value, at) => direction('<words>To Coda</words>', { ...at, sound: '<sound tocoda="coda"/>' }),
  dsAlCoda: (_value, at) => direction('<words>D.S. al Coda</words>', { ...at, sound: '<sound dalsegno="segno"/>' }),
};

const ARTICULATIONS = new Set(['staccato', 'accent', 'tenuto', 'strong-accent']);
const ORNAMENTS = new Set(['trill-mark', 'mordent', 'inverted-mordent', 'turn']);

/** A note is a token, or [token, extras]; extras name directions and what hangs on the note. */
function noteXml(entry, { staff, voice, staves }, state) {
  const [token, extra = {}] = Array.isArray(entry) ? entry : [entry];
  const note = parseNote(token);
  const at = { voice, ...(staves > 1 ? { staff } : {}) };
  let xml = '';
  for (const [name, build] of Object.entries(directions)) {
    if (extra[name] !== undefined) xml += [extra[name]].flat(name === 'tempo' ? 0 : 1).slice(0, name === 'tempo' ? 1 : undefined).map((value) => build(name === 'tempo' ? extra[name] : value, at)).join('');
  }
  if (extra.harmony) xml += harmony(extra.harmony);
  // A symbol between the notes, as MuseScore writes it: before the note, moved by an offset in quarters.
  for (const [symbol, offset] of extra.harmonyAt ?? []) xml += harmony(symbol, offset);
  const [actual, normal] = extra.tuplet ?? [1, 1];
  // A whole-bar rest is written as a whole rest in every meter and lasts as long as its bar.
  const [beats, unit] = String(extra.bar ?? '').split('/').map(Number);
  const duration = extra.grace ? 0 : unit ? (DIVISIONS * 4 * beats) / unit : (note.duration * normal) / actual;
  if (!Number.isInteger(duration)) throw new Error(`${token} does not fit the divisions`);
  const heads = note.pitches.length ? note.pitches : [null];
  heads.forEach((pitch, index) => {
    const tieStop = state.tied && index < state.tied;
    const notations = [];
    if (tieStop) notations.push('<tied type="stop"/>');
    if (note.tie && pitch) notations.push('<tied type="start"/>');
    if (index === 0) {
      if (extra.slur) notations.push(...[extra.slur].flat().map((type) => `<slur type="${type}" number="1"/>`));
      if (extra.tupletMark) notations.push(`<tuplet type="${extra.tupletMark}" bracket="yes"/>`);
      const marks = [extra.art ?? []].flat();
      const articulations = marks.filter((mark) => ARTICULATIONS.has(mark));
      const ornaments = marks.filter((mark) => ORNAMENTS.has(mark));
      if (ornaments.length) notations.push(`<ornaments>${ornaments.map((mark) => `<${mark}/>`).join('')}</ornaments>`);
      if (articulations.length) notations.push(`<articulations>${articulations.map((mark) => `<${mark}/>`).join('')}</articulations>`);
      if (marks.includes('fermata')) notations.push('<fermata/>');
    }
    const technical = [];
    if (extra.finger && index === 0) technical.push(`<fingering>${extra.finger}</fingering>`);
    const fret = [extra.fret ?? []].flat()[index];
    if (fret) { const [string, number] = fret.split(':'); technical.push(`<string>${string}</string><fret>${number}</fret>`); }
    if (extra.bend && index === 0) technical.push(`<bend><bend-alter>${extra.bend}</bend-alter></bend>`);
    if (technical.length) notations.push(`<technical>${technical.join('')}</technical>`);
    const lyrics = index === 0 && pitch ? (extra.lyric ?? []).map((syllable, verse) => {
      if (!syllable) return '';
      const text = syllable.replace(/^-|-$/g, '');
      const syllabic = syllable.startsWith('-') ? (syllable.endsWith('-') ? 'middle' : 'end') : (syllable.endsWith('-') ? 'begin' : 'single');
      return `<lyric number="${verse + 1}"><syllabic>${syllabic}</syllabic><text>${escape(text)}</text></lyric>`;
    }).join('') : '';
    xml += `<note>${extra.grace ? '<grace slash="yes"/>' : ''}${index ? '<chord/>' : ''}${
      pitch ? `<pitch><step>${pitch.step}</step>${pitch.alter ? `<alter>${pitch.alter}</alter>` : ''}<octave>${pitch.octave}</octave></pitch>`
        : `<rest${extra.bar ? ' measure="yes"' : ''}/>`}${extra.grace ? '' : `<duration>${duration}</duration>`}${
      tieStop ? '<tie type="stop"/>' : ''}${note.tie && pitch ? '<tie type="start"/>' : ''}<voice>${voice}</voice><type>${note.type}</type>${
      '<dot/>'.repeat(note.dots)}${extra.tuplet ? `<time-modification><actual-notes>${actual}</actual-notes><normal-notes>${normal}</normal-notes></time-modification>` : ''}${
      staves > 1 ? `<staff>${staff}</staff>` : ''}${notations.length ? `<notations>${notations.join('')}</notations>` : ''}${lyrics}</note>\n`;
  });
  state.tied = note.tie ? note.pitches.length : 0;
  // What ends after the note, at the end of its bar for the last one.
  for (const [name, build] of Object.entries(directions)) {
    const after = extra.after?.[name];
    if (after !== undefined) xml += build(after, at);
  }
  return { xml, duration };
}

const CLEFS = { g: ['G', 2], f: ['F', 4], c: ['C', 3], tab: ['TAB', 5], g8: ['G', 2, -1], g8va: ['G', 2, 1], g15ma: ['G', 2, 2], g15mb: ['G', 2, -2], c1: ['C', 1], c4_8: ['C', 4, -1], c5: ['C', 5], f8: ['F', 4, -1], f8va: ['F', 4, 1], f15ma: ['F', 4, 2], f15mb: ['F', 4, -2] };

function attributesXml(bar, part, first) {
  const parts = [];
  if (first) parts.push(`<divisions>${DIVISIONS}</divisions>`);
  if (bar.key !== undefined) parts.push(`<key><fifths>${bar.key + (part.keyShift ?? 0)}</fifths></key>`);
  if (bar.time) { const [beats, unit] = bar.time.split('/'); parts.push(`<time><beats>${beats}</beats><beat-type>${unit}</beat-type></time>`); }
  if (first && part.staves > 1) parts.push(`<staves>${part.staves}</staves>`);
  (first ? part.clefs : []).forEach((clef, index) => {
    const [sign, line, octave] = CLEFS[clef];
    parts.push(`<clef${part.staves > 1 ? ` number="${index + 1}"` : ''}><sign>${sign}</sign><line>${line}</line>${octave ? `<clef-octave-change>${octave}</clef-octave-change>` : ''}</clef>`);
  });
  for (const [staff, clef] of Object.entries(bar.clef ?? {})) {
    const [sign, line, octave] = CLEFS[clef];
    parts.push(`<clef number="${staff}"><sign>${sign}</sign><line>${line}</line>${octave ? `<clef-octave-change>${octave}</clef-octave-change>` : ''}</clef>`);
  }
  if (first && part.tab) {
    parts.push(`<staff-details number="2"><staff-lines>6</staff-lines>${['E2', 'A2', 'D3', 'G3', 'B3', 'E4'].map((name, index) => (
      `<staff-tuning line="${index + 1}"><tuning-step>${name[0]}</tuning-step><tuning-octave>${name[1]}</tuning-octave></staff-tuning>`)).join('')}${
      part.capo ? `<capo>${part.capo}</capo>` : ''}</staff-details>`);
  }
  if (first && part.transpose) parts.push(`<transpose><diatonic>${part.transpose[0]}</diatonic><chromatic>${part.transpose[1]}</chromatic></transpose>`);
  if (bar.multiRest) parts.push(`<measure-style><multiple-rest>${bar.multiRest}</multiple-rest></measure-style>`);
  return parts.length ? `<attributes>${parts.join('')}</attributes>\n` : '';
}

/** bars: [{ key, time, clef, v: { '1.1': [notes], '2.5': [notes] }, repeat, ending }]; "staff.voice". */
function partXml(part) {
  let [beats, unit] = [4, 4];
  const states = {};
  return `<part id="${part.id}">\n${part.bars.map((bar, index) => {
    if (bar.time) [beats, unit] = bar.time.split('/').map(Number);
    const length = (DIVISIONS * 4 * beats) / unit;
    let xml = `<measure number="${index + 1}">\n${bar.system ? '<print new-system="yes"/>' : ''}`;
    const left = [];
    if (bar.ending) left.push(`<ending number="${bar.ending}" type="start">${bar.ending}.</ending>`);
    if (bar.repeat === 'start' || bar.repeat === 'both') left.push('<repeat direction="forward"/>');
    if (left.length) xml += `<barline location="left">${left.join('')}</barline>`;
    xml += attributesXml(bar, part, index === 0);
    Object.entries(bar.v).forEach(([key, notes], order) => {
      const [staff, voice] = key.split('.');
      if (order) xml += `<backup><duration>${length}</duration></backup>\n`;
      states[key] ??= {};
      let sum = 0;
      for (const entry of notes) {
        const note = noteXml(entry, { staff, voice, staves: part.staves }, states[key]);
        xml += note.xml;
        sum += note.duration;
      }
      if (sum !== length) throw new Error(`${part.id} bar ${index + 1} voice ${key}: ${sum / DIVISIONS} of ${length / DIVISIONS} quarters`);
    });
    const right = [];
    if (bar.endBar) right.push(`<bar-style>${bar.endBar}</bar-style>`);
    else if (index === part.bars.length - 1) right.push('<bar-style>light-heavy</bar-style>');
    if (bar.endingStop) right.push(`<ending number="${bar.endingStop[0]}" type="${bar.endingStop[1]}"/>`);
    if (bar.repeat === 'end' || bar.repeat === 'both') right.push('<repeat direction="backward"/>');
    if (right.length) xml += `<barline location="right">${right.join('')}</barline>`;
    return `${xml}</measure>`;
  }).join('\n')}\n</part>`;
}

function scoreXml({ title, composer = 'Synthetic study', parts }) {
  const complete = parts.map((part, index) => ({ staves: part.clefs?.length ?? 1, clefs: ['g'], id: `P${index + 1}`, ...part }));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work><work-title>${escape(title)}</work-title></work>
<identification><creator type="composer">${escape(composer)}</creator></identification>
<part-list>
${complete.map((part, index) => `<score-part id="${part.id}"><part-name>${escape(part.name)}</part-name><part-abbreviation>${escape(part.short ?? part.name)}</part-abbreviation><score-instrument id="${part.id}-I1"><instrument-name>${escape(part.name)}</instrument-name></score-instrument><midi-instrument id="${part.id}-I1"><midi-channel>${(index % 15) + 1 + (index % 15 >= 9 ? 1 : 0)}</midi-channel><midi-program>${part.program ?? 1}</midi-program></midi-instrument></score-part>`).join('\n')}
</part-list>
${complete.map(partXml).join('\n')}
</score-partwise>
`;
}

// --- chord symbols -------------------------------------------------------------------------------
const C = (root, kind, text, more = {}) => ({ root, kind, text, ...more });
const chords = {
  Cmaj7: C('C', 'major-seventh', 'maj7'), F6: C('F', 'major-sixth', '6'), Bb7: C('Bb', 'dominant', '7'),
  Ebmaj7: C('Eb', 'major-seventh', 'maj7'), Am7b5: C('A', 'half-diminished', 'm7b5'), Gm: C('G', 'minor', 'm'),
  Gm7: C('G', 'minor-seventh', 'm7'), C7: C('C', 'dominant', '7'), Cm7: C('C', 'minor-seventh', 'm7'),
  D7: C('D', 'dominant', '7'), Dm7: C('D', 'minor-seventh', 'm7'), G7: C('G', 'dominant', '7'), Bb: C('Bb', 'major', ''),
  F: C('F', 'major', ''), Adim7: C('A', 'diminished-seventh', 'dim7'),
  C7b9: C('C', 'dominant', '7b9', { degrees: [[9, -1, 'add']] }),
  D7s9: C('D', 'dominant', '7#9', { degrees: [[9, 1, 'add']] }),
  Eb7s11: C('Eb', 'dominant', '7#11', { degrees: [[11, 1, 'add']] }),
  C7sus4: C('C', 'suspended-fourth', '7sus4', { degrees: [[7, 0, 'add']] }),
  F7sus4: C('F', 'suspended-fourth', '7sus4', { degrees: [[7, 0, 'add']] }),
  F_A: C('F', 'major', '', { bass: 'A' }), Bb_D: C('Bb', 'major', '', { bass: 'D' }), Gm7_F: C('G', 'minor-seventh', 'm7', { bass: 'F' }),
};

// --- helpers for long scores ---------------------------------------------------------------------
const WHOLE_REST = { '1/4': 'r/4', '2/4': 'r/2', '3/4': 'r/2.', '4/4': 'r/1' };
const restBar = (time = '4/4') => (WHOLE_REST[time] ? [[WHOLE_REST[time], { bar: true }]] : [['r/1', { bar: time }]]);
const shift = (token, octaves) => token.replace(/([a-g](?:bb|b|##|#)?)(\d)/g, (_all, name, octave) => `${name}${Number(octave) + octaves}`);

const scores = {
  j1: () => scoreXml({
    title: 'Evening Study',
    parts: [{
      name: 'Voice', short: 'Voc.', program: 53,
      bars: [
        { key: -2, time: '4/4', v: { '1.1': [['r/4', { tempo: ['Medium Swing', 'quarter', 132], mark: 'A', segno: '', harmony: chords.Cm7 }], ['c5/8', { lyric: ['Slow-', 'Late'] }], ['eb5/8', { lyric: ['-ly', 'and'] }], ['g5/4.', { lyric: ['the', 'the'] }], ['f5/8', { lyric: ['eve-', 'lan-'] }]] }, repeat: 'start' },
        { v: { '1.1': [['eb5/2', { harmony: chords.F7sus4, lyric: ['-ning', '-tern'] }], ['d5/4', { harmony: chords.C7b9, lyric: ['turns', 'burns'] }], 'r/4'] } },
        { v: { '1.1': [['d5/2.', { harmony: chords.Bb, harmonyAt: [[chords.Bb_D, 2]], lyric: ['gold', 'low'] }], ['c5/4', { lyric: ['and', 'and'] }]] } },
        { v: { '1.1': [['bb4/1', { harmony: chords.Gm7, harmonyAt: [[chords.C7, 2]], lyric: ['blue', 'slow'] }]] } },
        { system: true, v: { '1.1': [['a4/8', { harmony: chords.Am7b5, mark: 'B', lyric: ['All', 'Ev-'] }], ['c5/8', { lyric: ['the', '-ery'] }], ['eb5/8', { lyric: ['win-', 'shad-'] }], ['g5/8', { lyric: ['-dows', '-ow'] }], ['f#5/4', { harmony: chords.D7s9, lyric: ['shine', 'grows'] }], 'r/4'] } },
        { v: { '1.1': [['g5/4.', { harmony: chords.Gm, lyric: ['on', 'and'] }], ['f5/8', { lyric: ['the', 'the'] }], ['d5/2', { harmony: chords.Gm7_F, lyric: ['street', 'night'] }]] } },
        { v: { '1.1': [['eb5/8', { harmony: chords.Eb7s11, lyric: ['some-', 'ev-'] }], ['eb5/8', { lyric: ['-where', '-er'] }], ['g5/4', { lyric: ['foot-', 'soft-'] }], ['f5/4', { harmony: chords.D7, lyric: ['-steps', '-ly'] }], ['eb5/4', { lyric: ['go', 'glows'] }]] } },
        { v: { '1.1': [['d5/1', { harmony: chords.Gm, toCoda: '', lyric: ['by', 'on'] }]] } },
        { ending: '1', v: { '1.1': [['c5/2', { harmony: chords.Cm7 }], ['a4/2', { harmony: chords.F6 }]] } },
        { endingStop: ['1', 'stop'], repeat: 'end', v: { '1.1': [['bb4/1', { harmony: chords.Ebmaj7 }]] } },
        { ending: '2', v: { '1.1': [['c5/4', { harmony: chords.Cm7 }], 'd5/4', ['eb5/4', { harmony: chords.C7sus4 }], 'c5/4'] } },
        { endingStop: ['2', 'discontinue'], v: { '1.1': [['bb4/2.', { harmony: chords.Bb }], 'r/4'] } },
        { system: true, v: { '1.1': [['eb5/4~', { mark: 'C', harmony: chords.Ebmaj7 }], 'eb5/8', 'd5/8', ['c5/4', { harmony: chords.Adim7 }], 'bb4/4'] } },
        { v: { '1.1': [['a4/2', { harmony: chords.Cm7 }], ['c5/2', { harmony: chords.F_A }]] } },
        { v: { '1.1': [['d5/4', { harmony: chords.Bb }], 'f5/4', ['bb5/2', { harmony: chords.Bb7 }]] } },
        { endBar: 'light-light', v: { '1.1': [['a5/2', { harmony: chords.D7 }], ['f#5/2', { dsAlCoda: '' }]] } },
        { system: true, v: { '1.1': [['g5/2', { coda: '', harmony: chords.Gm }], ['f5/2', { harmony: chords.C7b9 }]] } },
        { v: { '1.1': [['eb5/2', { harmony: chords.Cm7 }], ['c5/2', { harmony: chords.F7sus4 }]] } },
        { v: { '1.1': [['bb4/1~', { harmony: chords.Bb }]] } },
        { v: { '1.1': [['bb4/1', { art: 'fermata' }]] } },
      ],
    }],
  }),

  j2: () => scoreXml({
    title: 'Study in Two Voices',
    parts: [{
      name: 'Piano', short: 'Pno.', clefs: ['g', 'f'],
      bars: [
        { key: 1, time: '4/4', v: { '1.1': [['b4/4.', { tempo: ['Andante', 'quarter', 76], dyn: 'p', slur: 'start' }], 'd5/8', 'g5/4', ['f#5/4', { slur: 'stop' }]], '1.2': ['g4/4', 'g4/4', 'b4/4', 'a4/4'], '2.5': [['g3/2', { pedal: 'start' }], ['d3/2', { after: { pedal: 'stop' } }]], '2.6': ['g2/1'] } },
        { v: { '1.1': [['e5/8', { wedge: '<', slur: 'start' }], 'f#5/8', 'g5/8', 'a5/8', 'b5/4', ['a5/4', { slur: 'stop', after: { wedge: '!' } }]], '1.2': ['c5/2', 'd5/2'], '2.5': ['e3/4', 'g3/4', 'f#3/4', 'd3/4'], '2.6': ['c3/2', 'd2/2'] } },
        { v: { '1.1': [['g5/4', { dyn: 'mf' }], ['b5/8', { tuplet: [3, 2], tupletMark: 'start' }], ['a5/8', { tuplet: [3, 2] }], ['g5/8', { tuplet: [3, 2], tupletMark: 'stop' }], ['f#5/4', { art: 'trill-mark' }], 'e5/4'], '1.2': ['b4/2', 'a4/2'], '2.5': ['g3/2', 'c3/2'], '2.6': ['e2/2', 'a2/2'] } },
        { v: { '1.1': [['d5/2', { wedge: '>' }], ['b4/2', { after: { wedge: '!' } }]], '1.2': ['g4/4', 'f#4/4', 'g4/2'], '2.5': ['b2/4', 'd3/4', 'g3/2'], '2.6': ['g2/2', 'g2/2'] } },
        { v: { '1.1': [['g5/8', { dyn: 'pp', ottava: 'down' }], 'a5/8', 'b5/8', 'd6/8', 'g6/4', 'f#6/4'], '2.5': [['g3+b3+d4/2', { pedal: 'start' }], ['d3+a3+c4/2', { after: { pedal: 'stop' } }]] } },
        { v: { '1.1': ['e6/8', 'd6/8', 'c6/8', 'b5/8', ['a5/2', { after: { ottava: 'stop' } }]], '2.5': ['c3+g3/2', 'd3+f#3/2'] } },
        { v: { '1.1': [['a4/8', { grace: true }], ['b4/4', { art: 'accent' }], ['g4/16', { dyn: 'mp' }], 'a4/16', 'b4/16', 'c5/16', 'd5/16', 'c5/16', 'b4/16', 'a4/16', 'g4/4'], '2.5': ['g2/8', 'd3/8', 'b3/8', 'd3/8', 'g2/8', 'd3/8', 'b3/8', 'd3/8'] } },
        { v: { '1.1': [['a4/2', { art: 'mordent' }], ['d5/2', { art: 'fermata' }]], '2.5': ['d3+f#3/2', 'd2+d3/2'] } },
        { time: '5/8', v: { '1.1': [['e5/8', { tempo: ['Più mosso', 'eighth', 184], dyn: 'mf', art: 'staccato' }], ['f#5/8', { art: 'staccato' }], ['g5/8', { art: 'staccato' }], 'b4/8', 'e5/8'], '2.5': ['e3/4.', 'b2/4'] } },
        { v: { '1.1': ['d5/8', 'e5/8', 'f#5/8', 'a4/8', 'd5/8'], '2.5': ['d3/4.', 'a2/4'] } },
        { v: { '1.1': [['c5/8', { wedge: '<' }], 'd5/8', 'e5/8', 'g4/8', ['c5/8', { after: { wedge: '!' } }]], '2.5': ['c3/4.', 'g2/4'] } },
        { v: { '1.1': [['b4/4.', { dyn: 'f' }], 'd#5/4'], '2.5': ['b2/8', 'f#3/8', 'b3/8', 'b2+f#3/4'] } },
        { key: -3, time: '4/4', v: { '1.1': [['eb5/4.', { tempo: ['Tempo I', 'quarter', 76], dyn: 'p' }], 'f5/8', 'g5/2'], '1.2': ['g4/2', 'bb4/2'], '2.5': ['eb3/2', 'g3/2'], '2.6': ['eb2/1'] } },
        { v: { '1.1': [['ab5/4', { slur: 'start' }], 'g5/8', 'f5/8', ['eb5/2', { slur: 'stop' }]], '1.2': ['c5/2', 'g4/2'], '2.5': ['f3/2', 'c3/2'], '2.6': ['ab2/2', 'c2/2'] } },
        { clef: { 2: 'g' }, v: { '1.1': ['d5/8', 'eb5/8', 'f5/8', 'ab5/8', 'g5/4', 'f5/4'], '2.5': ['bb3/8', 'd4/8', 'f4/8', 'd4/8', 'bb3/8', 'eb4/8', 'g4/8', 'eb4/8'] } },
        { v: { '1.1': ['eb5/2', 'd5/2'], '2.5': ['c4/8', 'eb4/8', 'ab4/8', 'eb4/8', 'bb3/8', 'f4/8', 'ab4/8', 'f4/8'] } },
        { clef: { 2: 'f' }, v: { '1.1': [['g4/8', { dyn: 'mp', wedge: '<', tuplet: [3, 2], tupletMark: 'start' }], ['bb4/8', { tuplet: [3, 2] }], ['eb5/8', { tuplet: [3, 2], tupletMark: 'stop' }], ['ab4/8', { tuplet: [3, 2], tupletMark: 'start' }], ['c5/8', { tuplet: [3, 2] }], ['f5/8', { tuplet: [3, 2], tupletMark: 'stop' }], 'g5/2'], '2.5': ['eb3/4', 'f3/4', 'g3/2'] } },
        { v: { '1.1': [['ab5/2', { wedge: '!', dyn: 'f' }], ['g5/4', { art: 'turn' }], 'f5/4'], '1.2': ['c5/2', 'bb4/2'], '2.5': ['ab2/2', 'bb2/2'] } },
        { v: { '1.1': ['eb5/4~', 'eb5/16', 'd5/16', 'eb5/16', 'f5/16', 'g5/4', 'c5/4'], '2.5': ['c3/4', 'g3/4', 'ab2/4', 'eb3/4'] } },
        { v: { '1.1': [['bb4/2', { wedge: '>' }], ['ab4/2', { after: { wedge: '!' } }]], '1.2': ['f4/4', 'eb4/4', 'd4/2'], '2.5': ['bb2/2', 'bb1+bb2/2'] } },
        { v: { '1.1': [['g4/4', { dyn: 'p', italic: 'dolce' }], 'bb4/4', 'eb5/4', 'g5/4'], '2.5': [['eb2/8', { pedal: 'start' }], 'bb2/8', 'g3/8', 'bb2/8', 'eb2/8', 'bb2/8', 'g3/8', ['bb2/8', { after: { pedal: 'stop' } }]] } },
        { v: { '1.1': ['ab5/4', 'f5/4', 'd5/2'], '2.5': [['f2/8', { pedal: 'start' }], 'c3/8', 'ab3/8', 'c3/8', 'bb1/8', 'f2/8', 'ab2/8', ['d3/8', { after: { pedal: 'stop' } }]] } },
        { v: { '1.1': [['eb5/2~', { italic: 'rit.' }], 'eb5/4', 'd5/4'], '1.2': ['bb4/2', 'ab4/2'], '2.5': ['eb3/2', 'f3/2'], '2.6': ['eb2/2', 'bb1/2'] } },
        { v: { '1.1': [['g4+bb4+eb5/1', { dyn: 'pp', art: 'fermata' }]], '2.5': [['eb2+bb2+g3/1', { art: 'fermata' }]] } },
      ],
    }],
  }),

  j3: () => {
    const words = ['O', 'qui-', '-et', 'eve-', '-ning', 'light,', 'come', 'down,', 'and', 'rest', 'up-', '-on', 'the', 'sleep-', '-ing', 'town.'];
    const soprano = [['c5/4.', 'd5/8', 'e5/4', 'd5/4'], ['c5/2', 'g4/2'], ['a4/4', 'b4/4', 'c5/4', 'd5/4'], ['b4/2.', 'r/4'], ['e5/4.', 'd5/8', 'c5/4', 'a4/4'], ['g4/2', 'c5/2'], ['d5/4', 'c5/4', 'c5/4', 'b4/4'], ['c5/1']];
    const alto = [['g4/4', 'g4/4', 'g4/4', 'g4/4'], ['e4/2', 'e4/2'], ['f4/4', 'f4/4', 'g4/4', 'a4/4'], ['g4/2.', 'r/4'], ['g4/4', 'g4/4', 'e4/4', 'f4/4'], ['e4/2', 'g4/2'], ['a4/4', 'g4/4', 'g4/4', 'g4/4'], ['e4/1']];
    const tenor = [['e4/4', 'd4/4', 'c4/4', 'b3/4'], ['c4/2', 'c4/2'], ['c4/4', 'd4/4', 'e4/4', 'd4/4'], ['d4/2.', 'r/4'], ['c4/4', 'b3/4', 'a3/4', 'c4/4'], ['c4/2', 'e4/2'], ['f4/4', 'e4/4', 'd4/4', 'd4/4'], ['c4/1']];
    const bass = [['c3/4', 'b2/4', 'c3/4', 'g3/4'], ['a3/2', 'c3/2'], ['f3/4', 'd3/4', 'c3/4', 'f3/4'], ['g3/2.', 'r/4'], ['c3/4', 'g3/4', 'a3/4', 'f3/4'], ['c3/2', 'c3/2'], ['f3/4', 'c3/4', 'g3/4', 'g2/4'], ['c3/1']];
    const sung = (line, extra = {}) => {
      let index = 0;
      return line.map((bar, number) => bar.map((note, position) => [note, {
        ...(note.startsWith('r') || index >= words.length || position % 2 ? {} : { lyric: [words[index++]] }),
        ...(number === 0 && position === 0 ? extra : {}),
        ...(number === 4 && position === 0 ? { dyn: 'mf' } : {}),
      }]));
    };
    return { sung, soprano, alto, tenor, bass };
  },
  'j3-two-staves': () => {
    const { sung, soprano, alto, tenor, bass } = scores.j3();
    const s = sung(soprano, { tempo: ['Calm', 'quarter', 72], dyn: 'p' });
    return scoreXml({
      title: 'Evening Light',
      parts: [
        { name: 'Soprano Alto', short: 'S. A.', program: 53, bars: s.map((bar, index) => ({ ...(index ? {} : { key: 0, time: '4/4' }), v: { '1.1': bar, '1.2': alto[index] } })) },
        { name: 'Tenor Bass', short: 'T. B.', program: 53, clefs: ['f'], bars: tenor.map((bar, index) => ({ ...(index ? {} : { key: 0, time: '4/4' }), v: { '1.1': bar, '1.2': bass[index] } })) },
      ],
    });
  },
  'j3-four-staves': () => {
    const { sung, soprano, alto, tenor, bass } = scores.j3();
    const voice = (name, short, clef, line, extra) => ({
      name, short, program: 53, clefs: [clef],
      bars: sung(line, extra).map((bar, index) => ({ ...(index ? {} : { key: 0, time: '4/4' }), v: { '1.1': bar } })),
    });
    return scoreXml({
      title: 'Evening Light',
      parts: [
        voice('Soprano', 'S.', 'g', soprano, { tempo: ['Calm', 'quarter', 72], dyn: 'p' }), voice('Alto', 'A.', 'g', alto, { dyn: 'p' }),
        voice('Tenor', 'T.', 'g8', tenor, { dyn: 'p' }), voice('Bass', 'B.', 'f', bass, { dyn: 'p' }),
      ],
    });
  },

  j4: () => {
    const rests = (count) => Array.from({ length: count }, () => ({ v: { '1.1': restBar() } }));
    const time = { key: 0, time: '4/4' };
    const change = { key: 2 };
    return scoreXml({
      title: 'Wind Study',
      parts: [
        { name: 'Flute', short: 'Fl.', program: 74, bars: [
          { ...time, v: { '1.1': [['g5/4.', { tempo: ['Allegretto', 'quarter', 104], dyn: 'mf', slur: 'start' }], 'a5/8', 'b5/4', ['c6/4', { slur: 'stop' }]] } },
          { v: { '1.1': [['d6/8', { art: 'staccato' }], ['c6/8', { art: 'staccato' }], 'b5/8', 'a5/8', 'g5/2'] } },
          { v: { '1.1': [['e5/8', { wedge: '<' }], 'f5/8', 'g5/8', 'a5/8', 'b5/8', 'c6/8', 'd6/8', ['e6/8', { after: { wedge: '!' } }]] } },
          { v: { '1.1': [['c6/2.', { dyn: 'f' }], 'r/4'] } },
          ...rests(4),
          { ...change, v: { '1.1': [['f#5/4', { mark: 'A', dyn: 'p' }], 'a5/4', 'd6/2'] } },
          { v: { '1.1': ['c#6/8', 'b5/8', 'a5/8', 'g5/8', 'f#5/2'] } },
          { v: { '1.1': ['e5/4', 'g5/4', 'b5/4', 'a5/4'] } },
          { v: { '1.1': [['d5/1', { art: 'fermata' }]] } }] },
        { name: 'Clarinet in Bb', short: 'Cl.', program: 72, transpose: [-1, -2], keyShift: 2, bars: [
          { ...time, v: { '1.1': [['f#5/4.', { dyn: 'mf' }], 'g5/8', 'a5/4', 'a5/4'] } },
          { v: { '1.1': ['b5/8', 'a5/8', 'g5/8', 'f#5/8', 'e5/2'] } },
          { v: { '1.1': ['f#4/2', 'b4/2'] } }, { v: { '1.1': ['a4/2.', 'r/4'] } },
          { v: { '1.1': [['d5/8', { dyn: 'mp', text: 'Solo' }], 'e5/8', 'f#5/8', 'a5/8', 'd6/4', 'a5/4'] } }, { v: { '1.1': ['b5/4', 'g5/4', 'e5/2'] } },
          { v: { '1.1': ['a5/8', 'g5/8', 'f#5/8', 'e5/8', 'd5/4', 'c#5/4'] } }, { v: { '1.1': ['d5/1'] } },
          { ...change, v: { '1.1': [['e5/2', { dyn: 'p' }], 'g#5/2'] } }, { v: { '1.1': ['a5/2', 'g#5/2'] } }, { v: { '1.1': ['f#5/2', 'd#5/2'] } },
          { v: { '1.1': [['e5/1', { art: 'fermata' }]] } }] },
        { name: 'Horn in F', short: 'Hn.', program: 61, transpose: [-4, -7], keyShift: 1, bars: [
          ...[{ ...time, v: { '1.1': restBar() } }], ...rests(7),
          { ...change, v: { '1.1': [['e5/2', { dyn: 'p' }], 'c#5/2'] } }, { v: { '1.1': ['b4/2', 'c#5/2'] } }, { v: { '1.1': ['d#5/2', 'b4/2'] } },
          { v: { '1.1': [['a4/1', { art: 'fermata' }]] } }] },
        { name: 'Cello', short: 'Vc.', program: 43, clefs: ['f'], bars: [
          { ...time, v: { '1.1': [['c3/2', { dyn: 'mf' }], 'g3/2'] } }, { v: { '1.1': ['g2/4', 'b2/4', 'c3/2'] } }, { v: { '1.1': ['c3/2', 'g2/2'] } }, { v: { '1.1': ['c3/2.', 'r/4'] } },
          { v: { '1.1': [['c3/1', { dyn: 'p' }]] } }, { v: { '1.1': ['f3/2', 'g3/2'] } }, { v: { '1.1': ['g2/1'] } }, { v: { '1.1': ['c3/1'] } },
          { ...change, v: { '1.1': [['d3/2', { dyn: 'p' }], 'b2/2'] } }, { v: { '1.1': ['g2/2', 'd3/2'] } }, { v: { '1.1': ['g2/2', 'a2/2'] } },
          { v: { '1.1': [['d2/1', { art: 'fermata' }]] } }] },
      ],
    });
  },

  j5: () => {
    // [note, string:fret, extras]; the TAB staff carries the same music.
    const bars = [
      [['e3/8', '4:2', { tempo: ['Folk', 'quarter', 92], dyn: 'mf', finger: 2 }], ['g3/8', '3:0'], ['b3/8', '2:0'], ['e4/8', '1:0'], ['g4/4', '1:3', { finger: 3 }], ['e4/4', '1:0']],
      [['a2/8', '5:0'], ['e3/8', '4:2', { finger: 2 }], ['a3/8', '3:2', { finger: 3 }], ['c4/8', '2:1', { finger: 1 }], ['e4/2', '1:0']],
      [['d4/4', '2:3', { bend: 2 }], ['b3/4', '2:0'], ['a3/8', '3:2', { slur: 'start' }], ['g3/8', '3:0', { slur: 'stop' }], ['e3/4', '4:2']],
      [['g2+b2+d3+g3+b3+g4/1', ['6:3', '5:2', '4:0', '3:0', '2:0', '1:3']]],
      [['c4/8', '2:1'], ['e4/8', '1:0'], ['g4/8', '1:3'], ['a4/8', '1:5'], ['g4/4', '1:3', { bend: 1 }], ['e4/4', '1:0']],
      [['d3/8', '4:0'], ['a3/8', '3:2'], ['d4/8', '2:3'], ['f#4/8', '1:2'], ['a4/2', '1:5']],
      [['b2/4', '5:2'], ['d#4/4', '2:4'], ['b3/8', '2:0'], ['a3/8', '3:2'], ['f#3/4', '4:4']],
      [['e2+b2+e3+g3+b3+e4/1', ['6:0', '5:2', '4:2', '3:0', '2:0', '1:0'], { art: 'fermata' }]],
    ];
    return scoreXml({
      title: 'Porch Study',
      parts: [{
        name: 'Guitar', short: 'Gtr.', program: 26, clefs: ['g8', 'tab'], tab: true, capo: 2,
        bars: bars.map((bar, index) => ({
          ...(index ? {} : { key: 1, time: '4/4' }),
          v: {
            '1.1': bar.map(([note, , extra]) => [note, { ...extra, bend: undefined }]),
            '2.5': bar.map(([note, fret, extra]) => [note, { fret, bend: extra?.bend }]),
          },
        })),
      }],
    });
  },

  j6: () => {
    const lines = [
      ['Flute', 'Fl.', 74, 'g', 1], ['Oboe', 'Ob.', 69, 'g', 0], ['Clarinet in Bb', 'Cl.', 72, 'g', 0, [-1, -2], 2], ['Bassoon', 'Bsn.', 71, 'f', -2],
      ['Horn in F', 'Hn.', 61, 'g', 0, [-4, -7], 1], ['Trumpet', 'Tpt.', 57, 'g', 0], ['Trombone', 'Tbn.', 58, 'f', -2], ['Violin 1', 'Vln. 1', 41, 'g', 1],
      ['Violin 2', 'Vln. 2', 41, 'g', 0], ['Viola', 'Vla.', 42, 'c', -1], ['Cello', 'Vc.', 43, 'f', -2], ['Double Bass', 'Db.', 44, 'f', -2],
    ];
    const patterns = [
      ['c4/8', 'd4/8', 'e4/8', 'g4/8', 'a4/4', 'g4/4'], ['e4/4', 'g4/4', 'c5/2'], ['a4/8', 'g4/8', 'f4/8', 'e4/8', 'd4/4', 'g4/4'], ['c5/2', 'b4/2'],
      ['g4/16', 'a4/16', 'b4/16', 'c5/16', 'd5/8', 'b4/8', 'g4/2'], ['f4/4.', 'e4/8', 'd4/2'],
    ];
    return scoreXml({
      title: 'Large Study',
      parts: lines.map(([name, short, program, clef, octave, transpose, keyShift], line) => ({
        name, short, program, clefs: [clef], transpose, keyShift,
        bars: Array.from({ length: 120 }, (_, bar) => {
          const silent = (Math.floor(bar / 8) + line) % 5 === 4;
          const notes = silent ? restBar() : patterns[(bar * 5 + line * 2) % patterns.length].map((note) => shift(note, octave));
          if (!silent && bar % 8 === 0) {
            notes[0] = [notes[0], { dyn: ['p', 'mf', 'f', 'mp'][(bar / 8) % 4], ...(line === 0 ? { mark: String.fromCharCode(65 + bar / 8), ...(bar ? {} : { tempo: ['Allegro', 'quarter', 120] }) } : {}) }];
          }
          return { ...(bar ? {} : { key: 0, time: '4/4' }), v: { '1.1': notes } };
        }),
      })),
    });
  },

  // --- one small score per row ---------------------------------------------------------------------
  'mu1-chord-degrees': () => scoreXml({
    title: 'Chord Alterations',
    parts: [{ name: 'Piano', bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c5/2', { harmony: chords.C7b9 }], ['d5/2', { harmony: chords.D7s9 }]] } },
      { v: { '1.1': [['eb5/2', { harmony: chords.Eb7s11 }], ['c5/2', { harmony: chords.Am7b5 }]] } },
      { v: { '1.1': [['g4/2', { harmony: C('G', 'dominant-ninth', '9b5', { degrees: [[5, -1, 'alter']] }) }], ['c5/2', { harmony: C('C', 'major', 'add9', { degrees: [[9, 0, 'add']] }) }]] } },
      { v: { '1.1': [['f4/1', { harmony: C('F', 'dominant', '7b9#11', { degrees: [[9, -1, 'add'], [11, 1, 'add']] }) }]] } }] }],
  }),
  'mu2-chord-between-notes': () => scoreXml({
    title: 'Chords between the Notes',
    parts: [{ name: 'Piano', bars: [
      { key: 0, time: '4/4', v: { '1.1': [['d5/2.', { harmony: chords.Gm7, harmonyAt: [[chords.C7, 2]] }], 'c5/4'] } },
      { v: { '1.1': [['a4/1', { harmony: chords.F, harmonyAt: [[chords.Dm7, 1], [chords.Gm7, 2], [chords.C7, 3]] }]] } },
      { v: { '1.1': ['f4/4', 'g4/4', ['a4/2', { harmony: chords.F6 }]] } }, { v: { '1.1': [['f4/1', { harmony: chords.F }]] } }] }],
  }),
  'mu5-suspended': () => scoreXml({
    title: 'Suspended Chords',
    parts: [{ name: 'Piano', bars: [
      { key: 0, time: '4/4', v: { '1.1': [['f4/2', { harmony: chords.C7sus4 }], ['e4/2', { harmony: chords.C7 }]] } },
      { v: { '1.1': [['g4/2', { harmony: C('D', 'suspended-fourth', 'sus4') }], ['e4/2', { harmony: C('D', 'suspended-second', 'sus2') }]] } }] }],
  }),
  'mu6-text-styles': () => scoreXml({
    title: 'Text Styles',
    parts: [{ name: 'Piano', bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c5/2', { tempo: ['Largo', 'quarter', 50], dyn: 'p' }], ['e5/2', { italic: 'dolce' }]] } },
      { v: { '1.1': [['g5/2', { bold: 'Tutti' }], ['e5/2', { text: 'pizz.' }]] } }, { v: { '1.1': [['c5/1', { italic: 'rit.' }]] } }] }],
  }),
  'mu7-multiple-rest': () => scoreXml({
    title: 'Long Rests',
    parts: [{ name: 'Horn', program: 61, bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c5/1', { dyn: 'mf' }]] } }, { multiRest: 6, v: { '1.1': restBar() } }, ...Array.from({ length: 5 }, () => ({ v: { '1.1': restBar() } })),
      { v: { '1.1': [['g4/4', { mark: 'A' }], 'c5/4', 'e5/2'] } }, { v: { '1.1': ['c5/1'] } }] }],
  }),
  'mu13-bar-rests': () => scoreXml({
    title: 'Bar Rests',
    parts: [{ name: 'Oboe', program: 69, bars: [
      { key: 0, time: '5/4', v: { '1.1': [['c5/2.', { dyn: 'mf' }], 'e5/2'] } }, { v: { '1.1': restBar('5/4') } },
      { time: '7/8', v: { '1.1': ['g5/8', 'f5/8', 'e5/8', 'd5/4', 'c5/4'] } }, { v: { '1.1': restBar('7/8') } },
      { time: '3/4', v: { '1.1': restBar('3/4') } }, { v: { '1.1': ['c5/2.'] } }] }],
  }),
  'pg1-tempo': () => scoreXml({
    title: 'Tempo Marks',
    parts: [{ name: 'Piano', bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c5/2', { tempo: ['Allegro', 'quarter', 96] }], 'e5/2'] } }, { v: { '1.1': [['g5/1', { italic: 'rit.' }]] } },
      { time: '6/8', v: { '1.1': [['c5/4.', { tempo: ['', 'quarter.', 60] }], 'g4/4.'] } }, { v: { '1.1': ['c5/2.'] } }] }],
  }),
  'pg2-pg3-beams': () => scoreXml({
    title: 'Beam Groups',
    parts: [{ name: 'Piano', bars: [
      { key: 0, time: '4/4', v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'f5/8', 'g5/8', 'f5/8', 'e5/8', 'd5/8'] } },
      { v: { '1.1': ['c5/16', 'd5/16', 'e5/16', 'f5/16', 'g5/16', 'f5/16', 'e5/16', 'd5/16', 'c5/16', 'd5/16', 'e5/16', 'f5/16', 'g5/8', 'e5/8'] } },
      { time: '3/4', v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'f5/8', 'g5/8', 'e5/8'] } }, { time: '2/4', v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'c5/8'] } },
      { time: '6/8', v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'f5/8', 'e5/8', 'd5/8'] } }, { time: '3/8', v: { '1.1': ['c5/8', 'd5/8', 'e5/8'] } },
      { time: '5/8', v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'f5/8', 'e5/8'] } }, { time: '7/8', v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'f5/8', 'e5/8', 'd5/8', 'c5/8'] } },
      { time: '4/4', v: { '1.1': ['c5/8', 'r/8', 'e5/8', 'f5/8', 'g5/4', 'e5/8.', 'd5/16'] } }] }],
  }),
  'pg4-lines-to-barline': () => scoreXml({
    title: 'Lines to the Barline',
    parts: [{ name: 'Piano', clefs: ['g', 'f'], bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c5/4', { dyn: 'p', wedge: '<' }], 'd5/4', 'e5/4', ['f5/4', { after: { wedge: '!' } }]], '2.5': [['c3/2', { pedal: 'start' }], ['g3/2', { after: { pedal: 'stop' } }]] } },
      { v: { '1.1': [['g5/4', { dyn: 'f', wedge: '>' }], 'f5/4', 'e5/4', ['d5/4', { after: { wedge: '!' } }]], '2.5': [['c3/2', { pedal: 'start' }], ['g2/2', { after: { pedal: 'stop' } }]] } },
      { v: { '1.1': [['c6/4', { dyn: 'p', ottava: 'down' }], 'd6/4', 'e6/4', ['f6/4', { after: { ottava: 'stop' } }]], '2.5': ['c3/1'] } },
      { v: { '1.1': [['c5/1', { slur: ['start'] }]], '2.5': ['g2/1'] } }, { v: { '1.1': [['e5/1', { slur: ['stop'] }]], '2.5': ['c3/1'] } }] }],
  }),
  'pg5-two-voices': () => scoreXml({
    title: 'Two Voices',
    parts: [{ name: 'Choir', program: 53, bars: [
      { key: 0, time: '4/4', v: { '1.1': ['c5/4.', 'd5/8', 'e5/4', 'd5/4'], '1.2': ['g4/4', 'g4/4', 'g4/4', 'g4/4'] } },
      { v: { '1.1': ['c5/8', 'd5/8', 'e5/8', 'f5/8', 'g5/2'], '1.2': ['e4/2', 'e4/8', 'd4/8', 'c4/8', 'b3/8'] } },
      { v: { '1.1': ['e5/2.', 'd5/4'], '1.2': ['c5/4', 'b4/4', 'a4/4', 'g4/4'] } }, { v: { '1.1': ['c5/1'], '1.2': ['e4/2', 'e4/2'] } }] }],
  }),
  'pg6-bar-numbers': () => scoreXml({
    title: 'Bar Numbers',
    parts: [{ name: 'Flute', program: 74, bars: Array.from({ length: 24 }, (_, index) => ({ ...(index ? {} : { key: 0, time: '4/4' }), v: { '1.1': [['c5/4', 'd5/4', 'e5/4', 'g5/4'], ['g5/8', 'f5/8', 'e5/8', 'd5/8', 'c5/2']][index % 2] } })) }],
  }),
  'pg7-chord-symbols': () => scoreXml({
    title: 'Chord Symbols',
    parts: [{ name: 'Piano', bars: [
      { key: -2, time: '4/4', v: { '1.1': [['bb4/2', { harmony: chords.Bb }], ['eb5/2', { harmony: chords.Ebmaj7 }]] } }, { v: { '1.1': [['f#5/2', { harmony: C('F#', 'half-diminished', 'm7b5') }], ['f5/2', { harmony: chords.F6 }]] } },
      { v: { '1.1': [['d5/2', { harmony: chords.Bb_D }], ['c5/2', { harmony: chords.Cm7 }]] } }, { v: { '1.1': [['c#5/2', { harmony: C('C#', 'diminished-seventh', 'dim7') }], ['bb4/2', { harmony: C('Bb', 'augmented', 'aug') }]] } }] }],
  }),
  'pg9-crowded': () => scoreXml({
    title: 'Crowded Marks',
    parts: [{ name: 'Voice', program: 53, bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c6/2~', { tempo: ['Swing', 'quarter', 140], mark: 'A', segno: '', harmony: chords.Cmaj7, lyric: ['Through'] }], 'c6/4', ['b5/4', { harmony: chords.G7, lyric: ['all'] }]] } },
      { v: { '1.1': [['a5/2', { harmony: chords.F6, toCoda: '', lyric: ['ex-'] }], ['g5/2', { harmony: chords.C7, lyric: ['-traor-'] }]] } },
      { v: { '1.1': [['a5/8', { harmony: chords.F, art: 'accent', lyric: ['-di-'] }], ['b5/8', { lyric: ['-na-'] }], ['c6/8', { harmony: chords.Dm7, lyric: ['-ri-'] }], ['d6/8', { lyric: ['-ly'] }], ['e6/2', { harmony: chords.G7, dsAlCoda: '', lyric: ['strengths'] }]], }, endBar: 'light-light' },
      { system: true, v: { '1.1': [['c6/1', { mark: 'B', coda: '', harmony: chords.Cmaj7, art: 'fermata', lyric: ['go'] }]] } }] }],
  }),
  'pg11-dynamics': () => scoreXml({
    title: 'Dynamics in a Line',
    parts: [{ name: 'Piano', clefs: ['g', 'f'], bars: [
      { key: 0, time: '4/4', v: { '1.1': [['c5/4', { dyn: 'p' }], ['e5/4', { wedge: '<' }], 'g5/4', 'b5/4'], '2.5': ['c3/1'] } },
      { v: { '1.1': [['c6/4', { wedge: '!', dyn: 'f' }], ['g5/4', { wedge: '>' }], 'c5/4', 'c4/4'], '2.5': ['g2/1'] } },
      { v: { '1.1': [['a3/2', { wedge: '!', dyn: 'p' }], ['e5/2', { dyn: 'mp' }]], '2.5': ['a2/1'] } }, { v: { '1.1': [['c5/1', { dyn: 'pp' }]], '2.5': ['c3/1'] } }] }],
  }),
  'wf36-clefs': () => scoreXml({
    title: 'Clefs',
    parts: [{ name: 'Bassoon', program: 71, clefs: ['g8va'], bars: [
      ['g8va', 'b5'], ['g15ma', 'b6'], ['g8', 'b3'], ['g15mb', 'b2'], ['c4_8', 'a2'], ['c1', 'g4'], ['c5', 'f3'], ['f8va', 'd4'], ['f8', 'd2'], ['f15ma', 'd5'], ['f15mb', 'd1'], ['f', 'd3'],
    ].map(([clef, pitch], index) => ({ ...(index ? { clef: { 1: clef } } : { key: 0, time: '4/4' }), ...(index % 4 === 0 && index ? { system: true } : {}), v: { '1.1': Array(4).fill(`${pitch}/4`) } })) }],
  }),
};
const NOT_COMMITTED = new Set(['j6']);
const HELPERS = new Set(['j3']);

export const corpusNames = Object.keys(scores).filter((name) => !HELPERS.has(name) && !NOT_COMMITTED.has(name));

export function buildCorpusScore(name) {
  return scores[name]();
}

export function museScorePath() {
  const known = [process.env.MUSESCORE_CLI, '/Applications/MuseScore 4.app/Contents/MacOS/mscore', '/usr/bin/mscore', '/usr/bin/musescore4', '/usr/bin/musescore'];
  return known.find((candidate) => candidate && existsSync(candidate)) ?? null;
}

/**
 * Lets one MuseScore do every conversion: `[{ in, out }]`, the kind of file decides what is written.
 * It can end with an error code after it has written the files, so the files decide.
 */
export function runMuseScore(jobs, { dpi = 110 } = {}) {
  const program = museScorePath();
  if (!program) throw new Error('MuseScore 4 was not found; set MUSESCORE_CLI.');
  const directory = mkdtempSync(path.join(tmpdir(), 'nex-note-musescore-'));
  try {
    const list = path.join(directory, 'jobs.json');
    writeFileSync(list, JSON.stringify(jobs));
    spawnSync(program, ['-r', String(dpi), '-j', list], { stdio: 'ignore', timeout: 300_000 });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function normalizeExport(xml) {
  // The date changes on every run and says nothing.
  return xml.replace(/\s*<encoding-date>[^<]*<\/encoding-date>/, '');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const outIndex = args.indexOf('--out');
  const directory = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : path.join(root, 'test/fixtures/page-corpus');
  const wanted = args.filter((arg, index) => !arg.startsWith('--') && (outIndex < 0 || index !== outIndex + 1));
  const names = wanted.length ? wanted : corpusNames;
  mkdirSync(directory, { recursive: true });
  const fileOf = (name, suffix) => path.join(directory, `${name}${suffix}`);
  for (const name of names) writeFileSync(fileOf(name, '.musicxml'), buildCorpusScore(name));
  if (!args.includes('--no-musescore')) {
    runMuseScore(names.map((name) => ({ in: fileOf(name, '.musicxml'), out: fileOf(name, '.musescore.musicxml') })));
    for (const name of names) {
      const exported = fileOf(name, '.musescore.musicxml');
      if (!existsSync(exported)) throw new Error(`MuseScore wrote nothing for ${name}`);
      writeFileSync(exported, normalizeExport(readFileSync(exported, 'utf8')));
    }
  }
  console.log(`wrote ${names.length} scores: ${names.join(', ')}`);
}
