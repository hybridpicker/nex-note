import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalMeasure, Instrument, StaffLine } from 'opensheetmusicdisplay';

type EngraverModule = Pick<typeof Engraver, 'MusicSheetReader' | 'MusicSystemBuilder' | 'VexFlowMusicSystem' | 'SystemLinesEnum' | 'SystemLinePosition'>;

export type DrawnBarStyle = 'dashed' | 'dotted' | 'heavy' | 'heavy-light' | 'light-heavy' | 'light-light' | 'tick' | 'short';
export interface BarRect { x: number; y: number; width: number; height: number }

interface PartListEntry {
  name: string;
  value?: string;
  attribute(name: string): { value: string } | null;
  element(name: string): PartListEntry | null | undefined;
}
interface Stave {
  modifiers: Array<Drawn & { x: number }>;
  width: number;
  checkContext(): { fillRect(x: number, y: number, width: number, height: number): void };
  getX(): number;
  getTopLineTopY(): number;
  getBottomLineBottomY(): number;
}
interface Drawn { draw?: (stave: Stave) => void; setRendered(): void }
interface RepeatStave { modifiers: Array<{ getType(): number; getX(): number; setX(x: number): void }>; getX(): number; getNoteStartX(): number; setNoteStartX(x: number): void }
interface RepeatConnector { type: number; top_stave: RepeatStave; setXShift(x: number): void }
/** Of the engraver: a barline and the line between two staves. */
const REPEAT_BEGIN = 4;
const BOLD_DOUBLE_LEFT = 5;
interface Connector extends Drawn { top_stave: Stave; bottom_stave: Stave }

const SPACE = 10;
const linesOf = (stave: Stave) => ({ top: stave.getTopLineTopY(), bottom: stave.getBottomLineBottomY() });

/**
 * The black of a barline that ends at `x`, from the top line to the bottom line of a staff. The heavy line is as thick as the engraver's own final barline.
 */
export function barlineRects(style: DrawnBarStyle, x: number, top: number, bottom: number): BarRect[] {
  const line = (left: number, width: number, from = top, to = bottom) => ({ x: left, y: from, width, height: to - from });
  if (style === 'heavy') return [line(x - 2, 3)];
  if (style === 'heavy-light') return [line(x - 5, 3), line(x, 1)];
  // As in MuseScore: the engraver's gaps of one and two tenths close in print, and its heavy line is hardly heavier.
  if (style === 'light-light') return [line(x - 4, 1), line(x, 1)];
  if (style === 'light-heavy') return [line(x - 9, 1), line(x - 4, 5)];
  if (style === 'tick') return [line(x, 1, top - SPACE / 2, top + SPACE / 2)];
  if (style === 'short') return [line(x, 1, top + SPACE, bottom - SPACE)];
  const [mark, gap, width] = style === 'dashed' ? [5, 3, 1] : [1.5, 2, 1.5];
  // Marks at both ends, so the pattern is stretched a little to fit.
  const gaps = Math.max(1, Math.round((bottom - top - mark) / (mark + gap)));
  const step = (bottom - top - mark) / gaps;
  return Array.from({ length: gaps + 1 }, (_, index) => ({ x: x - (width - 1) / 2, y: top + index * step, width, height: mark }));
}

/** The same barline between two staves, which draw their own part of it. */
export function connectorRects(style: DrawnBarStyle, x: number, upper: { top: number; bottom: number }, lower: { top: number; bottom: number }): BarRect[] {
  if (style === 'tick') return [{ x, y: upper.top - SPACE / 2, width: 1, height: lower.bottom - upper.top }];
  if (style === 'short') return barlineRects(style, x, upper.top, lower.bottom);
  return barlineRects(style, x, upper.bottom, lower.top);
}

/** The parts whose barlines go on into the next part: inside a group, unless `<group-barline>` says no. */
export function partsWithJoinedBarlines(entries: PartListEntry[]): Set<string> {
  const joined = new Set<string>();
  const open = new Map<string, { goesOn: boolean; parts: string[] }>();
  const close = (number: string) => {
    const group = open.get(number);
    if (group?.goesOn) group.parts.slice(0, -1).forEach((id) => joined.add(id));
    open.delete(number);
  };
  for (const entry of entries) {
    if (entry.name === 'score-part') {
      const id = entry.attribute('id')?.value;
      if (id) for (const group of open.values()) group.parts.push(id);
    } else if (entry.name === 'part-group') {
      const number = entry.attribute('number')?.value ?? '1';
      close(number);
      if (entry.attribute('type')?.value === 'start') {
        open.set(number, { goesOn: entry.element('group-barline')?.value?.trim() !== 'no', parts: [] });
      }
    }
  }
  [...open.keys()].forEach(close);
  return joined;
}

/**
 * A repeat that begins behind a new key stands behind the key of its own staff. A transposing part has a wider one,
 * and its sign and the line through the system stood elsewhere: all of them stand where the last one does.
 */
function alignStartRepeats(column: GraphicalMeasure[]) {
  const staves = column.map((measure) => (measure as unknown as { getVFStave(): RepeatStave }).getVFStave());
  const notesFrom = Math.max(...staves.map((stave) => stave.getNoteStartX()));
  for (const stave of staves) stave.setNoteStartX(notesFrom);
  const signs = staves.map((stave) => stave.modifiers[0]!).filter((sign) => sign.getType() === REPEAT_BEGIN);
  const x = Math.max(...signs.map((sign) => sign.getX()));
  for (const sign of signs) sign.setX(x);
  for (const measure of column) {
    for (const line of (measure as unknown as { connectors: RepeatConnector[] }).connectors) if (line.type === BOLD_DOUBLE_LEFT) line.setXShift(x - line.top_stave.getX());
  }
}

/**
 * The engraver ends every barline at the staves of one part, whatever `<group-barline>` says, and draws
 * dashed, dotted, heavy, tick and short barlines as plain ones. Both are completed here.
 */
export function patchBarlines({ MusicSheetReader, MusicSystemBuilder, VexFlowMusicSystem, SystemLinesEnum, SystemLinePosition }: EngraverModule) {
  // Between two repeats the engraver draws one sign for both, over the key or the meter that changes there.
  // Those stand between the two signs, as in MuseScore.
  interface Builder { measureList: Array<Array<GraphicalMeasure | undefined>>; measureListIndex: number; getMeasureStartLine(): number; getMeasureEndLine(): number }
  const builder = MusicSystemBuilder.prototype as unknown as Builder;
  const { getMeasureStartLine: startLine, getMeasureEndLine: endLine } = builder;
  const hasSigns = (bar?: Array<GraphicalMeasure | undefined>) => Boolean(bar?.[0]?.parentSourceMeasure.hasBeginInstructions());
  builder.getMeasureStartLine = function startLineBehindSigns() {
    const line = startLine.call(this);
    return line === SystemLinesEnum.DotsBoldBoldDots && hasSigns(this.measureList[this.measureListIndex]) ? SystemLinesEnum.BoldThinDots : line;
  };
  builder.getMeasureEndLine = function endLineBeforeSigns() {
    const line = endLine.call(this);
    return line === SystemLinesEnum.DotsBoldBoldDots && hasSigns(this.measureList[this.measureListIndex + 1]) ? SystemLinesEnum.DotsThinBold : line;
  };

  const joinedToNext = new WeakSet<Instrument>();
  const reader = MusicSheetReader.prototype as unknown as { createInstrumentGroups: (entries: PartListEntry[]) => unknown };
  const readGroups = reader.createInstrumentGroups;
  reader.createInstrumentGroups = function readGroupsWithBarlines(this: { musicSheet: { Instruments: Instrument[] } }, entries) {
    const result = readGroups.call(this, entries);
    const joined = partsWithJoinedBarlines(entries);
    for (const instrument of this.musicSheet.Instruments) if (joined.has(instrument.IdString)) joinedToNext.add(instrument);
    return result;
  };

  const styles = new Map<number, DrawnBarStyle>([
    [SystemLinesEnum.Dashed, 'dashed'], [SystemLinesEnum.Dotted, 'dotted'], [SystemLinesEnum.Bold, 'heavy'],
    [SystemLinesEnum.BoldThin, 'heavy-light'], [SystemLinesEnum.ThinBold, 'light-heavy'], [SystemLinesEnum.DoubleThin, 'light-light'], [SystemLinesEnum.Tick, 'tick'], [SystemLinesEnum.Short, 'short'],
  ]);
  type CreateLine = (x: number, width: number, type: number, position: number, system: unknown, top: GraphicalMeasure, bottom?: GraphicalMeasure) => unknown;
  type CreateVertical = (x: number, width: number, type: number, position: number, index: number, measure: GraphicalMeasure) => void;
  const system = VexFlowMusicSystem.prototype as unknown as { createSystemLine: CreateLine; createVerticalLineForMeasure: CreateVertical };

  const createLine = system.createSystemLine;
  system.createSystemLine = function createStyledLine(this: unknown, x, width, type, position, parent, top, bottom) {
    const created = createLine.call(this, x, width, type, position, parent, top, bottom);
    if (position !== SystemLinePosition.MeasureEnd) return created;
    const style = styles.get(type);
    for (const measure of [top, bottom]) {
      const barline = (measure as unknown as { getVFStave(): Stave } | undefined)?.getVFStave().modifiers[1];
      if (!barline) continue;
      if (!style) {
        delete barline.draw;
        continue;
      }
      barline.draw = function drawStyledBarline(this: Drawn & { x: number }, stave) {
        const context = stave.checkContext();
        this.setRendered();
        for (const rect of barlineRects(style, this.x, stave.getTopLineTopY(), stave.getBottomLineBottomY())) context.fillRect(rect.x, rect.y, rect.width, rect.height);
      };
    }
    const connector = bottom && style ? (bottom as unknown as { connectors: Connector[] }).connectors.at(-1) : undefined;
    if (connector && style) {
      connector.draw = function drawStyledConnector(this: Connector) {
        const context = this.top_stave.checkContext();
        this.setRendered();
        for (const rect of connectorRects(style, this.top_stave.getX() + this.top_stave.width, linesOf(this.top_stave), linesOf(this.bottom_stave))) {
          context.fillRect(rect.x, rect.y, rect.width, rect.height);
        }
      };
    }
    return created;
  };

  const createVertical = system.createVerticalLineForMeasure;
  system.createVerticalLineForMeasure = function createJoinedLine(this: { staffLines: StaffLine[]; createSystemLine: CreateLine; createVerticalLineForMeasure: CreateVertical }, x, width, type, position, index, measure) {
    // Before a repeat that begins, the engraver leaves out the barline of the bar before. With a key or a meter between them both are seen.
    const before = position === SystemLinePosition.MeasureBegin && index > 0 && hasSigns([measure]) ? measure.ParentStaffLine.Measures[index - 1] : undefined;
    const ending = before?.endsWithLineRepetition() ? SystemLinesEnum.DotsThinBold : before?.parentSourceMeasure.endingBarStyleEnum;
    if (before && ending !== undefined && ending !== SystemLinesEnum.SingleThin && ending !== SystemLinesEnum.None) {
      const { RelativePosition, BorderRight } = before.PositionAndShape;
      const wide = before.getLineWidth(ending);
      this.createVerticalLineForMeasure(RelativePosition.x + BorderRight - wide, wide, ending, SystemLinePosition.MeasureEnd, index - 1, before);
    }
    createVertical.call(this, x, width, type, position, index, measure);
    if (position === SystemLinePosition.MeasureBegin && type === SystemLinesEnum.BoldThinDots) alignStartRepeats(this.staffLines.flatMap((line) => line.Measures[index] ?? []));
    // From the last staff of this part to the first staff of the next one.
    const at = this.staffLines.indexOf(measure.ParentStaffLine);
    const instrument = measure.ParentStaffLine.ParentStaff.ParentInstrument;
    const next = this.staffLines[at + 1];
    if (!next || next.ParentStaff.ParentInstrument === instrument || !joinedToNext.has(instrument)) return;
    const below = next.Measures[index];
    if (!below) return;
    this.createSystemLine(x, width, type, position, this, measure, below);
    if (position === SystemLinePosition.MeasureBegin && type === SystemLinesEnum.BoldThinDots) alignStartRepeats(this.staffLines.flatMap((line) => line.Measures[index] ?? []));
  };
}
