import { ABC_ARTICULATIONS, ABC_ORNAMENTS, keyAlter, readAbcKey } from '@/lib/abc-notation';
import { chordSymbolProblem, NO_CHORD_PATTERN, parseChordSuffix, parseHarmonyRoot, splitHarmonyBass } from '@/src/musicxml-adapter/chord-symbol';

/**
 * ABC (standard 2.1) to MusicXML. Much of it comes from language models, so it forgives: fences and chatter around the
 * tune, missing headers, and bars that are too long or too short, which are divided or filled and named in `warnings`.
 * Only the first tune of a file is read.
 */

/** Ticks of a whole note: room for 128ths and for tuplets of 3, 5, 7 and 9. */
const WHOLE = 128 * 315;
const LONGEST_TEXT = 1_000_000;

interface Tone { step: string; octave: number; alter: number; tie: boolean }
interface Entry {
  kind: 'note' | 'rest' | 'space';
  tones: Tone[];
  /** As written and as it sounds in a tuplet. */
  written: number;
  ticks: number;
  grace?: { slash: boolean };
  tuplet?: { actual: number; normal: number; starts: boolean; stops: boolean };
  articulations: string[];
  ornaments: string[];
  slash?: boolean;
  slurStarts: number;
  slurStops: number;
  symbols: string[];
  /** Ready MusicXML directions that stand before the note. */
  directions: string[];
  lyrics: Map<number, { text: string; syllabic: string }>;
  arpeggio?: boolean;
  /** The rest of a note that was divided: it carries nothing but the pitch. */
  tiedFrom?: boolean;
  wholeBar?: boolean;
}
interface Meter { beats: string; beatType: number; symbol?: string; ticks: number }
interface Bar {
  entries: Entry[];
  key?: { fifths: number; mode: string };
  meter?: Meter;
  clef?: string;
  repeatStart?: boolean;
  repeatEnd?: boolean;
  ending?: string;
  endingStops?: boolean;
  style?: string;
}
interface Voice { id: string; name?: string; clef?: string; transpose: number; bars: Bar[] }

export interface AbcImport {
  xml: string;
  title: string;
  warnings: string[];
  /** Bars, as the page numbers them, whose length did not fit the meter: they were divided or filled. */
  unevenBars: number[];
}

export class AbcProblem extends Error {}

const escapeXml = (text: string) => text.replace(/[&<>"]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]!);

/** Whether a text is a tune in ABC: it has the key line that ends every header, and something like notes behind it. */
export function looksLikeAbc(text: string) {
  return text.length <= LONGEST_TEXT && /^\s*K:\s*\S/m.test(text) && /^\s*(?:X:\s*\d|T:|M:|L:)/m.test(text) && /^\s*K:[^\n]*\n[\s\S]*[A-Ga-gz]/m.test(text);
}

/** The lines of the first tune, without what a chat puts around it. */
function tuneLines(text: string) {
  const fence = /```[^\n]*\n([\s\S]*?)```/.exec(text);
  const all = (fence && looksLikeAbc(fence[1]!) ? fence[1]! : text).replace(/\r\n?/g, '\n').split('\n').map((line) => line.trimEnd());
  const first = Math.max(0, all.findIndex((line) => /^\s*(?:X:\s*\d|T:|M:|L:|K:|%%)/.test(line)));
  const lines: string[] = [];
  let inBody = false;
  for (const line of all.slice(first)) {
    if (inBody && /^\s*X:\s*\d/.test(line)) break;
    // An empty line ends the tune; models put some between the voices, so the music may go on behind it.
    if (/^\s*K:/.test(line)) inBody = true;
    if (/^\s*```/.test(line)) break;
    if (line.trim()) lines.push(line.trim());
  }
  return lines;
}

const isMusicLine = (line: string) => /^[\s|:[\]()\w"!'.,^_=~{}/<>&*+\-$\\]+$/.test(line.replace(/"[^"]*"|![^!]*!|%.*/g, '')) && !/[A-Za-z]{4,}\s+[a-z]{3,}\s+[a-z]{2,}/.test(line.replace(/"[^"]*"|![^!]*!|%.*/g, ''));

function readMeter(text: string): Meter | null {
  const value = text.trim();
  if (value === 'C') return { beats: '4', beatType: 4, symbol: 'common', ticks: WHOLE };
  if (value === 'C|') return { beats: '2', beatType: 2, symbol: 'cut', ticks: WHOLE };
  const match = /^\(?([\d+\s]+)\)?\s*\/\s*(\d+)/.exec(value);
  if (!match) return null;
  const beats = match[1]!.replace(/\s/g, '');
  const sum = beats.split('+').reduce((total, part) => total + Number(part), 0);
  const beatType = Number(match[2]);
  return sum > 0 && [1, 2, 4, 8, 16, 32].includes(beatType) ? { beats, beatType, ticks: (sum * WHOLE) / beatType } : null;
}

const CLEFS: Record<string, [string, number]> = { treble: ['G', 2], bass: ['F', 4], alto: ['C', 3], tenor: ['C', 4], soprano: ['C', 1], mezzosoprano: ['C', 2], baritone: ['F', 3], treble1: ['G', 1], perc: ['percussion', 0], G: ['G', 2], F: ['F', 4], C: ['C', 3] };
function readClef(text: string) {
  const match = /(?:^|\s)(?:clef=)?"?(treble1?|bass|alto|tenor|soprano|mezzosoprano|baritone|perc)([+-](?:8|15))?\b/.exec(text) ?? /(?:^|\s)clef="?([GFC])\d?"?([+-](?:8|15))?/.exec(text);
  return match ? `${match[1]}${match[2] ?? ''}` : undefined;
}
const octaveOfClef = (clef: string | undefined) => ({ '-15': -2, '-8': -1, '+8': 1, '+15': 2 }[/[+-]\d+$/.exec(clef ?? '')?.[0] ?? ''] ?? 0);

function readTempo(text: string) {
  const words = /"([^"]*)"/.exec(text)?.[1];
  const beat = /(\d+)\/(\d+)\s*=\s*(\d+(?:\.\d+)?)/.exec(text);
  const bare = beat ? null : /(?:^|=|\s)(\d{2,3})\s*$/.exec(text.replace(/"[^"]*"/, ''));
  const value = beat?.[3] ?? bare?.[1];
  const wholes = beat ? Number(beat[1]) / Number(beat[2]) : 1 / 4;
  const unit = ([['whole', 1], ['half', 1 / 2], ['quarter', 1 / 4], ['eighth', 1 / 8], ['16th', 1 / 16]] as const).flatMap(([name, length]) => [[name, length, ''], [name, length * 1.5, '<beat-unit-dot/>']] as const).find(([, length]) => Math.abs(length - wholes) < 1e-9);
  const types = [words ? `<direction-type><words>${escapeXml(words)}</words></direction-type>` : '', value && unit ? `<direction-type><metronome><beat-unit>${unit[0]}</beat-unit>${unit[2]}<per-minute>${value}</per-minute></metronome></direction-type>` : ''].join('');
  return types ? `<direction placement="above">${types}${value ? `<sound tempo="${Number(value) * wholes * 4}"/>` : ''}</direction>` : '';
}

const DYNAMIC = /^(?:p{1,4}|f{1,4}|mp|mf|sf|sfz|sffz|fz|fp|sfp|rf|rfz)$/;
const DECORATIONS: Record<string, string> = { '.': '.', H: '!fermata!', L: '!accent!', M: '!lowermordent!', P: '!uppermordent!', T: '!trill!', u: '!upbow!', v: '!downbow!', O: '!coda!', S: '!segno!' };
const ALIASES: Record<string, string> = { '>': 'accent', emphasis: 'accent', '^': 'marcato', mordent: 'lowermordent', pralltriller: 'uppermordent', 'crescendo(': '<(', 'crescendo)': '<)', 'diminuendo(': '>(', 'diminuendo)': '>)', 'dim(': '>(', 'dim)': '>)', 'cresc(': '<(', 'cresc)': '<)', staccato: '.' };
const articulationOf = new Map(Object.entries(ABC_ARTICULATIONS).map(([name, sign]) => [sign.replaceAll('!', ''), name]));
const ornamentOf = new Map(Object.entries(ABC_ORNAMENTS).map(([name, sign]) => [sign.replaceAll('!', ''), name]));

export function abcToMusicXml(text: string): AbcImport {
  if (text.length > LONGEST_TEXT) throw new AbcProblem('This text is too long for a tune.');
  const warnings = new Set<string>();
  const header = { title: [] as string[], composer: '', words: '' };
  let meter: Meter = readMeter('4/4')!;
  let unit: number | null = null;
  let key = { fifths: 0, mode: 'major' };
  let headClef: string | undefined;
  let headTranspose = 0;
  let tempo = '';
  let score = '';
  let inBody = false;
  const voices: Voice[] = [];
  const readers = new Map<string, ReturnType<typeof createReader>>();
  let current: ReturnType<typeof createReader> | null = null;

  const voiceFor = (id: string) => {
    let reader = readers.get(id);
    if (!reader) {
      const voice: Voice = { id, clef: headClef, transpose: headTranspose, bars: [] };
      voices.push(voice);
      reader = createReader(voice, { meter, unit: unit ?? (meter.ticks < 0.75 * WHOLE ? WHOLE / 16 : WHOLE / 8), key, clef: headClef, warnings });
      readers.set(id, reader);
    }
    return reader;
  };
  const voiceLine = (value: string) => {
    const id = /^\S+/.exec(value)?.[0] ?? '1';
    const reader = voiceFor(id);
    const rest = value.slice(id.length);
    const name = /\b(?:name|nm)=(?:"([^"]*)"|(\S+))/.exec(rest);
    if (name) reader.voice.name = name[1] ?? name[2];
    const clef = readClef(rest.replace(/\b(?:name|nm|sname|snm|subname)=(?:"[^"]*"|\S+)/g, ''));
    if (clef) reader.setClef(clef);
    const transpose = /\btranspose=(-?\d+)/.exec(rest);
    if (transpose) reader.voice.transpose = Number(transpose[1]);
    return reader;
  };
  const keyOf = (value: string) => {
    const transpose = /\btranspose=(-?\d+)/.exec(value);
    return { key: readAbcKey(value.trim()) ?? (/^none\b/i.test(value.trim()) ? { fifths: 0, mode: 'major' } : null), clef: readClef(value), transpose: transpose ? Number(transpose[1]) : undefined };
  };

  for (const raw of tuneLines(text)) {
    if (/^%%\s*(?:score|staves)\b/.test(raw)) { score = raw.replace(/^%%\s*\w+/, ''); continue; }
    if (raw.startsWith('%')) continue;
    const line = raw.replace(/(^|[^\\])%.*$/, '$1').trim();
    const field = /^([A-Za-z]):(?![|:])\s*(.*)$/.exec(line);
    if (field && !(inBody && /^[A-Ga-gz]$/.test(field[1]!))) {
      const [, name, value = ''] = field;
      if (name === 'T') { if (!inBody) header.title.push(value); }
      else if (name === 'C') header.composer ||= value;
      else if (name === 'M') { const read = readMeter(value); if (read) { if (inBody) for (const reader of readers.values()) reader.setMeter(read); else meter = read; } }
      else if (name === 'L') { const read = /^1\s*\/\s*(\d+)/.exec(value) ?? (/^1\s*$/.test(value) ? ['', '1'] : null); if (read && WHOLE % Number(read[1]) === 0) { unit = WHOLE / Number(read[1]); if (inBody) current?.setUnit(unit); } }
      else if (name === 'Q') { if (inBody) (current ?? voiceFor('1')).direct(readTempo(value)); else tempo = readTempo(value); }
      else if (name === 'V') current = voiceLine(value);
      else if (name === 'K') {
        const read = keyOf(value);
        if (inBody) { const reader = current ?? voiceFor('1'); if (read.key) reader.setKey(read.key); if (read.clef) reader.setClef(read.clef); continue; }
        if (read.key) key = read.key; else if (value.trim() && !read.clef) warnings.add(`The key "${value.trim().slice(0, 20)}" is not known; C major is used.`);
        headClef = read.clef;
        headTranspose = read.transpose ?? 0;
        inBody = true;
        // Voices that the header names already: key, meter and unit stand only now.
        for (const reader of readers.values()) reader.begin({ meter, unit: unit ?? (meter.ticks < 0.75 * WHOLE ? WHOLE / 16 : WHOLE / 8), key });
        if (readers.size) current = readers.values().next().value!;
      } else if (name === 'w' && inBody) current?.sing(value);
      continue;
    }
    if (!inBody || !line) continue;
    if (!isMusicLine(line)) continue;
    const voiceInLine = /^\[V:\s*([^\]]+)\]/.exec(line);
    if (voiceInLine) current = voiceLine(voiceInLine[1]!);
    current ??= voiceFor('1');
    // `[V:2]` may also stand in the middle of a line.
    for (const piece of line.split(/(?=\[V:)/)) {
      const inline = /^\[V:\s*([^\]]+)\]/.exec(piece);
      if (inline) current = voiceLine(inline[1]!);
      current.read(inline ? piece.slice(inline[0].length) : piece);
    }
  }
  for (const reader of readers.values()) reader.finish();
  const sounding = voices.filter((voice) => voice.bars.some((bar) => bar.entries.length));
  if (!sounding.some((voice) => voice.bars.some((bar) => bar.entries.some((entry) => entry.kind !== 'space')))) throw new AbcProblem('There are no notes in this text that could be read as ABC.');
  if (tempo) firstEntry(sounding[0]!)?.directions.unshift(tempo);

  const groups = staffGroups(score, sounding);
  const unevenBars = levelBars(sounding, meter, warnings);
  const title = header.title[0]?.trim() || 'Untitled';
  return { xml: writeXml(groups, { ...header, subtitle: header.title[1] }, title, { key, meter }), title, warnings: [...warnings], unevenBars };
}

const firstEntry = (voice: Voice) => voice.bars.find((bar) => bar.entries.length)?.entries[0];

/** Reads the music of one voice, line by line. */
function createReader(voice: Voice, start: { meter: Meter; unit: number; key: { fifths: number; mode: string }; clef?: string; warnings: Set<string> }) {
  let { meter, unit, key } = start;
  const { warnings } = start;
  let bar: Bar = { entries: [] };
  let accidentals = new Map<string, number>();
  let pendingTuplet: { actual: number; normal: number; left: number; starts: boolean } | null = null;
  let broken: { factor: number; other: number } | null = null;
  let waiting = { slurs: 0, decorations: [] as string[], symbols: [] as string[], directions: [] as string[] };
  let lastLine: Entry[] = [];
  let thisLine: Entry[] = [];
  let verse = 0;

  const started = () => bar.entries.length > 0;
  function closeBar(force = false) {
    if (started() || force) voice.bars.push(bar);
    else if (bar.repeatStart || bar.ending || bar.key || bar.meter || bar.clef) return;
    else return;
    bar = { entries: [] };
    accidentals = new Map();
  }
  const fresh = (kind: Entry['kind'], written: number): Entry => ({ kind, tones: [], written, ticks: written, articulations: [], ornaments: [], slurStarts: 0, slurStops: 0, symbols: [], directions: [], lyrics: new Map() });

  function decorate(entry: Entry) {
    entry.slurStarts += waiting.slurs;
    entry.symbols.push(...waiting.symbols);
    entry.directions.push(...waiting.directions);
    for (const raw of waiting.decorations) {
      const name = ALIASES[raw] ?? raw;
      const articulation = articulationOf.get(name);
      const ornament = ornamentOf.get(name);
      if (articulation) entry.articulations.push(articulation);
      else if (ornament) entry.ornaments.push(ornament);
      else if (DYNAMIC.test(name)) entry.directions.push(`<direction placement="below"><direction-type><dynamics><${name}/></dynamics></direction-type></direction>`);
      else if (/^[<>]\($/.test(name)) entry.directions.push(`<direction placement="below"><direction-type><wedge type="${name[0] === '<' ? 'crescendo' : 'diminuendo'}"/></direction-type></direction>`);
      else if (/^[<>]\)$/.test(name)) entry.directions.push('<direction placement="below"><direction-type><wedge type="stop"/></direction-type></direction>');
      else if (name === 'segno' || name === 'coda') entry.directions.push(`<direction placement="above"><direction-type><${name}/></direction-type></direction>`);
      else if (name === 'arpeggio') entry.arpeggio = true;
      else if (name === 'style=rhythm') entry.slash = true;
      else if (/^(?:D\.[CS]\.|fine$|dacapo|dacoda)/i.test(name)) entry.directions.push(`<direction placement="above"><direction-type><words>${escapeXml(name)}</words></direction-type></direction>`);
    }
    waiting = { slurs: 0, decorations: [], symbols: [], directions: [] };
  }

  /** A length behind a note: "3", "/2", "3/2", "//". */
  function lengthAt(text: string, at: number): [number, number] {
    const match = /^(\d*)(\/+)?(\d*)/.exec(text.slice(at, at + 24))!;
    // A broken number must not make a note of a million bars.
    const top = Math.min(Number(match[1]) || 1, 256);
    const bottom = Math.min(match[2] ? Number(match[3]) || 2 ** match[2].length : 1, 128);
    return [top / bottom, at + match[1]!.length + (match[2]?.length ?? 0) + (match[2] ? match[3]!.length : 0)];
  }

  function toneAt(text: string, at: number): [Tone, number] | null {
    const match = /^(\^\^|\^|__|_|=)?(?:\/)?([A-Ga-g])([,']*)/.exec(text.slice(at, at + 16));
    if (!match) return null;
    const step = match[2]!.toUpperCase();
    const marks = match[3]!;
    const octave = (match[2] === step ? 4 : 5) + (marks.match(/'/g)?.length ?? 0) - (marks.match(/,/g)?.length ?? 0) + octaveOfClef(bar.clef ?? voice.bars.findLast((entry) => entry.clef)?.clef ?? voice.clef);
    // A tie carries the accidental over the barline.
    const before = bar.entries.length ? undefined : voice.bars.at(-1)?.entries.at(-1)?.tones.find((tone) => tone.tie && tone.step === step && tone.octave === octave);
    if (!match[1] && before) return [{ step, octave, alter: before.alter, tie: false }, at + match[0].length];
    if (match[1]) accidentals.set(step, { '^^': 2, '^': 1, '=': 0, _: -1, __: -2 }[match[1]]!);
    return [{ step, octave, alter: accidentals.get(step) ?? keyAlter(step, key.fifths), tie: false }, at + match[0].length];
  }

  function place(entry: Entry) {
    if (pendingTuplet) {
      const { actual, normal, starts } = pendingTuplet;
      pendingTuplet.left -= 1;
      entry.tuplet = { actual, normal, starts, stops: pendingTuplet.left === 0 };
      entry.ticks = Math.round((entry.written * normal) / actual);
      pendingTuplet.starts = false;
      if (pendingTuplet.left === 0) pendingTuplet = null;
    }
    bar.entries.push(entry);
    if (entry.kind === 'note' && !entry.grace) thisLine.push(entry);
  }

  function resize(entry: Entry, factor: number) {
    entry.written = Math.round(entry.written * factor);
    entry.ticks = Math.round(entry.ticks * factor);
  }

  function readGraces(text: string) {
    const slash = text.startsWith('/');
    for (let at = slash ? 1 : 0; at < text.length;) {
      const chord = text[at] === '[';
      const tones: Tone[] = [];
      if (chord) at += 1;
      for (let read = toneAt(text, at); read; read = chord ? toneAt(text, at) : null) { tones.push(read[0]); at = read[1]; if (chord) at = lengthAt(text, at)[1]; }
      if (!tones.length) { at += 1; continue; }
      if (chord && text[at] === ']') at += 1;
      const [length, next] = lengthAt(text, at);
      at = next;
      const entry = fresh('note', Math.round((WHOLE / 8) * length));
      entry.ticks = 0;
      entry.tones = tones;
      entry.grace = { slash };
      entry.slurStarts = waiting.slurs;
      waiting.slurs = 0;
      bar.entries.push(entry);
    }
  }

  function barline(sign: string) {
    const ends = /^:/.test(sign);
    const starts = /:$/.test(sign);
    if (!started()) {
      // The line before the first note, or a second line after another: only what it says about the next bar counts.
      const last = voice.bars.at(-1);
      if (ends && last && !last.repeatEnd) last.repeatEnd = true;
      if (starts) bar.repeatStart = true;
      return;
    }
    if (ends) bar.repeatEnd = true;
    else if (/\]$/.test(sign) && sign.length > 1) bar.style = 'light-heavy';
    else if (sign === '||') bar.style = 'light-light';
    else if (sign === '.|') bar.style = 'dashed';
    closeBar();
    if (starts && sign !== ':|') bar.repeatStart = true;
  }

  return {
    voice,
    begin(now: { meter: Meter; unit: number; key: { fifths: number; mode: string } }) { ({ meter, unit, key } = now); },
    setMeter(next: Meter) { if (started()) closeBar(); meter = next; bar.meter = next; },
    setKey(next: { fifths: number; mode: string }) { if (started()) closeBar(); key = next; bar.key = next; accidentals = new Map(); },
    setUnit(next: number) { unit = next; },
    setClef(next: string) { if (voice.bars.length || started()) bar.clef = next; else voice.clef = next; },
    direct(text: string) { if (text) waiting.directions.push(text); },

    read(text: string) {
      if (thisLine.length) { lastLine = thisLine; thisLine = []; }
      verse = 0;
      for (let at = 0; at < text.length;) {
        const rest = text.slice(at);
        const inline = /^\[([A-Za-z]):([^\]]*)\]/.exec(rest);
        if (inline) {
          const [, name, value = ''] = inline;
          if (name === 'K') { const read = readAbcKey(value.trim()); const clef = readClef(value); if (read) this.setKey(read); if (clef) this.setClef(clef); }
          else if (name === 'M') { const read = readMeter(value); if (read) this.setMeter(read); }
          else if (name === 'L') { const read = /^1\s*\/\s*(\d+)/.exec(value); if (read && WHOLE % Number(read[1]) === 0) unit = WHOLE / Number(read[1]); }
          else if (name === 'Q') this.direct(readTempo(value));
          at += inline[0].length;
          continue;
        }
        const line = /^(?::*\|[|\]:]*|\|?\[\||::|\.\||:\|)/.exec(rest);
        const endingAt = (offset: number) => /^\s*\[?(\d+(?:[,-]\d+)*)/.exec(rest.slice(offset));
        if (line) {
          barline(line[0].replace(/^\|\[$/, '|'));
          at += line[0].length;
          // "|1" and ":|2"; with a space a number would begin nothing.
          const ending = /^(\d+(?:[,-]\d+)*)/.exec(text.slice(at));
          if (ending) { bar.ending = ending[1]; at += ending[0].length; }
          continue;
        }
        if (/^\[\d/.test(rest)) { const ending = endingAt(0)!; if (started()) closeBar(); bar.ending = ending[1]; at += ending[0].length; continue; }
        const sign = rest[0]!;
        if (sign === '"') {
          const close = text.indexOf('"', at + 1);
          if (close < 0) { at += 1; continue; }
          const words = text.slice(at + 1, close).trim();
          if (/^[\^_<>@]/.test(words)) { if (words.slice(1).trim()) waiting.directions.push(`<direction placement="${words[0] === '_' ? 'below' : 'above'}"><direction-type><words>${escapeXml(words.slice(1).trim())}</words></direction-type></direction>`); }
          else if (words) waiting.symbols.push(...words.split(/[;\n]/).slice(0, 1));
          at = close + 1;
          continue;
        }
        if (sign === '!' || sign === '+') {
          const close = text.indexOf(sign, at + 1);
          if (close > at && close - at < 24 && !/[\s|]/.test(text.slice(at, close))) { waiting.decorations.push(text.slice(at + 1, close)); at = close + 1; } else at += 1;
          continue;
        }
        if (sign === '{') { const close = text.indexOf('}', at); if (close > 0) { readGraces(text.slice(at + 1, close)); at = close + 1; } else at += 1; continue; }
        const tuplet = /^\((\d)(?::(\d*))?(?::(\d*))?/.exec(rest);
        if (tuplet) {
          const actual = Number(tuplet[1]);
          const compound = meter.beatType === 8 && Number(meter.beats) % 3 === 0;
          const normal = Number(tuplet[2]) || { 2: 3, 3: 2, 4: 3, 6: 2, 8: 3 }[actual] || (compound ? 3 : 2);
          if (actual > 1) pendingTuplet = { actual, normal, left: Number(tuplet[3]) || actual, starts: true };
          at += tuplet[0].length;
          continue;
        }
        if (sign === '(') { waiting.slurs += 1; at += 1; continue; }
        if (sign === ')') { const last = bar.entries.at(-1) ?? voice.bars.at(-1)?.entries.at(-1); if (last) last.slurStops += 1; at += 1; continue; }
        if (sign === '>' || sign === '<') {
          const many = /^[<>]+/.exec(rest)![0].length;
          const last = bar.entries.findLast((entry) => !entry.grace);
          const short = 1 / 2 ** many;
          if (last) { resize(last, sign === '>' ? 2 - short : short); broken = { factor: sign === '>' ? short : 2 - short, other: 0 }; }
          at += many;
          continue;
        }
        if (sign === '&') { warnings.add('A second voice inside a voice ("&") was left out.'); const next = text.slice(at).search(/\|/); at = next < 0 ? text.length : at + next; continue; }
        if (/^[zxZXy]/.test(sign)) {
          const [length, next] = lengthAt(text, at + 1);
          at = next;
          if (sign === 'y') continue;
          if (sign === 'Z' || sign === 'X') {
            for (let count = 0; count < Math.min(Math.round(length) || 1, 512); count += 1) {
              const entry = fresh(sign === 'Z' ? 'rest' : 'space', meter.ticks);
              entry.wholeBar = true;
              if (count === 0) decorate(entry);
              bar.entries.push(entry);
              if (count + 1 < Math.round(length)) closeBar();
            }
            continue;
          }
          const entry = fresh(sign === 'z' ? 'rest' : 'space', Math.round(unit * length));
          decorate(entry);
          if (broken) { resize(entry, broken.factor); broken = null; }
          place(entry);
          continue;
        }
        const chord = sign === '[';
        const tones: Tone[] = [];
        let inner = 1;
        let next = at;
        if (chord) {
          next += 1;
          while (next < text.length && text[next] !== ']') {
            const read = toneAt(text, next);
            if (!read) { next += 1; continue; }
            tones.push(read[0]);
            const [length, after] = lengthAt(text, read[1]);
            if (tones.length === 1) inner = length;
            next = after;
            if (text[next] === '-') { read[0].tie = true; next += 1; }
          }
          next += 1;
        } else {
          const read = toneAt(text, at);
          if (read) { tones.push(read[0]); next = read[1]; }
        }
        if (!tones.length) {
          if (DECORATIONS[sign]) waiting.decorations.push(DECORATIONS[sign]!.replaceAll('!', ''));
          at = Math.max(at + 1, chord ? next : at + 1);
          continue;
        }
        const [length, after] = lengthAt(text, next);
        at = after;
        const entry = fresh('note', Math.max(1, Math.round(unit * length * inner)));
        entry.tones = tones;
        // "C2-" and "C-2": both are written.
        if (text[at] === '-') { for (const tone of tones) tone.tie = true; at += 1; }
        decorate(entry);
        if (broken) { resize(entry, broken.factor); broken = null; }
        place(entry);
      }
    },

    sing(text: string) {
      const notes = thisLine.length ? thisLine : lastLine;
      verse += 1;
      let at = 0;
      let inWord = false;
      // "Ky-ri-e", "Ky- ri- e": a hyphen ends the syllable either way.
      for (const token of text.replaceAll('\\-', '\u2011').match(/[^\s\-_*|]+-?|[-_*|]/g) ?? []) {
        if (token === '|') continue;
        if (at >= notes.length) break;
        if (token === '*' || token === '_' || token === '-') { if (token !== '-' || !inWord) at += 1; continue; }
        const goesOn = token.endsWith('-');
        const words = token.replace(/-$/, '').replaceAll('~', ' ').replaceAll('\u2011', '-');
        notes[at]!.lyrics.set(verse, { text: words, syllabic: goesOn ? (inWord ? 'middle' : 'begin') : inWord ? 'end' : 'single' });
        inWord = goesOn;
        at += 1;
      }
    },

    finish() { closeBar(); },
  };
}

interface StaffOfPart { voices: Voice[] }
interface PartOfTune { name: string; staves: StaffOfPart[]; transpose: number }

/** "{1 2} (3 4) 5": which voices share a staff, and which staves a player. */
function staffGroups(score: string, voices: Voice[]): PartOfTune[] {
  const left = new Map(voices.map((voice) => [voice.id, voice]));
  const parts: StaffOfPart[][] = [];
  let player: StaffOfPart[] | null = null;
  let staff: Voice[] | null = null;
  for (const token of score.match(/[{}()[\]|]|[^\s{}()[\]|]+/g) ?? []) {
    if (token === '{') { player = []; parts.push(player); }
    else if (token === '}') player = null;
    else if (token === '(') { staff = []; if (player) player.push({ voices: staff }); else parts.push([{ voices: staff }]); }
    else if (token === ')') staff = null;
    else {
      const voice = left.get(token);
      if (!voice) continue;
      left.delete(token);
      if (staff) staff.push(voice);
      else if (player) player.push({ voices: [voice] });
      else parts.push([{ voices: [voice] }]);
    }
  }
  for (const voice of left.values()) parts.push([{ voices: [voice] }]);
  return parts.map((staves) => staves.filter((entry) => entry.voices.length)).filter((staves) => staves.length).map((staves, index) => {
    for (const entry of staves) entry.voices = withSymbolsOfSilence(entry.voices);
    const all = staves.flatMap((entry) => entry.voices);
    return { staves, name: all.find((voice) => voice.name)?.name ?? (voices.length > 1 ? `Voice ${index + 1}` : 'Melody'), transpose: all[0]?.transpose ?? 0 };
  });
}

/** A voice that only carries chord symbols gives them to the bars of the first voice, at their places. */
function withSymbolsOfSilence(voices: Voice[]) {
  const silent = voices.filter((voice) => voice.bars.every((bar) => bar.entries.every((entry) => entry.kind === 'space')));
  const rest = voices.filter((voice) => !silent.includes(voice));
  if (!silent.length || !rest.length) return voices;
  for (const voice of silent) {
    voice.bars.forEach((bar, index) => {
      let onset = 0;
      for (const entry of bar.entries) {
        const host = rest[0]!.bars[index];
        if (host && entry.symbols.length) (placed.get(host) ?? placed.set(host, []).get(host)!).push(...entry.symbols.map((symbol) => ({ onset, symbol })));
        onset += entry.ticks;
      }
    });
  }
  return rest;
}
const placed = new WeakMap<Bar, Array<{ onset: number; symbol: string }>>();

const lengthOfBar = (bar: Bar | undefined) => bar?.entries.reduce((sum, entry) => sum + entry.ticks, 0) ?? 0;

/** The same bars in every voice, each as long as its meter; a pickup and the two halves of a bar around a repeat stay short. */
function levelBars(voices: Voice[], first: Meter, warnings: Set<string>) {
  const count = Math.max(...voices.map((voice) => voice.bars.length));
  let meter = first;
  const levelled = voices.map(() => [] as Bar[]);
  const uneven: number[] = [];
  let pickup = 0;
  for (let index = 0; index < count; index += 1) {
    const bars = voices.map((voice) => voice.bars[index] ?? { entries: [] });
    meter = bars.find((bar) => bar.meter)?.meter ?? meter;
    const longest = Math.max(...bars.map(lengthOfBar));
    const pieces = Math.max(1, Math.ceil(longest / meter.ticks - 1e-6));
    if (index === 0 && longest < meter.ticks) pickup = 1;
    const shown = levelled[0]!.length + 1 - pickup;
    if (pieces > 1) { uneven.push(shown); warnings.add(`Bar ${shown} is longer than its meter and was divided.`); }
    const nextStarts = voices.some((voice) => voice.bars[index + 1]?.repeatStart);
    const mayBeShort = index === 0 || index === count - 1 || bars.some((bar) => bar.repeatEnd || bar.repeatStart || bar.ending) || nextStarts;
    if (pieces === 1 && longest < meter.ticks && !mayBeShort) { uneven.push(shown); warnings.add(`Bar ${shown} is shorter than its meter and was filled with rests.`); }
    const length = pieces > 1 || !mayBeShort || !longest ? pieces * meter.ticks : longest;
    bars.forEach((bar, voice) => levelled[voice]!.push(...divide(bar, length, pieces > 1 ? meter.ticks : length)));
  }
  voices.forEach((voice, index) => { voice.bars = levelled[index]!; });
  return uneven;
}

function divide(bar: Bar, length: number, size: number): Bar[] {
  const filled = lengthOfBar(bar);
  if (!bar.entries.length) bar.entries.push({ ...silentEntry(length), wholeBar: true, kind: 'rest' });
  else if (filled < length) bar.entries.push(silentEntry(length - filled));
  if (size >= length) return [bar];
  const pieces: Bar[] = [];
  let piece: Bar = { ...bar, entries: [], repeatEnd: false, style: undefined };
  let room = size;
  for (const entry of bar.entries) {
    let left: Entry = entry;
    while (left.ticks > room) {
      const head: Entry = { ...left, ticks: room, written: Math.round((left.written * room) / left.ticks), tones: left.tones.map((tone) => ({ ...tone, tie: true })), slurStops: 0 };
      const tail: Entry = { ...left, ticks: left.ticks - room, written: left.written - head.written, slurStarts: 0, articulations: [], ornaments: [], symbols: [], directions: [], lyrics: new Map(), tiedFrom: true };
      if (room > 0) piece.entries.push(head);
      pieces.push(piece);
      piece = { entries: [] };
      left = room > 0 ? tail : left;
      room = size;
    }
    piece.entries.push(left);
    room -= left.ticks;
  }
  pieces.push(piece);
  for (const { onset, symbol } of placed.get(bar) ?? []) {
    const host = pieces[Math.floor(onset / size)];
    if (host) (placed.get(host) ?? placed.set(host, []).get(host)!).push({ onset: onset % size, symbol });
  }
  piece.repeatEnd = bar.repeatEnd;
  piece.style = bar.style;
  return pieces;
}
const silentEntry = (ticks: number): Entry => ({ kind: 'rest', tones: [], written: ticks, ticks, articulations: [], ornaments: [], slurStarts: 0, slurStops: 0, symbols: [], directions: [], lyrics: new Map() });

const TYPES: Array<[string, number]> = [['breve', 2 * WHOLE], ['whole', WHOLE], ['half', WHOLE / 2], ['quarter', WHOLE / 4], ['eighth', WHOLE / 8], ['16th', WHOLE / 16], ['32nd', WHOLE / 32], ['64th', WHOLE / 64], ['128th', WHOLE / 128]];
/** A length as notes that can be written, long ones first. */
function asNotes(ticks: number): Array<{ type: string; dots: number; ticks: number }> {
  const notes: Array<{ type: string; dots: number; ticks: number }> = [];
  let left = ticks;
  while (left > 0) {
    const found = TYPES.flatMap(([type, length]) => [2, 1, 0].map((dots) => ({ type, dots, ticks: length * (2 - 1 / 2 ** dots) }))).filter((note) => Number.isInteger(note.ticks) && note.ticks <= left).sort((a, b) => b.ticks - a.ticks);
    const note = found.find((entry) => entry.ticks === left) ?? found.find((entry) => entry.dots === 0);
    if (!note) break;
    notes.push(note);
    left -= note.ticks;
  }
  return notes.length ? notes : [{ type: '128th', dots: 0, ticks }];
}

function harmonyXml(symbol: string, offset: number) {
  const away = offset ? `<offset>${offset}</offset>` : '';
  if (NO_CHORD_PATTERN.test(symbol)) return `<harmony><root><root-step text="">C</root-step></root><kind text="N.C.">none</kind>${away}</harmony>`;
  if (chordSymbolProblem(symbol)) return `<direction placement="above"><direction-type><words>${escapeXml(symbol)}</words></direction-type>${away}</direction>`;
  const [rootText, bassText] = splitHarmonyBass(symbol.trim());
  const root = parseHarmonyRoot(rootText)!;
  const bass = bassText ? parseHarmonyRoot(bassText) : null;
  const quality = parseChordSuffix(root.suffix);
  const note = (name: string, value: { step: string; alter: number }) => `<${name}><${name}-step>${value.step}</${name}-step>${value.alter ? `<${name}-alter>${value.alter}</${name}-alter>` : ''}</${name}>`;
  return `<harmony>${note('root', root)}<kind text="${escapeXml(quality.text)}"${quality.bracketed ? ' parentheses-degrees="yes"' : ''}>${quality.kind}</kind>${bass ? note('bass', bass) : ''}`
    + `${quality.degrees.map((degree) => `<degree><degree-value>${degree.value}</degree-value><degree-alter>${degree.alter}</degree-alter><degree-type>${degree.type}</degree-type></degree>`).join('')}${away}</harmony>`;
}

const clefXml = (clef: string | undefined, number: number | null) => {
  const [sign, line] = CLEFS[(clef ?? 'treble').replace(/[+-]\d+$/, '')] ?? CLEFS.treble!;
  const octave = octaveOfClef(clef);
  return `<clef${number ? ` number="${number}"` : ''}><sign>${sign}</sign>${line ? `<line>${line}</line>` : ''}${octave ? `<clef-octave-change>${octave}</clef-octave-change>` : ''}</clef>`;
};
const keyXml = (key: { fifths: number; mode: string }) => `<key><fifths>${key.fifths}</fifths><mode>${key.mode}</mode></key>`;
const timeXml = (meter: Meter) => `<time${meter.symbol ? ` symbol="${meter.symbol}"` : ''}><beats>${meter.beats}</beats><beat-type>${meter.beatType}</beat-type></time>`;

function writeXml(parts: PartOfTune[], header: { composer: string; subtitle?: string }, title: string, start: { key: { fifths: number; mode: string }; meter: Meter }) {
  const list = parts.map((part, index) => `<score-part id="P${index + 1}"><part-name>${escapeXml(part.name)}</part-name></score-part>`).join('');
  const music = parts.map((part, index) => `<part id="P${index + 1}">${writePart(part, start)}</part>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${escapeXml(title)}</work-title></work>${header.subtitle ? `<movement-title>${escapeXml(header.subtitle)}</movement-title>` : ''}`
    + `<identification>${header.composer ? `<creator type="composer">${escapeXml(header.composer)}</creator>` : ''}<encoding><software>Nex Note</software></encoding></identification><part-list>${list}</part-list>${music}</score-partwise>`;
}

function writePart(part: PartOfTune, start: { key: { fifths: number; mode: string }; meter: Meter }) {
  const voices = part.staves.flatMap((staff, staffIndex) => staff.voices.map((voice, place) => ({ voice, staff: staffIndex + 1, number: staffIndex * 4 + place + 1 })));
  const top = voices[0]!.voice;
  const slurs = new Map<Voice, number[]>();
  const ties = new Map<Voice, Set<string>>();
  const several = part.staves.length > 1;
  let meter = start.meter;
  let endingOpen: string | null = null;
  return top.bars.map((bar, index) => {
    const length = lengthOfBar(bar);
    meter = bar.meter ?? meter;
    const pickup = index === 0 && length < meter.ticks;
    const attributes = index === 0
      ? `<attributes><divisions>${WHOLE / 4}</divisions>${keyXml(bar.key ?? start.key)}${timeXml(meter)}${several ? `<staves>${part.staves.length}</staves>` : ''}${part.staves.map((staff, staffIndex) => clefXml(staff.voices[0]!.clef, several ? staffIndex + 1 : null)).join('')}`
        + `${part.transpose ? `<transpose><diatonic>${Math.round(((part.transpose % 12) * 7) / 12)}</diatonic><chromatic>${part.transpose % 12}</chromatic>${Math.trunc(part.transpose / 12) ? `<octave-change>${Math.trunc(part.transpose / 12)}</octave-change>` : ''}</transpose>` : ''}</attributes>`
      : ((inner) => (inner ? `<attributes>${inner}</attributes>` : ''))(`${bar.key ? keyXml(bar.key) : ''}${bar.meter ? timeXml(bar.meter) : ''}${part.staves.map((staff, staffIndex) => { const clef = staff.voices[0]!.bars[index]?.clef; return clef ? clefXml(clef, several ? staffIndex + 1 : null) : ''; }).join('')}`);
    const left = bar.repeatStart || bar.ending ? `<barline location="left">${bar.repeatStart ? '<bar-style>heavy-light</bar-style>' : ''}${bar.ending ? `<ending number="${bar.ending}" type="start"/>` : ''}${bar.repeatStart ? '<repeat direction="forward"/>' : ''}</barline>` : '';
    if (bar.ending) endingOpen = bar.ending;
    const next = top.bars[index + 1];
    // An ending lasts to the repeat, to a stronger line, to the next ending, or to the end.
    const stops = endingOpen && (bar.repeatEnd || bar.style || next?.ending || !next);
    const ending = stops ? `<ending number="${endingOpen}" type="${bar.repeatEnd ? 'stop' : 'discontinue'}"/>` : '';
    if (stops) endingOpen = null;
    const style = bar.repeatEnd ? 'light-heavy' : bar.style ?? (next ? '' : 'light-heavy');
    const right = style || ending ? `<barline location="right">${style ? `<bar-style>${style}</bar-style>` : ''}${ending}${bar.repeatEnd ? '<repeat direction="backward"/>' : ''}</barline>` : '';
    const notes = voices.map(({ voice, staff, number }, place) => `${place ? `<backup><duration>${length}</duration></backup>` : ''}${writeVoice(voice.bars[index]!, { staff: several ? staff : null, number, length, open: slurs.get(voice) ?? slurs.set(voice, []).get(voice)!, tied: ties.get(voice) ?? ties.set(voice, new Set()).get(voice)! })}`).join('');
    return `<measure number="${pickup ? 0 : index + (top.bars[0]!.entries.length && lengthOfBar(top.bars[0]) < (top.bars[0]!.meter ?? start.meter).ticks ? 0 : 1)}"${pickup ? ' implicit="yes"' : ''}>${attributes}${left}${notes}${right}</measure>`;
  }).join('');
}

function writeVoice(bar: Bar, { staff, number, length, open, tied }: { staff: number | null; number: number; length: number; open: number[]; tied: Set<string> }) {
  const symbols = [...(placed.get(bar) ?? [])];
  const staffXml = staff ? `<staff>${staff}</staff>` : '';
  let onset = 0;
  let output = '';
  for (const entry of bar.entries) {
    while (symbols.length && symbols[0]!.onset < onset + Math.max(entry.ticks, 1)) { const symbol = symbols.shift()!; output += harmonyXml(symbol.symbol, symbol.onset - onset); }
    output += entry.symbols.map((symbol) => harmonyXml(symbol, 0)).join('') + entry.directions.map((text) => (staff ? text.replace('</direction>', `${staffXml}</direction>`).replace(/(<sound[^>]*>)(<staff>\d+<\/staff>)/, '$2$1') : text)).join('');
    onset += entry.ticks;
    if (entry.kind === 'space') { output += `<forward><duration>${entry.ticks}</duration><voice>${number}</voice>${staffXml}</forward>`; continue; }
    const wholeBar = entry.kind === 'rest' && (entry.wholeBar || bar.entries.length === 1) && entry.ticks === length;
    const pieces = entry.grace ? asNotes(entry.written).slice(0, 1) : wholeBar ? [{ type: '', dots: 0, ticks: length }] : asNotes(entry.written);
    let given = 0;
    pieces.forEach((piece, at) => {
      const isLast = at === pieces.length - 1;
      const ticks = entry.grace ? 0 : isLast ? entry.ticks - given : Math.round((piece.ticks * entry.ticks) / entry.written);
      given += ticks;
      const ratio = entry.tuplet ? `<time-modification><actual-notes>${entry.tuplet.actual}</actual-notes><normal-notes>${entry.tuplet.normal}</normal-notes></time-modification>` : '';
      const shape = `${piece.type ? `<type>${piece.type}</type>` : ''}${'<dot/>'.repeat(piece.dots)}`;
      const tupletMarks = entry.tuplet ? `${entry.tuplet.starts && at === 0 && !entry.tiedFrom ? '<tuplet type="start" number="1" bracket="yes"/>' : ''}${entry.tuplet.stops && isLast ? '<tuplet type="stop" number="1"/>' : ''}` : '';
      if (entry.kind === 'rest') {
        const fermata = entry.articulations.includes('fermata') && isLast ? '<fermata/>' : '';
        output += `<note><rest${wholeBar ? ' measure="yes"' : ''}/><duration>${ticks}</duration><voice>${number}</voice>${shape}${ratio}${staffXml}${tupletMarks || fermata ? `<notations>${tupletMarks}${fermata}</notations>` : ''}</note>`;
        return;
      }
      // Slurs that end go first: a note may end one and begin the next.
      let slurXml = '';
      if (isLast) for (let count = 0; count < entry.slurStops && open.length; count += 1) slurXml += `<slur type="stop" number="${open.pop()}"/>`;
      if (at === 0) for (let count = 0; count < entry.slurStarts; count += 1) { const free = [1, 2, 3, 4, 5, 6].find((slur) => !open.includes(slur)); if (free) { open.push(free); slurXml += `<slur type="start" number="${free}"/>`; } }
      entry.tones.forEach((tone, place) => {
        const tiesOn = !isLast || tone.tie;
        const pitch = `${tone.step}${tone.alter}/${tone.octave}`;
        const tiedFrom = !entry.grace && tied.delete(pitch);
        if (tiesOn && !entry.grace) tied.add(pitch);
        const marks = place === 0 ? {
          articulations: at === 0 ? entry.articulations.filter((name) => name !== 'fermata').map((name) => `<${name}/>`).join('') : '',
          ornaments: at === 0 ? entry.ornaments.filter((name) => !name.endsWith('-bow')).map((name) => `<${name}/>`).join('') : '',
          technical: at === 0 ? entry.ornaments.filter((name) => name.endsWith('-bow')).map((name) => `<${name}/>`).join('') : '',
          fermata: isLast && entry.articulations.includes('fermata') ? '<fermata/>' : '',
        } : null;
        const notations = `${tiedFrom ? '<tied type="stop"/>' : ''}${tiesOn ? '<tied type="start"/>' : ''}${place === 0 ? slurXml + tupletMarks : ''}${marks?.ornaments ? `<ornaments>${marks.ornaments}</ornaments>` : ''}${marks?.technical ? `<technical>${marks.technical}</technical>` : ''}${marks?.articulations ? `<articulations>${marks.articulations}</articulations>` : ''}${marks?.fermata ?? ''}${entry.arpeggio && at === 0 ? '<arpeggiate/>' : ''}`;
        const lyrics = place === 0 && at === 0 ? [...entry.lyrics].map(([verse, lyric]) => `<lyric number="${verse}"><syllabic>${lyric.syllabic}</syllabic><text>${escapeXml(lyric.text)}</text></lyric>`).join('') : '';
        output += `<note>${entry.grace ? `<grace${entry.grace.slash ? ' slash="yes"' : ''}/>` : ''}${place ? '<chord/>' : ''}<pitch><step>${tone.step}</step>${tone.alter ? `<alter>${tone.alter}</alter>` : ''}<octave>${tone.octave}</octave></pitch>${entry.grace ? '' : `<duration>${ticks}</duration>`}`
          + `${tiedFrom ? '<tie type="stop"/>' : ''}${tiesOn ? '<tie type="start"/>' : ''}<voice>${number}</voice>${shape}${ratio}${entry.slash ? '<notehead>slash</notehead>' : ''}${staffXml}${notations ? `<notations>${notations}</notations>` : ''}${lyrics}</note>`;
      });
    });
  }
  return output;
}
