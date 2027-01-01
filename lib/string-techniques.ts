// How the left hand of a guitarist sounds: bends, slides, hammer-ons, pull-offs, taps, vibrato, and strings
// that are damped or left ringing. Neither rendering (MuseScore's or the app's own) carries them, so each
// played note is led back to its place in the score and gets the shape of its sound from there.
import type { PlaybackTimeline } from './playback-timeline';
import type { NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from '@/src/score-core/model/types';
import { withRepeatedBars } from '@/src/score-core/measure-repeat';
import { transpositionIn } from '@/src/score-core/query/clipboard';

interface PlayedNote { time: number; duration: number; midi: number; partId?: string; percussion?: boolean }

/** Seconds after the beginning of the note, and semitones away from its pitch. Straight lines between. */
export type PitchPoint = readonly [seconds: number, semitones: number];

export interface NoteShape {
  /** Not struck by the pick: the string already sounds. */
  attack?: 'hammered' | 'pulled' | 'slid' | 'tapped';
  /** How many seconds the string has sounded already when this note takes it over. */
  sounding?: number;
  pitch?: PitchPoint[];
  damp?: 'palm' | 'dead';
  /** How long the note sounds, where that is not its written length. */
  seconds?: number;
  /** The next note takes over the string, so this one leaves no tail. */
  joined?: boolean;
  /** Slides out into nothing and fades on the way. */
  fades?: boolean;
}

const STEPS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NEAR = 1e-3;

// ── What is written at a note ───────────────────────────────────────────────

interface Signs {
  hammerOut?: boolean; hammerIn?: boolean; tap?: boolean; vibrato?: boolean; palm?: boolean; dead?: boolean; ring?: boolean;
  /** To the next note, or out into nothing upwards or downwards. */
  slideOut?: 'next' | 'up' | 'down';
  slideIn?: 'above' | 'below';
  /** Semitones of a bend, with its points where the file has them: part of the note and semitones. */
  bend?: { semitones: number; points?: PitchPoint[] };
}

function signsOf(event: NoteEvent): Signs | null {
  const techniques = new Set(event.guitar?.techniques ?? []);
  const kept = event.preservedXml?.notationChildren?.join('') ?? '';
  if (!techniques.size && !/<(technical|slide)[\s>]/.test(kept)) return null;
  const signs: Signs = {};
  const both = '<(?:hammer-on|pull-off)\\b[^>]*';
  if (techniques.has('hammer-on') || techniques.has('pull-off') || new RegExp(`${both}type="start"`).test(kept)) signs.hammerOut = true;
  if (techniques.has('hammer-on-stop') || techniques.has('pull-off-stop') || new RegExp(`${both}type="stop"`).test(kept)) signs.hammerIn = true;
  if (techniques.has('tap') || /<tap[\s/>]/.test(kept)) signs.tap = true;
  if (techniques.has('vibrato')) signs.vibrato = true;
  if (techniques.has('palm-mute')) signs.palm = true;
  if (techniques.has('dead-note')) signs.dead = true;
  if (techniques.has('let-ring') || /<tied\b[^>]*type="let-ring"/.test(kept)) signs.ring = true;
  // A file from Guitar Pro says which slide and which bend it is.
  const slideOut = /gp:slide-out=(\w+)/.exec(kept)?.[1];
  const slideIn = /gp:slide-in=(\w+)/.exec(kept)?.[1];
  if (slideIn) signs.slideIn = /above/i.test(slideIn) ? 'above' : 'below';
  if (slideOut) signs.slideOut = /up$/i.test(slideOut) ? 'up' : /down$/i.test(slideOut) ? 'down' : 'next';
  else if (!slideIn && (techniques.has('slide') || /<slide\b[^>]*type="start"/.test(kept))) signs.slideOut = 'next';
  const points = /gp:bend-points=([\d:,]+)/.exec(kept)?.[1]?.split(',').map((point) => point.split(':').map(Number))
    .filter((point) => point.length === 2 && point.every(Number.isFinite))
    // Sixtieths of the note, and quarter tones.
    .map(([offset, value]): PitchPoint => [offset! / 60, value! / 2]);
  const written = Number.parseFloat(/<bend-alter>([^<]+)</.exec(kept)?.[1] ?? '');
  if (techniques.has('bend') || points?.length || Number.isFinite(written)) {
    signs.bend = { semitones: event.guitar?.bendAlter ?? (Number.isFinite(written) ? written : 1), ...(points?.length ? { points } : {}) };
  }
  return Object.keys(signs).length ? signs : null;
}

// ── The strings of a part ───────────────────────────────────────────────────

interface StringNote {
  measureNumber: number;
  start: number;
  /** In whole notes, with everything that is tied to it. */
  length: number;
  key: number;
  string?: number;
  grace: boolean;
  signs: Array<Signs & { from: number }>;
  next?: StringNote;
  before?: StringNote;
}

const startOf = (event: TimedEvent) => event.timestampNum / event.timestampDen;

function readStaff(part: PartNode, staff: StaffNode, bars: Map<number, StringNote[]>) {
  const voices = new Map<number, { open: StringNote[]; last: StringNote[] }>();
  for (const measure of staff.measures) {
    const transposition = transpositionIn(part, measure).chromatic + (part.capo ?? 0);
    const bar = bars.get(measure.measureNumber) ?? [];
    bars.set(measure.measureNumber, bar);
    for (const voice of measure.voices) {
      const state = voices.get(voice.voiceId) ?? { open: [], last: [] };
      voices.set(voice.voiceId, state);
      const chords: Array<{ start: number; grace: boolean; events: TimedEvent[] }> = [];
      for (const event of voice.events) {
        const grace = event.durationDivisions === 0;
        const last = chords.at(-1);
        if (last && last.start === startOf(event) && last.grace === grace && (!grace || event.isChord)) last.events.push(event);
        else chords.push({ start: startOf(event), grace, events: [event] });
      }
      for (const { start, grace, events } of chords) {
        const now: StringNote[] = [];
        for (const event of events) {
          if (event.kind !== 'note' || event.unpitched) continue;
          const key = (event.pitch.octave + 1) * 12 + (STEPS[event.pitch.step] ?? 0) + event.pitch.alter + transposition;
          const length = event.durationDivisions / event.timestampDen;
          const signs = signsOf(event);
          const tied = state.open.find((note) => note.key === key);
          const note: StringNote = tied ?? { measureNumber: measure.measureNumber, start, length: 0, key, string: event.guitar?.string, grace, signs: [] };
          if (signs) note.signs.push({ ...signs, from: note.length });
          note.length += length;
          if (!tied) bar.push(note);
          now.push(note);
          state.open = state.open.filter((other) => other !== note);
          if (event.tieStart) state.open.push(note);
        }
        // The string of a note leads on to the next note on it; without strings, to the nearest pitch.
        for (const note of state.last) {
          if (now.includes(note)) continue;
          const target = now.filter((other) => !other.before && (note.string == null || other.string == null || other.string === note.string))
            .sort((left, right) => Math.abs(left.key - note.key) - Math.abs(right.key - note.key))[0];
          if (target && target.key !== note.key) { note.next = target; target.before = note; }
        }
        state.last = now;
      }
    }
  }
}

// ── The shape of a sound ────────────────────────────────────────────────────

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function pitchAt(points: readonly PitchPoint[], seconds: number) {
  const after = points.findIndex(([at]) => at >= seconds);
  if (after < 0) return points.at(-1)?.[1] ?? 0;
  const [toAt, to] = points[after]!;
  if (after === 0) return to;
  const [fromAt, from] = points[after - 1]!;
  return toAt > fromAt ? from + (to - from) * (seconds - fromAt) / (toAt - fromAt) : to;
}

const VIBRATO_HERTZ = 5.5;
const VIBRATO_SEMITONES = 0.45;
const GRID_SECONDS = 0.01;

function pitchOf(note: StringNote, seconds: number, glide: { semitones: number; seconds: number } | null): PitchPoint[] | undefined {
  const lines: PitchPoint[][] = [];
  const waves: number[] = [];
  const before = note.before;
  const slidIn = note.signs.find((signs) => signs.slideIn)?.slideIn;
  if (before?.grace && before.signs.some((signs) => signs.slideOut)) lines.push([[0, before.key - note.key], [Math.min(0.09, seconds * 0.4), 0]]);
  else if (slidIn) lines.push([[0, slidIn === 'above' ? 2 : -2], [Math.min(0.1, seconds * 0.4), 0]]);
  for (const signs of note.signs) {
    const from = note.length > 0 ? seconds * signs.from / note.length : 0;
    let settled = from;
    if (signs.bend) {
      const rest = seconds - from;
      const { points, semitones } = signs.bend;
      if (points) {
        lines.push([[from, points[0]![0] > 0 ? 0 : points[0]![1]], ...points.map(([part, value]): PitchPoint => [from + part * rest, value])]);
        settled = from + points.find(([, value]) => value === Math.max(...points.map((point) => point[1])))![0] * rest;
      } else {
        // The finger strikes the note first and then pushes it up; the goal is reached early enough to be heard.
        const begins = from + Math.min(0.07, rest * 0.12);
        settled = begins + Math.min(0.26, rest * 0.45);
        lines.push([[begins, 0], [settled, semitones]]);
      }
    }
    if (signs.vibrato) waves.push(settled + Math.min(0.12, seconds * 0.15));
  }
  if (glide) lines.push([[seconds - glide.seconds, 0], [seconds, glide.semitones]]);
  if (!lines.length && !waves.length) return undefined;
  const until = seconds + 0.3;
  const at = new Set([0, ...lines.flatMap((line) => line.map(([time]) => time))]);
  if (waves.length) for (let time = Math.min(...waves); time < until; time += GRID_SECONDS) at.add(time);
  return [...at].sort((left, right) => left - right).map((time): PitchPoint => {
    const line = lines.reduce((sum, points) => sum + pitchAt(points, time), 0);
    // On a fretted string a vibrato only goes up.
    const wave = Math.max(0, ...waves.map((from) => (time <= from ? 0 : VIBRATO_SEMITONES * (1 - Math.cos(2 * Math.PI * VIBRATO_HERTZ * (time - from))) / 2)));
    return [time, line + wave];
  });
}

const RING_SECONDS = 3;

/** The shape of each note of a rendering, by its index. Notes that are simply struck have none. */
export function shapeNotes(notes: readonly PlayedNote[], document: ScoreDocumentModel | null | undefined, timelineOf: () => Pick<PlaybackTimeline, 'locate'>): Map<number, NoteShape> {
  const shapes = new Map<number, NoteShape>();
  const isGuitar = (event: TimedEvent) => event.kind === 'note' && !event.unpitched && Boolean(signsOf(event));
  if (!document?.score.parts.some((part) => part.staves.some((staff) => staff.measures.some((measure) => measure.voices.some((voice) => voice.events.some(isGuitar)))))) return shapes;

  const written = withRepeatedBars(document);
  const parts = new Map<string, Map<number, StringNote[]>>();
  for (const part of written.score.parts) {
    const bars = new Map<number, StringNote[]>();
    for (const staff of part.staves) readStaff(part, staff, bars);
    parts.set(part.id, bars);
    if (part.sourcePartId) parts.set(part.sourcePartId, bars);
  }

  const timeline = timelineOf();
  const placed = notes.map((note) => {
    const bars = note.percussion ? undefined : parts.get(note.partId ?? '');
    if (!bars) return null;
    const { measureNumber, positionWholes } = timeline.locate(note.time + NEAR);
    // A notation staff and its tablature say the same note twice; the one with the signs counts.
    const candidates = (bars.get(measureNumber) ?? []).filter((other) => !other.grace && other.key === note.midi
      && other.start <= positionWholes + 2 * NEAR && positionWholes - other.start < Math.min(other.length * 0.6, 0.13) + NEAR);
    const told = (other: StringNote) => Number(other.signs.length > 0 || Boolean(other.before?.signs.some((signs) => signs.hammerOut || signs.slideOut)));
    return candidates.sort((left, right) => told(right) - told(left) || right.start - left.start)[0] ?? null;
  });

  /** How long the string has sounded when a note takes it over, by the index of that note. */
  const taken = new Map<number, number>();
  notes.forEach((note, index) => {
    const own = placed[index];
    if (!own) return;
    const shape: NoteShape = {};
    const has = (sign: keyof Signs) => own.signs.some((signs) => signs[sign]);
    const last = own.signs.at(-1);

    const hammered = own.before?.signs.some((signs) => signs.hammerOut) || has('hammerIn');
    const slid = own.before?.signs.some((signs) => signs.slideOut === 'next');
    if (has('tap')) shape.attack = 'tapped';
    else if (hammered) shape.attack = own.before && own.before.key > own.key ? 'pulled' : 'hammered';
    else if (slid) shape.attack = 'slid';
    const sounding = taken.get(index);
    if (shape.attack && sounding != null) shape.sounding = sounding;

    if (has('dead')) Object.assign(shape, { damp: 'dead', seconds: Math.min(note.duration, 0.09) });
    else if (has('palm')) shape.damp = 'palm';

    // The note that follows on the same string, where the music goes there now.
    const leads = own.next && !own.next.grace && (last?.hammerOut || last?.slideOut === 'next' || own.next.signs.some((signs) => signs.hammerIn)) ? own.next : undefined;
    let follows: PlayedNote | undefined;
    for (let later = index + 1; leads && !follows && later < notes.length && notes[later]!.time < note.time + note.duration + 0.15; later += 1) {
      if (notes[later]!.partId === note.partId && notes[later]!.midi === leads.key && notes[later]!.time > note.time + NEAR) {
        follows = notes[later];
        taken.set(later, (shape.sounding ?? 0) + follows!.time - note.time);
      }
    }
    if (follows) {
      shape.joined = true;
      shape.seconds = follows.time - note.time;
    }
    const seconds = shape.seconds ?? note.duration;
    let glide: { semitones: number; seconds: number } | null = null;
    if (last?.slideOut === 'next' && follows) glide = { semitones: leads!.key - own.key, seconds: clamp(seconds * 0.4, 0.05, 0.18) };
    else if (last?.slideOut === 'up' || last?.slideOut === 'down' || (last?.slideOut === 'next' && !own.next)) {
      glide = { semitones: last.slideOut === 'up' ? 5 : -5, seconds: clamp(seconds * 0.5, 0.05, 0.3) };
      shape.fades = true;
    }
    if (!shape.damp) {
      const pitch = pitchOf(own, seconds, glide);
      if (pitch) shape.pitch = pitch;
    }

    if (has('ring') && !follows && !shape.damp) {
      // Until the string is played again.
      let end = note.time + Math.max(note.duration, RING_SECONDS);
      for (let later = index + 1; later < notes.length && notes[later]!.time < end; later += 1) {
        const other = placed[later];
        if (notes[later]!.partId === note.partId && notes[later]!.time > note.time + NEAR
          && (notes[later]!.midi === note.midi || (own.string != null && other?.string === own.string))) end = notes[later]!.time;
      }
      shape.seconds = Math.max(note.duration, end - note.time);
    }
    if (Object.keys(shape).length) shapes.set(index, shape);
  });
  return shapes;
}

// ── The sound ───────────────────────────────────────────────────────────────

const ratio = (semitones: number) => 2 ** (semitones / 12);

/** Leads a playback rate (`base` 1) or a frequency along the pitch of a shape. `scale` is the tempo: score seconds per second. */
export function schedulePitch(param: AudioParam, base: number, pitch: readonly PitchPoint[], startAt: number, scale: number) {
  param.setValueAtTime(base * ratio(pitch[0]![1]), startAt);
  let before = pitch[0]!;
  for (const point of pitch.slice(1)) {
    // A line in semitones is a curve in frequency: wide glides go by semitones, as over the frets.
    const steps = Math.max(1, Math.ceil(Math.abs(point[1] - before[1])));
    for (let step = 1; step <= steps; step += 1) {
      const part = step / steps;
      param.linearRampToValueAtTime(base * ratio(before[1] + (point[1] - before[1]) * part), startAt + (before[0] + (point[0] - before[0]) * part) / scale);
    }
    before = point;
  }
}

/** Where the sample begins at the earliest without the stroke of the pick, how the sound comes in, and how loud it is. */
const ATTACKS = {
  struck: { skip: 0, attack: 0.003, gain: 1 },
  tapped: { skip: 0.035, attack: 0.004, gain: 1 },
  hammered: { skip: 0.06, attack: 0.005, gain: 1.15 },
  pulled: { skip: 0.06, attack: 0.006, gain: 1 },
  slid: { skip: 0.1, attack: 0.01, gain: 1.25 },
} as const;
/** A string that is taken over has lost its brightness; beyond this the new note would be too faint and its sample too short. */
const LATEST_SKIP_SECONDS = 0.5;
const RELEASE_SECONDS = 0.3;
const JOINED_RELEASE_SECONDS = 0.03;

export interface ShapedSound { connect(target: AudioNode): void; disconnect(): void; stop(when?: number): void }

/** Plays a sample in the shape of a note. `seconds` is real time. */
export function startShapedSample(ac: BaseAudioContext, buffer: AudioBuffer, when: number, options: {
  gain: number; seconds: number; shape: NoteShape; scale: number; destination: AudioNode; loop?: { loopStart: number; loopEnd: number };
  /** For a sample of another pitch, one with silence before the sound, and how long the string is stopped (seconds). */
  rate?: number; offset?: number; release?: number;
}): ShapedSound {
  const { shape, scale, gain: level, seconds, destination, loop, rate = 1, offset = 0 } = options;
  const startAt = Math.max(ac.currentTime, when);
  const how = ATTACKS[shape.attack ?? 'struck'];
  const source = ac.createBufferSource();
  const envelope = ac.createGain();
  source.buffer = buffer;
  if (loop) Object.assign(source, { loop: true, ...loop });
  if (shape.pitch) schedulePitch(source.playbackRate, rate, shape.pitch, startAt, scale);
  else if (rate !== 1) source.playbackRate.value = rate;

  const skip = shape.attack && shape.attack !== 'tapped' ? clamp((shape.sounding ?? 0) / scale, how.skip, LATEST_SKIP_SECONDS) : how.skip;
  const peak = level * how.gain;
  const end = startAt + Math.max(0.03, seconds);
  const release = shape.joined ? JOINED_RELEASE_SECONDS : shape.damp === 'dead' ? 0.04 : options.release ?? RELEASE_SECONDS;
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.linearRampToValueAtTime(peak, startAt + how.attack);
  if (shape.damp === 'palm') {
    const falls = Math.min(0.35, end - startAt);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.12), startAt + Math.max(falls, how.attack + 0.01));
    envelope.gain.exponentialRampToValueAtTime(0.0001, Math.max(end, startAt + falls) + 0.06);
  } else {
    if (shape.fades) {
      const turn = startAt + (shape.pitch!.at(-2)?.[0] ?? 0) / scale;
      envelope.gain.setValueAtTime(peak, Math.max(startAt + how.attack, turn));
      envelope.gain.linearRampToValueAtTime(peak * 0.25, Math.max(end, startAt + how.attack + 0.01));
    } else envelope.gain.setValueAtTime(peak, Math.max(end, startAt + how.attack));
    envelope.gain.exponentialRampToValueAtTime(0.0001, Math.max(end, startAt + how.attack) + release);
  }

  let first: AudioNode = envelope;
  if (shape.damp && typeof ac.createBiquadFilter === 'function') {
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = shape.damp === 'dead' ? 500 : 1100;
    filter.connect(envelope);
    first = filter;
  }
  source.connect(first);
  envelope.connect(destination);
  source.start(startAt, offset + skip);
  source.stop(Math.max(end, startAt + 0.36) + release + 0.05);
  const disconnect = () => { for (const node of new Set([source, first, envelope])) try { node.disconnect(); } catch { /* Already disconnected. */ } };
  source.onended = disconnect;

  let stopped = false;
  return {
    connect: (target) => { envelope.connect(target); },
    disconnect: () => { envelope.disconnect(); },
    stop(stopWhen = ac.currentTime) {
      if (stopped) return;
      stopped = true;
      const at = Math.max(ac.currentTime, stopWhen);
      try {
        envelope.gain.cancelScheduledValues(at);
        envelope.gain.setValueAtTime(Math.max(envelope.gain.value, 0.0001), at);
        envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
        source.stop(at + 0.03);
      } catch {
        disconnect();
      }
    },
  };
}
