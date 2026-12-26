import type { NoteEvent, ScoreDocumentModel } from '@/src/score-core/model/types';
import { transpositionIn } from '@/src/score-core/query/clipboard';

/*
 * The chords of a score in which more sounds than one line: what is played names them, the bass first. A
 * single melody leaves the chords open; for that there is the plan in `build-musician-chat-response.ts`.
 */

const QUALITIES: Array<{ suffix: string; tones: number[]; cost: number }> = [
  { suffix: '', tones: [0, 4, 7], cost: 0 }, { suffix: 'm', tones: [0, 3, 7], cost: 0 },
  { suffix: 'dim', tones: [0, 3, 6], cost: 0.4 }, { suffix: 'aug', tones: [0, 4, 8], cost: 0.6 }, { suffix: 'sus4', tones: [0, 5, 7], cost: 0.6 },
  { suffix: '7', tones: [0, 4, 7, 10], cost: 0.2 }, { suffix: 'maj7', tones: [0, 4, 7, 11], cost: 0.4 }, { suffix: 'm7', tones: [0, 3, 7, 10], cost: 0.3 },
  { suffix: 'm7b5', tones: [0, 3, 6, 10], cost: 0.5 }, { suffix: 'dim7', tones: [0, 3, 6, 9], cost: 0.6 },
];
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

interface Sound { key: number; start: number; end: number; lane: string }
interface Reading { symbol: string; root: number; score: number }

/** The chord that fits what sounds between two times of a bar best. `score` grows with the time it explains. */
function readChord(sounds: Sound[], melody: string, from: number, to: number, flats: boolean, scale: Set<number>): Reading | null {
  const inside = sounds.map((sound) => ({ ...sound, length: Math.min(sound.end, to) - Math.max(sound.start, from) })).filter((sound) => sound.length > 1e-6);
  if (inside.length === 0) return null;
  const weights = new Array<number>(12).fill(0);
  // A tone on the beat says more than one that passes, the accompaniment more than the melody over it.
  inside.forEach((sound) => { weights[sound.key % 12]! += sound.length * (Math.abs(sound.start - from) < 1e-6 ? 1.5 : 1) * (sound.lane === melody ? 0.5 : 1); });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const first = Math.min(...inside.map((sound) => Math.max(sound.start, from)));
  const bass = Math.min(...inside.filter((sound) => sound.start <= first + 1e-6).map((sound) => sound.key)) % 12;
  let best: Reading | null = null;
  for (let root = 0; root < 12; root += 1) {
    for (const quality of QUALITIES) {
      const tones = quality.tones.map((tone) => (root + tone) % 12);
      const inChord = tones.reduce((sum, tone) => sum + weights[tone]!, 0) / total;
      // The fifth may be missing, the third and the seventh give the chord its name.
      const missing = tones.reduce((sum, tone, index) => sum + (weights[tone]! > 0 ? 0 : index === 2 ? 0.1 : 0.45), 0);
      const outside = tones.filter((tone) => !scale.has(tone)).length * 0.12;
      const score = inChord * 3 - missing - outside - quality.cost * 0.5 + (bass === root ? 0.7 : tones.includes(bass) ? 0.15 : -0.3);
      if (!best || score > best.score + 1e-9) best = { symbol: `${(flats ? FLATS : SHARPS)[root]}${quality.suffix}`, root, score };
    }
  }
  return best;
}

/** `bar:chord` for every bar that sounds, two for a bar that changes in its middle; null for a single line. */
export function chordsFromSound(document: ScoreDocumentModel, keyFifths: number): string | null {
  const bars = new Map<number, { sounds: Sound[]; length: number }>();
  const lanes = new Map<string, { sum: number; count: number }>();
  let chordal = false;
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      let length = 1;
      for (const measure of staff.measures) {
        const { chromatic } = transpositionIn(part, measure);
        const time = measure.attributes.find((entry) => entry.time)?.time;
        if (time) length = time.beats / time.beatType;
        const bar = bars.get(measure.measureNumber) ?? { sounds: [], length };
        bars.set(measure.measureNumber, bar);
        for (const voice of measure.voices) {
          const notes = voice.events.filter((event): event is NoteEvent => event.kind === 'note' && !event.unpitched);
          const lane = `${part.id}:${staff.staffIndex}:${voice.voiceId}`;
          chordal ||= notes.some((note) => note.isChord);
          const onsets = voice.events.map((event) => event.timestampNum / event.timestampDen).concat(length);
          notes.forEach((note) => {
            const start = note.timestampNum / note.timestampDen;
            const key = STEPS[note.pitch.step]! + note.pitch.alter + (note.pitch.octave + 1) * 12 + chromatic;
            const seen = lanes.get(lane) ?? { sum: 0, count: 0 };
            lanes.set(lane, { sum: seen.sum + key, count: seen.count + 1 });
            bar.sounds.push({ key, lane, start, end: Math.min(length, ...onsets.filter((onset) => onset > start + 1e-6)) });
          });
        }
      }
    }
  }
  if (lanes.size < 2 && !chordal) return null;
  const melody = lanes.size < 2 ? '' : [...lanes].sort(([, left], [, right]) => right.sum / right.count - left.sum / left.count)[0]![0];
  const flats = keyFifths < 0;
  const tonic = ((keyFifths * 7) % 12 + 12) % 12;
  const scale = new Set([0, 2, 4, 5, 7, 9, 11].map((step) => (tonic + step) % 12));
  const entries: string[] = [];
  for (const [measureNumber, { sounds, length }] of [...bars].sort(([left], [right]) => left - right)) {
    const whole = readChord(sounds, melody, 0, length, flats, scale);
    if (!whole) continue;
    const halves = length >= 1 ? [readChord(sounds, melody, 0, length / 2, flats, scale), readChord(sounds, melody, length / 2, length, flats, scale)] : [];
    const [first, second] = halves;
    if (first && second && first.root !== second.root && (first.score + second.score) / 2 > whole.score + 0.5) entries.push(`${measureNumber}:${first.symbol}`, `${measureNumber}:${second.symbol}`);
    else entries.push(`${measureNumber}:${whole.symbol}`);
  }
  return entries.length > 0 ? entries.join(',') : null;
}
