import type { ScoreCommand } from '@/lib/score-commands';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

import { planHandwriting, type HandwritingBar, type HandwritingProblem, type HandwritingRecognizer, type InkStroke } from './read-handwriting';

/** A bar of one staff as it is drawn, in the pixels of the sheet. */
export interface InkPlace {
  bar: HandwritingBar;
  left: number;
  top: number;
  /** Distance of two staff lines. */
  space: number;
}

export interface DrawnRect { x: number; y: number; right: number; bottom: number }

/** A stroke in the pixels of the sheet. */
export type DrawnStroke = Array<[x: number, y: number]>;

export const boundsOf = (strokes: DrawnStroke[]): DrawnRect => strokes.flat().reduce<DrawnRect>((box, [x, y]) => ({
  x: Math.min(box.x, x), y: Math.min(box.y, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y),
}), { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity });

/** Strokes that touch or nearly touch are parts of one sign and belong to one bar. */
export function groupTouchingStrokes(strokes: DrawnStroke[], gap: number): DrawnStroke[][] {
  let groups: DrawnStroke[][] = [];
  for (const stroke of strokes) {
    const box = boundsOf([stroke]);
    const near = groups.filter((group) => {
      const other = boundsOf(group);
      return box.x <= other.right + gap && box.right >= other.x - gap && box.y <= other.bottom + gap && box.bottom >= other.y - gap;
    });
    groups = [...groups.filter((group) => !near.includes(group)), [...near.flat(), stroke]];
  }
  return groups;
}

const WAIT_MS = 1300;
const WAIT_FOR_THE_REST_MS = 3000;

/** How long to wait for the next stroke: a stem that stands alone is only the beginning of a note. */
export function waitAfterStrokes(strokes: DrawnStroke[], space: number): number {
  if (strokes.length !== 1) return WAIT_MS;
  const box = boundsOf(strokes);
  return box.bottom - box.y > 2 * space && box.right - box.x < 0.35 * (box.bottom - box.y) ? WAIT_FOR_THE_REST_MS : WAIT_MS;
}

/** Turns all that was written in one go into one edit of the score. */
export function planGesture(
  document: ScoreDocumentModel,
  strokes: DrawnStroke[],
  space: number,
  placeOf: (bounds: DrawnRect) => InkPlace | null,
  recognizer: HandwritingRecognizer,
): { commands: ScoreCommand[]; problem: HandwritingProblem | null } {
  const bars = new Map<string, { place: InkPlace; strokes: InkStroke[] }>();
  let problem: HandwritingProblem | null = null;
  for (const group of groupTouchingStrokes(strokes, 0.6 * space)) {
    const place = placeOf(boundsOf(group));
    if (!place) { problem = 'no-bar'; continue; }
    const key = `${place.bar.corePartId}:${place.bar.staffIndex}:${place.bar.measureId}`;
    const entry = bars.get(key) ?? { place, strokes: [] };
    entry.strokes.push(...group.map((stroke) => stroke.map(([x, y]): [number, number] => [(x - place.left) / place.space, (y - place.top) / place.space])));
    bars.set(key, entry);
  }
  const inOrder = [...bars.values()].sort((left, right) => left.place.bar.measureNumber - right.place.bar.measureNumber);
  const commands: ScoreCommand[] = [];
  const done = new Set<object>();
  for (const entry of inOrder) {
    if (done.has(entry)) continue;
    let plan = planHandwriting(document, entry.place.bar, entry.strokes, recognizer);
    const next = inOrder.find((other) => (
      other.place.bar.corePartId === entry.place.bar.corePartId && other.place.bar.staffIndex === entry.place.bar.staffIndex
      && other.place.bar.measureNumber === entry.place.bar.measureNumber + 1
    ));
    if (plan.runsOver && next) {
      // The value goes on over the bar line, and what stands behind the bar line follows it.
      const joined = planHandwriting(document, entry.place.bar, [
        ...entry.strokes, ...next.strokes.map((stroke) => stroke.map(([x, y]): [number, number] => [x + entry.place.bar.width, y])),
      ], recognizer);
      if (joined.commands.length > 0 && !joined.problem) { plan = joined; done.add(next); }
    }
    commands.push(...plan.commands);
    problem = plan.problem ?? problem;
  }
  return { commands, problem };
}
