import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalMeasure, MusicSystem } from 'opensheetmusicdisplay';

import { squeezableWidth } from './note-spacing';

/*
 * A file from another program brings the breaks of its lines with it. Where our notes need a little more
 * room than that program gave them, the last bar before such a break went to a line of its own. MuseScore
 * lets a line begin a little too full and squeezes it (`SystemLayout::collectSystem`, `squeezability`).
 * Here only a line that ends at a break of the score is squeezed; the others break where they are full.
 */

/** How much of the room that only stretches the notes may be taken away. */
const SQUEEZABILITY = 0.3;

export interface BarOnLine { width: number; fixed: number; squeezable: number }

/** The widths with which the bars fit on a line of `room`, or null where they fit as they are or not at all. */
export function squeezeOnLine(bars: BarOnLine[], room: number): number[] | null {
  const sum = (of: (bar: BarOnLine) => number) => bars.reduce((total, bar) => total + of(bar), 0);
  const over = sum((bar) => bar.width + bar.fixed) - room;
  const squeezable = sum((bar) => bar.squeezable);
  if (over <= 0 || over > SQUEEZABILITY * squeezable) return null;
  return bars.map((bar) => bar.width - bar.squeezable * over / squeezable);
}

interface Builder {
  measureList: GraphicalMeasure[][];
  measureListIndex: number;
  rules: { SystemLabelsRightMargin: number; MeasureLeftMargin: number; NewSystemAtXMLNewSystemAttribute: boolean; NewPageAtXMLNewPageAttribute: boolean; NewSystemAtXMLNewPageAttribute: boolean };
  initMusicSystem(): MusicSystem;
  getFullPageSystemWidth(): number;
  addBeginInstructions(measures: GraphicalMeasure[], startsLine: boolean, startsScore: boolean): number;
}

/** The engraver keeps this much free at the end of every bar, and this much more for a repeat, in staff spaces. */
const END_OF_BAR = 0.5;
const REPEAT = 1.5;

/** Part of `patchEngraver`. */
export function patchLineFill({ MusicSystemBuilder }: Pick<typeof Engraver, 'MusicSystemBuilder'>) {
  const builder = MusicSystemBuilder.prototype as unknown as Builder;
  const begin = builder.initMusicSystem;
  builder.initMusicSystem = function beginLine() {
    const system = begin.call(this);
    const { rules, measureList, measureListIndex: start } = this;
    const breaksBefore = ({ parentSourceMeasure: { printNewSystemXml: line, printNewPageXml: page } }: GraphicalMeasure) => (
      (rules.NewSystemAtXMLNewSystemAttribute && line) || ((rules.NewPageAtXMLNewPageAttribute || rules.NewSystemAtXMLNewPageAttribute) && page)
    );
    // The engraver wants the margin of one more bar free behind the last one.
    const room = this.getFullPageSystemWidth() - rules.MeasureLeftMargin - (system.MaxLabelLength > 0 ? system.MaxLabelLength + rules.SystemLabelsRightMargin : 0);
    const rows: GraphicalMeasure[][] = [];
    const bars: BarOnLine[] = [];
    let least = 0;
    for (let index = start; ; index += 1) {
      const row = measureList[index];
      // No break of the score behind this line: it breaks where it is full.
      if (!row?.[0]) return system;
      if (index > start && breaksBefore(row[0])) break;
      const width = Math.max(...row.map((measure) => measure.minimumStaffEntriesWidth));
      const source = row[0].parentSourceMeasure;
      const instructions = index === start || source.hasBeginInstructions() ? this.addBeginInstructions(row, index === start, index === 0) : 0;
      // What was added is only measured here; the engraver adds it again when it comes to the bar.
      row.forEach((measure) => measure.resetLayout());
      const repeats = Number(row.some((measure) => measure.beginsWithLineRepetition())) + Number(row.some((measure) => measure.endsWithLineRepetition()));
      const bar = { width, fixed: rules.MeasureLeftMargin + instructions + END_OF_BAR + REPEAT * repeats, squeezable: squeezableWidth(source, width) };
      rows.push(row);
      bars.push(bar);
      least += bar.width + bar.fixed - SQUEEZABILITY * bar.squeezable;
      if (least > room) return system;
    }
    // Every line is stretched to its full width in the end, so a little less is as good and surely fits.
    squeezeOnLine(bars, room)?.forEach((width, index) => {
      for (const measure of rows[index]!) measure.minimumStaffEntriesWidth = width * SURELY;
    });
    return system;
  };
}

const SURELY = 0.9;
