import { pitchToMidi } from '@/src/shared/music/accidentals';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from '@/src/score-core/model/types';
import type { ScoreClipboardPayload } from '@/src/shared/schemas/clipboard';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/**
 * `writeMusic` is a command of the agent interface only: whole bars of one voice, in the words `get_measures`
 * answers with. It becomes one `pasteContent`, so a window needs to know nothing of it.
 */
export const WRITE_MUSIC = 'writeMusic';

/** Lengths in fractions of a whole note. */
const LENGTHS: Record<string, [number, number]> = {
  breve: [2, 1], whole: [1, 1], half: [1, 2], quarter: [1, 4], eighth: [1, 8], '16th': [1, 16], '32nd': [1, 32], '64th': [1, 64],
};
const LENGTH_WORDS: Record<string, string> = {
  ...Object.fromEntries(Object.keys(LENGTHS).map((name) => [name, name])),
  '8th': 'eighth', sixteenth: '16th', 'thirty-second': '32nd', 'sixty-fourth': '64th', '32th': '32nd',
};
export const ARTICULATION_WORDS = ['staccato', 'staccatissimo', 'accent', 'strong-accent', 'tenuto', 'spiccato', 'detached-legato', 'stress', 'unstress', 'soft-accent', 'breath-mark', 'caesura', 'scoop', 'plop', 'doit', 'falloff'];
/** Signs that live as elements in the file, each with the element around it. */
export const ORNAMENT_WORDS = ['trill-mark', 'mordent', 'inverted-mordent', 'turn', 'inverted-turn'];
export const TECHNICAL_WORDS = ['down-bow', 'up-bow', 'snap-pizzicato', 'stopped', 'open-string'];
const SPAN_WORDS = ['tremolo-1', 'tremolo-2', 'tremolo-3', 'arpeggio', 'arpeggio-up', 'arpeggio-down', 'glissando', 'glissando-wavy'];
export const TECHNIQUE_WORDS = ['hammer-on', 'hammer-on-stop', 'pull-off', 'pull-off-stop', 'slide', 'bend', 'vibrato', 'palm-mute', 'let-ring', 'dead-note', 'harmonic', 'pick-up', 'pick-down', 'tap'];
const ALTERS: Record<string, number> = { '': 0, n: 0, '#': 1, '##': 2, x: 2, b: -1, bb: -2 };
const MOST_BARS = 64;

export class MusicTextProblem extends Error {}

// ---- Fractions of a whole note, always in lowest terms.

type Fraction = [number, number];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const fraction = (num: number, den: number): Fraction => { const by = gcd(num, den) || 1; return [num / by, den / by]; };
const plus = (a: Fraction, b: Fraction) => fraction(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const minus = (a: Fraction, b: Fraction) => plus(a, [-b[0], b[1]]);
const times = (a: Fraction, b: Fraction) => fraction(a[0] * b[0], a[1] * b[1]);

/** A place or a length as musicians count it: in quarters where that is even, otherwise in the next smaller value. */
export function countFraction(num: number, den: number) {
  const [n, d] = fraction(num, den);
  return d < 4 && 4 % d === 0 ? `${n * (4 / d)}/4` : `${n}/${d}`;
}

interface Entry {
  text: string;
  at?: Fraction;
  grace: boolean;
  type: string;
  dots: number;
  wholeBar: boolean;
  rest: boolean;
  pitches: Array<{ step: string; alter: number; octave: number; tie: boolean; drum: boolean }>;
  tuplet?: [number, number];
  articulations: string[];
  /** Ornaments, bowing, tremolo, arpeggio, glissando. */
  signs: string[];
  /** One for each note of a chord, as `pitches` has them; "" for none. */
  fingers?: string[];
  fermata: boolean;
  slurStart: boolean;
  slurStop: boolean;
  slash: boolean;
  silent: boolean;
  hidden: boolean;
  /** Time in which the voice has nothing at all, not even a rest. */
  gap?: Fraction;
  frets?: Array<{ string: number; fret: number }>;
  techniques: string[];
  lyrics?: string;
}

/** Splits at a sign that stands outside of quotation marks. */
function splitOutsideQuotes(text: string, sign: string) {
  const parts = [''];
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const letter = text[index]!;
    if (quoted && letter === '\\') { parts[parts.length - 1] += letter + (text[index += 1] ?? ''); continue; }
    if (letter === '"') quoted = !quoted;
    if (letter === sign && !quoted) parts.push('');
    else parts[parts.length - 1] += letter;
  }
  if (quoted) throw new MusicTextProblem('A quotation mark of the lyrics is not closed.');
  return parts.map((part) => part.trim());
}

function readPitch(word: string) {
  const [, drum, step, accidental, octave, tie] = /^(drum@)?([A-Ga-g])(##|#|x|bb|b|n)?(\d)(~)?$/.exec(word) ?? [];
  return step ? { step: step.toUpperCase(), alter: ALTERS[accidental ?? '']!, octave: Number(octave), tie: Boolean(tie), drum: Boolean(drum) } : null;
}

function readEntry(text: string): Entry {
  const refuse = (why: string): never => { throw new MusicTextProblem(`"${text}": ${why}`); };
  const entry: Entry = { text, grace: false, type: '', dots: 0, wholeBar: false, rest: false, pitches: [], articulations: [], signs: [], techniques: [], fermata: false, slurStart: false, slurStop: false, slash: false, silent: false, hidden: false };
  let rest = text;
  const lyrics = /"(?:[^"\\]|\\.)*"/.exec(rest);
  if (lyrics) {
    try { entry.lyrics = JSON.parse(lyrics[0]) as string; } catch { refuse('the lyrics cannot be read.'); }
    rest = rest.replace(lyrics[0], ' ');
  }
  // The ids of `withIds` are allowed and mean nothing here: written music gets new ones.
  const words = rest.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean);
  const at = /^(\d+)\/(\d+)$/.exec(words[0] ?? '');
  if (at && Number(at[2]) > 0) { entry.at = fraction(Number(at[1]), Number(at[2])); words.shift(); }
  if (words[0] === 'grace') { entry.grace = true; words.shift(); }

  if (words[0] === 'gap') {
    const [, num, den] = /^(\d+)\/(\d+)$/.exec(words[1] ?? '') ?? [];
    if (!Number(num) || !Number(den) || words.length > 2) refuse('a gap is written "gap 1/4". It leaves the voice without notes and rests for that time; a rest the reader sees is "quarter rest".');
    return { ...entry, rest: true, gap: fraction(Number(num), Number(den)) };
  }
  const length = words.shift() ?? '';
  if (length === 'whole-bar') entry.wholeBar = true;
  else {
    const [, name = '', dots = ''] = /^([0-9a-z-]+?)(\.{0,2})$/.exec(length) ?? [];
    const type = LENGTH_WORDS[name];
    if (!type) refuse(`a length must come first: ${Object.keys(LENGTHS).join(', ')}, with "." or ".." for dots, or "whole-bar".`);
    entry.type = type!;
    entry.dots = dots.length;
  }

  const what = words.shift() ?? '';
  if (what === 'rest') entry.rest = true;
  else {
    entry.pitches = what.split('+').map((word) => readPitch(word) ?? refuse(`"${word}" is no pitch. Write C5, F#4 or Bb3, a chord as C4+E4+G4, or "rest".`));
    if (entry.wholeBar) refuse('"whole-bar" goes with "rest" only. Give a note its own length.');
  }
  if (entry.grace && entry.rest) refuse('a grace note needs a pitch.');

  while (words.length) {
    const word = words.shift()!;
    if (word === 'tuplet') {
      const [, actual, normal] = /^(\d{1,2}):(\d{1,2})$/.exec(words.shift() ?? '') ?? [];
      if (!Number(actual) || !Number(normal)) refuse('a tuplet is written "tuplet 3:2".');
      entry.tuplet = [Number(actual), Number(normal)];
    } else if (word === 'string/fret') {
      entry.frets = (words.shift() ?? '').split('+').map((pair) => {
        const [, string, fret] = /^([1-6])\/(\d{1,2})$/.exec(pair) ?? refuse('write "string/fret 2/3", for a chord "2/3+3/2" in the order of its notes.');
        return { string: Number(string), fret: Number(fret) };
      });
      if (entry.frets.length !== entry.pitches.length) refuse('every note of a chord needs its own string and fret.');
    } else if (word === 'fingering') {
      entry.fingers = (words.shift() ?? '').split('+').map((finger) => (finger === '-' ? '' : finger));
      if (entry.fingers.length > entry.pitches.length || entry.fingers.every((finger) => !finger)) refuse('write "fingering 2", for a chord "fingering 1+3+5" in the order of its notes, with "-" for a note without one.');
    } else if (word === 'fermata') entry.fermata = true;
    else if (word === 'slur-start') entry.slurStart = true;
    else if (word === 'slur-stop') entry.slurStop = true;
    else if (word === 'slash-notehead') entry.slash = true;
    else if (word === 'silent') entry.silent = true;
    else if (word === 'hidden') entry.hidden = true;
    else if (word === 'marcato') entry.articulations.push('strong-accent');
    else if (ARTICULATION_WORDS.includes(word)) entry.articulations.push(word);
    else if (ORNAMENT_WORDS.includes(word) || TECHNICAL_WORDS.includes(word) || SPAN_WORDS.includes(word)) entry.signs.push(word);
    else if (TECHNIQUE_WORDS.includes(word)) entry.techniques.push(word);
    else if (readPitch(word)) refuse(`two notes need a comma between them, and the notes of a chord a "+": "${what}+${word}".`);
    else refuse(`"${word}" is not known here. Possible: tuplet 3:2, fermata, slur-start, slur-stop, slash-notehead, silent, hidden, ${[...ARTICULATION_WORDS, ...ORNAMENT_WORDS, ...TECHNICAL_WORDS, ...SPAN_WORDS].join(', ')}, fingering 2, and lyrics in quotation marks. Dynamics, chord symbols and other signs have commands of their own.`);
  }
  if (entry.techniques.length && !entry.frets) refuse(`"${entry.techniques[0]}" belongs to a note of a tablature and needs its "string/fret".`);
  return entry;
}

const notated = (entry: Entry): Fraction => entry.gap ?? times(LENGTHS[entry.type]!, entry.dots === 2 ? [7, 4] : entry.dots ? [3, 2] : [1, 1]);

/** The entries that make one tuplet: as many as fill it, so that two triplets in a row stay two. */
function groupTuplets(entries: Entry[]) {
  const groups: Entry[][] = [];
  let open: { entries: Entry[]; ratio: string; sum: Fraction } | null = null;
  const unfinished = () => { throw new MusicTextProblem(`"${open!.entries[0]!.text}": the tuplet ${open!.ratio} that begins here is not filled. Every note and rest of it carries "tuplet ${open!.ratio}".`); };
  for (const entry of entries) {
    if (entry.grace) continue;
    const ratio: string | undefined = entry.tuplet?.join(':');
    if (open && open.ratio !== ratio) unfinished();
    if (!ratio) continue;
    open ??= { entries: [], ratio, sum: [0, 1] };
    open.entries.push(entry);
    open.sum = plus(open.sum, notated(entry));
    // Filled when it holds its number of notes of some plain value.
    const unit: Fraction = fraction(open.sum[0], open.sum[1] * entry.tuplet![0]);
    if (open.entries.length > 1 && unit[0] === 1 && Number.isInteger(Math.log2(unit[1]))) {
      groups.push(open.entries);
      open = null;
    }
  }
  if (open) unfinished();
  return groups;
}

/** "Ky-" as the page shows it: a hyphen leads to the next syllable. */
function readLyrics(text: string, openVerses: Set<number>) {
  return text.split(' / ').filter(Boolean).map((line) => {
    const [, verse, word = ''] = /^(?:(\d{1,2})\.(?=\S))?([\s\S]*)$/.exec(line.trim()) ?? [];
    const verseNumber = Number(verse ?? 1);
    const goesOn = word.length > 1 && word.endsWith('-');
    const wasOpen = openVerses.has(verseNumber);
    if (goesOn) openVerses.add(verseNumber); else openVerses.delete(verseNumber);
    const syllabic = goesOn ? (wasOpen ? 'middle' : 'begin') : wasOpen ? 'end' : 'single';
    return { verseNumber, text: goesOn ? word.slice(0, -1) : word, syllabic } as const;
  });
}

interface SlurPlace { measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number }

/** The far ends of the slurs that have one end in these bars of a voice and the other before or behind them. */
function slursOverEdges(document: ScoreDocumentModel, staff: StaffNode, voiceId: number, from: number, to: number) {
  const places = new Map<string, SlurPlace>();
  for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
    places.set(event.id, { measureNumber: measure.measureNumber, staffIndex: staff.staffIndex, voiceId: voice.voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen });
  }
  const inside = (place: SlurPlace) => place.voiceId === voiceId && place.measureNumber >= from && place.measureNumber <= to;
  const incoming: SlurPlace[] = [];
  const outgoing: SlurPlace[] = [];
  for (const { startEventId, stopEventId } of document.slurs) {
    const start = places.get(startEventId ?? '');
    const stop = places.get(stopEventId ?? '');
    if (!start || !stop || inside(start) === inside(stop)) continue;
    if (inside(stop)) incoming.push(start); else outgoing.push(stop);
  }
  return { incoming, outgoing };
}

/** How the tablature below plays this note or chord now: what keeps its pitches keeps its grip. */
function gripsInTab(part: PartNode, staff: StaffNode, voiceId: number, bar: number, at: Fraction, entry: Entry) {
  const notesAt = (from: StaffNode | undefined, match: (voice: number) => boolean) => (from?.measures.find((measure) => measure.measureNumber === bar)?.voices ?? [])
    .filter((voice) => match(voice.voiceId)).flatMap((voice) => voice.events)
    .filter((event): event is NoteEvent => event.kind === 'note' && event.durationDivisions > 0 && event.timestampNum * at[1] === at[0] * event.timestampDen)
    .sort((left, right) => pitchToMidi(left.pitch) - pitchToMidi(right.pitch));
  if (entry.grace) return [];
  const before = notesAt(staff, (voice) => voice === voiceId);
  const tab = notesAt(part.staves.find((other) => other !== staff && part.tabTunings?.some((tuning) => tuning.staffIndex === other.staffIndex)), (voice) => (voice - 1) % 4 === (voiceId - 1) % 4);
  if (tab.length !== before.length || tab.some((note) => !note.guitar)) return [];
  const grips = entry.pitches.map((pitch) => tab[before.findIndex((note) => pitchToMidi(note.pitch) === pitchToMidi(pitch))]?.guitar);
  return grips.every((grip) => grip !== undefined) ? grips : [];
}

function notationOf(entry: Entry, tone: number) {
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const inside = (names: string[]) => (tone === 0 ? entry.signs.filter((sign) => names.includes(sign)).map((sign) => `<${sign}/>`).join('') : '');
  const ornaments = inside(ORNAMENT_WORDS);
  const technical = `${inside(TECHNICAL_WORDS)}${entry.fingers?.[tone] ? `<fingering>${escape(entry.fingers[tone]!)}</fingering>` : ''}`;
  const notationChildren = [...(ornaments ? [`<ornaments>${ornaments}</ornaments>`] : []), ...(technical ? [`<technical>${technical}</technical>`] : [])];
  return notationChildren.length ? { preservedXml: { notationChildren } } : {};
}

export interface WriteMusicTarget { document: ScoreDocumentModel; part: PartNode; staff: StaffNode; measureNumber: number; voiceId: number }

/**
 * The commands for `music` from a bar on, one bar after the other with "|" between them. A slur that comes in from the
 * bar before or leads out of the last one is lost with its note; where the music still has its end, it is drawn again.
 */
export function musicToCommands(music: string, { document, part, staff, measureNumber, voiceId }: WriteMusicTarget): ScoreCommand[] {
  const bars = splitOutsideQuotes(music.trim().replace(/^\|+|\|+$/g, ''), '|').map((bar) => splitOutsideQuotes(bar.replace(/,\s*$/, ''), ','));
  if (bars.length > MOST_BARS) throw new MusicTextProblem(`One command writes ${MOST_BARS} bars at most.`);
  const firstIndex = staff.measures.findIndex((measure) => measure.measureNumber === measureNumber);
  const missing = firstIndex + bars.length - staff.measures.length;
  if (missing > 0) throw new MusicTextProblem(`The music has ${bars.length} bars, and the score ends ${missing} earlier. Put ${missing} insertMeasureAfter with "measureNumber":${staff.measures.at(-1)!.measureNumber} before it.`);

  const placed: Array<{ entry: Entry; start: Fraction; inBar: Fraction; length: Fraction; measureNumber: number }> = [];
  const tuplets: Entry[][] = [];
  let barStart: Fraction = [0, 1];
  bars.forEach((texts, index) => {
    const measure = staff.measures[firstIndex + index]!;
    const inThisBar = (why: string) => new MusicTextProblem(bars.length > 1 ? `Bar ${measure.measureNumber}: ${why}` : why);
    const timing = getEffectiveMeasureTimingFromStaff(staff, { measureNumber: measure.measureNumber })!;
    const capacity = fraction(timing.durationDivisions, timing.divisions * 4);
    let at: Fraction = [0, 1];
    try {
      if (texts.every((text) => !text)) throw new MusicTextProblem('The bar is empty. An empty bar is "whole-bar rest".');
      const entries = texts.map(readEntry);
      tuplets.push(...groupTuplets(entries));
      for (const entry of entries) {
        const length: Fraction = entry.grace ? [0, 1] : entry.wholeBar ? capacity
          : entry.tuplet ? times(notated(entry), [entry.tuplet[1], entry.tuplet[0]]) : notated(entry);
        if (entry.at && minus(entry.at, at)[0] !== 0) throw new MusicTextProblem(`"${entry.text}" says ${countFraction(...entry.at)}, but the lengths before it lead to ${countFraction(...at)}. The places can be left out.`);
        placed.push({ entry, start: plus(barStart, at), inBar: at, length, measureNumber: measure.measureNumber });
        at = plus(at, length);
      }
    } catch (error) {
      throw error instanceof MusicTextProblem ? inThisBar(error.message) : error;
    }
    const over = minus(at, capacity);
    if (over[0] !== 0) throw inThisBar(`it holds ${countFraction(...capacity)}, and the music is ${countFraction(...at)} long: ${countFraction(Math.abs(over[0]), over[1])} too ${over[0] > 0 ? 'much' : 'little'}. Fill a bar with rests to its end.`);
    barStart = plus(barStart, capacity);
  });

  // As coarse as the music allows: the score takes this grid over.
  const grid = placed.reduce((least, { start, length }) => [start, length].reduce((den, [, other]) => (den * other) / gcd(den, other), least), 4) / 4;
  const ticks = ([num, den]: Fraction) => (num * grid * 4) / den;
  const timeline: ScoreClipboardPayload['timeline'] = [];
  const noteSpanners: ScoreClipboardPayload['noteSpanners'] = [];
  const marks = { lyricLines: [], glissandos: [], tremolos: [], arpeggios: [], fermataEventIds: [] } as NonNullable<ScoreClipboardPayload['marks']>;
  const graceNotes: NonNullable<ScoreClipboardPayload['graceNotes']> = [];
  const fingerings: NonNullable<ScoreClipboardPayload['fingerings']> = {};
  const idsOf = new Map<Entry, string[]>();
  const openVerses = new Set<number>();
  const openSlurs: Array<{ id: string; text: string; place: SlurPlace }> = [];
  const edges = slursOverEdges(document, staff, voiceId, measureNumber, measureNumber + bars.length - 1);
  const redrawn: ScoreCommand[] = [];
  const slur = (from: SlurPlace, to: SlurPlace) => redrawn.push({ type: 'toggleSlur', corePartId: part.id, ...from, stopLocator: { corePartId: part.id, ...to } } as ScoreCommand);

  placed.forEach(({ entry, start, inBar, length, measureNumber: bar }, index) => {
    const ids = (entry.rest ? ['rest'] : entry.pitches).map((_, tone) => `agent:${index}:${tone}`);
    idsOf.set(entry, ids);
    const common = {
      measureNumber: bar, staffIndex: staff.staffIndex, voiceId, timestampNum: ticks(inBar), timestampDen: grid * 4, durationDivisions: ticks(length),
      durationType: entry.gap ? undefined : entry.wholeBar ? 'whole' : entry.type, isDotted: entry.dots > 0, ...(entry.dots > 1 ? { dotCount: entry.dots } : {}),
      ...(entry.gap ? { gap: true } : {}), ...(entry.hidden || entry.gap ? { hidden: true } : {}), ...(entry.silent ? { silent: true } : {}), ...(entry.slash ? { notehead: 'slash' as const } : {}),
    };
    const add = (event: TimedEvent) => timeline.push({ sourceStaffIndex: staff.staffIndex, sourceVoiceId: voiceId, absStart: ticks(start), event });
    if (entry.rest) add({ id: ids[0]!, kind: 'rest', isChord: false, ...common, ...(entry.wholeBar ? { measureRest: 'typed' as const } : {}) });
    entry.pitches.forEach((pitch, tone) => {
      add({
        id: ids[tone]!, kind: 'note', isChord: tone > 0, ...common, pitch: { step: pitch.step, alter: pitch.alter, octave: pitch.octave },
        articulations: tone === 0 ? [...new Set(entry.articulations)] : [], ...(pitch.tie ? { tieStart: true } : {}), ...(pitch.drum ? { unpitched: {} } : {}),
        ...notationOf(entry, tone),
      } as NoteEvent);
      if (entry.grace) graceNotes.push({ id: `grace:${ids[tone]}`, eventId: ids[tone]!, slash: true });
      if (entry.frets) fingerings[ids[tone]!] = entry.frets[tone] as NonNullable<NoteEvent['guitar']>;
    });
    if (entry.techniques.length) fingerings[ids[0]!]!.techniques = entry.techniques as NonNullable<NoteEvent['guitar']>['techniques'];
    if (!entry.frets && !entry.rest) gripsInTab(part, staff, voiceId, bar, inBar, entry).forEach((grip, tone) => { fingerings[ids[tone]!] = grip; });
    // A rest for the bar outside of 4/4 would be split into values that add up to it.
    if (entry.wholeBar && length[0] !== length[1]) redrawn.push({ type: 'clearMeasureVoice', corePartId: part.id, measureNumber: bar, staffIndex: staff.staffIndex, voiceId } as ScoreCommand);
    if (entry.fermata) marks.fermataEventIds.push(ids[0]!);
    if (entry.lyrics) readLyrics(entry.lyrics, openVerses).forEach((line) => marks.lyricLines.push({ id: `lyric:${ids[0]}:${line.verseNumber}`, eventId: ids[0]!, ...line }));
    for (const sign of entry.signs) {
      if (sign.startsWith('tremolo-')) marks.tremolos.push({ id: `tremolo:${ids[0]}`, eventId: ids[0]!, lines: Number(sign.at(-1)) as 1 | 2 | 3, type: 'single' });
      if (sign.startsWith('arpeggio')) ids.forEach((id) => marks.arpeggios.push({ id: `arpeggio:${id}`, eventId: id, direction: sign === 'arpeggio' ? undefined : sign.slice('arpeggio-'.length) as 'up' | 'down' }));
      if (sign.startsWith('glissando')) {
        const next = placed.findIndex((other, at) => at > index && !other.entry.grace);
        if (next < 0 || placed[next]!.entry.rest) throw new MusicTextProblem(`"${entry.text}": a glissando needs a note after it in this music.`);
        marks.glissandos.push({ id: `gliss:${ids[0]}`, number: (marks.glissandos.length % 6) + 1, startEventId: ids[0]!, stopEventId: `agent:${next}:0`, lineType: sign === 'glissando' ? 'solid' : 'wavy' });
      }
    }
    const place = { measureNumber: bar, staffIndex: staff.staffIndex, voiceId, timestampNum: inBar[0], timestampDen: inBar[1] };
    if (entry.slurStop) {
      const from = openSlurs.pop();
      const outside = from ? undefined : edges.incoming.shift();
      if (from) noteSpanners.push({ id: `slur:${ids[0]}`, number: noteSpanners.length + 1, startEventId: from.id, stopEventId: ids[0]! });
      else if (outside) slur(outside, place);
      else throw new MusicTextProblem(`"${entry.text}": this slur-stop has no slur-start before it. To begin a slur in an earlier bar, write that bar too or use toggleSlur.`);
    }
    if (entry.slurStart) openSlurs.push({ id: ids[0]!, text: entry.text, place });
  });
  for (const open of openSlurs) {
    const outside = edges.outgoing.shift();
    if (!outside) throw new MusicTextProblem(`"${open.text}": this slur-start has no slur-stop after it. To end a slur in a later bar, write that bar too or use toggleSlur.`);
    slur(open.place, outside);
  }

  const lane = { sourceStaffIndex: staff.staffIndex, sourceVoiceId: voiceId };
  return [{
      type: 'pasteContent', targetPartId: part.id, targetStaffIndex: staff.staffIndex, mode: 'overwrite',
      targetOffset: { measureNumber, timestampNum: 0, timestampDen: 4 },
      clipboardData: {
        kind: 'score-content', version: 1, sourceDivisions: grid, durationDivisions: ticks(barStart), lanes: [lane], timeline, noteSpanners, timedDirections: [], graceNotes, marks,
        tuplets: tuplets.map((entries, index) => ({
          id: `tuplet:${index}`, number: index + 1, eventIds: entries.flatMap((entry) => idsOf.get(entry)!), actualNotes: entries[0]!.tuplet![0], normalNotes: entries[0]!.tuplet![1],
        })),
        ...(Object.keys(fingerings).length ? { fingerings } : {}),
      },
  } as ScoreCommand, ...redrawn];
}
