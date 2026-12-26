import { describeDuration, isRepresentableDuration } from './duration-utils';
import { eventIdsOfDocument, type EventIds } from './event-ids';
import { getEffectiveMeasureTimingFromStaff } from './measure-timing';
import type { MeasureNode, PartNode, ScoreDocumentModel, StaffNode, TimedEvent, VoiceNode } from './model/types';

/*
 * A voice that goes from one staff of a piano to the other. Each staff holds the notes that stand on it, in a voice
 * of the same number, with gaps where the other staff has the music. A beam or a tuplet with notes on both staves
 * says that they are one line; the file then writes them as one voice, as MuseScore and the engraver want it.
 */

const same = (left: number, right: number) => Math.abs(left - right) < 1e-6;
const isGap = (event: TimedEvent) => event.kind === 'rest' && Boolean(event.hidden && event.gap);
const endOf = (event: TimedEvent) => event.timestampNum + event.durationDivisions;

/** The staves that hold this voice in a bar, when their music never sounds at the same time; else null. */
export function laneAcrossStaves(part: PartNode, measureNumber: number, voiceId: number): Array<{ staff: StaffNode; voice: VoiceNode }> | null {
  const lane = part.staves.flatMap((staff) => {
    const voice = staff.measures.find((entry) => entry.measureNumber === measureNumber)?.voices.find((entry) => entry.voiceId === voiceId);
    return voice?.events.some((event) => !isGap(event)) ? [{ staff, voice }] : [];
  });
  if (lane.length < 2) return null;
  let end = 0;
  for (const event of laneEvents(lane)) {
    if (event.isChord) continue;
    if (event.timestampNum < end - 1e-6) return null;
    end = Math.max(end, endOf(event));
  }
  return lane;
}

const laneEvents = (lane: Array<{ voice: VoiceNode }>) => lane
  .flatMap(({ voice }) => voice.events.filter((event) => !isGap(event)))
  .sort((left, right) => left.timestampNum - right.timestampNum);

/** The music of a lane as one voice, in time. */
export function mergedLane(lane: Array<{ voice: VoiceNode }>): VoiceNode {
  return { ...lane[0]!.voice, events: laneEvents(lane) };
}

/** Lanes that a beam or a tuplet ties together: `part:bar:voice` and its staves. */
export function linkedLanes(document: ScoreDocumentModel) {
  const lanes = new Map<string, Array<{ staff: StaffNode; voice: VoiceNode }>>();
  for (const part of document.score.parts) {
    if (part.staves.length < 2) continue;
    const places = new Map(part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => (
      voice.events.map((event) => [event.id, { staffIndex: staff.staffIndex, measureNumber: measure.measureNumber, voiceId: voice.voiceId }] as const))))));
    for (const { eventIds } of [...document.beams, ...document.tuplets]) {
      const first = places.get(eventIds[0] ?? '');
      if (!first || !eventIds.some((id) => (places.get(id)?.staffIndex ?? first.staffIndex) !== first.staffIndex)) continue;
      const key = `${part.id}:${first.measureNumber}:${first.voiceId}`;
      const lane = lanes.get(key) ?? laneAcrossStaves(part, first.measureNumber, first.voiceId);
      if (lane) lanes.set(key, lane);
    }
  }
  return lanes;
}

function gapEvent(newId: EventIds, measure: MeasureNode, staffIndex: number, voiceId: number, start: number, length: number, divisions: number): TimedEvent {
  const value = isRepresentableDuration(length, divisions) ? describeDuration(length, divisions) : null;
  return {
    id: newId(`gap:${measure.id}:${staffIndex}:${voiceId}:${start}:${length}`), kind: 'rest', measureNumber: measure.measureNumber, staffIndex, voiceId,
    timestampNum: start, timestampDen: divisions * 4, durationDivisions: length, durationType: value?.type, isDotted: value?.dotted, isChord: false, hidden: true, gap: true,
  };
}

/** Gives a voice of a whole staff another number: a left hand written as voice 1 becomes voice 5, as other programs number it. */
function renumber(document: ScoreDocumentModel, staff: StaffNode, from: number) {
  const used = new Set(staff.measures.flatMap((measure) => measure.voices.map((voice) => voice.voiceId)));
  let to = 4 * (staff.staffIndex - 1) + ((from - 1) % 4) + 1;
  while (used.has(to)) to += 4;
  const ids = new Set<string>();
  for (const voice of staff.measures.flatMap((measure) => measure.voices)) {
    if (voice.voiceId !== from) continue;
    voice.voiceId = to;
    for (const event of voice.events) { event.voiceId = to; ids.add(event.id); }
  }
  for (const group of document.chordGroups) if (group.eventIds.some((id) => ids.has(id))) group.voiceId = to;
  return to;
}

export interface CrossStaffHelpers {
  restBar: (staff: StaffNode, measure: MeasureNode, voiceId: number) => TimedEvent[];
  /** Tablature and drums have no place for a note of the other staff. */
  hasPitches: (part: PartNode, staff: StaffNode) => boolean;
}

/** After a chord has left: a voice without notes rests, or goes when another voice has the bar. */
function tidy(staff: StaffNode, measure: MeasureNode, voiceId: number, helpers: CrossStaffHelpers) {
  const voice = measure.voices.find((entry) => entry.voiceId === voiceId);
  if (!voice || voice.events.some((event) => !isGap(event))) return;
  if (measure.voices.length > 1) measure.voices = measure.voices.filter((entry) => entry !== voice);
  else voice.events = helpers.restBar(staff, measure, voiceId);
}

/**
 * Moves whole chords, and rests, to the staff above (-1) or below (1) at their time, with their marks. Notes under a beam keep
 * it. Returns why not, or null; nothing has changed when there is a reason.
 */
export function moveToStaff(document: ScoreDocumentModel, eventIds: string[], direction: 1 | -1, helpers: CrossStaffHelpers): string | null {
  const wanted = new Set(eventIds);
  const chords: Array<{ part: PartNode; from: StaffNode; to: StaffNode; measureNumber: number; voice: VoiceNode; start: number; divisions: number; length: number }> = [];
  for (const part of document.score.parts) for (const from of part.staves) for (const measure of from.measures) for (const voice of measure.voices) {
    const starts = [...new Set(voice.events.filter((event) => wanted.has(event.id) && !isGap(event)).map((event) => event.timestampNum))];
    if (!starts.length) continue;
    const to = part.staves.find((staff) => staff.staffIndex === from.staffIndex + direction);
    if (!to) return direction > 0 ? 'This part has no staff below.' : 'This part has no staff above.';
    if (!helpers.hasPitches(part, from) || !helpers.hasPitches(part, to)) return 'Notes go only between two staves of the same kind, not to a tablature or a drum staff.';
    const { divisions } = getEffectiveMeasureTimingFromStaff(from, { measureNumber: measure.measureNumber })!;
    if (getEffectiveMeasureTimingFromStaff(to, { measureNumber: measure.measureNumber })?.divisions !== divisions) return 'The two staves count this bar differently.';
    for (const start of starts) {
      const notes = voice.events.filter((event) => event.timestampNum === start);
      const arrives = voice.events.some((event) => event.kind === 'note' && event.tieStart && same(endOf(event), start))
        || (start === 0 && from.measures.find((entry) => entry.measureNumber === measure.measureNumber - 1)?.voices.find((entry) => entry.voiceId === voice.voiceId)?.events.some((event) => event.tieStart
          && event.kind === 'note' && notes.some((note) => note.kind === 'note' && note.pitch.step === event.pitch.step && note.pitch.octave === event.pitch.octave)
          && same(endOf(event), getEffectiveMeasureTimingFromStaff(from, { measureNumber: measure.measureNumber - 1 })?.durationDivisions ?? -1)));
      if (arrives || notes.some((event) => event.tieStart)) return 'Take the tie off first: it would end on the other staff.';
      chords.push({ part, from, to, measureNumber: measure.measureNumber, voice, start, divisions, length: Math.max(...notes.map((event) => event.durationDivisions)) });
    }
  }
  if (!chords.length) return 'Select notes first.';
  const newId = eventIdsOfDocument(document);

  for (const { part, from, to, measureNumber, voice, start, divisions, length } of chords) {
    const measure = from.measures.find((entry) => entry.measureNumber === measureNumber)!;
    const bar = to.measures.find((entry) => entry.measureNumber === measureNumber)!;
    const barLength = getEffectiveMeasureTimingFromStaff(to, { measureNumber })!.durationDivisions;
    const inBar = () => bar.voices.find((entry) => entry.voiceId === voice.voiceId);
    const itsOwn = inBar()?.events.some((event) => !isGap(event)) && !laneAcrossStaves(part, measureNumber, voice.voiceId);
    // The other hand has a voice of this number: it gets the number of its own staff, so that the line keeps this one.
    if (itsOwn && inBar()!.events.some((event) => event.kind === 'note')) {
      renumber(document, from.staffIndex > to.staffIndex ? from : to, voice.voiceId);
    }
    const { voiceId } = voice;
    let target = inBar();
    if (!target) {
      target = { id: `voice:${bar.id}:${to.staffIndex}:${voiceId}:cross`, voiceId, events: [] };
      bar.voices = [...bar.voices, target].sort((left, right) => left.voiceId - right.voiceId);
    }
    // The gaps around the chord; a hand that only rested gives way to the line.
    const music = target.events.filter((event) => !isGap(event) && !(itsOwn && event.kind === 'rest'));
    const moving = voice.events.filter((event) => event.timestampNum === start);
    voice.events = voice.events.filter((event) => !moving.includes(event));
    if (length > 0) voice.events.push(gapEvent(newId, measure, from.staffIndex, voiceId, start, length, divisions));
    voice.events.sort((left, right) => left.timestampNum - right.timestampNum);
    for (const event of moving) event.staffIndex = to.staffIndex;
    for (const group of document.chordGroups) if (group.eventIds.some((id) => moving.some((event) => event.id === id))) group.staffIndex = to.staffIndex;
    const events = [...music, ...moving].sort((left, right) => left.timestampNum - right.timestampNum);
    target.events = [];
    let cursor = 0;
    for (const event of events) {
      if (event.timestampNum > cursor) target.events.push(gapEvent(newId, bar, to.staffIndex, voiceId, cursor, event.timestampNum - cursor, divisions));
      target.events.push(event);
      cursor = Math.max(cursor, endOf(event));
    }
    if (cursor < barLength) target.events.push(gapEvent(newId, bar, to.staffIndex, voiceId, cursor, barLength - cursor, divisions));
    tidy(from, measure, voiceId, helpers);
  }
  return null;
}
