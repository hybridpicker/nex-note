/*
 * The pointer maps of a drawing turn thousands of points of the engraver into points of the page, and
 * nothing moves while they are built. Asking the browser each time for the same matrix and the same box
 * took longer than the maps themselves.
 */

interface Frame { matrices: Map<object, unknown>; boxes: Map<Element, DOMRect> }
let frame: Frame | null = null;

/** Runs `work`, which must not change the page: matrix and box of an element are read once. */
export function inStillFrame<T>(work: () => T): T {
  if (frame) return work();
  frame = { matrices: new Map(), boxes: new Map() };
  try {
    return work();
  } finally {
    frame = null;
  }
}

export function screenMatrixOf<M>(svg: { getScreenCTM(): M }): M {
  if (!frame) return svg.getScreenCTM();
  if (!frame.matrices.has(svg)) frame.matrices.set(svg, svg.getScreenCTM());
  return frame.matrices.get(svg) as M;
}

/** The box of a container that many others are measured against. */
export function boxOf(container: Element): DOMRect {
  if (!frame) return container.getBoundingClientRect();
  let box = frame.boxes.get(container);
  if (!box) frame.boxes.set(container, box = container.getBoundingClientRect());
  return box;
}
