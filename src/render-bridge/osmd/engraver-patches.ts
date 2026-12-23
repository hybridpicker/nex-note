import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalChordSymbolContainer, GraphicalMeasure } from 'opensheetmusicdisplay';

type EngraverModule = Pick<typeof Engraver, 'MusicSystemBuilder' | 'MusicSheetCalculator' | 'VexFlowMusicSheetCalculator'>;

interface ChordOnPage { container: GraphicalChordSymbolContainer; share: number; betweenNotes: boolean; noteX: number }

/** The chord symbols of a bar from left to right; `share` is the part of the bar that has passed. */
function chordsOfBar(measure: GraphicalMeasure): ChordOnPage[] {
  const length = measure.parentSourceMeasure?.Duration?.RealValue ?? 0;
  if (!length) return [];
  return (measure.staffEntries ?? []).flatMap((entry) => (entry.graphicalChordContainers ?? []).map((container) => ({
    container,
    share: entry.relInMeasureTimestamp.RealValue / length,
    betweenNotes: entry.graphicalVoiceEntries.length === 0 && entry.relInMeasureTimestamp.RealValue > 0,
    noteX: entry.PositionAndShape.RelativePosition.x,
  })));
}

const labelWidth = (container: GraphicalChordSymbolContainer) => container.GraphicalLabel.PositionAndShape.Size.width;

/** How wide a bar has to be for chord symbols between its notes to stand side by side. */
export function widthForChordSymbols(measure: GraphicalMeasure, spacing: number) {
  const chords = chordsOfBar(measure);
  if (!chords.some((chord) => chord.betweenNotes)) return 0;
  return chords.reduce((width, chord, index) => {
    const next = chords[index + 1]?.share ?? 1;
    return next > chord.share ? Math.max(width, (labelWidth(chord.container) + spacing) / (next - chord.share)) : width;
  }, 0);
}

/** Moves a chord symbol between two notes to the right of the one before it. */
export function keepChordSymbolsApart(measure: GraphicalMeasure, spacing: number) {
  let free = Number.NEGATIVE_INFINITY;
  for (const { container, betweenNotes, noteX } of chordsOfBar(measure)) {
    const position = container.PositionAndShape.RelativePosition;
    const label = container.GraphicalLabel.PositionAndShape.RelativePosition.x;
    const start = position.x + label + (betweenNotes ? 0 : noteX);
    const shift = betweenNotes ? Math.max(0, free - start) : 0;
    position.x += shift;
    free = start + shift + labelWidth(container) + spacing;
  }
}

/**
 * Where the engraver has no rule for what the page needs, its methods are replaced or completed:
 * - it draws a double barline before every change of key; the page shows the barlines of the score, as
 *   MuseScore does, and a double one there is the user's to set;
 * - it gives a bar no room for chord symbols between its notes, and measures their distance to the
 *   symbol before them from the wrong place, so that it put one above the other.
 */
export function patchEngraver({ MusicSystemBuilder, MusicSheetCalculator, VexFlowMusicSheetCalculator }: EngraverModule) {
  const marked = MusicSystemBuilder.prototype as unknown as Record<string, unknown>;
  if (marked.nexNotePatched) return;
  marked.nexNotePatched = true;
  marked.nextMeasureHasKeyInstructionChange = () => false;

  const sheet = MusicSheetCalculator.prototype as unknown as { calculateChordSymbolsXPositions: (measure: GraphicalMeasure, ...rest: unknown[]) => void };
  const place = sheet.calculateChordSymbolsXPositions;
  sheet.calculateChordSymbolsXPositions = function placeChordSymbols(this: { rules: { ChordSymbolXSpacing: number } }, measure, ...rest) {
    place.call(this, measure, ...rest);
    keepChordSymbolsApart(measure, this.rules.ChordSymbolXSpacing);
  };

  const calculator = VexFlowMusicSheetCalculator.prototype as unknown as { calculateMeasureWidthFromStaffEntries: (measures: GraphicalMeasure[], width: number) => number };
  const widthOf = calculator.calculateMeasureWidthFromStaffEntries;
  calculator.calculateMeasureWidthFromStaffEntries = function widthWithChordSymbols(this: { rules: { ChordSymbolXSpacing: number } }, measures, width) {
    return Math.max(widthOf.call(this, measures, width), ...measures.filter(Boolean).map((measure) => widthForChordSymbols(measure, this.rules.ChordSymbolXSpacing)));
  };
}
