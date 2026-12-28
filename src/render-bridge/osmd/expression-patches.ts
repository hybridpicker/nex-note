import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalContinuousDynamicExpression, GraphicalInstantaneousDynamicExpression, BoundingBox, GraphicalLyricEntry, GraphicalMeasure, GraphicalStaffEntry, MusicSystem, PointF2D, StaffLine } from 'opensheetmusicdisplay';

import { MELISMA_LENGTH } from './engraved-xml';
import { WITHOUT_NUMBER } from './engraved-xml';

/** From the middle of a head to its left edge, in staff spaces. */
const HALF_HEAD = 0.6;
/** Between a barline and a dynamic behind it, in staff spaces. */
const BEHIND_BARLINE = 0.6;
/** Between the words of a staff and the notes under or over them, in staff spaces. */
const OFF_NOTES = 0.4;

/** From the line of a melisma to the next syllable, and the shortest such line, in staff spaces. */
const BEFORE_SYLLABLE = 0.5;
const SHORTEST_MELISMA = 1;
/** From the end of a syllable to its line. The engraver kept a margin there that left no room for a short line. */
const AFTER_SYLLABLE = 0.2;
/** The dashes behind words such as "rit." in the next system: the least room over the staff or its notes, in staff spaces. */
const OVER_STAFF = 0.6;
/** The line of a melisma goes on in a new system before the first note, in staff spaces. */
const BEFORE_LINE = 1;

interface TimedWords { expression: { Placement: number } }
interface Moment { EntriesList: TimedWords[]; UnknownList: unknown[] }

type Melisma = GraphicalLyricEntry['LyricsEntry'] & { melismaLength?: number };
interface Calculator {
  rules: { TempoExpressionTextAlignment: number };
  graphicalMusicSheet: { VerticalGraphicalStaffEntryContainers: Array<{ StaffEntries: Array<GraphicalStaffEntry | null> }> };
  calculateLyricExtend(lyric: GraphicalLyricEntry): void;
  calculateDashesOfLabel(expression: unknown, label: unknown, line: StaffLine): void;
  calculateMoodAndUnknownExpression(moment: Moment, measure: number, staff: number): void;
  calculateSingleLyricWordWithUnderscore(line: StaffLine, from: number, to: number, y: number): void;
  wordsBeforeDynamicInFile(moment: Moment, dynamic: unknown): boolean | undefined;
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
export function patchExpressions({ AlignmentManager, VexFlowMusicSheetCalculator, TextAlignmentEnum, PlacementEnum, GraphicalContinuousDynamicExpression, LyricsReader, SkyBottomLineCalculator, SourceStaffEntry, FontStyles, MoodExpression, UnknownExpression }: Pick<typeof Engraver, 'SourceStaffEntry' | 'FontStyles' | 'MoodExpression' | 'UnknownExpression' | 'SkyBottomLineCalculator' | 'AlignmentManager' | 'VexFlowMusicSheetCalculator' | 'TextAlignmentEnum' | 'PlacementEnum' | 'GraphicalContinuousDynamicExpression' | 'LyricsReader'>) {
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
  const calculateOnPage = calculator.calculateGraphicalContinuousDynamic;
  // It ends with the shortest note of its last moment: the end stands behind the last note that ends there. The engraver
  // took the longest, so beside a whole note of another voice a hairpin over a quarter ran on to the barline.
  const longest = SourceStaffEntry.prototype.calculateMaxNoteLength;
  const calculate = function calculateToItsNote(this: Calculator, hairpin: GraphicalContinuousDynamicExpression, start: PointF2D) {
    SourceStaffEntry.prototype.calculateMaxNoteLength = function shortest(...args) {
      const lengths = this.VoiceEntries.filter((entry) => !entry.IsGrace).flatMap((entry) => entry.Notes.map((note) => note.Length));
      return lengths.length ? lengths.reduce((least, length) => (length.lt(least) ? length : least)) : longest.apply(this, args);
    };
    try {
      calculateOnPage.call(this, hairpin, start);
    } finally {
      SourceStaffEntry.prototype.calculateMaxNoteLength = longest;
    }
  };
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
    let [start, end] = [from, to];
    for (const measure of line.Measures) for (const entry of measure.staffEntries) {
      const at = measure.PositionAndShape.RelativePosition.x + entry.PositionAndShape.RelativePosition.x;
      if (Math.abs(at + entry.PositionAndShape.BorderMarginRight - to) < 1e-6) {
        const head = headAt(measure, entry.getAbsoluteTimestamp().RealValue);
        if (head !== null) end = Math.min(end, head + 2 * HALF_HEAD);
      }
      for (const { GraphicalLabel: label } of entry.LyricsEntries ?? []) {
        const box = label.PositionAndShape;
        if (Math.abs(at + box.BorderMarginRight - from) < 1e-6 && Math.abs(box.RelativePosition.y - y) < 1.5) start = Math.min(from, at + box.RelativePosition.x + box.BorderRight + AFTER_SYLLABLE);
        const left = at + box.RelativePosition.x + box.BorderLeft;
        if (left > from && Math.abs(box.RelativePosition.y - y) < 1.5) end = Math.min(end, left - BEFORE_SYLLABLE);
      }
    }
    if (end - start >= SHORTEST_MELISMA) underline.call(this, line, start, end, y);
  };

  // The engraver knows no end of a melisma but the next syllable, a rest or the end of the piece. The file tells it.
  const read = LyricsReader.prototype.addLyricEntry;
  LyricsReader.prototype.addLyricEntry = function readMelismas(nodes, entry) {
    read.call(this, nodes, entry);
    for (const node of nodes ?? []) {
      const length = node.element('extend')?.attribute(MELISMA_LENGTH)?.value;
      const lyric = length ? entry.LyricsEntries.getValue(node.attribute('number')?.value ?? '1') as Melisma | undefined : undefined;
      if (lyric) lyric.melismaLength = Number(length);
    }
  };
  const extend = calculator.calculateLyricExtend;
  calculator.calculateLyricExtend = function extendToTheLastNote(lyric) {
    const { melismaLength } = lyric.LyricsEntry as Melisma;
    const first = lyric.StaffEntryParent;
    const time = first.getAbsoluteTimestamp().RealValue + (melismaLength ?? 0);
    const staff = first.parentMeasure.ParentStaff.idInMusicSheet;
    const entries = melismaLength === undefined ? [] : this.graphicalMusicSheet.VerticalGraphicalStaffEntryContainers.flatMap((container) => container.StaffEntries[staff] ?? []);
    const last = entries.find((entry) => Math.abs(entry.getAbsoluteTimestamp().RealValue - time) < 1e-6);
    const [from, to] = [first.parentMeasure.ParentStaffLine, last?.parentMeasure.ParentStaffLine];
    if (!last || !from || !to) { extend.call(this, lyric); return; }
    if (last === first) return;
    const label = lyric.GraphicalLabel;
    const y = lyric.VerseLineY - label.Label.fontHeight / 4;
    const placeOf = (entry: GraphicalStaffEntry) => entry.parentMeasure.PositionAndShape.RelativePosition.x + entry.PositionAndShape.RelativePosition.x;
    // The pages are not made up yet: the staves in between are those of the notes in between.
    const lines = new Set(entries.slice(entries.indexOf(first), entries.indexOf(last) + 1).flatMap((entry) => entry.parentMeasure.ParentStaffLine ?? []));
    // In another system the verse has a height of its own.
    const verseOf = (line: StaffLine) => line.Measures.flatMap((measure) => measure.staffEntries).flatMap((entry) => entry.LyricsEntries ?? [])
      .find(({ LyricsEntry }) => LyricsEntry.VerseNumber === lyric.LyricsEntry.VerseNumber);
    const heightIn = (line: StaffLine) => (verseOf(line)?.VerseLineY ?? lyric.VerseLineY) - label.Label.fontHeight / 4;
    for (const line of lines) {
      const bar = line.Measures.at(-1)!.PositionAndShape;
      const opening = line.Measures[0] as (GraphicalMeasure & { beginInstructionsWidth: number }) | undefined;
      const start = line === from
        ? placeOf(first) + label.PositionAndShape.BorderMarginRight
        : Math.min((opening?.staffEntries[0]?.PositionAndShape.RelativePosition.x ?? 0) - BEFORE_LINE, opening?.beginInstructionsWidth ?? 0);
      const end = line === to ? placeOf(last) + last.PositionAndShape.BorderMarginRight : bar.RelativePosition.x + bar.Size.width;
      this.calculateSingleLyricWordWithUnderscore(line, start, end, line === from ? y : heightIn(line));
    }
  };

  // The dashes behind "rit." lay on the staff in the next system, where no word keeps them off it.
  const dashes = calculator.calculateDashesOfLabel;
  const outlines = SkyBottomLineCalculator.prototype;
  const [sky, bottom] = [outlines.getSkyLineMinForLabel, outlines.getBottomLineMaxForLabel];
  calculator.calculateDashesOfLabel = function keepOffTheStaff(expression, label, line) {
    outlines.getSkyLineMinForLabel = function over(from, to) { return Math.min(sky.call(this, from, to), 0) - OVER_STAFF; };
    outlines.getBottomLineMaxForLabel = function under(from, to) { return Math.max(bottom.call(this, from, to), 4) + OVER_STAFF; };
    try {
      dashes.call(this, expression, label, line);
    } finally {
      outlines.getSkyLineMinForLabel = sky;
      outlines.getBottomLineMaxForLabel = bottom;
    }
  };

  // Words of one moment were joined to one text, also where one stands over the staff and the other under it.
  const wholeMoments = new WeakMap<object, Moment>();
  const before = calculator.wordsBeforeDynamicInFile;
  calculator.wordsBeforeDynamicInFile = function inTheWholeMoment(moment, dynamic) { return before.call(this, wholeMoments.get(moment) ?? moment, dynamic); };
  const words = calculator.calculateMoodAndUnknownExpression;
  calculator.calculateMoodAndUnknownExpression = function eachOnItsSide(moment, measure, staff) {
    const isBelow = (entry: TimedWords) => entry.expression.Placement === PlacementEnum.Below;
    const isBold = (entry: TimedWords) => /Bold/.test(FontStyles[(entry.expression as { fontStyle?: number }).fontStyle ?? 0] ?? '');
    const isWords = (entry: TimedWords) => entry.expression instanceof MoodExpression || entry.expression instanceof UnknownExpression;
    const texts = moment.EntriesList.filter(isWords);
    if (texts.length < 2) { words.call(this, moment, measure, staff); return; }
    // Each text stands on a line of its own, that of a tempo above the others. The engraver made one phrase of them.
    for (const entry of [...texts].sort((a, b) => Number(isBelow(a)) - Number(isBelow(b)) || Number(isBold(a)) - Number(isBold(b)))) {
      const unknown = moment.UnknownList.filter((text) => text === entry.expression);
      const part = Object.create(moment, { EntriesList: { value: [entry] }, UnknownList: { value: unknown } }) as Moment;
      wholeMoments.set(part, moment);
      words.call(this, part, measure, staff);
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
    // The bold words of a tempo with a number get their place from the page: `placeTempo`.
    if (alignment !== undefined && (alignment !== this.rules.TempoExpressionTextAlignment || (style === FontStyles.Bold && !text.endsWith(WITHOUT_NUMBER)))) return label.call(this, line, place, text, style, side, height, alignment, away, ...rest);
    place.x -= HALF_HEAD;
    // The engraver sets "rit." to both sides of the note; it begins with it as well.
    if (alignment !== undefined) return label.call(this, line, place, text, style, side, height, TextAlignmentEnum.LeftBottom, away, ...rest);
    return label.call(this, line, place, text, style, side, height, TextAlignmentEnum.LeftBottom, Math.max(away ?? 0, OFF_NOTES), ...rest);
  };
}
