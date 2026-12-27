import type * as Engraver from 'opensheetmusicdisplay';

const numbersOf = new WeakMap<object, ReadonlyMap<number, number> | null>();

/** The numbers the page prints, by the number of the bar in the MusicXML: a pickup is not counted. Null prints those of the file. */
export function setPrintedBarNumbers(rules: object, numbers: ReadonlyMap<number, number> | null) {
  numbersOf.set(rules, numbers);
}

/** Part of `patchEngraver`. */
export function patchPrintedBarNumbers({ SourceMeasure }: Pick<typeof Engraver, 'SourceMeasure'>) {
  const measure = SourceMeasure.prototype as unknown as { getPrintedMeasureNumber(this: PrintedMeasure): number };
  const printed = measure.getPrintedMeasureNumber;
  measure.getPrintedMeasureNumber = function printedAsCounted() {
    const number = printed.call(this);
    this.MeasureNumberPrinted = numbersOf.get(this.rules)?.get(number) ?? number;
    return this.MeasureNumberPrinted;
  };
}

interface PrintedMeasure { rules: object; MeasureNumberPrinted: number }
