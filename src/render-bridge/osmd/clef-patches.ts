import type * as Engraver from 'opensheetmusicdisplay';

/*
 * The 8 and the 15 above or below a clef. The engraver has the 8 for a treble clef and the one below a
 * bass clef; it left out the others, and an 8 at a C clef, a clef MuseScore has too, stopped the drawing.
 */

type Size = 'default' | 'small';
interface Glyph {
  setStave(stave: unknown): void;
  setContext(context: unknown): void;
  setXShift(shift: number): void;
  setYShift(shift: number): void;
  renderToStave(x: number): void;
  getMetrics(): { width: number };
}
interface Stave { context: unknown; getYForLine(line: number): number; getYForGlyphs(): number; constructor: new (x: number, y: number, width: number) => Stave; addClef(type: string): Stave; getModifiers(): Clef[] }
interface Annotation { code: string; point: number; line: number; x_shift: number; fifteen?: boolean }
interface Clef { annotation?: Annotation; glyph: { constructor: new (code: string, point: number) => Glyph }; stave: Stave; x: number; draw(): void; getCategory(): string }
interface ClefClass { prototype: Clef; types: Record<string, { code: string; line: number }>; annotations: unknown }
interface ClefNote { clef_obj: Clef; stave: Stave; context: unknown; getAbsoluteX(): number; draw(): void }

/** Where the number stands from the line the clef names, as in MuseScore: lines up or down, and pixels to the right. */
const PLACES: Record<'G' | 'F' | 'C', Record<Size, { above: number; below: number; aboveX: number; belowX: number }>> = {
  G: { default: { above: -4.2, below: 3.7, aboveX: 11, belowX: 10 }, small: { above: -3.2, below: 3.1, aboveX: 8, belowX: 6 } },
  F: { default: { above: -1.2, below: 3, aboveX: 6, belowX: 7 }, small: { above: -1, below: 2.5, aboveX: 5, belowX: 5 } },
  C: { default: { above: -2.7, below: 3.2, aboveX: 6, belowX: 6 }, small: { above: -2.2, below: 2.6, aboveX: 5, belowX: 5 } },
};
const POINTS: Record<Size, number> = { default: 20, small: 18 };
const familyOf = (type: string) => (type === 'treble' || type === 'french' ? 'G' : /^(bass|baritone-f|subbass)$/.test(type) ? 'F' : 'C');

/** The name of the number at a clef, or nothing for a clef at its own pitch. */
export const clefNumber = (octaves: number) => ({ 1: '8va', '-1': '8vb', 2: '15ma', '-2': '15mb' } as Record<string, string>)[String(octaves)];

function numbersFor(types: ClefClass['types']) {
  const numbers = (up: boolean, fifteen: boolean) => ({
    code: fifteen ? 'v5' : 'v8',
    sizes: Object.fromEntries((['default', 'small'] as const).map((size) => [size, {
      point: POINTS[size],
      attachments: Object.fromEntries(Object.entries(types).filter(([type]) => type !== 'tab' && type !== 'percussion').map(([type, { line }]) => {
        const place = PLACES[familyOf(type)][size];
        // Of the two digits the 5 is hung on the clef; half a digit to the right leaves room for the 1.
        return [type, { line: line + (up ? place.above : place.below), x_shift: (up ? place.aboveX : place.belowX) + (fifteen ? 3 : 0) }];
      })),
    }])),
  });
  return { '8va': numbers(true, false), '8vb': numbers(false, false), '15ma': numbers(true, true), '15mb': numbers(false, true) };
}

/** The 1 before the 5: the engraver hangs a single sign on a clef. */
function drawTens(clef: Clef, stave: Stave, context: unknown, x: number) {
  const { annotation } = clef;
  if (annotation?.code !== 'v5') return;
  const one = new clef.glyph.constructor('v1', annotation.point);
  one.setStave(stave);
  one.setContext(context);
  one.setYShift(stave.getYForLine(annotation.line) - stave.getYForGlyphs());
  one.setXShift(annotation.x_shift - one.getMetrics().width - 0.5);
  one.renderToStave(x);
}

const patched = new WeakSet<object>();

/** Teaches the clefs of the engraver a staff belongs to all numbers. */
export function patchClefClass(of: object) {
  const stave = of as Stave;
  const clef = new stave.constructor(0, 0, 10).addClef('treble').getModifiers().find((modifier) => modifier.getCategory() === 'clefs');
  const Clef = clef?.constructor as unknown as ClefClass | undefined;
  if (!Clef || patched.has(Clef)) return;
  patched.add(Clef);
  const numbers = numbersFor(Clef.types);
  Object.defineProperty(Clef, 'annotations', { configurable: true, get: () => numbers });
  const draw = Clef.prototype.draw;
  Clef.prototype.draw = function drawWithNumber() {
    draw.call(this);
    drawTens(this, this.stave, this.stave.context, this.x);
  };
}

export function patchClefs(engraver: typeof Engraver) {
  const { VexFlowConverter, VexFlowMeasure, VexFlowGraphicalSymbolFactory, ClefEnum } = engraver;
  const converter = VexFlowConverter as unknown as { Clef(clef: Engraver.ClefInstruction, size?: string): { type: string; size: string; annotation?: string } };
  const clefOf = converter.Clef;
  converter.Clef = function clefWithNumber(clef, size) {
    if (clef.ClefType === ClefEnum.C && clef.Line === 5) return { type: 'baritone-c', size: size === 'small' ? size : 'default', annotation: clefNumber(clef.OctaveOffset) };
    const named = clefOf.call(this, clef, size);
    const pitched = clef.ClefType === ClefEnum.G || clef.ClefType === ClefEnum.F || clef.ClefType === ClefEnum.C;
    return { ...named, annotation: pitched ? clefNumber(clef.OctaveOffset) : undefined };
  };

  // The class of the clefs is reached through the staff of a measure, before the first clef is set.
  const measure = VexFlowMeasure.prototype as unknown as Record<'addClefAtBegin' | 'addClefAtEnd', (this: { stave: Stave }, ...rest: unknown[]) => void>;
  for (const name of ['addClefAtBegin', 'addClefAtEnd'] as const) {
    const add = measure[name];
    measure[name] = function addNumberedClef(...rest) {
      patchClefClass(this.stave);
      add.apply(this, rest);
    };
  }

  const factory = VexFlowGraphicalSymbolFactory.prototype as unknown as { createInStaffClef(entry: { vfClefBefore?: ClefNote; parentMeasure: { stave: Stave } }, clef: unknown): void };
  const inside = factory.createInStaffClef;
  factory.createInStaffClef = function createNumberedClef(entry, clef) {
    patchClefClass(entry.parentMeasure.stave);
    inside.call(this, entry, clef);
    const note = entry.vfClefBefore;
    if (note?.clef_obj.annotation?.code !== 'v5') return;
    const draw = note.draw;
    note.draw = function drawWithNumber(this: ClefNote) {
      draw.call(this);
      drawTens(this.clef_obj, this.stave, this.context, this.getAbsoluteX());
    };
  };
}
