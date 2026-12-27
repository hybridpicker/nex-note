import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalContinuousDynamicExpression, GraphicalInstantaneousDynamicExpression, BoundingBox, GraphicalMeasure, MusicSystem, PointF2D, StaffLine } from 'opensheetmusicdisplay';

/** From the middle of a head to its left edge, in staff spaces. */
const HALF_HEAD = 0.6;
/** Between a barline and a dynamic behind it, in staff spaces. */
const BEHIND_BARLINE = 0.6;
/** Between the words of a staff and the notes under or over them, in staff spaces. */
const OFF_NOTES = 0.4;

/** From the line of a melisma to the next syllable, and the shortest such line, in staff spaces. */
const BEFORE_SYLLABLE = 0.5;
const SHORTEST_MELISMA = 1;

interface TimedWords { expression: { Placement: number } }
interface Moment { EntriesList: TimedWords[]; UnknownList: unknown[] }

interface Calculator {
  calculateMoodAndUnknownExpression(moment: Moment, measure: number, staff: number): void;
  calculateSingleLyricWordWithUnderscore(line: StaffLine, from: number, to: number, y: number): void;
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
export function patchExpressions({ AlignmentManager, VexFlowMusicSheetCalculator, TextAlignmentEnum, PlacementEnum, GraphicalContinuousDynamicExpression }: Pick<typeof Engraver, 'AlignmentManager' | 'VexFlowMusicSheetCalculator' | 'TextAlignmentEnum' | 'PlacementEnum' | 'GraphicalContinuousDynamicExpression'>) {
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

  // Of a hairpin in pieces the engraver enters some into the outline of the staff from right to left, which enters
  // nothing: the next staff then stood in it.
  const hairpins = GraphicalContinuousDynamicExpression.prototype;
  const enter = hairpins.updateSkyBottomLine;
  hairpins.updateSkyBottomLine = function enterWholeWidth() {
    if (!this.IsSplittedPart || this.IsVerbal || this.IsSoftAccent || !this.Lines.length) { enter.call(this); return; }
    const points = this.Lines.flatMap((line) => [line.Start, line.End]);
    const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
    const outline = this.ParentStaffLine.SkyBottomLineCalculator;
    if (this.Placement === PlacementEnum.Above) outline.updateSkyLineInRange(Math.min(...xs), Math.max(...xs), Math.min(...ys));
    else outline.updateBottomLineInRange(Math.min(...xs), Math.max(...xs), Math.max(...ys));
  };

  // The line of a melisma ended with everything that stands at its last note: a chord symbol, or the syllable of another
  // verse. It ends with the head, before the next syllable, and is left out where it would be a dot, as in MuseScore.
  const underline = calculator.calculateSingleLyricWordWithUnderscore;
  calculator.calculateSingleLyricWordWithUnderscore = function underlineToTheHead(line, from, to, y) {
    let end = to;
    for (const measure of line.Measures) for (const entry of measure.staffEntries) {
      const at = measure.PositionAndShape.RelativePosition.x + entry.PositionAndShape.RelativePosition.x;
      if (Math.abs(at + entry.PositionAndShape.BorderMarginRight - to) < 1e-6) {
        const head = headAt(measure, entry.getAbsoluteTimestamp().RealValue);
        if (head !== null) end = Math.min(end, head + 2 * HALF_HEAD);
      }
      for (const { GraphicalLabel: label } of entry.LyricsEntries ?? []) {
        const left = at + label.PositionAndShape.RelativePosition.x + label.PositionAndShape.BorderLeft;
        if (left > from && Math.abs(label.PositionAndShape.RelativePosition.y - y) < 1.5) end = Math.min(end, left - BEFORE_SYLLABLE);
      }
    }
    if (end - from >= SHORTEST_MELISMA) underline.call(this, line, from, end, y);
  };

  // Words of one moment were joined to one text, also where one stands over the staff and the other under it.
  const words = calculator.calculateMoodAndUnknownExpression;
  calculator.calculateMoodAndUnknownExpression = function eachOnItsSide(moment, measure, staff) {
    const isBelow = (entry: TimedWords) => entry.expression.Placement === PlacementEnum.Below;
    const below = moment.EntriesList.filter(isBelow);
    if (!below.length || below.length === moment.EntriesList.length) { words.call(this, moment, measure, staff); return; }
    for (const side of [moment.EntriesList.filter((entry) => !isBelow(entry)), below]) {
      const texts = moment.UnknownList.filter((text) => side.some((entry) => entry.expression === text));
      words.call(this, Object.create(moment, { EntriesList: { value: side }, UnknownList: { value: texts } }) as Moment, measure, staff);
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
