import { abcKey, keyAlter } from '@/lib/abc-notation';
import { abcToMusicXml } from '@/lib/abc-import';
import { fingerMelody, handAround, withTablature, type HandTrack } from './fingering';
import type { HeardNote } from './hear-melody';

/** Where the metronome's beats lie in the file. */
export interface TakeGrid {
  bpm: number;
  beatsPerBar: number;
  /** Seconds in the file at which the first beat of the first bar lies; may be negative. */
  offset: number;
}

export interface TakeNotation {
  xml: string;
  noteCount: number;
  bars: number;
  /** Bars, as the page numbers them, that hold a note whose pitch or place was not clear. */
  doubtfulBars: number[];
  /** How far the player was behind the click throughout, in milliseconds; it is taken out before the notes are placed. */
  behindClickMs: number;
  /** The share of a beat the first of two eighths takes, when the player swings. */
  swing: number | null;
  key: string;
  /** With tablature: how many notes have their place on the neck from the hand that the camera saw; the others are a guess. */
  tablature?: { notesWithHand: number };
}

/** A place or a length, counted in 48ths of a beat: sixteenths are 12, eighths of a triplet 16. */
const BEAT = 48;
type Division = 'straight' | 'triplet';
interface Placed { start: number; at: number; until: number; midi: number; legato: boolean; sure: boolean; damped?: boolean }

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** How far the playing as a whole lies behind the click, in beats: the shift that brings the notes closest to the eighths. */
function shiftOfPlayer(beats: number[], bpm: number) {
  // Nobody is further off than 70 ms throughout, and a sixteenth must never pass for a shift.
  const most = Math.min(0.07 * (bpm / 60), 0.11);
  let best = { shift: 0, cost: Infinity };
  for (let step = -20; step <= 20; step += 1) {
    const shift = (step / 20) * most;
    const cost = beats.reduce((sum, beat) => {
      const place = (beat - shift) * 2;
      return sum + Math.min(Math.abs(place - Math.round(place)) / 2, 0.08);
    }, 0) + Math.abs(shift) * 0.02 * beats.length;
    if (cost < best.cost) best = { shift, cost };
  }
  return best.shift;
}

/** Two notes to a beat, the second late again and again: swung eighths, which are written straight. */
function swingOf(beats: number[]) {
  const late: number[] = [];
  let straight = 0;
  let triplet = 0;
  const byBeat = new Map<number, number[]>();
  for (const beat of beats) { const whole = Math.floor(beat + 0.12); byBeat.set(whole, [...(byBeat.get(whole) ?? []), beat - whole]); }
  for (const places of byBeat.values()) {
    const inner = places.filter((place) => place > 0.2);
    if (inner.length === 1 && inner[0]! > 0.56 && inner[0]! < 0.72) late.push(inner[0]!);
    else if (inner.length === 1 && inner[0]! >= 0.42 && inner[0]! <= 0.56) straight += 1;
    else if (inner.length === 2 && Math.abs(inner[0]! - 1 / 3) < 0.09 && Math.abs(inner[1]! - 2 / 3) < 0.09) triplet += 1;
  }
  return late.length >= 4 && late.length >= 3 * straight && late.length > triplet ? median(late) : null;
}

/** For one beat: sixteenths or a triplet, whichever the notes lie closer to. A simpler reading wins a near tie. */
function divisionOf(places: number[]): Division {
  const cost = (points: number[], price: (point: number) => number) => places.reduce((sum, place) => {
    const nearest = points.reduce((best, point) => (Math.abs(place - point) + price(point) < Math.abs(place - best) + price(best) ? point : best));
    return sum + Math.abs(place - nearest) + price(nearest);
  }, 0);
  const straight = cost([0, 0.25, 0.5, 0.75, 1], (point) => (point % 0.5 ? 0.025 : 0));
  const triplet = cost([0, 1 / 3, 2 / 3, 1], (point) => (point % 1 ? 0.03 : 0));
  const inner = places.filter((place) => place > 0.15 && place < 0.87).length;
  return inner > 0 && triplet < straight - (inner === 1 ? 0.03 : 0) ? 'triplet' : 'straight';
}

function keyOf(notes: HeardNote[]) {
  // Krumhansl and Kessler: how well each tone fits a key.
  const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minor = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const weight = new Array<number>(12).fill(0);
  for (const note of notes) weight[note.midi % 12]! += Math.min(note.end - note.start, 1);
  const last = notes.at(-1);
  if (last) weight[last.midi % 12]! += 0.5;
  const match = (profile: number[], root: number) => {
    const rotated = weight.map((_, tone) => profile[(tone - root + 12) % 12]!);
    const [a, b] = [weight, rotated].map((list) => list.reduce((sum, value) => sum + value, 0) / 12);
    let up = 0; let left = 0; let right = 0;
    weight.forEach((value, tone) => { const x = value - a!; const y = rotated[tone]! - b!; up += x * y; left += x * x; right += y * y; });
    return left && right ? up / Math.sqrt(left * right) : 0;
  };
  let best = { fit: -Infinity, fifths: 0, mode: 'major' };
  for (let root = 0; root < 12; root += 1) for (const [mode, profile] of [['major', major], ['minor', minor]] as const) {
    const home = (root + (mode === 'minor' ? 3 : 0)) % 12;
    const sharps = (home * 7) % 12;
    const fit = match(profile, root);
    if (fit > best.fit) best = { fit, fifths: sharps > 6 ? sharps - 12 : sharps, mode };
  }
  return best;
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** A tone outside the key is a raised one when the melody goes up from it, and a lowered one when it goes down. */
function spell(midi: number, fifths: number, next: number | undefined) {
  const inKey = Object.keys(STEPS).find((step) => (STEPS[step]! + keyAlter(step, fifths) + 12) % 12 === midi % 12);
  const wanted = next !== undefined && next !== midi ? (next > midi ? 1 : -1) : fifths >= 0 ? 1 : -1;
  const natural = Object.keys(STEPS).find((step) => STEPS[step] === midi % 12);
  const step = inKey ?? natural ?? Object.keys(STEPS).find((name) => (STEPS[name]! + wanted + 12) % 12 === midi % 12)!;
  const alter = inKey ? keyAlter(step, fifths) : natural ? 0 : wanted;
  // The clef has an 8 below, and ABC writes a tone under it as the page shows it: an octave up.
  const octave = Math.floor((midi - alter) / 12);
  const sign = { '-1': '_', 0: '=', 1: '^' }[alter as -1 | 0 | 1];
  const letter = octave >= 5 ? step.toLowerCase() + "'".repeat(octave - 5) : step + ','.repeat(4 - octave);
  return `${sign}${letter}`;
}

/** Places the notes on the beats of the metronome and writes them down. */
export function notateMelody(heard: HeardNote[], grid: TakeGrid, title = 'Take', tablature?: { hand?: HandTrack }): TakeNotation {
  const perBeat = 60 / grid.bpm;
  const beatOf = (seconds: number) => (seconds - grid.offset) / perBeat;
  const played = heard.filter((note) => beatOf(note.start) > -0.5);
  if (!played.length) throw new Error('No notes were heard in this take.');
  const shift = shiftOfPlayer(played.filter((note) => !note.legato).map((note) => beatOf(note.start)), grid.bpm);
  const onsets = played.map((note) => Math.max(beatOf(note.start) - shift, 0));
  const swing = swingOf(onsets);
  // Swung eighths are pulled straight before they are placed.
  const straightened = (beat: number) => {
    if (!swing) return beat;
    const whole = Math.floor(beat);
    const part = beat - whole;
    return whole + (part < swing ? (part / swing) * 0.5 : 0.5 + ((part - swing) / (1 - swing)) * 0.5);
  };
  const beats = onsets.map(straightened);
  const places = new Map<number, number[]>();
  for (const beat of beats) { const whole = Math.floor(beat + 0.1); places.set(whole, [...(places.get(whole) ?? []), beat - whole]); }
  const divisions = new Map([...places].map(([beat, list]) => [beat, divisionOf(list)] as const));
  const snapped = (beat: number) => {
    const whole = Math.floor(beat + 0.1);
    const parts = divisions.get(whole) === 'triplet' ? 3 : 4;
    return whole * BEAT + Math.round((beat - whole) * parts) * (BEAT / parts);
  };

  const notes: Placed[] = [];
  played.forEach((note, index) => {
    const at = snapped(beats[index]!);
    const last = notes.at(-1);
    // Two notes on one place: a slip or a grace note shorter than the grid. The one that lasts is written.
    if (last && at <= last.at) {
      last.sure = false;
      if (note.end - note.start > played[index - 1]!.end - played[index - 1]!.start) Object.assign(last, { start: note.start, midi: note.midi, until: 0, legato: last.legato });
      last.until = straightened(beatOf(note.end) - shift) * BEAT;
      return;
    }
    notes.push({ start: note.start, at, until: straightened(beatOf(note.end) - shift) * BEAT, midi: note.midi, legato: note.legato, sure: note.sure, damped: note.damped });
  });
  const barLength = grid.beatsPerBar * BEAT;
  notes.forEach((note, index) => {
    const next = notes[index + 1]?.at;
    const isTriplet = divisions.get(Math.floor(note.at / BEAT)) === 'triplet';
    const unit = isTriplet ? 16 : 12;
    const heardUntil = Math.max(note.at + unit, Math.ceil((note.until - 6) / (BEAT / 2)) * (BEAT / 2));
    // A player lets go a little early; clearly less than an eighth of silence, or a third of the note, is no rest.
    if (next === undefined) note.until = Math.max(note.at + unit, Math.min(heardUntil, (Math.floor(note.at / barLength) + 1) * barLength));
    else note.until = next - note.until < (note.damped ? BEAT * 0.3 : Math.max(BEAT * 0.4, (next - note.at) * 0.34)) ? next : Math.min(heardUntil, next);
  });

  const key = keyOf(played);
  const firstBar = Math.floor(notes[0]!.at / barLength);
  const lastBar = Math.ceil(notes.at(-1)!.until / barLength);
  const lines: string[] = [];
  for (let bar = firstBar; bar < lastBar; bar += 1) lines.push(writeBar(notes, bar * barLength, barLength, divisions, key.fifths));
  const abc = [
    'X:1', `T:${title.replace(/[\r\n]+/g, ' ')}`, `M:${grid.beatsPerBar}/4`, 'L:1/16', `Q:${swing ? '"Swing" ' : ''}1/4=${Math.round(grid.bpm)}`,
    'V:1 clef=treble-8 name="Guitar"', `K:${abcKey(key.fifths, key.mode)}`, 'V:1', ...lines.map((line, index) => `${line} ${index === lines.length - 1 ? '|]' : '|'}`),
  ].join('\n');
  const xml = abcToMusicXml(abc).xml;
  return {
    xml: tablature ? withTablature(xml, notes, fingerMelody(notes, tablature.hand)) : xml,
    ...(tablature ? { tablature: { notesWithHand: notes.filter((note) => tablature.hand && handAround(tablature.hand, note.start) !== null).length } } : {}),
    noteCount: notes.length, bars: lastBar - firstBar,
    doubtfulBars: [...new Set(notes.filter((note) => !note.sure).map((note) => Math.floor(note.at / barLength) - firstBar + 1))],
    behindClickMs: Math.round(shift * perBeat * 1000), swing: swing ? Math.round(swing * 100) / 100 : null, key: abcKey(key.fifths, key.mode),
  };
}

interface Piece { at: number; length: number; note: Placed | null }

/** Cut where a reader looks for the beat: at the middle of the bar, and at every beat next to a triplet. */
function cut(at: number, length: number, barLength: number, isTriplet: (beat: number) => boolean): Array<[number, number]> {
  const pieces: Array<[number, number]> = [];
  let start = at;
  const end = at + length;
  while (start < end) {
    const beat = Math.floor(start / BEAT);
    const nextBeat = (beat + 1) * BEAT;
    const half = barLength === 4 * BEAT && start < 2 * BEAT ? 2 * BEAT : barLength;
    let stop = Math.min(end, barLength);
    if (isTriplet(beat)) stop = Math.min(stop, nextBeat);
    else {
      for (let other = beat + 1; other * BEAT < stop; other += 1) if (isTriplet(other)) { stop = other * BEAT; break; }
      const onBeat = start % BEAT === 0;
      const whole = onBeat && [24, 36, 48, 72, 96, 144, 192].includes(stop - start) && (start === 0 || stop <= half || start >= half);
      const syncopated = start % BEAT === 24 && stop - start === 48 && stop <= half;
      if (stop > nextBeat && !whole && !syncopated) {
        // The longest stretch of whole beats that can be written, or up to the next beat.
        const beats = onBeat ? [144, 96, 48].find((size) => start + size <= Math.min(stop, start === 0 ? stop : half)) : undefined;
        stop = beats ? start + beats : nextBeat;
      }
    }
    pieces.push([start, stop - start]);
    start = stop;
  }
  return pieces;
}

function writeBar(notes: Placed[], start: number, barLength: number, divisions: Map<number, Division>, fifths: number) {
  const isTriplet = (beat: number) => divisions.get(start / BEAT + beat) === 'triplet';
  const pieces: Piece[] = [];
  let cursor = 0;
  const add = (from: number, to: number, note: Placed | null) => { for (const [at, length] of cut(from, to - from, barLength, isTriplet)) pieces.push({ at, length, note }); };
  for (const note of notes) {
    const from = Math.max(note.at - start, 0);
    const to = Math.min(note.until - start, barLength);
    if (to <= 0 || from >= barLength || to <= from) continue;
    if (from > cursor) add(cursor, from, null);
    add(from, to, note);
    cursor = to;
  }
  if (!pieces.length) return 'Z';
  if (cursor < barLength) add(cursor, barLength, null);

  let text = '';
  let tripletOfBeat = -1;
  pieces.forEach((piece) => {
    const beat = Math.floor(piece.at / BEAT);
    const inTriplet = isTriplet(beat);
    if (inTriplet && tripletOfBeat !== beat) {
      text += ` (3:2:${pieces.filter((other) => Math.floor(other.at / BEAT) === beat).length}`;
      tripletOfBeat = beat;
    } else if (piece.at % BEAT === 0 || piece.length >= BEAT) text += ' ';
    // In sixteenths; an eighth of a triplet is written as two.
    const size = inTriplet ? (piece.length / 16) * 2 : piece.length / 12;
    if (!piece.note) { text += `z${size}`; return; }
    const index = notes.indexOf(piece.note);
    const begins = piece.note.at === start + piece.at;
    const ends = piece.note.until === start + piece.at + piece.length;
    const opens = begins && !piece.note.legato && notes[index + 1]?.legato;
    const closes = ends && piece.note.legato && !notes[index + 1]?.legato;
    text += `${opens ? '(' : ''}${spell(piece.note.midi, fifths, notes[index + 1]?.midi)}${size}${ends ? '' : '-'}${closes ? ')' : ''}`;
  });
  return text.trim();
}
