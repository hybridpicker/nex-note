import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalContinuousDynamicExpression, GraphicalInstantaneousDynamicExpression, BoundingBox, GraphicalMeasure, MusicSystem, PointF2D, StaffLine } from 'opensheetmusicdisplay';

/** From the middle of a head to its left edge, in staff spaces. */
const HALF_HEAD = 0.6;
/** Between a barline and a dynamic behind it, in staff spaces. */
const BEHIND_BARLINE = 0.6;
/** Between the words of a staff and the notes under or over them, in staff spaces. */
const OFF_NOTES = 0.4;

interface Calculator {
  dynamicExpressionMap: Map<number, unknown>;
  calculateGraphicalContinuousDynamic(hairpin: GraphicalContinuousDynamicExpression, start: PointF2D): void;
  calculateGraphicalInstantaneousDynamicExpression(dynamic: GraphicalInstantaneousDynamicExpression, start: PointF2D, ...rest: unknown[]): void;
  calculateLabel(line: StaffLine, place: PointF2D, text: string, style: unknown, side: unknown, height: number, alignment?: number, away?: number, ...rest: unknown[]): unknown;
}

interface DrawnVoice {
  parentVoiceEntry?: { IsGrace: boolean };
  vfStaveNote?: { preFormatted: boolean; getNoteHeadBeginX(): number };
}

/** The left edge of the first head at `time`, along the staff. The place of the entry itself depends on its stems. */
function headAt(measure: GraphicalMeasure, time: number) {
  const entry = measure.staffEntries.find((candidate) => Math.abs(candidate.getAbsoluteTimestamp().RealValue - time) < 1e-6);
  const heads = (entry?.graphicalVoiceEntries as unknown as DrawnVoice[] | undefined ?? [])
    .flatMap(({ parentVoiceEntry, vfStaveNote }) => (vfStaveNote?.preFormatted && !parentVoiceEntry?.IsGrace ? [vfStaveNote.getNoteHeadBeginX()] : []));
  if (!heads.length) return null;
  const { stave } = measure as unknown as { stave: { getX(): number } };
  return measure.PositionAndShape.RelativePosition.x + (Math.min(...heads) - stave.getX()) / 10;
}

/**
 * The engraver puts a hairpin half way to the next staff of the system, also where that staff belongs to
 * another player, who would read it. Only the staves of one instrument share their dynamics. It also began
 * behind the first note; it begins with it, as in MuseScore, unless a dynamic stands there. A dynamic wider
 * than the first note of a bar keeps clear of the barline. Words stood centered over their note, often over the barline;
 * they begin with it.
 */
export function patchExpressions({ AlignmentManager, VexFlowMusicSheetCalculator, TextAlignmentEnum }: Pick<typeof Engraver, 'AlignmentManager' | 'VexFlowMusicSheetCalculator' | 'TextAlignmentEnum'>) {
  // A hairpin gives way to the dynamic beside it. The engraver took the free room between them for a negative
  // overlap and moved the other end of the hairpin by it; now what is far enough away moves nothing.
  const manager = AlignmentManager.prototype as unknown as { rules: { DynamicExpressionSpacer: number }; getOverlap(left: BoundingBox, right: BoundingBox): PointF2D };
  const overlap = manager.getOverlap;
  manager.getOverlap = function overlapOrNothing(left, right) {
    const both = overlap.call(this, left, right);
    both.x = Math.max(both.x, -this.rules.DynamicExpressionSpacer);
    return both;
  };

  const calculator = VexFlowMusicSheetCalculator.prototype as unknown as Calculator;
  const calculate = calculator.calculateGraphicalContinuousDynamic;
  calculator.calculateGraphicalContinuousDynamic = function calculateAtItsStaff(hairpin, start) {
    const line = hairpin.ParentStaffLine as StaffLine & { parentMusicSystem: MusicSystem };
    const from = hairpin.ContinuousDynamic.StartMultiExpression;
    if (!hairpin.IsSoftAccent && !this.dynamicExpressionMap.get(from.AbsoluteTimestamp.RealValue)) start.x = headAt(hairpin.StartMeasure, from.AbsoluteTimestamp.RealValue) ?? start.x;
    if (line.ParentStaff.ParentInstrument.Staves.length > 1) {
      calculate.call(this, hairpin, start);
      return;
    }
    const system = line.parentMusicSystem;
    line.parentMusicSystem = Object.create(system, { staffLines: { value: [line] } }) as MusicSystem;
    try {
      calculate.call(this, hairpin, start);
    } finally {
      line.parentMusicSystem = system;
    }
  };

  const place = calculator.calculateGraphicalInstantaneousDynamicExpression;
  calculator.calculateGraphicalInstantaneousDynamicExpression = function placeBehindBarline(dynamic, start, ...rest) {
    const bar = dynamic.ParentStaffLine?.Measures.findLast((measure) => measure.PositionAndShape.RelativePosition.x <= start.x);
    if (bar) start.x = Math.max(start.x, bar.PositionAndShape.RelativePosition.x + BEHIND_BARLINE - dynamic.PositionAndShape.BorderLeft);
    place.call(this, dynamic, start, ...rest);
  };

  const label = calculator.calculateLabel;
  calculator.calculateLabel = function beginWithNote(line, place, text, style, side, height, alignment, away, ...rest) {
    // Only words of the staff come without an alignment; a tempo brings its own.
    if (alignment !== undefined) return label.call(this, line, place, text, style, side, height, alignment, away, ...rest);
    place.x -= HALF_HEAD;
    return label.call(this, line, place, text, style, side, height, TextAlignmentEnum.LeftBottom, Math.max(away ?? 0, OFF_NOTES), ...rest);
  };
}
