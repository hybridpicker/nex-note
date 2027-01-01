// How a musician would play what is written: phrases that rise and fall, beats of different weight, a melody
// above its chords, tones that do not fall together to the millisecond, and vibrato on long tones. The beat
// itself stays where it is, so the playhead and the metronome need not know, and the score is never changed.
import type { NotePlan } from './playing-marks';
import type { PlaybackTimeline } from './playback-timeline';
import type { NoteShape, PitchPoint } from './string-techniques';

interface WrittenNote {
  time: number; duration: number; midi: number; velocity: number;
  partId?: string; soundfont?: string; percussion?: boolean; shape?: NoteShape;
}

export interface Vibrato {
  cents: number;
  /** On a fretted string the finger can only push the pitch up. */
  upwards: boolean;
}

/** What changes against the written note. */
export interface PlayedNote {
  /** Real seconds behind the written place, never before it. */
  delay: number;
  velocity: number;
  /** Score seconds. */
  duration: number;
  vibrato?: Vibrato;
  /** The left hand alone sounds the note: a slur on a plucked string. */
  attack?: 'hammered' | 'pulled';
  /** The next note takes over the string. */
  joined?: boolean;
}

export type PlayingStyle = 'interpreted' | 'written';
const STYLE_KEY = 'nex-note:playing-style';

export function readPlayingStyle(): PlayingStyle {
  try { return window.localStorage.getItem(STYLE_KEY) === 'written' ? 'written' : 'interpreted'; } catch { return 'interpreted'; }
}

export function keepPlayingStyle(style: PlayingStyle) {
  try { window.localStorage.setItem(STYLE_KEY, style); } catch { /* It lasts until the app is closed. */ }
}

/** No note comes later than this. */
export const LATEST_DELAY_SECONDS = 0.04;
const TOGETHER = 0.004;
const PLUCKED = /guitar|_bass_|harp/;
const FRETTED = /guitar|_bass_/;
// Measured on the shipped sets: violin, viola, cello, flute, oboe, bassoon, saxophone, horn and choir have the
// vibrato in the recording (6 to 23 cents), and a second one would beat against it. Clarinet, tuba and the keys
// are played without one.
const VIBRATO: ReadonlyArray<readonly [RegExp, Vibrato]> = [
  [/guitar/, { cents: 22, upwards: true }],
  [/_bass_/, { cents: 12, upwards: true }],
  [/contrabass|trumpet|trombone/, { cents: 8, upwards: false }],
];
const VIBRATO_MIN_SECONDS = 0.6;
const VIBRATO_HERTZ = 5.2;

/** Always the same number from -1 to 1 for a note, so that a passage sounds the same each time. */
function chance(seed: number) {
  let value = Math.imul(seed ^ 0x9E3779B9, 0x85EBCA6B);
  value = Math.imul(value ^ (value >>> 13), 0xC2B2AE35);
  return ((value ^ (value >>> 16)) >>> 0) / 2147483648 - 1;
}

/** The notes of a part that begin together. */
interface Onset { notes: number[]; time: number; end: number; top: number; position: number; bar: number; bars: number }

/** Where a melody takes a breath: at a rest, after a long tone that ends with its bar, after four bars at the latest. */
function phrasesOf(onsets: readonly Onset[], quarterAt: (time: number) => number): Onset[][] {
  const phrases: Onset[][] = [];
  let current: Onset[] = [];
  for (const onset of onsets) {
    const before = current.at(-1);
    if (before) {
      const quarter = quarterAt(before.time);
      const bars = onset.bar - current[0]!.bar;
      const atBar = onset.position < 1e-3;
      if (onset.time - before.end > quarter * 0.45 || (atBar && (bars >= 4 || (bars >= 2 && before.end - before.time >= quarter * 1.8)))) {
        phrases.push(current);
        current = [];
      }
    }
    current.push(onset);
  }
  if (current.length) phrases.push(current);
  return phrases;
}

/** Decibels for the weight of a place in the bar. */
function weight(position: number, bars: number) {
  // Three eighths are one beat in 6/8, 9/8 and 12/8; a bar of three eighths is one beat of its own.
  const eighths = Math.round(bars * 8);
  const beat = eighths % 3 === 0 && eighths !== 6 && Math.abs(bars * 8 - eighths) < 1e-3 && eighths > 6 ? 3 / 8 : 1 / 4;
  if (position < 1e-3) return 0.8;
  const beats = position / beat;
  return Math.abs(beats - Math.round(beats)) < 1e-2 ? 0 : -0.9;
}

/** The notes as they are played, in the order of the written ones. `plans` are theirs from `planNotes`. */
export function interpretNotes(notes: readonly WrittenNote[], plans: readonly NotePlan[], timeline: Pick<PlaybackTimeline, 'locate' | 'spans'>): PlayedNote[] {
  const played = notes.map((note): PlayedNote => ({ delay: 0, velocity: note.velocity, duration: note.duration }));
  const parts = new Map<string, number[]>();
  notes.forEach((note, index) => {
    // The hits of a drummer differ a little; the time stays with the drums.
    if (note.percussion) { played[index]!.velocity = louder(note.velocity, chance(index * 31 + note.midi) * 0.8); return; }
    const part = note.partId ?? '';
    const own = parts.get(part);
    if (own) own.push(index);
    else parts.set(part, [index]);
  });

  for (const indices of parts.values()) {
    const onsets: Onset[] = [];
    for (const index of indices) {
      const note = notes[index]!;
      const last = onsets.at(-1);
      if (last && note.time - last.time <= TOGETHER) {
        last.notes.push(index);
        last.end = Math.max(last.end, note.time + note.duration);
        last.top = Math.max(last.top, note.midi);
      } else {
        const place = timeline.locate(note.time + 1e-3);
        const span = timeline.spans[place.spanIndex];
        onsets.push({
          notes: [index], time: note.time, end: note.time + note.duration, top: note.midi, bar: place.spanIndex,
          position: Math.max(0, place.positionWholes - 2e-3), bars: span ? (span.endBeat - span.startBeat) / 4 : 1,
        });
      }
    }
    const quarterAt = (time: number) => {
      const beats = timeline.locate(time + 0.05).beats - timeline.locate(time).beats;
      return beats > 0 ? 0.05 / beats : 0.5;
    };
    let place = 0;
    for (const phrase of phrasesOf(onsets, quarterAt)) {
      const begins = phrase[0]!.time;
      const lasts = Math.max(0.001, phrase.at(-1)!.time - begins);
      // The highest tone is the goal; of two equal ones the later.
      const goal = phrase.reduce((best, onset) => (onset.top >= best.top ? onset : best));
      const summit = Math.min(0.85, Math.max(0.15, (goal.time - begins) / lasts));
      for (const onset of phrase) {
        const way = (onset.time - begins) / lasts;
        const far = way < summit ? (summit - way) / summit : (way - summit) / (1 - summit);
        const arc = phrase.length > 2 ? 1.4 - 2.8 * far ** 1.4 : 0;
        const level = arc + weight(onset.position, onset.bars);
        playOnset(onset, onsets[place - 1], onsets[place + 1], level, onset === phrase.at(-1));
        place += 1;
      }
    }

    function playOnset(onset: Onset, before: Onset | undefined, next: Onset | undefined, level: number, last: boolean) {
      const first = notes[onset.notes[0]!]!;
      const sound = first.soundfont ?? '';
      const room = next ? next.time - onset.time : 1;
      // Fast notes stay even, or they would stumble.
      const free = Math.min(1, room / 0.3);
      const late = (0.005 + (chance(onset.notes[0]! * 17 + 5) + 1) * 0.005 + (onset.position < 1e-3 ? 0 : 0.003)) * free;
      const chord = [...onset.notes].sort((left, right) => notes[left]!.midi - notes[right]!.midi);
      const strum = PLUCKED.test(sound) && chord.length > 2 ? Math.min(0.006, 0.025 / chord.length) * free : 0;
      chord.forEach((index, order) => {
        const note = notes[index]!;
        const result = played[index]!;
        const inner = chord.length > 1 && note.midi !== onset.top ? -1 : 0;
        result.velocity = louder(note.velocity, level + inner + chance(index * 13 + note.midi) * 0.4);
        result.delay = Math.min(LATEST_DELAY_SECONDS, late + strum * order);
        const plan = plans[index];
        const end = note.time + note.duration;
        if (plan?.bound && next && Math.abs(next.time - end) < 0.12) result.duration = next.time - note.time + 0.012;
        // A breath before the next phrase, where the notes leave none.
        else if (last && next && next.time - end < 0.03 && note.duration > 0.25) result.duration = note.duration - Math.min(0.07, note.duration * 0.12);
      });

      if (chord.length > 1) return;
      const note = first;
      const result = played[onset.notes[0]!]!;
      const from = before?.notes.length === 1 ? before.notes[0]! : undefined;
      const lead = from != null ? notes[from]! : undefined;
      if (FRETTED.test(sound) && lead && from != null && plans[from]?.bound && !note.shape?.attack && !lead.shape && note.midi !== lead.midi
        && Math.abs(note.midi - lead.midi) <= 4 && Math.abs(onset.time - before!.end) < 0.12) {
        result.attack = note.midi > lead.midi ? 'hammered' : 'pulled';
        played[from]!.joined = true;
        played[from]!.duration = onset.time - before!.time;
        // Takes over the string where it is.
        result.delay = played[from]!.delay;
      }
      const vibrato = VIBRATO.find(([pattern]) => pattern.test(sound))?.[1];
      if (vibrato && note.duration >= VIBRATO_MIN_SECONDS && !note.shape?.pitch && !note.shape?.damp) result.vibrato = vibrato;
    }
  }
  return played;
}

/** Loudness is the square of the velocity (lib/playback-dynamics.ts). */
function louder(velocity: number, decibels: number) {
  return Math.min(1, Math.max(0.05, velocity * 10 ** (decibels / 40)));
}

/** A vibrato that comes in once the tone stands. Times in score seconds at `scale`, as shapes have them. */
export function vibratoPitch({ cents, upwards }: Vibrato, seconds: number, scale: number): PitchPoint[] {
  const points: PitchPoint[] = [[0, 0]];
  const begins = Math.min(0.28, seconds * 0.4);
  for (let time = begins; time < seconds + 0.2; time += 0.02) {
    const depth = (cents / 100) * Math.min(1, (time - begins) / 0.45);
    const wave = 2 * Math.PI * VIBRATO_HERTZ * (time - begins);
    points.push([time * scale, upwards ? (depth * (1 - Math.cos(wave))) / 2 : depth * Math.sin(wave)]);
  }
  return points;
}

/** The shape of a note with what the player adds. `seconds` is its real length. */
export function playedShape(shape: NoteShape | undefined, played: PlayedNote, seconds: number, scale: number): NoteShape | undefined {
  if (!played.vibrato && !played.attack && !played.joined) return shape;
  return {
    ...shape,
    ...(played.attack ? { attack: played.attack } : {}),
    ...(played.joined ? { joined: true } : {}),
    ...(played.vibrato && seconds >= VIBRATO_MIN_SECONDS ? { pitch: vibratoPitch(played.vibrato, seconds, scale) } : {}),
  };
}
