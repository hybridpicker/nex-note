import { midiToFrequency, noise } from './guitar-signal';

/** A melody as it should be read, and the sound of somebody playing it to a metronome, not quite in time. */
export interface WrittenNote { beat: number; length: number; midi: number; legato?: boolean }
export interface Playing { bpm: number; offset: number; /** Seconds, one standard deviation. */ unsteady?: number; behind?: number; swing?: number; ringing?: boolean; hum?: number; seed?: number }

export function playMelody(melody: WrittenNote[], { bpm, offset, unsteady = 0.008, behind = 0, swing, ringing = false, hum = 0.0005, seed = 1 }: Playing, sampleRate = 44_100) {
  const random = noise(seed);
  for (let index = 0; index < 8; index += 1) random();
  const swung = (beat: number) => { const whole = Math.floor(beat + 1e-9); const part = beat - whole; return swing && Math.abs(part - 0.5) < 1e-6 ? whole + swing : beat; };
  const timeOf = (beat: number) => offset + behind + (swung(beat) * 60) / bpm + ((random() + random() + random()) / 1.73) * unsteady * 1.73;
  const played = melody.map((note) => ({ ...note, at: timeOf(note.beat), until: offset + behind + (swung(note.beat + note.length) * 60) / bpm }));
  const samples = new Float32Array(Math.ceil((played.at(-1)!.until + 1) * sampleRate));
  let phase = 0;
  for (let index = 0; index < samples.length; index += 1) { phase += (2 * Math.PI * 50) / sampleRate; samples[index] = hum * Math.sin(phase) + hum * 0.3 * random(); }
  played.forEach((note, index) => {
    const next = played[index + 1];
    // A hammered note goes on with the string that sounds: no pick, less of the high tones.
    let first = index;
    while (played[first]!.legato) first -= 1;
    const start = Math.round(note.at * sampleRate);
    const stop = next ? (ringing && !next.legato ? next.at + 0.25 : Math.min(next.at, note.until - 0.01)) : note.until;
    const end = Math.min(Math.round(stop * sampleRate), samples.length);
    const since = note.at - played[first]!.at;
    for (let harmonic = 1; harmonic <= 9; harmonic += 1) {
      const frequency = midiToFrequency(note.midi) * harmonic * Math.sqrt(1 + 0.00008 * harmonic * harmonic);
      if (frequency > sampleRate * 0.45) break;
      const decay = 1.3 / (1 + 0.35 * harmonic) * (60 / Math.max(note.midi, 40));
      const strength = 0.22 / harmonic ** (note.legato ? 1.6 : 1.1) * (harmonic === 1 ? 0.8 : 1);
      const turn = (2 * Math.PI * frequency) / sampleRate;
      const begin = random() * Math.PI;
      for (let at = start; at < end; at += 1) {
        const t = (at - start) / sampleRate;
        const fade = Math.min(t / 0.0012, 1) * Math.min((end - at) / sampleRate / 0.008, 1);
        samples[at] = samples[at]! + strength * fade * Math.exp(-(t + since) / decay) * Math.sin(turn * (at - start) + begin);
      }
    }
    if (!note.legato) for (let at = start; at < Math.min(start + sampleRate * 0.006, samples.length); at += 1) samples[at] = samples[at]! + 0.12 * random() * Math.exp(-(at - start) / sampleRate / 0.0015);
  });
  return { samples, sampleRate };
}

/** A melody of whole bars in 4/4 made by chance, with what one meets: scales and leaps, dots, triplets, rests, hammered notes. */
export function inventMelody(seed: number, { bars = 6, swing = false } = {}): WrittenNote[] {
  const source = noise(seed * 7919 + 13);
  for (let index = 0; index < 20; index += 1) source();
  const chance = () => (source() + 1) / 2;
  const scale = [0, 2, 4, 5, 7, 9, 11];
  const root = 43 + Math.floor(chance() * 10);
  const tone = (degree: number) => root + 12 * Math.floor(degree / 7) + scale[((degree % 7) + 7) % 7]!;
  const figures: number[][] = swing ? [[1], [0.5, 0.5], [0.5, 0.5], [-1]] : [[1], [0.5, 0.5], [0.5, 0.5], [1.5, 0.5], [2], [0.25, 0.25, 0.5], [0.5, 0.25, 0.25], [0.75, 0.25], [1 / 3, 1 / 3, 1 / 3], [-1], [-0.5, 0.5]];
  const melody: WrittenNote[] = [];
  let degree = 5 + Math.floor(chance() * 5);
  for (let beat = 0; beat < bars * 4;) {
    const figure = figures[Math.floor(chance() * figures.length)]!;
    const size = figure.reduce((sum, length) => sum + Math.abs(length), 0);
    if (beat % 4 + size > 4) continue;
    let at = beat;
    figure.forEach((length, index) => {
      if (length > 0) {
        degree += Math.round((chance() - 0.5) * 6);
        degree = Math.min(Math.max(degree, 0), 16);
        const midi = tone(degree);
        const before = melody.at(-1);
        const near = before && Math.abs(before.midi - midi) <= 4 && before.midi !== midi && Math.abs(before.beat + before.length - at) < 1e-9;
        melody.push({ beat: at, length, midi, legato: Boolean(index > 0 && near && length >= 0.5 && chance() < 0.3) });
      }
      at += Math.abs(length);
    });
    beat += size;
  }
  return melody;
}
