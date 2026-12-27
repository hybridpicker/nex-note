import { readFileSync } from 'node:fs';

import { palette, text, type KeyScript } from './reference-tasks.ts';
import { summarizeScore } from './score-summary.ts';

/*
 * Jobs J1 to J5 of docs/first-class-editor-prompt.md as keys alone, for Nex Note and for MuseScore Studio 4
 * (gate 5). Both scripts are built from the end score of the page corpus by the same steps, so that
 * they differ only where the programs do:
 *
 * - The notes take the same keys in both: value, dot, accidental, letter, octave, tone above, triplet, tie.
 * - A mark with a key of its own in MuseScore (`shortcuts.xml`, v4.6.0) is that key, the text and Escape. What
 *   MuseScore reaches through its palettes is counted as in `reference-tasks.ts`.
 * - MuseScore's dialogs are counted with one key for a step from field to field, and its commands
 *   without a key (Replace instrument, Explode) with three. Both are assumed and favour MuseScore.
 */

export type JobId = 'J1' | 'J2' | 'J3' | 'J4' | 'J5';
export interface JobKeys {
  id: JobId;
  /** The file of the end score, which starts as an empty app. */
  end: string;
  nex: KeyScript;
  musescore: KeyScript;
}

const fixture = (name: string) => readFileSync(`test/fixtures/page-corpus/${name}.musicxml`, 'utf8');
const times = (count: number, token: string): KeyScript => Array.from({ length: Math.max(0, count) }, () => token);

type Program = 'nex' | 'musescore';
const both = (build: (program: Program) => KeyScript) => ({ nex: build('nex'), musescore: build('musescore') });

// ---------------------------------------------------------------------------------------------
// Notes

interface Tone { letter: string; alter: number; octave: number }
interface Note { bar: number; beat: number; tones: Tone[]; value: string; dotted: boolean; triplet: boolean; tied: boolean }

const VALUE: Record<string, string> = { whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3' };
const STEP = 'CDEFGAB';
const place = (tone: { letter: string; octave: number }) => tone.octave * 7 + STEP.indexOf(tone.letter);
const SHARPS = 'FCGDAEB';
const inKey = (fifths: number, letter: string) => (fifths > 0 && SHARPS.indexOf(letter) < fifths ? 1 : fifths < 0 && SHARPS.indexOf(letter) >= 7 + fifths ? -1 : 0);

/** The notes of a voice from the summary of a score; grace notes are left out, they come with the marks. */
function notesOf(lines: string[], staff: string, voice: number): Note[] {
  const notes: Note[] = [];
  let tied = false;
  for (const line of lines) {
    if (!line.startsWith(`${staff}m`)) continue;
    const [, bar, beat, added, name, value, dot, marks] = new RegExp(`^m(\\d+) v${voice} @([\\d.]+) (\\+?)(rest|[A-G][#b]*\\d) (\\w+)(\\.?)(.*)$`).exec(line.slice(staff.length)) ?? [];
    if (!bar || marks!.includes('grace')) continue;
    const [, letter, sign, octave] = /^([A-G])([#b]*)(\d)$/.exec(name!) ?? [];
    const tone = letter ? { letter, alter: sign!.startsWith('b') ? -sign!.length : sign!.length, octave: Number(octave) } : null;
    if (added) { notes.at(-1)!.tones.push(tone!); continue; }
    notes.push({ bar: Number(bar), beat: Number(beat), tones: tone ? [tone] : [], value: value!, dotted: dot === '.', triplet: marks!.includes('3:2'), tied });
    tied = marks!.includes('tie');
  }
  return notes;
}

/** Key signature of a staff at a bar. */
function keyAt(lines: string[], staff: string, bar: number) {
  let fifths = 0;
  for (const line of lines) {
    const [, at, key] = new RegExp(`^${staff}m(\\d+) key (-?\\d+)$`).exec(line) ?? [];
    if (at && Number(at) <= bar) fifths = Number(key);
  }
  return fifths;
}

const TREBLE_MIDDLE = place({ letter: 'B', octave: 4 });
const BASS_MIDDLE = place({ letter: 'D', octave: 3 });
/** A guitar sounds an octave below its clef, and the summary names what sounds. */
const GUITAR_MIDDLE = place({ letter: 'B', octave: 3 });

/**
 * A voice in note input, from `n` to the last note. A letter goes to the octave nearest to the lowest
 * note of the chord before, or to the middle line of the clef. `goTo` leads over bars that are left out.
 */
function write(notes: Note[], where: { voice?: number; middle: number; key: (bar: number) => number; goTo: (bar: number) => KeyScript; lower?: number }): KeyScript {
  const out: KeyScript = [];
  let bar = -1;
  let value = '';
  let before = where.middle;
  let inTriplet = 0;
  let accidentals = new Map<number, number>();
  for (const note of notes) {
    if (note.bar !== bar && note.bar !== bar + 1) {
      if (bar > 0) out.push('Escape');
      out.push(...where.goTo(note.bar), 'n', ...((where.voice ?? 1) > 1 ? [`Cmd+Alt+${where.voice}`] : []));
      value = '';
    }
    if (note.bar !== bar) accidentals = new Map();
    bar = note.bar;
    if (note.triplet) {
      // A triplet is named by its whole length: a quarter, then three eighths.
      if (inTriplet % 3 === 0) out.push('5', 'Cmd+3');
      inTriplet += 1;
      value = '';
    } else {
      inTriplet = 0;
      const wanted = `${VALUE[note.value]}${note.dotted ? '.' : ''}`;
      if (wanted !== value) out.push(...wanted);
      value = wanted;
    }
    if (note.tones.length === 0) { out.push('0'); continue; }
    if (note.tied) { out.push('t'); continue; }
    const root = note.tones[0]!;
    const wanted = place(root) - (where.lower ?? 0);
    if (!where.lower) {
      const given = accidentals.get(wanted) ?? inKey(where.key(note.bar), root.letter);
      if (root.alter !== given) { out.push(root.alter > 0 ? '+' : root.alter < 0 ? '-' : '='); accidentals.set(wanted, root.alter); }
    }
    out.push(STEP[((wanted % 7) + 7) % 7]!.toLowerCase());
    const reached = before + ((((wanted - before + 3) % 7) + 7) % 7) - 3;
    out.push(...times((wanted - reached) / 7, 'Cmd+ArrowUp'), ...times((reached - wanted) / 7, 'Cmd+ArrowDown'));
    before = wanted;
    for (let index = 1; index < note.tones.length; index += 1) out.push(`Alt+${place(note.tones[index]!) - place(note.tones[index - 1]!) + 1}`);
  }
  return [...out, 'Escape'];
}

// ---------------------------------------------------------------------------------------------
// Ways and marks

const down = (staves: number) => times(staves, 'Alt+ArrowDown');
/** To the first note of a bar on the same staff. MuseScore's search is taken to stay on the staff as well. */
const find = (program: Program, bar: number): KeyScript => ['Cmd+f', ...text(String(bar)), ...(program === 'nex' ? ['Enter'] : []), 'Escape'];
/** From the first note of a bar to that of a later one, on the same staff. */
const onward = (program: Program, here: number, to: number): KeyScript => {
  const steps = times(to - here, 'Cmd+ArrowRight');
  const found = find(program, to);
  return to >= here && steps.length <= found.length ? steps : found;
};
/** To the first note of a bar from anywhere: the beginning, down to the staff, on to the bar. */
const from = (program: Program, bar: number, below = 0): KeyScript => ['Cmd+Home', ...down(below), ...onward(program, 1, bar)];

/** Kinds of marks with a field of their own: Nex Note's key, and MuseScore's key or palette. */
const FIELDS = {
  tempo: ['Alt+Shift+t', 'Alt+Shift+t'], dynamic: ['Alt+Shift+d', 'Cmd+d'], rehearsal: ['Cmd+m', 'Cmd+m'], words: ['Cmd+t', 'Cmd+t'], expression: ['Cmd+e', 'Cmd+e'],
  repeat: ['Alt+Shift+r', null], key: ['Alt+Shift+k', null], time: ['Alt+Shift+m', null], clef: ['Alt+Shift+c', null], line: ['Alt+Shift+o', null], capo: ['Alt+Shift+x', null],
} as const;
const mark = (program: Program, kind: keyof typeof FIELDS, content: string, inPalette = content): KeyScript => {
  const [nex, musescore] = FIELDS[kind];
  if (program === 'nex') return [nex, ...text(content), 'Enter'];
  return musescore ? [musescore, ...text(content), 'Escape'] : palette(inPalette);
};
/** A mark without a key: Nex Note's search of commands, MuseScore's palette search. */
const named = (program: Program, name: string, inPalette = name): KeyScript => (program === 'nex' ? ['Cmd+Shift+k', ...text(name), 'Enter'] : palette(inPalette));

interface Stop { bar: number; do: (program: Program) => KeyScript; /** The way back is unknown afterwards: a range, or another note. */ away?: boolean }
/** Goes through marks in the order of the bars, on one staff that lies `below` steps under the first. */
const tour = (program: Program, stops: Stop[], below = 0): KeyScript => {
  let at: number | null = null;
  return stops.flatMap((stop, index) => {
    const way = index === 0 ? from(program, stop.bar, below) : at === null ? find(program, stop.bar) : onward(program, at, stop.bar);
    at = stop.away ? null : stop.bar;
    return [...way, ...stop.do(program)];
  });
};

/** The New Score dialog: instruments, then title, key and number of bars. */
const newScore = (program: Program, instruments: string[], title: string, bars: number, key?: string): KeyScript => {
  const tabs = (count: number) => times(program === 'nex' ? count : 1, 'Tab');
  return [
    'Cmd+n', ...instruments.flatMap((name) => [...text(name), 'Enter']), 'Enter', ...text(title),
    // Title, composer, subtitle, lyricist, copyright, key, beats, beat value, tempo, its unit, shown or not, bars.
    ...(key ? [...tabs(5), ...text(key), ...tabs(6)] : tabs(11)), ...text(String(bars)), 'Cmd+Enter',
  ];
};

// ---------------------------------------------------------------------------------------------
// J1: lead sheet

function j1(program: Program): KeyScript {
  const lines = summarizeScore(fixture('j1'));
  // Note input starts at the first beat, which is selected in a new score.
  const music = write(notesOf(lines, '', 1), { middle: TREBLE_MIDDLE, key: (bar) => keyAt(lines, '', bar), goTo: () => [] });

  const harmonies = lines.flatMap((line) => { const [, bar, beat, name] = /^m(\d+) @([\d.]+) harmony (.+)$/.exec(line) ?? []; return bar ? [{ bar: Number(bar), beat: Number(beat), name: name! }] : []; });
  const chords: KeyScript = ['Cmd+Home', 'Cmd+k'];
  harmonies.forEach((chord, index) => {
    chords.push(...text(chord.name));
    const next = harmonies[index + 1];
    // Half a bar further is Cmd+6, the next bar Tab.
    if (next) chords.push(...(next.bar === chord.bar ? ['Cmd+6'] : times(next.bar - chord.bar, 'Tab')));
  });
  // Enter keeps the last one, Escape takes it back.
  chords.push('Enter', 'Escape');

  const verse = (number: number) => lines.flatMap((line) => {
    const [, syllable, position] = new RegExp(`^lyric ${number} \\S+ "([^"]*)" (\\w+)`).exec(line) ?? [];
    return syllable === undefined ? [] : [`${syllable}${position === 'begin' || position === 'middle' ? '-' : ' '}`];
  }).join('').trimEnd();
  const words = [1, 2].flatMap((number) => ['Cmd+Home', 'ArrowRight', 'Cmd+l', ...text(verse(number)), 'Enter', 'Escape']);

  const jump = (content: string, inPalette: string) => (which: Program) => mark(which, 'repeat', content, inPalette);
  const marks = tour(program, [
    { bar: 1, do: (which) => [...mark(which, 'tempo', 'Medium Swing q=132'), ...mark(which, 'rehearsal', 'A'), ...jump('|:', 'left repeat')(which), ...jump('segno', 'segno')(which)] },
    { bar: 5, do: (which) => mark(which, 'rehearsal', 'B') },
    { bar: 8, do: jump('To Coda', 'to coda') },
    { bar: 9, do: (which) => [...times(2, 'Shift+ArrowRight'), ...jump('1.', 'prima')(which)], away: true },
    { bar: 10, do: jump(':|', 'right repeat') },
    { bar: 11, do: (which) => [...times(2, 'Cmd+Shift+ArrowRight'), ...jump('2.-', 'seconda')(which)], away: true },
    { bar: 13, do: (which) => mark(which, 'rehearsal', 'C') },
    { bar: 16, do: (which) => [...jump('||', 'double bar')(which), ...jump('D.S. al Coda', 'd.s. al coda')(which)] },
    { bar: 17, do: jump('coda', 'coda') },
    { bar: 20, do: (which) => [...jump('|]', 'final bar')(which), ...named(which, 'fermata')] },
  ]);
  return [...newScore(program, ['soprano'], 'Evening Study', 20, 'Bb'), ...music, ...chords, ...words, ...marks];
}

// ---------------------------------------------------------------------------------------------
// J2: piano study

function j2(program: Program): KeyScript {
  const lines = summarizeScore(fixture('j2'));
  const key = (bar: number) => keyAt(lines, 's1 ', bar);
  const voice = (staff: 1 | 2, number: 1 | 2, below: number) => write(notesOf(lines, `s${staff} `, number), {
    voice: number, middle: staff === 1 ? TREBLE_MIDDLE : BASS_MIDDLE, key, goTo: (bar) => from(program, bar, below),
  });
  /** A range over whole bars. */
  const bars = (count: number) => times(count, 'Cmd+Shift+ArrowRight');
  const pedals = tour(program, [1, 5, 21, 22].map((bar) => ({ bar, do: (which: Program) => [...bars(1), ...mark(which, 'line', 'ped', 'pedal')], away: true })), 1);
  const dynamic = (content: string) => (which: Program) => mark(which, 'dynamic', content);
  return [
    ...newScore(program, ['piano'], 'Study in Two Voices', 24, 'G m'),
    ...tour(program, [
      { bar: 9, do: (which) => mark(which, 'time', '5/8') },
      { bar: 13, do: (which) => [...mark(which, 'key', 'Eb'), ...mark(which, 'time', '4/4')] },
    ]),
    ...tour(program, [{ bar: 15, do: (which) => mark(which, 'clef', 'treble') }, { bar: 17, do: (which) => mark(which, 'clef', 'bass') }], 1),
    ...voice(1, 1, 0), ...voice(2, 1, 1), ...pedals, ...voice(2, 2, 1),
    // The marks of the upper staff, while it has one voice.
    ...tour(program, [
      { bar: 1, do: (which) => [...mark(which, 'tempo', 'Andante q=76'), ...dynamic('p')(which), ...times(3, 'Shift+ArrowRight'), 's'], away: true },
      { bar: 2, do: () => [...bars(1), '<'], away: true },
      { bar: 2, do: () => [...times(5, 'Shift+ArrowRight'), 's'], away: true },
      { bar: 3, do: (which) => [...dynamic('mf')(which), ...times(5, 'ArrowRight'), ...named(which, 'trill')], away: true },
      { bar: 4, do: () => [...bars(1), '>'], away: true },
      { bar: 5, do: (which) => [...dynamic('pp')(which), ...bars(2), ...mark(which, 'line', '8va')], away: true },
      { bar: 7, do: (which) => ['Shift+v', 'ArrowRight', ...dynamic('mp')(which), 'ArrowLeft', '/', 'Alt+Shift+ArrowDown'], away: true },
      { bar: 8, do: (which) => [...named(which, 'mordent'), 'ArrowRight', ...named(which, 'fermata')], away: true },
      { bar: 9, do: (which) => [...mark(which, 'tempo', 'Più mosso e=184'), ...dynamic('mf')(which), ...times(2, 'Shift+ArrowRight'), 'Shift+s'], away: true },
      { bar: 11, do: () => [...bars(1), '<'], away: true },
      { bar: 12, do: dynamic('f') },
      { bar: 13, do: (which) => [...mark(which, 'tempo', 'Tempo I q=76'), ...dynamic('p')(which)] },
      { bar: 14, do: () => [...times(3, 'Shift+ArrowRight'), 's'], away: true },
      { bar: 17, do: (which) => [...dynamic('mp')(which), ...bars(1), '<'], away: true },
      { bar: 18, do: (which) => [...dynamic('f')(which), 'ArrowRight', ...named(which, 'turn')], away: true },
      { bar: 20, do: () => [...bars(1), '>'], away: true },
      { bar: 21, do: (which) => [...dynamic('p')(which), ...mark(which, 'expression', 'dolce')] },
      { bar: 23, do: (which) => mark(which, 'expression', 'rit.') },
      { bar: 24, do: (which) => [...dynamic('pp')(which), ...named(which, 'fermata'), ...times(3, 'Alt+ArrowDown'), ...named(which, 'fermata')], away: true },
      // The bars of 5/8 made the score two bars longer; the final barline comes back with the end.
      { bar: 25, do: () => [...bars(2), 'Cmd+Delete'], away: true },
    ]),
    ...voice(1, 2, 0),
  ];
}

// ---------------------------------------------------------------------------------------------
// J3: choir

function j3(program: Program): KeyScript {
  const lines = summarizeScore(fixture('j3-two-staves'));
  // The second staff lies one step down while the first has one voice, two when it has two.
  const voice = (part: 1 | 2, number: 1 | 2, below: number) => write(notesOf(lines, `P${part} `, number), {
    voice: number, middle: part === 1 ? TREBLE_MIDDLE : BASS_MIDDLE, key: () => 0, goTo: (bar) => from(program, bar, below),
  });
  const open = summarizeScore(fixture('j3-four-staves'));
  /** The words of a part; Space passes a note that carries none. */
  const sung = (part: 1 | 3 | 4) => {
    const lyrics = new Map(open.flatMap((line) => {
      const [, at, syllable, position] = new RegExp(`^lyric 1 \\S+@P${part} m(\\S+) "([^"]*)" (\\w+)`).exec(line) ?? [];
      return at ? [[at, `${syllable}${position === 'begin' || position === 'middle' ? '-' : ' '}`] as const] : [];
    }));
    return text(notesOf(open, `P${part} `, 1).filter((note) => note.tones.length > 0).map((note) => lyrics.get(`${note.bar}:${note.beat}`) ?? ' ').join('').trimEnd());
  };
  const replace = program === 'nex'
    ? [...named(program, 'instruments'), ...text('alto'), 'Enter', 'ArrowDown', 'Enter', ...text('tenor'), 'Enter', ...text('bass'), 'Enter', 'Cmd+Enter']
    : [...times(3, 'Tab'), 'ArrowDown', ...times(3, 'Enter'), ...text('tenor'), 'Enter', 'i', ...text('bass'), 'Enter', ...text('alto'), 'Enter', 'Cmd+Enter', ...times(3, 'Alt+ArrowUp')];
  const spread = [0, 2].flatMap((staff) => [...from(program, 1, staff === 0 ? 0 : 3), 'Cmd+Shift+End', ...(program === 'nex' ? named(program, 'spread') : times(3, 'Tab'))]);
  return [
    ...newScore(program, ['soprano', 'bass'], 'Evening Song', 8),
    ...voice(1, 1, 0), ...voice(2, 1, 1), ...voice(2, 2, 1), ...voice(1, 2, 0),
    'Cmd+Home', 'Cmd+l', ...sung(1), 'Enter', 'Escape',
    ...tour(program, [
      { bar: 1, do: (which) => [...mark(which, 'tempo', 'Calm q=72'), ...mark(which, 'dynamic', 'p')] },
      { bar: 5, do: (which) => mark(which, 'dynamic', 'mf') },
      { bar: 8, do: (which) => mark(which, 'repeat', '|]', 'final bar') },
    ]),
    ...replace, ...spread,
    // Tenor and bass get the words too, and their own dynamics.
    ...from(program, 1, 2), 'Cmd+l', ...sung(3), 'Enter', 'Escape', ...from(program, 1, 3), 'Cmd+l', ...sung(4), 'Enter', 'Escape',
    ...[2, 3].flatMap((staff) => tour(program, [{ bar: 1, do: (which) => mark(which, 'dynamic', 'p') }, { bar: 5, do: (which) => mark(which, 'dynamic', 'mf') }], staff)),
  ];
}

// ---------------------------------------------------------------------------------------------
// J4: wind quartet

function j4(program: Program): KeyScript {
  const lines = summarizeScore(fixture('j4'));
  const part = (number: 1 | 2 | 3 | 4, below: number, lower = 0) => write(notesOf(lines, `P${number} `, 1), {
    middle: number === 4 ? BASS_MIDDLE : TREBLE_MIDDLE, key: (bar) => keyAt(lines, `P${number} `, bar), goTo: (bar) => from(program, bar, below), lower,
  });
  const dynamic = (content: string) => (which: Program) => mark(which, 'dynamic', content);
  const fermata = { bar: 12, do: (which: Program) => named(which, 'fermata') };
  const arrange = program === 'nex'
    ? [...named(program, 'instruments'), ...times(2, 'ArrowDown'), 'Enter', ...text('clarinet'), 'Enter', 'Alt+ArrowUp', ...text('horn'), 'Enter', 'Cmd+Enter']
    : [...times(3, 'Tab'), ...times(2, 'ArrowDown'), ...times(3, 'Enter'), ...text('clarinet'), 'Enter', 'Alt+ArrowUp', 'i', ...text('horn'), 'Enter', 'Cmd+Enter'];
  return [
    // Three instruments in the wrong order; the violin becomes a clarinet, moves up, and the horn joins.
    ...newScore(program, ['flute', 'cello', 'violin'], 'Wind Study', 12),
    ...tour(program, [{ bar: 9, do: (which) => mark(which, 'key', 'D') }]),
    ...part(1, 0), ...part(4, 1), ...part(2, 2, 1), ...arrange, ...part(3, 2),
    ...tour(program, [
      { bar: 1, do: (which) => [...mark(which, 'tempo', 'Allegretto q=104'), ...dynamic('mf')(which), ...times(3, 'Shift+ArrowRight'), 's'], away: true },
      { bar: 2, do: () => ['Shift+ArrowRight', 'Shift+s'], away: true },
      { bar: 3, do: () => ['Cmd+Shift+ArrowRight', '<'], away: true },
      { bar: 4, do: dynamic('f') },
      { bar: 9, do: (which) => [...mark(which, 'rehearsal', 'A'), ...dynamic('p')(which)] },
      { bar: 12, do: (which) => [...fermata.do(which), ...mark(which, 'repeat', '|]', 'final bar')] },
    ]),
    ...tour(program, [{ bar: 1, do: dynamic('mf') }, { bar: 5, do: (which) => [...dynamic('mp')(which), ...mark(which, 'words', 'Solo')] }, { bar: 9, do: dynamic('p') }, fermata], 1),
    ...tour(program, [{ bar: 9, do: dynamic('p') }, fermata], 2),
    ...tour(program, [{ bar: 1, do: dynamic('mf') }, { bar: 5, do: dynamic('p') }, { bar: 9, do: dynamic('p') }, fermata], 3),
  ];
}

// ---------------------------------------------------------------------------------------------
// J5: guitar with tablature

function j5(program: Program): KeyScript {
  const xml = fixture('j5');
  const lines = summarizeScore(xml);
  const of = (staff: number) => xml.split('<note>').slice(1).filter((note) => note.includes(`<staff>${staff}</staff>`) && !note.includes('<chord/>'));
  const fingers = of(1).map((note) => /<fingering>([^<]*)</.exec(note)?.[1] ?? '').join(' ').trimEnd();
  const tab = notesOf(lines, 's2 ', 1);
  const bends = of(2).flatMap((note, index) => {
    const semitones = /<bend-alter>(\d)</.exec(note)?.[1];
    if (!semitones) return [];
    const { bar } = tab[index]!;
    return [{ bar, semitones, right: tab.slice(0, index).filter((entry) => entry.bar === bar).length }];
  });
  return [
    ...newScore(program, ['guitar + tab'], 'Etude with Capo', 8, 'G m'),
    ...write(notesOf(lines, 's1 ', 1), { middle: GUITAR_MIDDLE, key: () => 1, goTo: () => [] }),
    'Cmd+Home', ...(program === 'nex' ? ['Alt+Shift+f'] : palette('fingering')), ...text(fingers), 'Enter',
    ...tour(program, [
      { bar: 1, do: (which) => [...mark(which, 'tempo', 'Folk q=92'), ...mark(which, 'dynamic', 'mf'), ...mark(which, 'capo', 'Capo 2', 'capo')] },
      { bar: 3, do: () => [...times(2, 'ArrowRight'), 'Shift+ArrowRight', 's'], away: true },
      { bar: 8, do: (which) => [...named(which, 'fermata'), ...mark(which, 'repeat', '|]', 'final bar')] },
    ]),
    ...bends.flatMap((bend) => [...from(program, bend.bar), 'Alt+ArrowDown', ...times(bend.right, 'ArrowRight'), ...named(program, bend.semitones === '2' ? 'bend: w' : 'bend: h', 'bend')]),
  ];
}

const JOBS: Array<[JobId, string, (program: Program) => KeyScript]> = [['J1', 'j1', j1], ['J2', 'j2', j2], ['J3', 'j3-four-staves', j3], ['J4', 'j4', j4], ['J5', 'j5', j5]];
export const JOB_KEYS: JobKeys[] = JOBS.map(([id, end, build]) => ({ id, end: fixture(end), ...both(build) }));
