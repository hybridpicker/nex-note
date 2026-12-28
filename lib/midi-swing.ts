import { buildEffectiveMeasureTimingsFromStaff } from '@/src/score-core/measure-timing';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/** Where the off-beat of a pair sounds, as a share of the pair; null for even notes. */
export function swingShare(ratio: number | null | undefined) {
  return ratio != null && Number.isFinite(ratio) && Math.abs(ratio - 0.5) >= 0.001 ? Math.max(0.01, Math.min(0.99, ratio)) : null;
}

/** Quarter beats of the pickup bar, 0 without one. A pickup of one eighth stands off the beat. */
export function upbeatOf(score: Pick<ScoreDocumentModel, 'score'> | null | undefined) {
  const staff = score?.score.parts[0]?.staves[0];
  if (!staff?.measures[0]?.implicit) return 0;
  const timing = buildEffectiveMeasureTimingsFromStaff(staff)[0];
  return timing ? timing.durationDivisions / Math.max(timing.divisions, 1) : 0;
}

/**
 * Writes the swing of the score into a MIDI file whose notes are even. A note that begins on the off-beat of a pair
 * comes later and keeps its end; one that ends there is held until then.
 */
export async function swingMidiFile(buffer: ArrayBuffer, score: Pick<ScoreDocumentModel, 'score' | 'swingRatio' | 'swingUnit'> | null | undefined): Promise<ArrayBuffer> {
  const share = swingShare(score?.swingRatio);
  if (share === null) return buffer;
  const { Midi } = await import('@tonejs/midi');
  const midi = new Midi(buffer);
  const pair = midi.header.ppq * (score?.swingUnit === '16th' ? 0.5 : 1);
  const tolerance = pair * 0.04;
  const upbeat = Math.round(upbeatOf(score) * midi.header.ppq) % pair;
  const swung = (ticks: number) => {
    const place = (ticks - upbeat + pair) % pair;
    return Math.abs(place - pair / 2) <= tolerance ? Math.round(ticks - place + pair * share + (place - pair / 2)) : ticks;
  };
  for (const track of midi.tracks) {
    for (const note of track.notes) {
      const end = note.ticks + note.durationTicks;
      const start = swung(note.ticks);
      note.ticks = start;
      note.durationTicks = Math.max(1, swung(end) - start);
    }
    track.notes.sort((left, right) => left.ticks - right.ticks);
  }
  const bytes = midi.toArray();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
