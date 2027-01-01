/**
 * Finds the attacks in a recorded guitar, also over strings that still ring.
 *
 * The method is that of AmpBench's timing review (MIT, same author), where it was set on a real guitar: a linear
 * prediction from the last 40 ms follows a ringing string, whole chords too, so what it does not predict is new. An attack is
 * a stretch of 4 ms with three times as much new sound as the 30 ms before. Notation needs the place of a note to a few
 * milliseconds, so the step that places an attack to the sample is left out.
 */

const ORDER = 64;
const WINDOW_SECONDS = 0.040;
const HOP_SECONDS = 0.005;
const HIGH_PASS = 700;
const LOW_PASS_QUALITIES = [0.5176, 0.7071, 1.9319];

const ATTACK_STEPS = 4;
const BEFORE_STEPS = 30;
const ATTACK_RATIO = 3;
/** Attacks this close belong to one note: strings of a strum, the pick on the string before them. */
const NOTE_SECONDS = 0.060;
/** Quieter than this share of the median note, it is a touch and no note. */
const QUIET_SHARE = 0.06;

export interface Attack {
  time: number;
  /** How loud its new sound is. */
  level: number;
  /** How much its first 10 ms stand out from the 20 ms before. */
  contrast: number;
  /** How loud the whole sound is after it against before; under 1 when a hand or the pick stops a string. */
  gain: number;
}

type Section = [number, number, number, number, number];

function section(frequency: number, q: number, rate: number, high: boolean): Section {
  const w = (2 * Math.PI * frequency) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b = high ? (1 + Math.cos(w)) / 2 : (1 - Math.cos(w)) / 2;
  return [b / a0, ((high ? -2 : 2) * b) / a0, b / a0, (-2 * Math.cos(w)) / a0, (1 - alpha) / a0];
}

function filtered(samples: Float32Array, [b0, b1, b2, a1, a2]: Section) {
  const output = new Float32Array(samples.length);
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const x = samples[index]!;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    output[index] = y;
  }
  return output;
}

/** Thinned out to about `target` samples a second, with what would fold back taken away first. */
export function thinnedOut(samples: Float32Array, sampleRate: number, target: number) {
  const factor = Math.max(Math.round(sampleRate / target), 1);
  const rate = sampleRate / factor;
  if (factor === 1) return { samples, rate, delay: 0 };
  const edge = (0.8 * rate) / 2;
  const low = LOW_PASS_QUALITIES.reduce((sound, q) => filtered(sound, section(edge, q, sampleRate, false)), samples);
  const output = new Float32Array(Math.ceil(low.length / factor));
  for (let index = 0; index < output.length; index += 1) output[index] = low[index * factor]!;
  return { samples: output, rate, delay: LOW_PASS_QUALITIES.reduce((sum, q) => sum + 1 / (q * 2 * Math.PI * edge), 0) };
}

/** What the last moments of a sound do not predict of it (Levinson and Durbin). */
function newSound(samples: Float32Array, rate: number) {
  const window = Math.floor(WINDOW_SECONDS * rate);
  const hop = Math.max(Math.floor(HOP_SECONDS * rate), 1);
  const hann = Float64Array.from({ length: window }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / window));
  const fresh = new Float32Array(samples.length);
  const part = new Float64Array(window);
  const correlation = new Float64Array(ORDER + 1);
  const weights = new Float64Array(ORDER);
  const old = new Float64Array(ORDER);
  for (let start = window; start + hop <= samples.length; start += hop) {
    for (let index = 0; index < window; index += 1) part[index] = samples[start - window + index]! * hann[index]!;
    for (let lag = 0; lag <= ORDER; lag += 1) {
      let sum = 0;
      for (let index = lag; index < window; index += 1) sum += part[index]! * part[index - lag]!;
      correlation[lag] = sum;
    }
    weights.fill(0);
    // A trace of noise keeps digital silence and pure tones solvable.
    let error = correlation[0]! * (1 + 1e-6) + 1e-9;
    for (let index = 0; index < ORDER; index += 1) {
      let sum = correlation[index + 1]!;
      for (let back = 0; back < index; back += 1) sum -= weights[back]! * correlation[index - back]!;
      const reflection = sum / error;
      old.set(weights);
      for (let back = 0; back < index; back += 1) weights[back] = old[back]! - reflection * old[index - 1 - back]!;
      weights[index] = reflection;
      error *= 1 - reflection * reflection;
      if (error <= 0) break;
    }
    for (let index = start; index < start + hop; index += 1) {
      let value = samples[index]!;
      for (let back = 0; back < ORDER; back += 1) value -= weights[back]! * samples[index - 1 - back]!;
      fresh[index] = value;
    }
  }
  return fresh;
}

/** Mean squares in steps of a millisecond. */
function steps(samples: Float32Array, rate: number) {
  const perStep = rate / 1000;
  const output = new Float64Array(Math.floor(samples.length / perStep));
  for (let step = 0; step < output.length; step += 1) {
    const start = Math.floor(step * perStep);
    const end = Math.floor((step + 1) * perStep);
    let sum = 0;
    for (let index = start; index < end; index += 1) sum += samples[index]! ** 2;
    output[step] = sum / Math.max(end - start, 1);
  }
  return output;
}

const mean = (values: Float64Array, from: number, to: number) => {
  const start = Math.min(Math.max(Math.round(from), 0), values.length);
  const end = Math.min(Math.max(Math.round(to), start), values.length);
  let sum = 0;
  for (let index = start; index < end; index += 1) sum += values[index]!;
  return end > start ? sum / (end - start) : 0;
};

export function findAttacks(samples: Float32Array, sampleRate: number): Attack[] {
  const thin = thinnedOut(samples, sampleRate, 14_700);
  const fresh = steps(newSound(filtered(thin.samples, section(HIGH_PASS, 0.7071, thin.rate, true)), thin.rate), thin.rate);
  const sound = steps(samples, sampleRate);
  const first = Math.floor(WINDOW_SECONDS * 1000) + 2;
  if (fresh.length < first + BEFORE_STEPS + ATTACK_STEPS + 3) return [];
  // What is new is taken for noise up to four times the level its quietest twentieth stays below.
  const sorted = Float64Array.from(fresh.subarray(first, fresh.length - 1)).sort();
  const floor = Math.max(sorted[Math.floor(sorted.length / 20)]! * 4, 1e-13);

  const raw: Attack[] = [];
  for (let step = first + BEFORE_STEPS + 1; step < fresh.length - ATTACK_STEPS - 2;) {
    // The step just before belongs to the attack when it starts late in it, so it is not in `before`.
    const before = mean(fresh, step - BEFORE_STEPS - 1, step - 1);
    if (mean(fresh, step, step + ATTACK_STEPS) < ATTACK_RATIO * Math.max(before, floor)) { step += 1; continue; }
    let top = 0;
    for (let index = step; index < step + ATTACK_STEPS; index += 1) top = Math.max(top, fresh[index]!);
    let begin = step;
    while (fresh[begin]! < top * 0.15) begin += 1;
    raw.push({
      time: begin / 1000 - thin.delay, level: Math.sqrt(mean(fresh, begin, begin + 5)),
      contrast: Math.sqrt(mean(fresh, begin, begin + 10) / Math.max(mean(fresh, begin - 22, begin - 2), 1e-18)), gain: 1,
    });
    step = begin + 6;
  }

  // One note for everything within 60 ms: the first attack that is no mere touch, and after which the sound goes on.
  const groups: Attack[][] = [];
  for (const attack of raw) {
    const group = groups.at(-1);
    if (group && attack.time - group[0]!.time <= NOTE_SECONDS) group.push(attack); else groups.push([attack]);
  }
  const notes = groups.flatMap((group) => {
    const top = Math.max(...group.map((attack) => attack.level));
    const chosen = group.find((attack) => attack.level >= top * 0.35)!;
    const at = chosen.time * 1000;
    const before = Math.sqrt(mean(sound, group[0]!.time * 1000 - 40, group[0]!.time * 1000 - 3));
    const after = Math.sqrt(mean(sound, at + 10, at + 60));
    // Hands damping the strings make a noise too, but the sound does not go on after it.
    return after >= before * 0.5 && chosen.contrast >= 1.4 ? [{ ...chosen, level: top, gain: after / Math.max(before, 1e-6) }] : [];
  });
  const levels = notes.map((note) => note.level).sort((a, b) => a - b);
  const typical = levels[Math.floor(levels.length / 2)] ?? 0;
  return notes.filter((note) => note.level >= typical * QUIET_SHARE);
}
