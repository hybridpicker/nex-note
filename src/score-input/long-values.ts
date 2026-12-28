import type { ScoreCommand } from '@/lib/score-commands';
import { buildDurationCandidates, decomposeDurationDivisions, describeDuration, isRepresentableDuration } from '@/src/score-core/duration-utils';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import { findEventReference } from '@/src/score-core/query/note-editor';
import type { ResolvedEditTarget } from '@/src/score-input/types';
import type { WrittenAccidental } from '@/src/shared/music/accidentals';
import { timestampsEqual } from '@/src/shared/music/timestamp-match';

/** A click whose value is longer than the rest of the bar: it is written with ties, as a letter is. */
export const SPLITS_AT_BARLINE = 'validation:splits-at-barline';
/** A click whose value reaches into the music after it: that music is written over, as by a letter. */
export const OVERWRITES_FOLLOWING = 'validation:overwrites-following';

/** A chord, or music in the way of the value, stands where a note is to be written: it is written over. */
export const writesOverMusic = (rejectionReason: string | null) => (
  rejectionReason === 'replace-ambiguous-chord' || String(rejectionReason ?? '').startsWith('blocking-event:')
);

export interface EnteredPitch {
  step: string;
  octave: number;
  alter: number;
  writtenAccidental?: WrittenAccidental;
  drumKey?: number;
}

/**
 * A value longer than the rest of the bar, as MuseScore writes it: notes that fill this bar, tied to
 * the remainder in the next one. Letters, the touch piano and MIDI keys share it. `lastSlot` is the
 * last note written. After the last bar of the score a new one is added. Null when the target is a tuplet unit.
 */
export function buildBarlineSplit(
  coreDocument: ScoreDocumentModel | null,
  target: ResolvedEditTarget,
  durationType: string,
  dotted: boolean,
  pitches: EnteredPitch[],
) {
  const slotReference = findEventReference(coreDocument, {
    coreMeasureId: target.measureId ?? null,
    corePartId: target.corePartId ?? null,
    measureNumber: target.measureNumber,
    staffIndex: target.staffIndex,
    voiceId: target.voiceId,
    timestampNum: target.timestampNum,
    timestampDen: target.timestampDen,
  });
  // A cursor from another voice may sit inside a rest of this one, with no event at its onset.
  const exactSlot = slotReference?.event.voiceId === target.voiceId
    && timestampsEqual(slotReference.event.timestampNum, slotReference.event.timestampDen, target.timestampNum, target.timestampDen)
    ? slotReference.event
    : null;
  const reference = slotReference ?? (() => {
    const part = coreDocument?.score.parts.find((entry) => entry.id === target.corePartId);
    const staff = part?.staves.find((entry) => entry.staffIndex === target.staffIndex);
    const measure = staff?.measures.find((entry) => entry.measureNumber === target.measureNumber);
    return part && staff && measure ? { part, staff, measure } : null;
  })();
  if (!reference) return null;
  const timing = getEffectiveMeasureTimingFromStaff(reference.staff, { measureId: reference.measure.id, measureNumber: reference.measure.measureNumber });
  const nextMeasure = reference.staff.measures.find((entry) => entry.measureNumber === reference.measure.measureNumber + 1) ?? null;
  const newMeasure = nextMeasure ? null : { id: null, measureNumber: reference.measure.measureNumber + 1 };
  const slotInTuplet = Boolean(exactSlot && coreDocument?.tuplets.some((tuplet) => tuplet.eventIds.includes(exactSlot.id)));
  // A voice with no event in the next bar yet (voice 2 started in this bar) is created by the
  // insert. A replace-mode slot keeps requiring the event it overwrites.
  if (!timing || slotInTuplet || (!exactSlot && target.mode === 'replace')) return null;

  const { divisions } = timing;
  const requested = buildDurationCandidates(divisions).find((candidate) => candidate.type === durationType && candidate.dotted === dotted)?.value ?? 0;
  const slotStart = Math.round((target.timestampNum / Math.max(target.timestampDen, 1)) * divisions * 4);
  const firstPart = timing.durationDivisions - slotStart;
  const secondPart = requested - firstPart;
  if (firstPart <= 0 || secondPart <= 0) return null;

  const nextVoiceStart = nextMeasure?.voices
    .find((voice) => voice.voiceId === target.voiceId)
    ?.events.find((event) => event.timestampNum === 0 && !event.isChord) ?? null;
  const lane = { corePartId: reference.part.id, staffIndex: reference.staff.staffIndex, voiceId: target.voiceId };
  // One note where a single value fills the part of the bar, else several on the beats: a whole note
  // from beat 2.25 is a dotted eighth and a half before the barline.
  const slotsOf = (span: number, start: number, measure: { id: string | null; measureNumber: number }, first: { timestampNum: number; timestampDen: number; event: TimedEvent | null }) => {
    let offset = start;
    return (isRepresentableDuration(span, divisions) ? [span] : decomposeDurationDivisions(span, divisions, 0, start)).map((value, index) => {
      const place = {
        ...lane,
        coreMeasureId: measure.id,
        measureNumber: measure.measureNumber,
        timestampNum: index === 0 ? first.timestampNum : offset,
        timestampDen: index === 0 ? first.timestampDen : divisions * 4,
      };
      offset += value;
      return { value, place, overwrites: Boolean(first.event), eventId: index === 0 ? first.event?.id ?? null : null };
    });
  };
  const slots = [
    ...slotsOf(firstPart, slotStart, reference.measure, { timestampNum: target.timestampNum, timestampDen: target.timestampDen, event: exactSlot }),
    ...slotsOf(secondPart, 0, nextMeasure ?? newMeasure!, { timestampNum: 0, timestampDen: nextVoiceStart?.timestampDen ?? Math.max(divisions * 4, 1), event: nextVoiceStart }),
  ];
  if (slots.some((slot) => !isRepresentableDuration(slot.value, divisions))) return null;

  const commands: ScoreCommand[] = slots.flatMap(({ value, place, overwrites, eventId }): ScoreCommand[] => {
    const { type, dotted: isDotted } = describeDuration(value, divisions);
    return [
      ...(overwrites ? [{ type: 'replaceWithRest' as const, coreEntityId: eventId, ...place, durationType: type, isDotted }] : []),
      ...pitches.map((pitch, index) => ({
        type: 'insertNoteAt' as const, ...place, ...pitch, durationType: type, isDotted, asChord: index > 0, preserveOverflow: false,
      })),
    ];
  });
  if (newMeasure) commands.unshift({ type: 'insertMeasureAfter', measureNumber: reference.measure.measureNumber });
  for (const { place } of slots.slice(0, -1)) {
    for (const { step, octave, alter } of pitches) commands.push({ type: 'toggleTie', coreEntityId: null, ...place, step, octave, alter });
  }
  return { commands, lastSlot: slots.at(-1)!.place };
}

/**
 * A value typed on a unit of a tuplet, as MuseScore's `Score::setNoteRest` writes it: it counts in the
 * tuplet's own time, and what does not fit goes on after the tuplet, tied. The core makes the room.
 * Null when the place is no tuplet unit, lies in two tuplets at once, or there is no next bar.
 */
export function buildTupletValue(
  coreDocument: ScoreDocumentModel | null,
  target: ResolvedEditTarget,
  durationType: string,
  dotted: boolean,
  pitches: EnteredPitch[],
) {
  const reference = findEventReference(coreDocument, {
    coreMeasureId: target.measureId ?? null,
    corePartId: target.corePartId ?? null,
    measureNumber: target.measureNumber,
    staffIndex: target.staffIndex,
    voiceId: target.voiceId,
    timestampNum: target.timestampNum,
    timestampDen: target.timestampDen,
  });
  if (!coreDocument || !reference || reference.event.voiceId !== target.voiceId
    || !timestampsEqual(reference.event.timestampNum, reference.event.timestampDen, target.timestampNum, target.timestampDen)) return null;
  const tupletsAt = (id: string | undefined) => coreDocument.tuplets.filter((entry) => id && entry.eventIds.includes(id));
  const [tuplet, outer] = tupletsAt(reference.event.id);
  const timing = getEffectiveMeasureTimingFromStaff(reference.staff, { measureId: reference.measure.id, measureNumber: reference.measure.measureNumber });
  if (!tuplet || outer || !timing) return null;

  // A grid that holds every value inside and outside of the tuplet.
  const ratio = (tuplet.normalNotes ?? 2) / (tuplet.actualNotes ?? 3);
  const quarter = 64 * (tuplet.actualNotes ?? 3) * timing.divisions;
  const scale = quarter / timing.divisions;
  const events = reference.measure.voices.find((voice) => voice.voiceId === target.voiceId)?.events ?? [];
  const tupletEnd = Math.max(...events.filter((event) => tuplet.eventIds.includes(event.id)).map((event) => event.timestampNum + event.durationDivisions)) * scale;
  const start = reference.event.timestampNum * scale;
  const wanted = buildDurationCandidates(quarter).find((candidate) => candidate.type === durationType && candidate.dotted === dotted)?.value ?? 0;
  if (!wanted) return null;

  const lane = { corePartId: reference.part.id, staffIndex: reference.staff.staffIndex, voiceId: target.voiceId };
  const pieces: Array<{ value: number; place: typeof lane & { coreMeasureId: string; measureNumber: number; timestampNum: number; timestampDen: number } }> = [];
  const write = (measure: { id: string; measureNumber: number }, from: number, span: number, stretch: number) => {
    let offset = from;
    for (const value of isRepresentableDuration(span, quarter) ? [span] : decomposeDurationDivisions(span, quarter, 0, stretch === 1 ? from : 0)) {
      pieces.push({ value, place: { ...lane, coreMeasureId: measure.id, measureNumber: measure.measureNumber, timestampNum: Math.round(offset), timestampDen: quarter * 4 } });
      offset += value * stretch;
    }
  };
  const inside = Math.min(wanted, Math.round((tupletEnd - start) / ratio));
  write(reference.measure, start, inside, ratio);

  const barEnd = timing.durationDivisions * scale;
  const inBar = Math.min(wanted - inside, barEnd - tupletEnd);
  const after = wanted - inside - inBar;
  const nextMeasure = reference.staff.measures.find((entry) => entry.measureNumber === reference.measure.measureNumber + 1);
  if (after > 0 && !nextMeasure) return null;
  // The rest of the value would start in another tuplet.
  const startsTuplet = (list: TimedEvent[], offset: number) => tupletsAt(list.find((event) => event.timestampNum * scale === offset)?.id).length > 0;
  if (inBar > 0) {
    if (startsTuplet(events, tupletEnd)) return null;
    write(reference.measure, tupletEnd, inBar, 1);
  }
  if (after > 0) {
    if (nextMeasure!.voices.some((voice) => voice.voiceId === target.voiceId && startsTuplet(voice.events, 0))) return null;
    write(nextMeasure!, 0, after, 1);
  }
  if (pieces.some((piece) => !isRepresentableDuration(piece.value, quarter))) return null;

  const commands: ScoreCommand[] = pieces.flatMap(({ value, place }): ScoreCommand[] => {
    const { type, dotted: isDotted } = describeDuration(value, quarter);
    return [
      { type: 'replaceWithRest', coreEntityId: null, ...place, durationType: type, isDotted },
      ...pitches.map((pitch, index) => ({
        type: 'insertNoteAt' as const, ...place, ...pitch, durationType: type, isDotted, asChord: index > 0, preserveOverflow: false,
      })),
    ];
  });
  for (const { place } of pieces.slice(0, -1)) {
    for (const { step, octave, alter } of pitches) commands.push({ type: 'toggleTie', coreEntityId: null, ...place, step, octave, alter });
  }
  return { commands, lastSlot: pieces.at(-1)!.place, lastValue: describeDuration(pieces.at(-1)!.value, quarter) };
}

/**
 * What the validator refuses for its length alone, and a letter at the same place would write. The
 * preview and the click both ask here, so a click writes exactly where a preview was shown.
 */
export function acceptLongPointerValue(
  coreDocument: ScoreDocumentModel | null,
  target: ResolvedEditTarget,
  rejectionReason: string | null,
  durationType: string,
  dotted: boolean,
): ResolvedEditTarget | null {
  const insideRest = target.mode === 'insert'
    && target.diagnostics.some((entry) => entry === 'rest-only-quantized-internal-slot' || entry === 'rest-only-internal-slot-preserved');
  if (target.mode !== 'replace' && !insideRest) return null;
  const reference = findEventReference(coreDocument, {
    coreMeasureId: target.measureId ?? null,
    corePartId: target.corePartId ?? null,
    measureNumber: target.measureNumber,
    staffIndex: target.staffIndex,
    voiceId: target.voiceId,
    timestampNum: target.timestampNum,
    timestampDen: target.timestampDen,
  });
  const exact = reference?.event.voiceId === target.voiceId
    && timestampsEqual(reference.event.timestampNum, reference.event.timestampDen, target.timestampNum, target.timestampDen)
    ? reference.event
    : null;
  const accept = (diagnostic: string): ResolvedEditTarget => ({
    ...target,
    existingEventKind: exact?.kind === 'note' ? 'note' : 'rest',
    existingEventStartsAtTarget: Boolean(exact),
    diagnostics: [...target.diagnostics, diagnostic],
  });
  if (rejectionReason === 'overflow-rejected') {
    if (exact && target.mode === 'replace' && buildTupletValue(coreDocument, target, durationType, dotted, [])) return accept(SPLITS_AT_BARLINE);
    const pitch = { step: target.step, octave: target.octave, alter: target.alter };
    return buildBarlineSplit(coreDocument, target, durationType, dotted, [pitch]) ? accept(SPLITS_AT_BARLINE) : null;
  }
  if (exact && target.mode === 'replace' && writesOverMusic(rejectionReason)) {
    const inTuplet = coreDocument?.tuplets.some((tuplet) => tuplet.eventIds.includes(exact.id));
    if (!inTuplet || buildTupletValue(coreDocument, target, durationType, dotted, [])) return accept(OVERWRITES_FOLLOWING);
  }
  return null;
}
