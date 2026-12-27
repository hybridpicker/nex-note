import type * as Engraver from 'opensheetmusicdisplay';
import { patchBarlines } from './barline-patches';
import { patchChordDiagrams } from './chord-diagrams';
import { patchClefs } from './clef-patches';
import { patchNoteMarks } from './note-mark-patches';
import { patchForSplicing } from './splice-drawing';
import { patchSystemDistance } from './system-distance';
import type { GraphicalChordSymbolContainer, GraphicalMeasure } from 'opensheetmusicdisplay';

type EngraverModule = typeof Engraver;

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

interface SystemBuilder {
  currentSystemParams: { currentSystemFixWidth: number; currentSystemVarWidth: number };
  rules: { RenderSingleHorizontalStaffline: boolean };
  calculateXScalingFactor(fixed: number, notes: number): number;
}

const LAST_SYSTEM_FILL_LIMIT = 0.3;

/** The last system goes to the right margin when its music fills 30 % of the line, MuseScore's default. */
export function fillsLastSystem(fixed: number, notes: number, factor: number) {
  return (fixed + notes) / (fixed + notes * factor) > LAST_SYSTEM_FILL_LIMIT;
}

interface TupletNote { resetTuplet: (tuplet?: unknown) => unknown }

/** The engraver draws tuplets of two notes and more, so the one note is handed to it twice. */
function patchLoneTupletNotes({ VexFlowMeasure }: EngraverModule) {
  const measure = VexFlowMeasure.prototype as unknown as { finalizeTuplets: (this: TupletMeasure) => void };
  const finalize = measure.finalizeTuplets;
  measure.finalizeTuplets = function finalizeLoneTuplets() {
    const lone = Object.entries(this.tuplets).flatMap(([voice, tuplets]) => (
      tuplets.flatMap(([, entries], index) => (entries.length === 1 ? [{ voice, index, entries }] : []))
    ));
    for (const { entries } of lone) entries.push(entries[0]!);
    finalize.call(this);
    for (const { voice, index, entries } of lone) {
      entries.pop();
      // The ratio was applied once for each time the note was named.
      entries[0]!.vfStaveNote?.resetTuplet(this.vftuplets[voice]?.[index]);
    }
  };
}
/**
 * A coda sign with no "To Coda" before it was read as the place to jump from: "To" and the sign at the
 * end of the bar. The page shows the sign the score has, where it stands; what is played is in
 * `playback-measure-order.ts`.
 */
function patchLoneCoda({ RepetitionCalculator, RepetitionInstructionEnum, AlignmentType }: EngraverModule) {
  const calculator = RepetitionCalculator.prototype;
  const calculate = calculator.calculateRepetitions;
  calculator.calculateRepetitions = function calculateAsWritten(sheet, instructions) {
    calculate.call(this, sheet, instructions);
    const written = new Set(instructions.filter((entry) => entry.type === RepetitionInstructionEnum.ToCoda).map((entry) => entry.measureIndex));
    sheet.SourceMeasures.forEach((measure, index) => {
      for (const entry of measure.LastRepetitionInstructions) {
        if (entry.type !== RepetitionInstructionEnum.ToCoda || written.has(index)) continue;
        entry.type = RepetitionInstructionEnum.Coda;
        entry.alignment = AlignmentType.Begin;
      }
    });
  };
}

/** Naturals cancel the old key only where the new one has no accidentals, as in MuseScore. */
function patchKeyChanges({ VexFlowMeasure }: EngraverModule) {
  const measure = VexFlowMeasure.prototype;
  const add = measure.addKeyAtBegin;
  measure.addKeyAtBegin = function addKeyWithoutNaturals(key, previous, clef) {
    add.call(this, key, key.Key === 0 ? previous : undefined as unknown as typeof previous, clef);
  };
}

type SlurEnds = { startX: number; startY: number; endX: number; endY: number };
interface SlurCurve {
  calculateStartAndEnd: (start: unknown, end: unknown, line: { Measures: Array<{ beginInstructionsWidth: number }> }, ...rest: unknown[]) => SlurEnds;
}

/** A slur that goes on in a new system began at the edge, through the clef and the bar number. It begins before the first note. */
function patchSlurContinuations({ GraphicalSlur }: EngraverModule) {
  const curve = GraphicalSlur.prototype as unknown as SlurCurve;
  const calculate = curve.calculateStartAndEnd;
  curve.calculateStartAndEnd = function calculateBehindClef(start, end, line, ...rest) {
    const ends = calculate.call(this, start, end, line, ...rest);
    const music = (line.Measures[0]?.beginInstructionsWidth ?? 0) - 0.5;
    return start ? ends : { ...ends, startX: Math.max(ends.startX, Math.min(music, ends.endX - 2)) };
  };
}

interface TupletMeasure {
  tuplets: Record<string, Array<[unknown, Array<{ vfStaveNote?: TupletNote }>]>>;
  vftuplets: Record<string, unknown[]>;
}

/**
 * Where the engraver has no rule for what the page needs, its methods are replaced or completed:
 * - it draws a double barline before every change of key; the page shows the barlines of the score, as
 *   MuseScore does, and a double one there is the user's to set;
 * - it gives a bar no room for chord symbols between its notes, and measures their distance to the
 *   symbol before them from the wrong place, so that it put one above the other;
 * - it stops the last system short however full it is;
 * - barlines: see `barline-patches.ts`;
 * - it reads past caesuras, falls and scoops, and past harmonics in tablature: see `note-mark-patches.ts`;
 * - it reads past chord diagrams: see `chord-diagrams.ts`;
 * - it leaves a tuplet of one note without number and in plain time: a dotted quarter that fills a
 *   triplet took one and a half beats and moved the other staves;
 * - it writes "To" at a coda sign that has none, and naturals at every change of key;
 * - it draws a slur from the system before through the clef;
 * - it keeps the systems of a page further apart than MuseScore: see `system-distance.ts`;
 * - it notes which part of a drawing belongs to which system: see `splice-drawing.ts`.
 */
export function patchEngraver(engraver: EngraverModule) {
  const { MusicSystemBuilder, MusicSheetCalculator, VexFlowMusicSheetCalculator } = engraver;
  const marked = MusicSystemBuilder.prototype as unknown as Record<string, unknown>;
  if (marked.nexNotePatched) return;
  marked.nexNotePatched = true;
  patchBarlines(engraver);
  patchNoteMarks(engraver);
  patchClefs(engraver);
  patchSystemDistance(engraver);
  patchForSplicing(engraver);
  patchLoneTupletNotes(engraver);
  patchLoneCoda(engraver);
  patchKeyChanges(engraver);
  patchSlurContinuations(engraver);

  const builder = MusicSystemBuilder.prototype as unknown as { stretchMusicSystem: (this: SystemBuilder, endsPart: boolean) => void };
  const stretch = builder.stretchMusicSystem;
  builder.stretchMusicSystem = function stretchFullEnoughSystem(endsPart) {
    const { currentSystemFixWidth: fixed, currentSystemVarWidth: notes } = this.currentSystemParams;
    const full = endsPart && !this.rules.RenderSingleHorizontalStaffline
      && fillsLastSystem(fixed, notes, this.calculateXScalingFactor(fixed, notes));
    stretch.call(this, endsPart && !full);
  };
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
  patchChordDiagrams(engraver);
}
