import type { NoteValueName } from '@/src/score-core/model/direction-source';
import { TEMPO_CHANGE } from '@/src/shared/music/tempo-words';
import { gradualTempoFactor } from '@/lib/playback-tempo-changes';
import { capoFret } from '@/src/score-core/capo';
import type { NoteLocatorLike, ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * Inline entry at the caret or selection (K4 to K6 in docs/note-entry-mastery-ledger.md): what a
 * musician types into the entry popover, parsed into score commands. Pure, so that the popover can show
 * the parsed result before it commits and tests can cover the language without a browser.
 *
 * Kinds and what they accept:
 *   dynamic     pp, mf, sfz ...; `<`, `>`, cresc, dim for a hairpin over the selected range
 *   key         C, G, F#, Bb, am, f#m, or a count: 2#, 3b, 0
 *   time        3/4, 6/8, c (4/4), 3+2/8
 *   clef        treble, bass, alto, tenor (or g, f, c3, c4)
 *   repeat      |: start repeat, :| end repeat, || double, |] final, 1. 2. endings over the range
 *   line        8va, 8vb, 15ma, 15mb, ped, rit. or cresc. (or any text with `--`) over the selected range
 *   fingering   3, or 1,3,5 for a chord from its lowest note up; Space goes to the next note
 *   staffText ("Capo 2" also raises the sound), systemText, expression (a bare mf or < is the dynamic or hairpin), rehearsal, tempo (Allegro, q=96, Allegro q.=60, q=e.)
 */

export type InlineEntryKind =
  | 'dynamic' | 'key' | 'time' | 'clef' | 'repeat' | 'line'
  | 'staffText' | 'systemText' | 'expression' | 'rehearsal' | 'tempo' | 'fingering';

export interface InlineEntryContext {
  /** The note, rest or cursor position the entry is anchored at. */
  anchor: NoteLocatorLike;
  /** Last event of a range selection, when the selection is a range. */
  rangeEnd?: NoteLocatorLike | null;
  /** Onset right after the last event of the range (or of the anchor), as a fraction of a whole note. */
  rangeStop?: { measureNumber: number; timestampNum: number; timestampDen: number } | null;
  /** The first selected event of every other staff of the selection: a dynamic counts for each staff. */
  otherStaves?: NoteLocatorLike[];
}

export type InlineEntryResult =
  | { ok: true; summary: string; commands: ScoreCommand[] }
  | { ok: false; message: string };

const DYNAMICS = ['pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'ffff', 'sf', 'sfz', 'sffz', 'fz', 'fp', 'sfp', 'rf', 'rfz', 'n'];

const MAJOR_FIFTHS: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
const MINOR_FIFTHS: Record<string, number> = { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7, D: -1, G: -2, C: -3, F: -4, Bb: -5, Eb: -6, Ab: -7 };

const fail = (message: string): InlineEntryResult => ({ ok: false, message });

function accidentalsText(fifths: number) {
  if (fifths === 0) return 'no sharps or flats';
  const count = Math.abs(fifths);
  return `${count} ${fifths > 0 ? 'sharp' : 'flat'}${count === 1 ? '' : 's'}`;
}

export function parseKeyText(text: string): { fifths: number; name: string } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const count = /^([0-7])\s*([#b♯♭]?)$/.exec(trimmed);
  if (count) {
    const amount = Number(count[1]);
    if (amount === 0) return { fifths: 0, name: 'C major' };
    if (!count[2]) return null;
    const fifths = count[2] === '#' || count[2] === '♯' ? amount : -amount;
    const name = Object.entries(MAJOR_FIFTHS).find(([, value]) => value === fifths)?.[0] ?? '';
    return { fifths, name: `${name} major` };
  }
  const named = /^([A-Ga-g])([#b♯♭]?)\s*(m|min|minor|maj|major|M)?$/.exec(trimmed);
  if (!named) return null;
  const accidental = named[2] === '♯' ? '#' : named[2] === '♭' ? 'b' : named[2] ?? '';
  const tonic = `${named[1]!.toUpperCase()}${accidental}`;
  // A lower-case letter is a minor key, as musicians write it: `am`, `f#m`, also plain `a`.
  const minor = named[3] ? /^(m|min|minor)$/.test(named[3]) : named[1] !== named[1]!.toUpperCase();
  const fifths = (minor ? MINOR_FIFTHS : MAJOR_FIFTHS)[tonic];
  if (fifths == null) return null;
  return { fifths, name: `${tonic.replace('#', '♯').replace(/b$/, '♭')} ${minor ? 'minor' : 'major'}` };
}

export function parseTimeText(text: string): { beats: number; beatType: number; beatGroups?: number[]; symbol?: 'common' | 'cut' } | null {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === 'c') return { beats: 4, beatType: 4, symbol: 'common' };
  if (trimmed === 'c|' || trimmed === '¢') return { beats: 2, beatType: 2, symbol: 'cut' };
  const match = /^(\d{1,2}(?:\+\d{1,2})*)\s*\/\s*(\d{1,2})$/.exec(trimmed);
  if (!match) return null;
  const groups = match[1]!.split('+').map(Number);
  const beats = groups.reduce((sum, group) => sum + group, 0);
  const beatType = Number(match[2]);
  if (beats < 1 || beats > 32 || ![1, 2, 4, 8, 16, 32].includes(beatType)) return null;
  return groups.length > 1 ? { beats, beatType, beatGroups: groups } : { beats, beatType };
}

type ClefText = { sign: 'G' | 'F' | 'C'; line: 1 | 2 | 3 | 4 | 5; octaveChange?: number; name: string };
const CLEF_WORDS: Array<[words: string, ClefText]> = [
  ['treble g g2 violin sol', { sign: 'G', line: 2, name: 'Treble clef' }],
  ['bass f f4 fa', { sign: 'F', line: 4, name: 'Bass clef' }],
  ['alto c c3 viola alt', { sign: 'C', line: 3, name: 'Alto clef' }],
  ['tenor c4 tenore', { sign: 'C', line: 4, name: 'Tenor clef' }],
  ['soprano c1 sopran', { sign: 'C', line: 1, name: 'Soprano clef' }],
  ['mezzo mezzo-soprano c2', { sign: 'C', line: 2, name: 'Mezzo-soprano clef' }],
  ['baritone c5 bariton', { sign: 'C', line: 5, name: 'Baritone clef' }],
  ['french g1', { sign: 'G', line: 1, name: 'French violin clef' }],
  ['f3', { sign: 'F', line: 3, name: 'Baritone clef (F clef)' }],
  ['subbass f5', { sign: 'F', line: 5, name: 'Subbass clef' }],
];
const CLEF_OCTAVES: Array<[RegExp, octaves: number, name: string]> = [
  [/^(8va|8va alta|\+8|\^8)$/, 1, '8va alta'], [/^(8vb|8va bassa|-8|_8|8)$/, -1, '8va bassa'],
  [/^(15ma|15ma alta|\+15|\^15|15)$/, 2, '15ma alta'], [/^(15mb|15ma bassa|-15|_15)$/, -2, '15ma bassa'],
];

/** "treble", "alto", "bass 8vb", "g8va"; a number alone belongs to the treble clef. */
export function parseClefText(text: string): ClefText | null {
  const [, word = '', number = ''] = /^(.*?)\s*((?:[+^_-]?(?:8|15)|8v[ab]|15m[ab])(?:\s+(?:alta|bassa))?)?$/.exec(text.trim().toLowerCase().replace(/\s+/g, ' ')) ?? [];
  const clef = CLEF_WORDS.find(([words]) => words.split(' ').includes(word || (number ? 'treble' : '')))?.[1];
  if (!clef || !number) return clef ?? null;
  const octave = CLEF_OCTAVES.find(([pattern]) => pattern.test(number));
  return octave ? { ...clef, octaveChange: octave[1], name: `${clef.name} ${octave[2]}` } : null;
}

const BEAT_UNITS: Record<string, { unit: string; sign: string }> = {
  w: { unit: 'whole', sign: '𝅝' }, h: { unit: 'half', sign: '𝅗𝅥' }, q: { unit: 'quarter', sign: '♩' }, e: { unit: 'eighth', sign: '♪' }, s: { unit: '16th', sign: '𝅘𝅥𝅯' },
  whole: { unit: 'whole', sign: '𝅝' }, half: { unit: 'half', sign: '𝅗𝅥' }, quarter: { unit: 'quarter', sign: '♩' }, eighth: { unit: 'eighth', sign: '♪' }, '16th': { unit: '16th', sign: '𝅘𝅥𝅯' },
  '♩': { unit: 'quarter', sign: '♩' }, '♪': { unit: 'eighth', sign: '♪' },
};

export interface TempoText { text: string; bpm?: number; beatUnit?: string; beatUnitDots?: number; equals?: [NoteValueName, NoteValueName] }

/** "Allegro", "q=96", "Lively q.=60", "96", "q=e.": a word, a note value with its number or with another note value, or both. */
export function parseTempoText(text: string): TempoText | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const metronome = /(?:^|\s)(?:(w|h|q|e|s|whole|half|quarter|eighth|16th|♩|♪)(\.{0,2}))?\s*=\s*(\d{2,3})$/.exec(trimmed);
  const modulation = /(?:^|\s)(w|h|q|e|s|whole|half|quarter|eighth|16th|♩|♪)(\.{0,2})\s*=\s*(w|h|q|e|s|whole|half|quarter|eighth|16th|♩|♪)(\.{0,2})$/.exec(trimmed);
  if (modulation) {
    const [from, to] = [BEAT_UNITS[modulation[1]!]!, BEAT_UNITS[modulation[3]!]!];
    return {
      text: `${trimmed.slice(0, modulation.index).trim()} ${from.sign}${modulation[2]} = ${to.sign}${modulation[4]}`.trim(),
      equals: [{ unit: from.unit, dots: modulation[2]!.length }, { unit: to.unit, dots: modulation[4]!.length }],
    };
  }
  const plainNumber = /^(\d{2,3})$/.exec(trimmed);
  if (plainNumber) return { text: `♩ = ${plainNumber[1]}`, bpm: Number(plainNumber[1]) };
  if (!metronome) return { text: trimmed };
  const bpm = Number(metronome[3]);
  const { unit, sign } = BEAT_UNITS[metronome[1] ?? 'q']!;
  const dots = metronome[2] ?? '';
  const words = trimmed.slice(0, metronome.index).trim();
  const mark = `${sign}${dots} = ${bpm}`;
  return {
    text: words ? `${words} ${mark}` : mark,
    bpm,
    ...(unit !== 'quarter' ? { beatUnit: unit } : {}),
    ...(dots ? { beatUnitDots: dots.length } : {}),
  };
}

/** A tempo mark of the score as it is typed: "Lively q=100". */
export function typedTempo({ value, text, beatUnit, beatUnitDots }: { value?: string; text?: string; beatUnit?: string; beatUnitDots?: number }) {
  const letter = Object.keys(BEAT_UNITS).find((key) => key.length === 1 && BEAT_UNITS[key]!.unit === (beatUnit ?? 'quarter')) ?? 'q';
  return `${text ?? ''} ${letter}${'.'.repeat(beatUnitDots ?? 0)}=${value ?? ''}`.trim();
}

/** Signs and jumps of a repeat structure; what a player obeys at the end of a bar goes there. */
function jumpFromText(text: string): { name: string; atEnd: boolean; command: { type: string; al?: 'fine' | 'coda' } } | null {
  const plain = text.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  if (plain === 'segno' || plain === '%') return { name: 'Segno', atEnd: false, command: { type: 'addSegno' } };
  if (plain === 'coda') return { name: 'Coda', atEnd: false, command: { type: 'addCoda' } };
  if (plain === 'to coda') return { name: 'To Coda', atEnd: true, command: { type: 'addToCoda' } };
  if (plain === 'fine') return { name: 'Fine', atEnd: true, command: { type: 'addFine' } };
  const jump = /^(d ?c|da capo|d ?s|dal segno)(?: al (fine|coda))?$/.exec(plain);
  if (!jump) return null;
  const segno = /s/.test(jump[1]!);
  const al = jump[2] as 'fine' | 'coda' | undefined;
  return { name: `${segno ? 'D.S.' : 'D.C.'}${al ? ` al ${al === 'coda' ? 'Coda' : 'Fine'}` : ''}`, atEnd: true, command: { type: segno ? 'addDalsegno' : 'addDacapo', ...(al ? { al } : {}) } };
}

function spanOf(context: InlineEntryContext) {
  const { anchor, rangeStop } = context;
  if (!rangeStop) return null;
  return {
    ...(anchor.corePartId ? { corePartId: anchor.corePartId } : {}),
    staffIndex: anchor.staffIndex,
    startMeasureNumber: anchor.measureNumber,
    startTimestampNum: anchor.timestampNum,
    startTimestampDen: anchor.timestampDen,
    stopMeasureNumber: rangeStop.measureNumber,
    stopTimestampNum: rangeStop.timestampNum,
    stopTimestampDen: rangeStop.timestampDen,
  };
}

function partScope(anchor: NoteLocatorLike) {
  return anchor.corePartId ? { corePartId: anchor.corePartId } : {};
}

export function parseInlineEntry(kind: InlineEntryKind, text: string, context: InlineEntryContext): InlineEntryResult {
  const value = text.trim();
  const { anchor } = context;
  if (!value) return fail('Type something, or press Esc to cancel.');
  const lastMeasure = context.rangeEnd?.measureNumber ?? anchor.measureNumber;

  switch (kind) {
    case 'dynamic': {
      const staves = [anchor, ...(context.otherStaves ?? [])];
      const hairpin = /^(<|cresc\.?|crescendo)$/i.test(value) ? 'crescendo' : /^(>|dim\.?|decresc\.?|diminuendo)$/i.test(value) ? 'diminuendo' : null;
      if (hairpin) {
        const span = spanOf(context);
        if (!span) return fail('A hairpin needs a note to start from.');
        return { ok: true, summary: `${hairpin === 'crescendo' ? 'Crescendo' : 'Diminuendo'} hairpin`, commands: staves.map((staff) => ({ type: 'addWedge', kind: hairpin, ...span, ...partScope(staff), staffIndex: staff.staffIndex, placement: 'below' } as ScoreCommand)) };
      }
      const dynamic = value.toLowerCase();
      if (!DYNAMICS.includes(dynamic)) return fail(`"${value}" is not a dynamic. Try p, mf, ff, sfz, < or >.`);
      return { ok: true, summary: `Dynamic ${dynamic}`, commands: staves.map((staff) => ({ type: 'addDynamic', ...staff, dynamic, placement: 'below' } as ScoreCommand)) };
    }
    case 'key': {
      const key = parseKeyText(value);
      if (!key) return fail(`"${value}" is not a key. Try D, Bb, f#m, 2# or 3b.`);
      return { ok: true, summary: `${key.name} (${accidentalsText(key.fifths)}) from bar ${anchor.measureNumber}`, commands: [{ type: 'setKey', fifths: key.fifths, measureNumber: anchor.measureNumber } as ScoreCommand] };
    }
    case 'time': {
      const time = parseTimeText(value);
      if (!time) return fail(`"${value}" is not a time signature. Try 3/4, 6/8 or c.`);
      return { ok: true, summary: `${time.symbol ? (time.symbol === 'cut' ? 'Cut time ' : 'Common time ') : ''}${time.beatGroups ? time.beatGroups.join('+') : time.beats}/${time.beatType} from bar ${anchor.measureNumber}`, commands: [{ type: 'setTimeSignature', ...time, measureNumber: anchor.measureNumber }] };
    }
    case 'clef': {
      const clef = parseClefText(value);
      if (!clef) return fail(`"${value}" is not a clef. Try treble, bass, alto or tenor, or treble 8vb.`);
      // On a note inside a bar the clef begins at that note.
      const inside = anchor.timestampNum ? { timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen } : {};
      return { ok: true, summary: `${clef.name} from ${anchor.timestampNum ? 'the selected note in ' : ''}bar ${anchor.measureNumber}`, commands: [{ type: 'setClef', sign: clef.sign, line: clef.line, ...(clef.octaveChange ? { octaveChange: clef.octaveChange } : {}), ...inside, measureNumber: anchor.measureNumber, staffIndex: anchor.staffIndex, ...partScope(anchor) } as ScoreCommand] };
    }
    case 'repeat': {
      if (value === '|:') return { ok: true, summary: `Start repeat at bar ${anchor.measureNumber}`, commands: [{ type: 'addStartRepeat', measureNumber: anchor.measureNumber } as ScoreCommand] };
      if (value === ':|') return { ok: true, summary: `End repeat after bar ${lastMeasure}`, commands: [{ type: 'addEndRepeat', measureNumber: lastMeasure }] };
      if (value === ':|:' || value === ':||:') {
        return { ok: true, summary: `End repeat after bar ${lastMeasure}, start repeat at bar ${lastMeasure + 1}`, commands: [{ type: 'addEndRepeat', measureNumber: lastMeasure }, { type: 'addStartRepeat', measureNumber: lastMeasure + 1 } as ScoreCommand] };
      }
      const barline = value === '||' ? 'double' : value === '|]' ? 'final' : value === '|' ? 'regular' : value === ':' || value === '...' ? 'dashed' : null;
      if (barline) return { ok: true, summary: `${barline === 'double' ? 'Double' : barline === 'final' ? 'Final' : barline === 'dashed' ? 'Dashed' : 'Normal'} barline after bar ${lastMeasure}`, commands: [{ type: 'setBarline', measureNumber: lastMeasure, barline } as ScoreCommand] };
      // "2.-" leaves the bracket open at its end: the music leads on.
      const ending = /^([1-9](?:[,.-]\s*[1-9])*)\.?(-)?$/.exec(value);
      if (ending) {
        const number = ending[1]!.replace(/[.-]/g, ',').replace(/\s+/g, '');
        return {
          ok: true,
          summary: `Ending ${number}. over bar${lastMeasure > anchor.measureNumber ? `s ${anchor.measureNumber} to ${lastMeasure}` : ` ${anchor.measureNumber}`}`,
          commands: [
            { type: 'setEnding', measureNumber: anchor.measureNumber, number, endingType: 'start' },
            { type: 'setEnding', measureNumber: lastMeasure, number, endingType: ending[2] ? 'discontinue' : 'stop' },
          ],
        };
      }
      // % alone is the segno, as it was before.
      const simile = /^(?:simile|\.?\/\.?|%([124]))$/i.exec(value);
      if (simile) {
        const bars = Number(simile[1] ?? 1);
        return { ok: true, summary: bars === 1 ? `Repeat the bar before in bar${lastMeasure > anchor.measureNumber ? `s ${anchor.measureNumber} to ${lastMeasure}` : ` ${anchor.measureNumber}`}` : `Repeat the ${bars} bars before`, commands: [{ type: 'setMeasureRepeat', measureNumber: anchor.measureNumber, endMeasureNumber: lastMeasure, repeatCount: bars, ...partScope(anchor), staffIndex: anchor.staffIndex }] };
      }
      const jump = jumpFromText(value);
      if (jump) return { ok: true, summary: `${jump.name} at bar ${jump.atEnd ? lastMeasure : anchor.measureNumber}`, commands: [{ ...jump.command, measureNumber: jump.atEnd ? lastMeasure : anchor.measureNumber } as ScoreCommand] };
      return fail(`"${value}" is not a repeat or barline. Try |: :| || |] 1. or 2., segno, coda, D.S. al Coda or Fine.`);
    }
    case 'line': {
      const span = spanOf(context);
      if (!span) return fail('A line needs a note to start from.');
      const lower = value.toLowerCase();
      if (lower === 'ped' || lower === 'ped.' || lower === 'pedal') return { ok: true, summary: 'Pedal line', commands: [{ type: 'addPedalSpan', ...span }] };
      // Words with a dashed line: the changes of tempo and loudness, and any text that is typed with dashes.
      const dashed = /^(.*?\S)\s*(?:[-–—_]\s*){2,}$/.exec(value)?.[1] ?? null;
      const louder = /^(?:(?:poco|molto) )?(?:poco a poco )?(?:cresc|dim|decresc)/i.test(value);
      if (dashed || louder || gradualTempoFactor(value) !== null) {
        const words = dashed ?? value;
        return { ok: true, summary: `"${words}" with a line`, commands: [{ type: 'addTextLine', text: words, ...span, placement: louder ? 'below' : 'above', ...(TEMPO_CHANGE.test(words) || gradualTempoFactor(words) !== null ? { system: true } : {}) }] };
      }
      const ottava = ({ '8va': '8va', '8': '8va', '8vb': '8vb', '8ba': '8vb', '15ma': '15ma', '15': '15ma', '15mb': '15mb' } as const)[lower as '8va'];
      if (!ottava) return fail(`"${value}" is not a line. Try 8va, 8vb, 15ma, ped., rit. or cresc.`);
      return { ok: true, summary: `${ottava} line`, commands: [{ type: 'addOttava', kind: ottava, ...span, placement: ottava.endsWith('b') ? 'below' : 'above' }] };
    }
    case 'fingering': {
      const fingers = value.split(',').map((finger) => finger.trim());
      if (fingers.some((finger) => !/^[0-9a-zA-Z*]{1,3}$/.test(finger))) return fail('A finger, such as 3 or p, or 1,3,5 for a chord from its lowest note up.');
      return { ok: true, summary: `Fingering ${fingers.join(' ')}`, commands: [{ type: 'addFingering', fingering: fingers.join(','), ...anchor } as ScoreCommand] };
    }
    case 'staffText': {
      const fret = capoFret(value);
      if (fret != null && anchor.corePartId) {
        return { ok: true, summary: fret ? `"${value}", sounds ${fret} semitone${fret === 1 ? '' : 's'} higher` : `"${value}", sounds as written`, commands: [
          { type: 'addWords', text: value, measureNumber: anchor.measureNumber, staffIndex: anchor.staffIndex, placement: 'above', ...partScope(anchor), timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen } as ScoreCommand,
          { type: 'setCapo', partId: anchor.corePartId, fret },
        ] };
      }
      return { ok: true, summary: `Staff text "${value}"`, commands: [{ type: 'addWords', text: value, measureNumber: anchor.measureNumber, staffIndex: anchor.staffIndex, placement: 'above', ...partScope(anchor), timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen } as ScoreCommand] };
    }
    case 'systemText':
      return { ok: true, summary: `System text "${value}"`, commands: [{ type: 'addWords', text: value, measureNumber: anchor.measureNumber, staffIndex: 1, placement: 'above', system: true, timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen } as ScoreCommand] };
    case 'expression':
      // Sibelius and Finale write all of them with one key, and a bare "mf" or "<" is never meant as words.
      if (DYNAMICS.includes(value) || value === '<' || value === '>') return parseInlineEntry('dynamic', value, context);
      return { ok: true, summary: `Expression "${value}"`, commands: [{ type: 'addExpressionText', text: value, measureNumber: anchor.measureNumber, staffIndex: anchor.staffIndex, placement: 'below', ...partScope(anchor), timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen } as ScoreCommand] };
    case 'rehearsal':
      return { ok: true, summary: `Rehearsal mark ${value} at bar ${anchor.measureNumber}`, commands: [{ type: 'addRehearsalMark', text: value, measureNumber: anchor.measureNumber }] };
    case 'tempo': {
      const tempo = parseTempoText(value);
      if (!tempo) return fail('Type a tempo word, a metronome mark such as q=96, or both.');
      return { ok: true, summary: `Tempo ${tempo.text} at bar ${anchor.measureNumber}`, commands: [{ type: 'addTempoText', text: tempo.text, measureNumber: anchor.measureNumber, timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen, ...(tempo.equals ? { equals: tempo.equals } : {}), ...(tempo.bpm ? { bpm: tempo.bpm } : {}), ...(tempo.beatUnit ? { beatUnit: tempo.beatUnit } : {}), ...(tempo.beatUnitDots ? { beatUnitDots: tempo.beatUnitDots } : {}) }] };
    }
    default:
      return fail('Unknown entry.');
  }
}

/** A lyric syllable as typed, with what follows it: Space ends the word, `-` continues it, `_` extends it. */
export function lyricSyllabic(previousContinues: boolean, continues: boolean): 'single' | 'begin' | 'middle' | 'end' {
  if (previousContinues) return continues ? 'middle' : 'end';
  return continues ? 'begin' : 'single';
}

/**
 * The key that opens the popover. MuseScore's own keys where it has them (`shortcuts.xml`: lyrics
 * Ctrl+L, chord symbol Ctrl+K, staff text Ctrl+T, system text Ctrl+Shift+T, expression Ctrl+E,
 * rehearsal mark Ctrl+M, tempo Alt+Shift+T). MuseScore has Shift+K and Shift+T for key and
 * time signature, and reaches clef, repeats and lines through the palette search; here all of them also
 * follow the tempo key: Alt+Shift+letter. Dynamics also:
 * MuseScore's Ctrl+D stays Duplicate in Nex Note (docs/keyboard-shortcuts.md, "Dynamics from the
 * keyboard"). Staff and system text have a second key there, because Chrome on Linux keeps Ctrl+T for a
 * new tab and the page never sees it.
 */
export function resolveInlineEntryShortcut(
  event: { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean },
  letter: string | null,
): InlineEntryKind | 'lyrics' | 'chord' | null {
  if (!letter) return null;
  const meta = event.metaKey || event.ctrlKey;
  if (meta && !event.altKey && !event.shiftKey) {
    return ({ L: 'lyrics', K: 'chord', T: 'staffText', E: 'expression', M: 'rehearsal' } as const)[letter as 'L'] ?? null;
  }
  if (meta && !event.altKey && event.shiftKey) return letter === 'T' ? 'systemText' : null;
  // MuseScore 4 opens its palettes of keys and time signatures with these.
  if (!meta && !event.altKey && event.shiftKey) return ({ K: 'key', T: 'time' } as const)[letter as 'K'] ?? null;
  if (!meta && event.altKey && event.shiftKey) {
    return ({ T: 'tempo', D: 'dynamic', K: 'key', M: 'time', C: 'clef', R: 'repeat', O: 'line', F: 'fingering', X: 'staffText', S: 'systemText' } as const)[letter as 'T'] ?? null;
  }
  return null;
}

/** The keys as the Command Center prints them (`Cmd` is Ctrl on Windows and Linux). */
export const INLINE_ENTRY_SHORTCUT_LABELS = {
  lyrics: 'Cmd L',
  dynamic: 'Alt Shift D',
  staffText: 'Cmd T',
  systemText: 'Shift Cmd T',
  expression: 'Cmd E',
  rehearsal: 'Cmd M',
  tempo: 'Alt Shift T',
  key: 'Alt Shift K',
  time: 'Alt Shift M',
  clef: 'Alt Shift C',
  repeat: 'Alt Shift R',
  line: 'Alt Shift O',
  fingering: 'Alt Shift F',
} as const;
