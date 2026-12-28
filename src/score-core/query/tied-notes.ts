import type { ScoreDocumentModel, TimedEvent } from '../model/types';
import { buildEffectiveMeasureTimingsFromStaff } from '../measure-timing';

type Place = { corePartId?: string | null; coreMeasureId?: string | null; measureNumber: number; staffIndex: number; voiceId: number };
type NoteEvent = Extract<TimedEvent, { kind: 'note' }>;
export interface TiedNote { corePartId: string; coreMeasureId: string; coreEntityId: string; measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number }

/** The other notes of the sound a note belongs to, along its ties to both sides, in its voice and staff. */
export function notesTiedTo(document: ScoreDocumentModel | null | undefined, eventId: string | null | undefined, place: Place): TiedNote[] {
  if (!document || !eventId) return [];
  for (const part of document.score.parts) {
    if (place.corePartId && part.id !== place.corePartId) continue;
    const staff = part.staves.find((entry) => entry.staffIndex === place.staffIndex);
    if (!staff) continue;
    const index = staff.measures.findIndex((measure) => (place.coreMeasureId ? measure.id === place.coreMeasureId : measure.measureNumber === place.measureNumber));
    const notesOf = (at: number) => (staff.measures[at]?.voices.find((voice) => voice.voiceId === place.voiceId)?.events ?? [])
      .filter((event): event is NoteEvent => event.kind === 'note' && event.durationDivisions > 0);
    const start = notesOf(index).find((event) => event.id === eventId);
    if (!start) continue;
    let timings: ReturnType<typeof buildEffectiveMeasureTimingsFromStaff> | null = null;
    const length = (at: number) => { timings ??= buildEffectiveMeasureTimingsFromStaff(staff); return timings[at]?.durationDivisions ?? 0; };
    const same = (event: NoteEvent) => event.pitch.step === start.pitch.step && event.pitch.octave === start.pitch.octave && (event.pitch.alter ?? 0) === (start.pitch.alter ?? 0);
    const chain: Array<{ at: number; event: NoteEvent }> = [];
    for (let at = index, event = start; event.tieStart;) {
      const end = event.timestampNum + event.durationDivisions;
      let next = notesOf(at).find((entry) => same(entry) && entry.timestampNum === end);
      if (!next && end >= length(at)) { at += 1; next = notesOf(at).find((entry) => same(entry) && entry.timestampNum === 0); }
      if (!next) break;
      chain.push({ at, event: next });
      event = next;
    }
    for (let at = index, event = start; ;) {
      const from = event.timestampNum;
      let previous = notesOf(at).find((entry) => entry.tieStart && same(entry) && entry.timestampNum + entry.durationDivisions === from);
      if (!previous && from === 0 && at > 0) { at -= 1; previous = notesOf(at).find((entry) => entry.tieStart && same(entry) && entry.timestampNum + entry.durationDivisions >= length(at)); }
      if (!previous) break;
      chain.unshift({ at, event: previous });
      event = previous;
    }
    return chain.map(({ at, event }) => ({
      corePartId: part.id, coreMeasureId: staff.measures[at]!.id, coreEntityId: event.id, measureNumber: staff.measures[at]!.measureNumber,
      staffIndex: staff.staffIndex, voiceId: place.voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen,
    }));
  }
  return [];
}
