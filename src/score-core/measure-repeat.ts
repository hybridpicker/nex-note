import { getEffectiveMeasureTimingFromStaff } from './measure-timing';
import type { MeasureNode, ScoreDocumentModel, StaffNode } from './model/types';

/*
 * The sign for "play the last bar again" (%), and its forms for two and four bars. Every bar under
 * such a sign has `measureRepeat`, the number of bars the sign repeats; bars that follow each other
 * with the same number are a run, cut into groups of that size from its start. A bar under a sign is
 * empty and sounds like the bar it repeats. Files of other programs can hold its notes as well: then
 * those sound.
 */

export const MEASURE_REPEATS = [1, 2, 4];

const hasNotes = (measure: MeasureNode | undefined) => Boolean(measure?.voices.some((voice) => voice.events.some((event) => event.kind === 'note')));

function runsOf(staff: StaffNode) {
  const runs: Array<{ start: number; bars: number; count: number }> = [];
  staff.measures.forEach((measure, index) => {
    const count = measure.measureRepeat ?? 0;
    if (count < 1) return;
    const last = runs.at(-1);
    if (last && last.count === count && last.start + last.bars === index) last.bars += 1;
    else runs.push({ start: index, bars: 1, count });
  });
  return runs;
}

/** The signs a file declares, bar by bar: a sign goes on until its stop, or to the end. */
export function spreadMeasureRepeats(declared: Array<{ type: string; count: number } | undefined>) {
  let count = 0;
  return declared.map((sign) => {
    if (sign) count = sign.type === 'stop' ? 0 : sign.count;
    return count > 0 ? count : undefined;
  });
}

/** Where a staff writes the beginning and the end of its signs. */
export function measureRepeatMarks(staff: StaffNode) {
  const marks = new Map<MeasureNode, { type: 'start' | 'stop'; count: number }>();
  for (const { start, bars, count } of runsOf(staff)) {
    marks.set(staff.measures[start]!, { type: 'start', count });
    const after = staff.measures[start + bars];
    if (after && !after.measureRepeat) marks.set(after, { type: 'stop', count });
  }
  return marks;
}

/**
 * After an edit: a sign goes when a note is written under it, when bars of its group are missing, or
 * when too few bars stand before it.
 */
export function settleMeasureRepeats(document: ScoreDocumentModel, before: ScoreDocumentModel) {
  const filled = new Set<string>();
  for (const part of before.score.parts) for (const staff of part.staves) for (const measure of staff.measures) {
    if (measure.measureRepeat && hasNotes(measure)) filled.add(measure.id);
  }
  for (const part of document.score.parts) for (const staff of part.staves) {
    for (const { start, bars, count } of runsOf(staff)) {
      for (let first = start; first < start + bars; first += count) {
        const group = staff.measures.slice(first, first + count);
        const whole = first + count <= start + bars && start >= count;
        if (whole && !group.some((measure) => hasNotes(measure) && !filled.has(measure.id))) continue;
        for (const measure of group) measure.measureRepeat = undefined;
      }
    }
  }
}

/** The score as it is played: under a sign stands the music it repeats. For playback only, since the copies keep the ids of their notes. */
export function withRepeatedBars(document: ScoreDocumentModel): ScoreDocumentModel {
  if (!document.score.parts.some((part) => part.staves.some((staff) => staff.measures.some((measure) => measure.measureRepeat)))) return document;
  return {
    ...document,
    score: {
      ...document.score,
      parts: document.score.parts.map((part) => ({
        ...part,
        staves: part.staves.map((staff) => {
          const measures = [...staff.measures];
          const divisions = (index: number) => getEffectiveMeasureTimingFromStaff(staff, { measureId: staff.measures[index]!.id, measureNumber: staff.measures[index]!.measureNumber })?.divisions ?? 1;
          for (const { start, bars, count } of runsOf(staff)) {
            for (let index = start; index < start + bars; index += 1) {
              const source = measures[index - count];
              if (!source || hasNotes(measures[index])) continue;
              const scale = divisions(index) / divisions(index - count);
              const { measureNumber } = measures[index]!;
              measures[index] = { ...measures[index]!, voices: source.voices.map((voice) => ({
                ...voice,
                events: voice.events.map((event) => ({ ...event, measureNumber, durationDivisions: event.durationDivisions * scale, timestampNum: event.timestampNum * scale, timestampDen: event.timestampDen * scale })),
              })) };
            }
          }
          return { ...staff, measures };
        }),
      })),
    },
  };
}
