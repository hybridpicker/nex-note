import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import { isTabStaff, notationToTabPitch, tabToNotationPitch } from '@/src/score-core/guitar-octave';
import type { MeasureNode, DirectionNode, PartNode, ScoreDocumentModel, StaffNode } from '@/src/score-core/model/types';
import { chordSymbol } from '@/src/score-core/concert-pitch';
import { keyInBar } from '@/src/score-core/part-key';
import { isForTheSystem } from '@/src/score-core/part-arrangement';
import { isLine, isLineEnd } from '@/src/score-core/span-ends';
import { findEventReference, type ScoreEventLocator } from '@/src/score-core/query/note-editor';
import { pitchToMidi } from '@/src/shared/music/accidentals';
import type { ScoreClipboardPayload } from '@/src/shared/schemas/clipboard';

interface StaffTimelineEntry {
  measure: StaffNode['measures'][number];
  startOffset: number;
  durationDivisions: number;
  divisions: number;
}

function timestampToDivisionsOffset(
  divisions: number,
  timestampNum: number,
  timestampDen: number,
) {
  return Math.max(0, Math.round((timestampNum / Math.max(timestampDen, 1)) * divisions * 4));
}

/** The largest grid a copy may use; the paste side refuses the same limit. */
const MAX_CLIPBOARD_GRID = 1048576;

function greatestCommonDivisor(left: number, right: number): number {
  let a = Math.abs(left);
  let b = Math.abs(right);
  while (b) [a, b] = [b, a % b];
  return a;
}

function leastCommonMultiple(left: number, right: number) {
  return (left / greatestCommonDivisor(left, right)) * right;
}

function measureTiming(staff: StaffNode, measure: StaffNode['measures'][number]) {
  const timing = getEffectiveMeasureTimingFromStaff(staff, {
    measureId: measure.id,
    measureNumber: measure.measureNumber,
  });
  return {
    durationDivisions: timing?.durationDivisions ?? Math.max(1, (measure.attributes[0]?.divisions ?? 1) * 4),
    divisions: timing?.divisions ?? measure.attributes[0]?.divisions ?? 1,
  };
}

/**
 * The staff's bars on one common `grid` (divisions per quarter), counted from the bar at
 * `originIndex`. A staff whose bars use different `<divisions>` would otherwise mix grids on one
 * timeline. Bars inside the copied span get whole numbers because `grid` is a multiple of their
 * divisions; offsets outside it only need to stay outside the copied span.
 */
function buildStaffTimeline(staff: StaffNode, grid: number, originIndex: number): StaffTimelineEntry[] {
  const entries = staff.measures.map((measure) => {
    const timing = measureTiming(staff, measure);
    return {
      measure,
      startOffset: 0,
      durationDivisions: (timing.durationDivisions * grid) / timing.divisions,
      divisions: timing.divisions,
    };
  });
  let offset = 0;
  for (let index = originIndex; index < entries.length; index += 1) {
    entries[index]!.startOffset = offset;
    offset += entries[index]!.durationDivisions;
  }
  offset = 0;
  for (let index = Math.min(originIndex, entries.length) - 1; index >= 0; index -= 1) {
    offset -= entries[index]!.durationDivisions;
    entries[index]!.startOffset = offset;
  }
  return entries;
}

function buildDirectionEntries(
  document: ScoreDocumentModel,
  staffIndices: Set<number>,
  partId: string,
  grid: number,
  originIndex: number,
  clip: { start: number; end: number; isRange: boolean },
) {
  // Chord symbols and playing directions belong to a stretch of music, not to one note taken out of it.
  const isCopied = (direction: DirectionNode) => isLine(direction) || direction.kind === 'dynamics'
    || (clip.isRange && (direction.kind === 'harmony' || (direction.kind === 'words' && !isForTheSystem(direction))));
  // A direction that names no staff stands in every staff of its part, under one id.
  const seen = new Set<string>();
  const directionEntries: Array<{
    sourceStaffIndex: number;
    absStart: number;
    direction: DirectionNode;
  }> = [];

  document.score.parts.filter(part => part.id === partId).forEach((part) => {
    part.staves.forEach((staff) => {
      if (!staffIndices.has(staff.staffIndex)) return;
      const timeline = buildStaffTimeline(staff, grid, originIndex);
      timeline.forEach((entry) => {
        entry.measure.directions.forEach((direction) => {
          if (!isCopied(direction) || seen.has(direction.id)) return;
          if (direction.staffIndex != null && direction.staffIndex !== staff.staffIndex) return;
          const absStart = entry.startOffset + timestampToDivisionsOffset(
            grid,
            direction.timestampNum ?? 0,
            direction.timestampDen ?? Math.max(entry.divisions * 4, 1),
          );
          // What stands at the end of the copy belongs to the next note, but for the end of a line.
          if (absStart < clip.start || absStart > clip.end) return;
          if (absStart === clip.end && !(isLineEnd(direction))) return;
          seen.add(direction.id);
          directionEntries.push({
            sourceStaffIndex: staff.staffIndex,
            absStart,
            direction: structuredClone(direction),
          });
        });
      });
    });
  });

  // A line is copied when it begins and ends inside.
  const pairedIds = new Set<string>();
  const open = new Map<string, string>();
  for (const entry of directionEntries.filter(({ direction }) => isLine(direction)).sort((left, right) => (
    left.absStart - right.absStart || Number(isLineEnd(right.direction)) - Number(isLineEnd(left.direction))
  ))) {
    const { direction } = entry;
    const key = `${entry.sourceStaffIndex}:${direction.kind}:${direction.number ?? 1}`;
    if (!isLineEnd(direction)) {
      open.set(key, direction.id);
    } else if (open.has(key)) {
      pairedIds.add(open.get(key)!).add(direction.id);
      open.delete(key);
    }
  }

  return directionEntries.filter((entry) => {
    if (!isLine(entry.direction)) return true;
    return pairedIds.has(entry.direction.id);
  });
}

/**
 * How far a part's written pitch stands from its sound, in semitones and in staff steps, octaves
 * included. A clarinet in B flat: -2 and -1 (it sounds a major second below what is written).
 */
export function partTransposition(part: { chromaticTranspose?: number; diatonicTranspose?: number; transposeOctaveChange?: number }) {
  const octaves = part.transposeOctaveChange ?? 0;
  const chromatic = part.chromaticTranspose ?? 0;
  const diatonic = part.diatonicTranspose ?? Math.round((chromatic * 7) / 12);
  return { chromatic: chromatic + 12 * octaves, diatonic: diatonic + 7 * octaves };
}

/** The transposition of a part in one of its bars: a player can change the instrument. */
export function transpositionIn(part: Parameters<typeof partTransposition>[0], measure: Pick<MeasureNode, 'transposition'> | null | undefined) {
  const own = measure?.transposition;
  return partTransposition(own ? { chromaticTranspose: own.chromatic, diatonicTranspose: own.diatonic, transposeOctaveChange: own.octaveChange } : part);
}

const STEP_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const STEP_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

/** A pitch moved by an interval of `diatonic` staff steps and `chromatic` semitones. */
export function transposePitchByInterval<T extends { step: string; alter: number; octave: number }>(pitch: T, diatonic: number, chromatic: number): T {
  const stepIndex = STEP_NAMES.indexOf(pitch.step);
  if (stepIndex < 0 || (diatonic === 0 && chromatic === 0)) return pitch;
  const midi = pitch.octave * 12 + STEP_SEMITONES[stepIndex]! + pitch.alter + chromatic;
  let position = pitch.octave * 7 + stepIndex + diatonic;
  let alter = midi - (Math.floor(position / 7) * 12 + STEP_SEMITONES[((position % 7) + 7) % 7]!);
  // More than a double accidental is not a spelling: take the neighbouring letter.
  while (alter > 2) { position += 1; alter = midi - (Math.floor(position / 7) * 12 + STEP_SEMITONES[((position % 7) + 7) % 7]!); }
  while (alter < -2) { position -= 1; alter = midi - (Math.floor(position / 7) * 12 + STEP_SEMITONES[((position % 7) + 7) % 7]!); }
  return { ...pitch, step: STEP_NAMES[((position % 7) + 7) % 7]!, alter, octave: Math.floor(position / 7) };
}

export function buildClipboardPayloadFromSelection(
  document: ScoreDocumentModel | null | undefined,
  selection: ScoreEventLocator[],
): ScoreClipboardPayload | null {
  if (!document || selection.length === 0) return null;

  const selectedRefs = selection
    .map((locator) => findEventReference(document, locator))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  if (selectedRefs.length === 0) return null;
  // One grid for the copy: the least common multiple of the divisions of the bars the selection
  // spans, in every staff it touches. Other bars of the staff do not matter: one triplet entered in
  // a later bar used to make every copy in the staff fail. The paste rescales from this grid.
  const measureIndices = selectedRefs.map(ref => ref.staff.measures.indexOf(ref.measure));
  if (measureIndices.some(index => index < 0)) return null;
  const firstMeasureIndex = Math.min(...measureIndices);
  const lastMeasureIndex = Math.max(...measureIndices);
  let sourceDivisions = 1;
  for (const staff of new Set(selectedRefs.map(ref => ref.staff))) {
    for (const measure of staff.measures.slice(firstMeasureIndex, lastMeasureIndex + 1)) {
      sourceDivisions = leastCommonMultiple(sourceDivisions, measureTiming(staff, measure).divisions);
    }
  }
  if (!Number.isSafeInteger(sourceDivisions) || sourceDivisions > MAX_CLIPBOARD_GRID) return null;
  const graceIds = new Set(document.graceNotes.map(g => g.eventId));
  for (const ref of [...selectedRefs]) {
    if (ref.event.durationDivisions <= 0) continue;
    for (const grace of ref.voice.events.filter(e => graceIds.has(e.id) && e.timestampNum === ref.event.timestampNum)) {
      if (!selectedRefs.some(other => other.event.id === grace.id)) selectedRefs.push({ ...ref, event: grace });
    }
  }


  const timelines = new Map<StaffNode, StaffTimelineEntry[]>();
  const copiedEvents = selectedRefs.map((ref) => {
    let timeline = timelines.get(ref.staff);
    if (!timeline) {
      timeline = buildStaffTimeline(ref.staff, sourceDivisions, firstMeasureIndex);
      timelines.set(ref.staff, timeline);
    }
    const measureEntry = timeline.find((entry) => entry.measure === ref.measure);
    if (!measureEntry) return null;

    const event = structuredClone(ref.event);
    // The event's duration is in its own bar's divisions; the payload holds the copy's grid.
    event.durationDivisions = (event.durationDivisions * sourceDivisions) / measureEntry.divisions;
    return {
      part: ref.part,
      sourceStaffIndex: ref.staff.staffIndex,
      sourceVoiceId: ref.voice.voiceId,
      absStart: measureEntry.startOffset + timestampToDivisionsOffset(
        sourceDivisions,
        ref.event.timestampNum,
        ref.event.timestampDen,
      ),
      event,
    };
  }).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  if (copiedEvents.length === 0) return null;

  // Chord tones copied without the note that carries their chord (one tone of a chord selected):
  // the lowest-ordered copy at that onset becomes the carrying note, or the paste would write a
  // chord tone with nothing under it.
  const onsetKey = (entry: (typeof copiedEvents)[number]) => `${entry.part.id}:${entry.sourceStaffIndex}:${entry.sourceVoiceId}:${entry.absStart}`;
  const onsetsWithRoot = new Set(copiedEvents
    .filter((entry) => !entry.event.isChord && !graceIds.has(entry.event.id))
    .map(onsetKey));
  const promoted = new Set<string>();
  for (const entry of copiedEvents) {
    if (!entry.event.isChord || graceIds.has(entry.event.id)) continue;
    const key = onsetKey(entry);
    if (onsetsWithRoot.has(key) || promoted.has(key)) continue;
    entry.event.isChord = false;
    promoted.add(key);
  }

  const clipStart = copiedEvents.reduce((min, entry) => Math.min(min, entry.absStart), Number.POSITIVE_INFINITY);
  const clipEnd = copiedEvents.reduce(
    (max, entry) => Math.max(max, entry.absStart + entry.event.durationDivisions),
    clipStart,
  );
  const selectedEventIds = new Set(copiedEvents.map((entry) => entry.event.id));
  if (document.tuplets.some(t => t.eventIds.some(id => selectedEventIds.has(id)) && !t.eventIds.every(id => selectedEventIds.has(id)))) return null;

  // One bar, or notes of several onsets: a stretch of music. One note or chord out of a bar is not.
  const bar = measureTiming(selectedRefs[0]!.staff, selectedRefs[0]!.measure);
  const isRange = new Set(copiedEvents.map((entry) => entry.absStart)).size > 1
    || clipEnd - clipStart >= (bar.durationDivisions * sourceDivisions) / bar.divisions;

  const contents = document.score.parts.flatMap((part, index) => {
    const entries = copiedEvents.filter((entry) => entry.part === part);
    if (entries.length === 0) return [];
    return [{ index, content: contentOfPart(document, part, entries, { start: clipStart, end: clipEnd, isRange }, sourceDivisions, firstMeasureIndex) }];
  });
  const [first, ...others] = contents;
  if (!first) return null;
  if (others.length > 0) first.content.below = others.map(({ index, content }) => ({ distance: index - first.index, content }));
  return first.content;
}

interface CopiedEvent {
  sourceStaffIndex: number;
  sourceVoiceId: number;
  absStart: number;
  event: PartNode['staves'][number]['measures'][number]['voices'][number]['events'][number];
}

/**
 * Tablature is copied as its written notes with their strings and frets, so that it can go to any
 * instrument. Copied together with its notation staff, it is the same music and goes along with it.
 */
function untabbed(part: PartNode, copied: CopiedEvent[]) {
  const fingerings: NonNullable<ScoreClipboardPayload['fingerings']> = {};
  const isTab = new Map(part.staves.map((staff) => [staff.staffIndex, isTabStaff(part, staff.staffIndex)]));
  const tabStaves = part.staves.filter((staff) => isTab.get(staff.staffIndex));
  if (tabStaves.length === 0) return { entries: copied, fingerings: undefined };
  const isLinked = tabStaves.length < part.staves.length;
  const written = copied.filter((entry) => !isTab.get(entry.sourceStaffIndex));
  for (const { event } of written) {
    if (event.kind !== 'note') continue;
    const sound = pitchToMidi(notationToTabPitch(part, event.pitch));
    for (const staff of tabStaves) {
      const twin = staff.measures.find((measure) => measure.measureNumber === event.measureNumber)?.voices
        .find((voice) => voice.voiceId === event.voiceId)?.events.find((other) => (
          other.kind === 'note' && other.guitar && pitchToMidi(other.pitch) === sound
          && other.timestampNum * event.timestampDen === event.timestampNum * other.timestampDen
        ));
      if (twin?.kind === 'note') fingerings[event.id] = twin.guitar!;
    }
  }
  const lanes = new Set(written.map((entry) => entry.sourceVoiceId));
  const alone = copied.filter((entry) => isTab.get(entry.sourceStaffIndex) && !lanes.has(entry.sourceVoiceId)).map((entry) => {
    if (entry.event.kind !== 'note') return entry;
    const { guitar, ...note } = entry.event;
    if (guitar) fingerings[note.id] = guitar;
    return { ...entry, event: { ...note, pitch: isLinked ? tabToNotationPitch(part, note.pitch) : note.pitch } };
  });
  return { entries: [...written, ...alone], fingerings };
}

/** What is copied of one instrument, on the grid and in the time span of the whole copy. */
function contentOfPart(
  document: ScoreDocumentModel,
  part: PartNode,
  copied: CopiedEvent[],
  clip: { start: number; end: number; isRange: boolean },
  sourceDivisions: number,
  firstMeasureIndex: number,
): ScoreClipboardPayload {
  const bars = new Map(part.staves[0]?.measures.map((measure) => [measure.measureNumber, measure]));
  const sourceTranspose = transpositionIn(part, bars.get(copied[0]?.event.measureNumber ?? 0));
  /** Where the player takes another instrument on the way, the copy is written for the first one. */
  const intervalIn = (measureNumber: number) => {
    const there = transpositionIn(part, bars.get(measureNumber));
    return { chromatic: there.chromatic - sourceTranspose.chromatic, diatonic: there.diatonic - sourceTranspose.diatonic };
  };
  const { entries: read, fingerings } = untabbed(part, copied);
  const entries = read.map((entry) => {
    const { chromatic, diatonic } = intervalIn(entry.event.measureNumber);
    if (entry.event.kind !== 'note' || entry.event.unpitched || (!chromatic && !diatonic)) return entry;
    return { ...entry, event: { ...entry.event, pitch: transposePitchByInterval(entry.event.pitch, diatonic, chromatic), writtenAccidental: undefined, accidentalCautionary: undefined, accidentalEnclosure: undefined } };
  });
  const ids = new Set(entries.map((entry) => entry.event.id));
  const has = (id: string | undefined) => Boolean(id && ids.has(id));
  const lanes = new Map(entries.map(({ sourceStaffIndex, sourceVoiceId }) => (
    [`${sourceStaffIndex}:${sourceVoiceId}`, { sourceStaffIndex, sourceVoiceId }]
  )));
  const staffIndices = new Set(entries.map((entry) => entry.sourceStaffIndex));

  return {
    kind: 'score-content',
    version: 1,
    sourceDivisions,
    sourceTranspose,
    sourceKey: part.staves[0] ? keyInBar(part.staves[0], copied[0]?.event.measureNumber ?? 0) : 0,
    sourceTime: part.staves[0] ? getEffectiveMeasureTimingFromStaff(part.staves[0], { measureNumber: copied[0]?.event.measureNumber ?? 0 })?.timeSignature ?? undefined : undefined,
    tuplets: structuredClone(document.tuplets.filter((tuplet) => tuplet.eventIds.every(has))),
    graceNotes: structuredClone(document.graceNotes.filter((grace) => has(grace.eventId))),
    durationDivisions: Math.max(1, clip.end - clip.start),
    lanes: [...lanes.values()].sort((left, right) => (
      left.sourceStaffIndex - right.sourceStaffIndex
      || left.sourceVoiceId - right.sourceVoiceId
    )),
    timeline: entries
      .map((entry) => ({
        sourceStaffIndex: entry.sourceStaffIndex,
        sourceVoiceId: entry.sourceVoiceId,
        absStart: entry.absStart - clip.start,
        event: clip.isRange ? entry.event : { ...entry.event, lyrics: [] },
      }))
      .sort((left, right) => (
        left.absStart - right.absStart
        || left.sourceStaffIndex - right.sourceStaffIndex
        || left.sourceVoiceId - right.sourceVoiceId
        || Number(right.event.durationDivisions === 0) - Number(left.event.durationDivisions === 0)
        || Number(left.event.isChord) - Number(right.event.isChord)
      )),
    noteSpanners: structuredClone(document.slurs.filter((slur) => has(slur.startEventId) || has(slur.stopEventId))),
    timedDirections: buildDirectionEntries(document, staffIndices, part.id, sourceDivisions, firstMeasureIndex, clip)
      .map((entry) => {
        const { chromatic, diatonic } = intervalIn(entry.direction.measureNumber);
        const direction = entry.direction.kind === 'harmony' && (chromatic || diatonic) ? { ...entry.direction, value: chordSymbol(entry.direction.value, diatonic, chromatic) } : entry.direction;
        return { ...entry, direction, absStart: entry.absStart - clip.start };
      }),
    marks: structuredClone({
      lyricLines: clip.isRange ? document.lyricLines.filter((line) => has(line.eventId)) : [],
      glissandos: document.glissandos.filter((line) => has(line.startEventId) && has(line.stopEventId)),
      tremolos: document.tremolos.filter((tremolo) => has(tremolo.eventId)),
      arpeggios: document.arpeggios.filter((arpeggio) => has(arpeggio.eventId)),
      fermataEventIds: [...document.fermataEventIds].filter(has),
    }),
    ...(fingerings ? { fingerings: structuredClone(fingerings) } : {}),
  };
}

/** Where the music right after a selection begins, on its first staff. Null at the end of the score. */
export function placeAfterSelection(document: ScoreDocumentModel, selection: ScoreEventLocator[]) {
  const refs = selection.flatMap((locator) => findEventReference(document, locator) ?? []);
  const part = document.score.parts.find((candidate) => refs.some((ref) => ref.part === candidate));
  const staffIndex = Math.min(...refs.filter((ref) => ref.part === part).map((ref) => ref.staff.staffIndex));
  const staff = part?.staves.find((candidate) => candidate.staffIndex === staffIndex);
  if (!part || !staff) return null;
  let last = { bar: -1, end: 0, grid: 4 };
  for (const ref of refs) {
    const bar = ref.staff.measures.indexOf(ref.measure);
    const { event } = ref;
    const grid = 4 * measureTiming(ref.staff, ref.measure).divisions;
    const end = event.timestampNum / event.timestampDen + event.durationDivisions / grid;
    if (bar > last.bar || (bar === last.bar && end > last.end)) last = { bar, end, grid };
  }
  const measure = staff.measures[last.bar];
  if (!measure) return null;
  const { durationDivisions, divisions } = measureTiming(staff, measure);
  const place = { corePartId: part.id, staffIndex };
  if (last.end * divisions * 4 < durationDivisions - 1e-6) {
    return { ...place, measureNumber: measure.measureNumber, timestampNum: Math.round(last.end * last.grid), timestampDen: last.grid };
  }
  const next = staff.measures[last.bar + 1];
  return next ? { ...place, measureNumber: next.measureNumber, timestampNum: 0, timestampDen: last.grid } : null;
}
