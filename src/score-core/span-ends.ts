import type { DirectionNode, MeasureNode, ScoreDocumentModel, StaffNode, TimedEvent } from '@/src/score-core/model/types';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';

/*
 * The two ends of a line or a slur, and the places they can be moved to (WF7, WF128 in
 * docs/first-class-editor-ledger.md). A line ends at a time, a slur at a note.
 */

const LINES = new Set(['wedge', 'octave-shift', 'pedal', 'dashes']);
/** Hairpins, octave lines, pedal lines and the dashes behind words: a start and an end, each a direction of its own. */
export const isLine = (direction: Pick<DirectionNode, 'kind'>) => LINES.has(direction.kind);
/** The end of a line; an octave line says its size there too ("stop:8"). */
export const isLineEnd = (direction: Pick<DirectionNode, 'kind' | 'value'>) => isLine(direction) && (direction.value ?? '').split(':')[0] === 'stop';
/** Where a pedal is changed or a line goes on: neither its start nor its end. */
const isOnTheWay = (direction: Pick<DirectionNode, 'value'>) => /^(change|continue)\b/.test(direction.value ?? '');

export type SpanEnd = 'start' | 'stop';

export interface SpanPlace {
  measureNumber: number;
  timestampNum: number;
  timestampDen: number;
  /** The note a slur ends at. */
  eventId?: string;
}

const onsetOf = (entry: { timestampNum?: number; timestampDen?: number }) => (entry.timestampNum ?? 0) / Math.max(entry.timestampDen ?? 1, 1);
const isBefore = (left: SpanPlace, right: SpanPlace) => left.measureNumber < right.measureNumber
  || (left.measureNumber === right.measureNumber && onsetOf(left) < onsetOf(right) - 1e-9);

/** The line behind words such as "rit.": the direction after them, or a part of the direction they came in. */
export function dashesOf(measure: MeasureNode, words: DirectionNode): DirectionNode | null {
  if (words.kind !== 'words') return null;
  const own = measure.directions.slice(measure.directions.indexOf(words) + 1)
    .find((direction) => direction.kind === 'dashes' && direction.value === 'start' && direction.staffIndex === words.staffIndex && onsetOf(direction) === onsetOf(words));
  if (own) return own;
  const inside = /<dashes\b(?=[^>]*\btype="start")[^>]*>/.exec(words.source?.xml ?? '')?.[0];
  return inside ? { ...words, kind: 'dashes', value: 'start', number: Number(/\bnumber="(\d+)"/.exec(inside)?.[1] ?? 1) } : null;
}

/** The end that belongs to the start of a line: the next one of its number, if that is an end. */
export function lineStop(staff: StaffNode, start: DirectionNode, from: number): { measure: MeasureNode; direction: DirectionNode; onTheWay: DirectionNode[] } | null {
  const behind = staff.measures[from]!.directions.slice(staff.measures[from]!.directions.indexOf(start) + 1);
  const onTheWay: DirectionNode[] = [];
  for (let index = from; index < staff.measures.length; index += 1) {
    const measure = staff.measures[index]!;
    for (const direction of measure.directions) {
      if (direction === start || direction.kind !== start.kind || (direction.number ?? 1) !== (start.number ?? 1)) continue;
      // The end of the line before may stand at the same onset, in front of the start.
      if (index === from && onsetOf(direction) <= onsetOf(start) && !(onsetOf(direction) === onsetOf(start) && behind.includes(direction))) continue;
      if (isOnTheWay(direction)) onTheWay.push(direction);
      else return isLineEnd(direction) ? { measure, direction, onTheWay } : null;
    }
  }
  return null;
}

function findLine(document: ScoreDocumentModel, spanId: string) {
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      const from = staff.measures.findIndex((measure) => measure.directions.some((direction) => direction.id === spanId));
      if (from < 0) continue;
      const measure = staff.measures[from]!;
      const direction = measure.directions.find((entry) => entry.id === spanId)!;
      const line = isLine(direction) && !isLineEnd(direction) ? direction : dashesOf(measure, direction);
      const stop = line && lineStop(staff, line, from);
      // The words of a line and its dashes go together.
      return stop ? { staff, start: { measure, directions: line === direction ? [line] : [direction, line] }, stop: { measure: stop.measure, directions: [stop.direction] } } : null;
    }
  }
  return null;
}

function findSlur(document: ScoreDocumentModel, spanId: string) {
  const slur = document.slurs.find((entry) => entry.id === spanId);
  if (!slur) return null;
  const places = new Map<string, { staff: StaffNode; voiceId: number; event: TimedEvent }>();
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          for (const event of voice.events) {
            if (event.id === slur.startEventId || event.id === slur.stopEventId) places.set(event.id, { staff, voiceId: voice.voiceId, event });
          }
        }
      }
    }
  }
  const start = places.get(slur.startEventId ?? '');
  const stop = places.get(slur.stopEventId ?? '');
  return start && stop ? { slur, start, stop } : null;
}

const placeOf = (event: { id: string; measureNumber: number; timestampNum: number; timestampDen: number }): SpanPlace => ({
  measureNumber: event.measureNumber, timestampNum: event.timestampNum, timestampDen: event.timestampDen, eventId: event.id,
});

/** Where the ends stand now, and every place the named end can take, in the order of time. */
export function spanPlaces(document: ScoreDocumentModel | null, kind: string, spanId: string, end: SpanEnd): { current: SpanPlace; other: SpanPlace; places: SpanPlace[] } | null {
  if (!document) return null;
  if (kind === 'slur') {
    const found = findSlur(document, spanId);
    if (!found) return null;
    const { staff, voiceId } = found[end];
    const graces = new Set((document.graceNotes ?? []).map((grace) => grace.eventId));
    const current = placeOf(found[end].event);
    const other = placeOf(found[end === 'start' ? 'stop' : 'start'].event);
    const places = staff.measures.flatMap((measure) => (measure.voices.find((voice) => voice.voiceId === voiceId)?.events ?? [])
      .filter((event) => event.kind === 'note' && !event.isChord && !graces.has(event.id)).map(placeOf));
    return { current, other, places: places.filter((place) => (end === 'start' ? isBefore(place, other) : isBefore(other, place))) };
  }
  const found = findLine(document, spanId);
  if (!found) return null;
  const at = (side: SpanEnd): SpanPlace => {
    const { measure, directions: [direction] } = found[side];
    return { measureNumber: measure.measureNumber, timestampNum: direction!.timestampNum ?? 0, timestampDen: Math.max(direction!.timestampDen ?? 1, 1) };
  };
  const other = at(end === 'start' ? 'stop' : 'start');
  const places = found.staff.measures.flatMap((measure) => {
    const onsets = new Map<number, SpanPlace>();
    for (const event of measure.voices.flatMap((voice) => voice.events)) {
      if (!event.isChord) onsets.set(onsetOf(event), { measureNumber: measure.measureNumber, timestampNum: event.timestampNum, timestampDen: event.timestampDen });
    }
    // A line ends with its last note: at the barline, not at the first beat behind it.
    const timing = end === 'stop' ? getEffectiveMeasureTimingFromStaff(found.staff, { measureId: measure.id, measureNumber: measure.measureNumber }) : null;
    if (timing) {
      onsets.delete(0);
      onsets.set(timing.durationDivisions / (timing.divisions * 4), { measureNumber: measure.measureNumber, timestampNum: timing.durationDivisions, timestampDen: timing.divisions * 4 });
    }
    return [...onsets.entries()].sort(([left], [right]) => left - right).map(([, place]) => place);
  });
  return { current: at(end), other, places: places.filter((place) => (end === 'start' ? isBefore(place, other) : isBefore(other, place))) };
}

/** The place one step further, or null at the end of the way. */
export function nextSpanPlace(found: NonNullable<ReturnType<typeof spanPlaces>>, direction: -1 | 1): SpanPlace | null {
  const { current, places } = found;
  return (direction > 0 ? places.find((place) => isBefore(current, place)) : places.filter((place) => isBefore(place, current)).at(-1)) ?? null;
}

/** Moves one end in a document that may be changed. False when the place does not suit the span. */
export function moveSpanEndIn(document: ScoreDocumentModel, kind: string, spanId: string, end: SpanEnd, to: SpanPlace): boolean {
  const place = spanPlaces(document, kind, spanId, end)?.places.find((entry) => (
    entry.measureNumber === to.measureNumber && Math.abs(onsetOf(entry) - onsetOf(to)) < 1e-9
  ));
  if (!place) return false;
  if (kind === 'slur') {
    const slur = document.slurs.find((entry) => entry.id === spanId)!;
    const next = { ...slur, ...(end === 'start' ? { startEventId: place.eventId } : { stopEventId: place.eventId }) };
    // Two slurs over the same notes are one.
    document.slurs = document.slurs.filter((entry) => entry === slur || entry.startEventId !== next.startEventId || entry.stopEventId !== next.stopEventId)
      .map((entry) => (entry === slur ? next : entry));
    return true;
  }
  const found = findLine(document, spanId)!;
  const { measure, directions } = found[end];
  const moved = directions.filter((direction) => measure.directions.includes(direction))
    .map((direction): DirectionNode => ({ ...direction, measureNumber: place.measureNumber, timestampNum: place.timestampNum, timestampDen: place.timestampDen }));
  measure.directions = measure.directions.filter((entry) => !directions.includes(entry));
  const target = found.staff.measures.find((entry) => entry.measureNumber === place.measureNumber)!;
  // An end stands before a line that starts at the same beat, else it would close that one.
  const following = end === 'stop' ? target.directions.findIndex((entry) => entry.kind === moved[0]!.kind && !isLineEnd(entry) && entry.id !== spanId && onsetOf(entry) === onsetOf(moved[0]!)) : -1;
  target.directions.splice(following >= 0 ? following : target.directions.length, 0, ...moved);
  return true;
}
