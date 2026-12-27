import type * as Engraver from 'opensheetmusicdisplay';

/** Height of a tie over its ends, in spaces: what the engraver gives every tie, and the most a long one gets. */
const LEAST_HEIGHT = 0.6;
const MOST_HEIGHT = 1.3;
/** Up to this length, in spaces, the least height is enough. */
const SHORT = 5;
/** A tie whose middle is nearer to a line of the staff than this, in spaces, runs along it and cannot be seen. */
const OFF_LINE = 0.25;
/** Thickness in the middle, in spaces. */
const THICKNESS = 0.2;

/**
 * How high a tie rises over its ends, in spaces. The engraver bends every tie alike, so that a long one is flat;
 * MuseScore lets it rise with its length (`tieMinShoulderHeight` 0.3 to `tieMaxShoulderHeight` 2). `ends` is the place
 * of its ends in spaces below the top line, `up` whether it bends upwards.
 */
export function tieHeight(length: number, ends: number, up: boolean, lines = 5): number {
  const height = Math.min(MOST_HEIGHT, LEAST_HEIGHT + Math.max(0, length - SHORT) * 0.05);
  // A short tie crosses a line steeply enough.
  if (length <= SHORT) return height;
  const middle = ends + (up ? -1 : 1) * (height - THICKNESS / 2);
  const line = Math.round(middle);
  if (line < 0 || line >= lines || Math.abs(middle - line) >= OFF_LINE) return height;
  const past = up ? line - OFF_LINE : line + OFF_LINE;
  return height + Math.abs(past - middle);
}

interface Stave { getYForLine(line: number): number; getNumLines?(): number }
interface TieNote { getStave(): Stave | undefined }
interface TiePlace { first_x_px: number; last_x_px: number; first_ys: number[]; last_ys: number[]; direction: number }
interface Tie {
  first_note?: TieNote; last_note?: TieNote; first_indices: number[]; last_indices: number[];
  render_options: { cp1: number; cp2: number; y_shift: number };
  renderTie(place: TiePlace): void;
}

/** Part of `patchEngraver`. */
export function patchTies({ VexFlowMusicSheetCalculator }: Pick<typeof Engraver, 'VexFlowMusicSheetCalculator'>) {
  const calculator = VexFlowMusicSheetCalculator.prototype as unknown as { createStaveTie(...args: unknown[]): Tie };
  const create = calculator.createStaveTie;
  calculator.createStaveTie = function createArchedTie(...args) {
    const tie = create.apply(this, args);
    const render = tie.renderTie;
    tie.renderTie = function renderArchedTie(place) {
      const stave = (this.first_note ?? this.last_note)?.getStave();
      const ys = [place.first_ys[this.first_indices[0]!], place.last_ys[this.last_indices[0]!]];
      if (stave && ys.every((y) => Number.isFinite(y))) {
        const ends = ((ys[0]! + ys[1]!) / 2 + this.render_options.y_shift * place.direction - stave.getYForLine(0)) / 10;
        const height = tieHeight(Math.abs(place.last_x_px - place.first_x_px) / 10, ends, place.direction < 0, stave.getNumLines?.() ?? 5);
        // The curve reaches half as high as its control point.
        this.render_options = { ...this.render_options, cp1: 20 * (height - THICKNESS), cp2: 20 * height };
      }
      render.call(this, place);
    };
    return tie;
  };
}
