import { findAttacks, thinnedOut } from './attacks';
import type { TakeSound } from './wav';

/** A note as it sounded, in seconds of the file. */
export interface HeardNote {
  start: number;
  end: number;
  /** Sounding pitch. */
  midi: number;
  /** Hammered, pulled or slid from the note before: it has no attack of its own. */
  legato: boolean;
  /** False when the pitch was not clear or the note hardly stands out: worth a second look. */
  sure: boolean;
  /** The player was heard to stop the strings at its end, so a rest follows. */
  damped?: boolean;
}

const LOWEST_HZ = 60;
const HIGHEST_HZ = 1_400;
const RATE = 11_025;
const HOP_SECONDS = 0.005;
/** The first moments after the pick are noise. */
const BLANK_SECONDS = 0.012;
/** A new pitch without an attack has to stay this long to be a note, and a trill of a hand does not. */
const LEGATO_SECONDS = 0.055;
const CLEAR = 0.8;

interface Frame { time: number; midi: number | null; clarity: number; level: number }

/** The period of a stretch of sound by McLeod's method: the first peak of the normalised difference nearly as high as the highest. */
function pitchAt(samples: Float32Array, rate: number, at: number): { midi: number | null; clarity: number } {
  const longest = Math.ceil(rate / LOWEST_HZ);
  const shortest = Math.floor(rate / HIGHEST_HZ);
  const window = Math.round(rate * 0.030);
  if (at < 0 || at + window + longest >= samples.length) return { midi: null, clarity: 0 };
  const values = new Float64Array(longest + 1);
  let own = 0;
  for (let index = 0; index < window; index += 1) own += samples[at + index]! ** 2;
  let other = own;
  for (let lag = 1; lag <= longest; lag += 1) {
    other += samples[at + window + lag - 1]! ** 2 - samples[at + lag - 1]! ** 2;
    let product = 0;
    for (let index = 0; index < window; index += 1) product += samples[at + index]! * samples[at + index + lag]!;
    values[lag] = own + other > 1e-12 ? (2 * product) / (own + other) : 0;
  }
  const peaks: number[] = [];
  let lag = 1;
  // The hill around lag 0 is no period.
  while (lag < longest && values[lag]! > 0) lag += 1;
  while (lag < longest) {
    while (lag < longest && values[lag]! <= 0) lag += 1;
    let best = lag;
    while (lag < longest && values[lag]! > 0) { if (values[lag]! > values[best]!) best = lag; lag += 1; }
    if (best >= shortest && best < longest && values[best]! > 0) peaks.push(best);
  }
  if (!peaks.length) return { midi: null, clarity: 0 };
  const highest = Math.max(...peaks.map((peak) => values[peak]!));
  const chosen = peaks.find((peak) => values[peak]! >= 0.93 * highest)!;
  const [left, middle, right] = [values[chosen - 1]!, values[chosen]!, values[chosen + 1]!];
  const bend = left - 2 * middle + right;
  const period = chosen + (bend ? (0.5 * (left - right)) / bend : 0);
  return { midi: 69 + 12 * Math.log2(rate / period / 440), clarity: Math.min(middle, 1) };
}

/** How strong a tone of this frequency is in a stretch of sound. */
function strength(samples: Float32Array, rate: number, from: number, length: number, frequency: number) {
  const turn = (2 * Math.PI * frequency) / rate;
  const step = 2 * Math.cos(turn);
  let one = 0;
  let two = 0;
  for (let index = 0; index < length; index += 1) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * (index + 0.5)) / length);
    const now = (samples[from + index] ?? 0) * window + step * one - two;
    two = one;
    one = now;
  }
  return Math.sqrt(Math.max(one * one + two * two - step * one * two, 0)) / length;
}

/**
 * How well each pitch explains what an attack adds to the sound: the strings that ring on are in the stretch before it too, so
 * only what has grown counts. A pitch an octave too low explains the same tones with every other one missing, and pays for that.
 */
function newPitches(samples: Float32Array, rate: number, attack: number, until: number) {
  const length = Math.round(Math.min(Math.max(until - attack - 0.02, 0.045), 0.1) * rate);
  const after = Math.round((attack + 0.014) * rate);
  const before = Math.round((attack - 0.004) * rate) - length;
  const scores = new Map<number, number>();
  if (after + length > samples.length) return scores;
  const grown = (frequency: number) => {
    if (frequency > rate * 0.45) return 0;
    return Math.max(strength(samples, rate, after, length, frequency) - (before >= 0 ? strength(samples, rate, before, length, frequency) * 0.95 : 0), 0);
  };
  for (let midi = 36; midi <= 90; midi += 1) {
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const tones = [1, 2, 3, 4, 5, 6].map((harmonic) => grown(frequency * harmonic));
    const top = Math.max(...tones);
    const missing = tones.slice(0, 5).reduce((sum, tone, index) => sum + Math.max(0.25 * top - tone, 0) * (index === 0 ? 2.2 : 1), 0);
    // Tones half way between belong to the pitch an octave lower.
    const between = [0.5, 1.5, 2.5].reduce((sum, harmonic) => sum + grown(frequency * harmonic), 0);
    scores.set(midi, tones.reduce((sum, tone, index) => sum + tone * 0.8 ** index, 0) - missing * 1.6 - between * 1.1);
  }
  return scores;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** The notes of a melody played one after another. Chords are not taken apart: they give their clearest tone, marked unsure. */
export function hearMelody({ samples, sampleRate }: TakeSound): HeardNote[] {
  const attacks = findAttacks(samples, sampleRate);
  if (!attacks.length) return [];
  const thin = thinnedOut(samples, sampleRate, RATE);
  const duration = samples.length / sampleRate;
  const frames: Frame[] = [];
  for (let time = 0; time < duration; time += HOP_SECONDS) {
    const at = Math.round((time + thin.delay) * thin.rate);
    let sum = 0;
    const count = Math.round(0.02 * thin.rate);
    for (let index = at; index < Math.min(at + count, thin.samples.length); index += 1) sum += thin.samples[index]! ** 2;
    frames.push({ time, level: Math.sqrt(sum / count), midi: null, clarity: 0 });
  }
  const loudest = Math.max(...frames.map((frame) => frame.level));
  // 50 dB under the loudest moment nothing is played any more.
  const silence = Math.max(loudest * 0.003, 0.00005);
  for (const frame of frames) if (frame.level > silence) Object.assign(frame, pitchAt(thin.samples, thin.rate, Math.round((frame.time + thin.delay) * thin.rate)));

  const added = attacks.map((attack, index) => {
    const scores = newPitches(thin.samples, thin.rate, attack.time + thin.delay, attacks[index + 1]?.time ?? duration);
    const [pitch, score] = [...scores].reduce((top, entry) => (entry[1] > top[1] ? entry : top), [0, 0] as [number, number]);
    return { scores, pitch, score };
  });
  const typical = median(added.map((entry) => entry.score));
  const typicalLevel = median(attacks.map((attack) => attack.level));

  const notes: HeardNote[] = [];
  attacks.forEach((attack, index) => {
    const until = attacks[index + 1]?.time ?? duration;
    // The window looks 30 ms ahead, so the last frames before the next attack already hear it.
    const own = frames.filter((frame) => frame.time >= attack.time + BLANK_SECONDS && frame.time < until - 0.035);
    if (!own.length) return;
    const peak = Math.max(...own.slice(0, 20).map((frame) => frame.level));
    const quiet = own.findIndex((frame, at) => at > 4 && frame.level < Math.max(peak * 0.03, silence));
    const audible = quiet < 0 ? own : own.slice(0, quiet);
    const end = quiet < 0 ? until : own[quiet]!.time;

    // Runs of frames that agree on a pitch; what stays shorter than a note is a slide, a squeak or an octave slip.
    const runs: Array<{ from: number; to: number; pitches: number[]; clarity: number[] }> = [];
    for (const frame of audible) {
      if (frame.midi === null || frame.clarity < CLEAR) continue;
      const run = runs.at(-1);
      if (run && Math.abs(frame.midi - median(run.pitches.slice(-9))) < 0.6) { run.pitches.push(frame.midi); run.clarity.push(frame.clarity); run.to = frame.time; }
      else runs.push({ from: frame.time, to: frame.time, pitches: [frame.midi], clarity: [frame.clarity] });
    }
    const long = runs.filter((run) => run.to - run.from + HOP_SECONDS >= Math.min(LEGATO_SECONDS, (audible.length * HOP_SECONDS) * 0.5));
    // Which of the heard pitches is the new one? A string that rings on shows as a tone of its own or as a wrong low one.
    const { scores, pitch: best, score: bestScore } = added[index]!;
    const scoreOf = (run: (typeof runs)[number]) => scores.get(Math.round(median(run.pitches))) ?? 0;
    // A finger that lifts off or stops a string makes an attack, but hardly any new tone: played notes add a fifth and more of
    // what the usual note adds, such touches a twentieth at most. Measured on two scales and a riff played on a real guitar.
    // The same tone struck again adds no new one either, but it is a plain attack and makes nothing quieter.
    const struckAgain = attack.contrast >= 4 && attack.gain >= 0.95 && attack.level >= 0.5 * typicalLevel;
    const isTouch = bestScore < 0.1 * typical && !struckAgain;
    // Under a touch the note before sounds on, so a clear tone of another pitch was played after all.
    const sounding = notes.at(-1)?.midi;
    const clearAnyway = isTouch ? long.find((run) => median(run.clarity) >= 0.93
      && (attack.gain >= 1.3 || (Math.round(median(run.pitches)) !== sounding && run.to - run.from >= 0.045))) : undefined;
    const isSlip = !long.length && until - attack.time < 0.1 && index + 1 < attacks.length;
    if ((isTouch && !clearAnyway) || isSlip) {
      const before = notes.at(-1);
      // The note before goes on sounding under the touch.
      if (before && long.some((run) => Math.round(median(run.pitches)) === before.midi)) before.end = end;
      return;
    }
    const again = struckAgain && bestScore < 0.1 * typical ? long.find((run) => median(run.clarity) >= 0.9) : undefined;
    const firstTrue = clearAnyway ?? again ? long.indexOf((clearAnyway ?? again)!) : long.findIndex((run) => scoreOf(run) >= 0.72 * bestScore || Math.round(median(run.pitches)) === best);
    let isGuess = false;
    if (bestScore > 0 && firstTrue > 0 && long[firstTrue]!.from - attack.time < 0.32) long.splice(0, firstTrue, { ...long[firstTrue]!, from: attack.time });
    else if (bestScore > 0 && firstTrue < 0) {
      isGuess = true;
      long.splice(0, long.length, { from: attack.time, to: end, pitches: [best], clarity: [0.9] });
    }
    const merged: typeof runs = [];
    for (const run of long) {
      const last = merged.at(-1);
      const same = last && Math.round(median(last.pitches)) === Math.round(median(run.pitches));
      // An octave or a twelfth up without an attack is the string's own overtone as it dies away.
      const jump = last ? Math.round(median(run.pitches) - median(last.pitches)) : 0;
      const overtone = last && [12, 19, 24, 28].includes(jump);
      // No hand hammers on further than this; a far lower tone is two strings heard as one.
      const unlikely = last && !same && (Math.abs(jump) > 7 || median(run.clarity) < 0.93);
      if (last && (same || overtone || unlikely)) { last.to = run.to; if (same) { last.pitches.push(...run.pitches); last.clarity.push(...run.clarity); } } else merged.push({ ...run, pitches: [...run.pitches], clarity: [...run.clarity] });
    }
    merged.forEach((run, at) => {
      const pitch = median(run.pitches);
      const midi = Math.round(pitch);
      notes.push({
        start: at === 0 ? attack.time : run.from, end: merged[at + 1]?.from ?? end, midi, legato: at > 0,
        sure: !isGuess && Math.abs(pitch - midi) < 0.35 && median(run.clarity) > 0.88,
      });
    });
  });

  // Pick and string can give two attacks for one note.
  const once: HeardNote[] = [];
  for (const note of notes) {
    const before = once.at(-1);
    if (before && before.midi === note.midi && !note.legato && note.start - before.start < 0.085) Object.assign(before, { end: note.end, sure: before.sure || note.sure });
    else once.push(note);
  }
  // A hand that damps the strings is heard as well, as a murmur of some pitch far below the notes around it: there the music rests.
  // On a played riff such touches lay 16 to 26 dB under the usual note, and the softest note 11.
  const levels = once.map((note) => loudness({ samples, sampleRate }, note.start + 0.02, Math.min(note.end, note.start + 0.12)));
  const usual = median(levels);
  return once.filter((note, index) => {
    const length = note.end - note.start;
    if (length < 0.03 || (length < 0.08 && !note.sure && !note.legato)) return false;
    if (note.legato || levels[index]! > usual - 13.5) return true;
    const before = once[index - 1];
    if (before) { before.end = Math.min(before.end, note.start); before.damped = true; }
    return false;
  });
}

/** In decibels. */
function loudness({ samples, sampleRate }: TakeSound, from: number, until: number) {
  let sum = 0;
  const first = Math.round(from * sampleRate);
  const last = Math.max(Math.round(until * sampleRate), first + 1);
  for (let index = first; index < last; index += 1) sum += (samples[index] ?? 0) ** 2;
  return 10 * Math.log10(sum / (last - first) + 1e-12);
}
