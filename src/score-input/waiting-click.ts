/**
 * A click made while the score is drawn again (SP4). It was aimed at the drawing on screen, which is
 * replaced a moment later, so it is kept as a place in the music, not as a point: the nearest beat of
 * its bar and staff, and how far from it the pointer was. When the new drawing is there the place is
 * turned into a point again. A place that no longer exists gives no point, and the click is dropped.
 */

interface BeatPoint { timestampNum: number; timestampDen: number; domX: number }
interface StaffLine { staffIndex: number; topLineDomY: number }

/** What a drawing says about one bar and staff. */
export interface ClickSurroundings { beats: readonly BeatPoint[]; staff: StaffLine | null }

export interface WaitingClick {
  measureId: string;
  measureNumber: number;
  staffIndex: number;
  timestampNum: number;
  timestampDen: number;
  /** From the beat and from the top line of the staff, in pixels of the page. */
  dx: number;
  dy: number;
}

/** More clicks than anybody aims within one drawing. */
export const MAX_WAITING_CLICKS = 8;

export function keepClick(
  point: { x: number; y: number },
  bar: { measureId: string; measureNumber: number },
  { beats, staff }: ClickSurroundings,
): WaitingClick | null {
  if (!staff) return null;
  let nearest: BeatPoint | null = null;
  for (const beat of beats) {
    if (!nearest || Math.abs(beat.domX - point.x) < Math.abs(nearest.domX - point.x)) nearest = beat;
  }
  if (!nearest) return null;
  return {
    measureId: bar.measureId,
    measureNumber: bar.measureNumber,
    staffIndex: staff.staffIndex,
    timestampNum: nearest.timestampNum,
    timestampDen: nearest.timestampDen,
    dx: point.x - nearest.domX,
    dy: point.y - staff.topLineDomY,
  };
}

export function pointOfWaitingClick(click: WaitingClick, { beats, staff }: ClickSurroundings): { x: number; y: number } | null {
  const beat = beats.find((entry) => entry.timestampNum * click.timestampDen === click.timestampNum * entry.timestampDen);
  return beat && staff ? { x: beat.domX + click.dx, y: staff.topLineDomY + click.dy } : null;
}
