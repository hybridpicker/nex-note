import type { InkPoint, InkStroke } from './read-handwriting';

/** The long axis of some ink: its ends, its length and how far the ink spreads beside it. */
function axisOf(points: InkPoint[]) {
  const mx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const my = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  let xx = 0; let xy = 0; let yy = 0;
  for (const [x, y] of points) { xx += (x - mx) ** 2; xy += (x - mx) * (y - my); yy += (y - my) ** 2; }
  const angle = Math.atan2(2 * xy, xx - yy) / 2;
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const along = points.map(([x, y]) => (x - mx) * ux + (y - my) * uy);
  const beside = points.map(([x, y]) => (y - my) * ux - (x - mx) * uy);
  const [from, to] = [Math.min(...along), Math.max(...along)];
  return {
    from: [mx + from * ux, my + from * uy] as InkPoint, to: [mx + to * ux, my + to * uy] as InkPoint,
    length: to - from, width: Math.max(...beside) - Math.min(...beside),
  };
}

const pathLength = (stroke: InkStroke) => stroke.reduce((sum, [x, y], index) => sum + (index ? Math.hypot(x - stroke[index - 1]![0], y - stroke[index - 1]![1]) : 0), 0);

/** Ink that as a whole is a fat line rising to the right, in the staff: longer than any filled head. */
function slashAxis(strokes: InkStroke[]) {
  const axis = axisOf(strokes.flat());
  const [width, height] = [Math.abs(axis.to[0] - axis.from[0]), Math.abs(axis.to[1] - axis.from[1])];
  const rises = (axis.to[0] - axis.from[0]) * (axis.to[1] - axis.from[1]) < 0;
  const middle = (axis.from[1] + axis.to[1]) / 2;
  return rises && axis.length > 1.7 && axis.length < 5.5 && height > 1.25 && height > 0.45 * width && width > 0.25 * height
    && axis.width < Math.min(0.9, 0.36 * axis.length) && middle > 0 && middle < 4 ? axis : null;
}

const lineBetween = (from: InkPoint, to: InkPoint): InkStroke => {
  const steps = Math.max(2, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.15));
  return Array.from({ length: steps + 1 }, (_, index): InkPoint => [from[0] + ((to[0] - from[0]) * index) / steps, from[1] + ((to[1] - from[1]) * index) / steps]);
};

/** An upright line, as its two ends from top to bottom. */
function uprightOf(stroke: InkStroke): [InkPoint, InkPoint] | null {
  const top = stroke.reduce((best, point) => (point[1] < best[1] ? point : best));
  const bottom = stroke.reduce((best, point) => (point[1] > best[1] ? point : best));
  const height = bottom[1] - top[1];
  return height > 1.3 && Math.abs(bottom[0] - top[0]) < 0.35 * height && pathLength(stroke) < 1.3 * height ? [top, bottom] : null;
}

/** A slash with a stem is read by its slant, and hands differ much in it: both get the usual shape, joined at the end of the slash. */
function straightenStems(strokes: Array<{ stroke: InkStroke; source: InkStroke[] }>) {
  const stems = new Map(strokes.flatMap((entry) => { const ends = uprightOf(entry.stroke); return ends ? [[entry, ends] as const] : []; }));
  for (const entry of strokes) {
    if (stems.has(entry) || entry.stroke.length < 2) continue;
    const axis = slashAxis([entry.stroke]);
    if (!axis || axis.width > 0.2 * axis.length) continue;
    const [low, high] = axis.from[1] > axis.to[1] ? [axis.from, axis.to] : [axis.to, axis.from];
    const near = (a: InkPoint, b: InkPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let best: { stem: { stroke: InkStroke }; up: boolean; far: InkPoint; away: number } | null = null;
    for (const [stem, [top, bottom]] of stems) {
      // Up from the right end of the slash, or down from the left one.
      for (const found of [{ stem, up: true, far: top, away: near(bottom, high) }, { stem, up: false, far: bottom, away: near(top, low) }]) {
        if (found.away < 0.9 && (!best || found.away < best.away)) best = found;
      }
    }
    if (!best) continue;
    const [x, y] = [(low[0] + high[0]) / 2, Math.min(2.5, Math.max(1.5, (low[1] + high[1]) / 2))];
    const [left, right]: [InkPoint, InkPoint] = [[x - 0.95, y + 0.85], [x + 0.95, y - 0.85]];
    const joint = best.up ? right : left;
    entry.stroke = lineBetween(left, right);
    best.stem.stroke = lineBetween(joint, [joint[0], best.up ? Math.min(best.far[1], joint[1] - 1.6) : Math.max(best.far[1], joint[1] + 1.6)]);
    stems.delete(best.stem as typeof entry);
  }
}

/**
 * Many people draw a rhythm slash fat: to and fro in one go, or as two lines side by side. The reader knows
 * it as one line, so such ink becomes its middle line. `source` holds the strokes that each stroke came from.
 */
export function thinSlashes(strokes: InkStroke[]): { strokes: InkStroke[]; source: InkStroke[][] } {
  const used = new Set<InkStroke>();
  const out: Array<{ stroke: InkStroke; source: InkStroke[] }> = [];
  for (const stroke of strokes) {
    if (used.has(stroke)) continue;
    used.add(stroke);
    const own = stroke.length > 1 ? slashAxis([stroke]) : null;
    let source = [stroke];
    let axis = own && pathLength(stroke) > 1.25 * own.length ? own : null;
    if (own) {
      for (const other of strokes) {
        if (used.has(other) || other.length < 2) continue;
        const line = axisOf(other);
        // The second line runs beside the first one over most of its length.
        if (line.length < 0.55 * own.length || line.length > 1.8 * own.length) continue;
        const both = slashAxis([...source, other]);
        if (!both || both.length > 1.35 * Math.max(own.length, line.length)) continue;
        source = [...source, other];
        used.add(other);
        axis = both;
      }
    }
    if (!axis) { out.push({ stroke, source }); continue; }
    out.push({ stroke: lineBetween(axis.from, axis.to), source });
  }
  straightenStems(out);
  return { strokes: out.map((entry) => entry.stroke), source: out.map((entry) => entry.source) };
}
