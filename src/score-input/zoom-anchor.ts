export interface AnchorMeasure {
  measureId: string;
  /** Relative to the canvas the score is drawn on, in CSS px at the zoom of that drawing. */
  domRect: { x: number; y: number; width: number; height: number };
}

export interface ZoomAnchor {
  /** The bar under the pointer, or nearest to it; null when nothing is drawn yet. */
  measureId: string | null;
  /** Where in the bar: a share of its width, and px at 100 % below its top. */
  alongBar: number;
  belowTop: number;
  /** The point on the canvas in px at 100 %, for a drawing without the bar. */
  contentX: number;
  contentY: number;
  /** Pointer, in client px. */
  clientX: number;
  clientY: number;
}

interface Drawing {
  /** Top left of the canvas, in client px. */
  canvas: { left: number; top: number };
  measures: readonly AnchorMeasure[];
  zoom: number;
}

const beside = (value: number, from: number, size: number) => Math.max(from - value, 0, value - from - size);

/** What lies under the pointer, so that it can be put there again after another zoom. */
export function captureZoomAnchor(pointer: { clientX: number; clientY: number }, drawing: Drawing): ZoomAnchor | null {
  if (!(drawing.zoom > 0)) return null;
  const x = pointer.clientX - drawing.canvas.left;
  const y = pointer.clientY - drawing.canvas.top;
  let nearest: AnchorMeasure | null = null;
  let distance = Infinity;
  for (const measure of drawing.measures) {
    const rect = measure.domRect;
    const away = beside(x, rect.x, rect.width) + beside(y, rect.y, rect.height);
    if (rect.width > 0 && away < distance) [nearest, distance] = [measure, away];
  }
  const scale = 100 / drawing.zoom;
  return {
    measureId: nearest?.measureId ?? null,
    alongBar: nearest ? (x - nearest.domRect.x) / nearest.domRect.width : 0,
    belowTop: nearest ? (y - nearest.domRect.y) * scale : 0,
    contentX: x * scale,
    contentY: y * scale,
    clientX: pointer.clientX,
    clientY: pointer.clientY,
  };
}

/** How far to scroll the new drawing. Another zoom can break the lines elsewhere: the bar counts, not the place. */
export function resolveZoomScroll(anchor: ZoomAnchor, drawing: Drawing) {
  const scale = drawing.zoom / 100;
  const bar = drawing.measures.find((measure) => measure.measureId === anchor.measureId)?.domRect;
  const x = bar ? bar.x + anchor.alongBar * bar.width : anchor.contentX * scale;
  const y = bar ? bar.y + anchor.belowTop * scale : anchor.contentY * scale;
  return {
    left: Math.round(drawing.canvas.left + x - anchor.clientX),
    top: Math.round(drawing.canvas.top + y - anchor.clientY),
  };
}

/** One slow notch of a mouse wheel in Chromium on macOS, in px. */
const MAC_NOTCH = 4.000244140625;

/**
 * What a wheel event with Cmd/Ctrl asks for. A notch of a mouse wheel is one step. Two fingers on a
 * touchpad arrive as many small Ctrl+wheel events, whose deltas are 100 times the logarithm of the
 * scale: a step for each of them would run to the end of the range at once (FB5).
 */
export function readZoomWheel(event: { deltaY: number; deltaMode: number; ctrlKey: boolean }) {
  const size = Math.abs(event.deltaY);
  const notch = event.deltaMode !== 0 || size >= 50 || (size > 0 && size % MAC_NOTCH === 0);
  if (notch) return { step: event.deltaY < 0 ? 1 : event.deltaY > 0 ? -1 : 0 };
  // Cmd and a scroll of two fingers travels much further than a pinch.
  return { factor: Math.exp(-event.deltaY / (event.ctrlKey ? 100 : 300)) };
}

/** Sheets of the endless view are as wide as the window, but never so narrow that music is crushed; in units. */
const NARROWEST_SHEET = 640;

/** The width of the sheet when it has to be wider than the window, else null (FB7). */
export function widerSheet(windowWidth: number, zoom: number, unitPx: number) {
  const needed = Math.ceil(Math.min(windowWidth * zoom / 100, NARROWEST_SHEET * unitPx));
  return needed > windowWidth ? needed : null;
}
