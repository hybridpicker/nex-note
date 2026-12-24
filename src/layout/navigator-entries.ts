/*
 * The stretches of the score the navigator offers, from what is really drawn. The layout plan has
 * page numbers of its own that differ from the pages on screen, so nothing here reads them.
 */

export interface Box { x: number; y: number; width: number; height: number }
export interface DrawnBar { measureNumber: number; box: Box }
export interface Stretch { fromBar: number; toBar: number; box: Box }

const SYSTEMS_PER_ENTRY = 3;
const BARS_PER_ENTRY = 8;

function union(left: Box, right: Box): Box {
  const x = Math.min(left.x, right.x);
  const y = Math.min(left.y, right.y);
  return { x, y, width: Math.max(left.x + left.width, right.x + right.width) - x, height: Math.max(left.y + left.height, right.y + right.height) - y };
}

/** One box per bar over all its staves, in the order of the score. */
export function barsOf(drawn: readonly DrawnBar[]): DrawnBar[] {
  const bars = new Map<number, Box>();
  drawn.forEach(({ measureNumber, box }) => bars.set(measureNumber, bars.has(measureNumber) ? union(bars.get(measureNumber)!, box) : box));
  return [...bars].map(([measureNumber, box]) => ({ measureNumber, box })).sort((left, right) => left.measureNumber - right.measureNumber);
}

/** A bar that starts left of the one before it opens a new system. */
export function systemsOf(bars: readonly DrawnBar[]): DrawnBar[][] {
  const systems: DrawnBar[][] = [];
  bars.forEach((bar, index) => {
    if (index === 0 || bar.box.x < bars[index - 1]!.box.x) systems.push([bar]);
    else systems[systems.length - 1]!.push(bar);
  });
  return systems;
}

function stretch(bars: readonly DrawnBar[]): Stretch {
  return { fromBar: bars[0]!.measureNumber, toBar: bars[bars.length - 1]!.measureNumber, box: bars.map((bar) => bar.box).reduce(union) };
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

/** The stretches of a continuous view: a few systems each, or a few bars where there is one long system. */
export function continuousStretches(drawn: readonly DrawnBar[]): Stretch[] {
  const bars = barsOf(drawn);
  const systems = systemsOf(bars);
  return systems.length === 1
    ? chunks(bars, BARS_PER_ENTRY).map(stretch)
    : chunks(systems, SYSTEMS_PER_ENTRY).map((group) => stretch(group.flat()));
}

/** First and last bar on a drawn page, or null for a page without music. */
export function barsOnPage(drawn: readonly DrawnBar[], page: Box): { fromBar: number; toBar: number } | null {
  const numbers = barsOf(drawn).filter(({ box }) => { const middle = box.y + box.height / 2; return middle >= page.y && middle < page.y + page.height; }).map((bar) => bar.measureNumber);
  return numbers.length ? { fromBar: numbers[0]!, toBar: numbers[numbers.length - 1]! } : null;
}

/** The page (or stretch) in the middle of the window; past the last one it is the last one. */
export function indexAt(boxes: readonly Box[], point: { x: number; y: number }, along: 'x' | 'y'): number {
  const size = along === 'x' ? 'width' : 'height';
  let index = 0;
  boxes.forEach((box, at) => { if (box[along] <= point[along] && box[size] > 0) index = at; });
  return index;
}
