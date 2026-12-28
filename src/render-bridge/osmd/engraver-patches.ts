import { patchDrawnLines } from './drawn-marks';
import { WITHOUT_NUMBER } from './engraved-xml';
import { TEMPO_WITHOUT_NUMBER } from './page-touch-up';
import type * as Engraver from 'opensheetmusicdisplay';
import { patchBarlines } from './barline-patches';
import { patchChordDiagrams } from './chord-diagrams';
import { patchClefs } from './clef-patches';
import { patchNoteMarks } from './note-mark-patches';
import { patchExpressions } from './expression-patches';
import { patchForSplicing } from './splice-drawing';
import { patchLineFill } from './line-fill-patches';
import { hasRoomForTexts, patchNoteSpacing } from './note-spacing';
import { patchTies } from './tie-patches';
import { patchPrintedBarNumbers } from './printed-bar-numbers';
import { patchStems } from './stem-patches';
import { patchSystemDistance } from './system-distance';
import type { GraphicalChordSymbolContainer, GraphicalMeasure, GraphicalStaffEntry, MusicSystem, StaffLine } from 'opensheetmusicdisplay';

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
    // Over a rest of the whole bar the engraver hangs the symbol on the bar itself.
    noteX: measure.PositionAndShape && container.PositionAndShape.Parent === measure.PositionAndShape ? 0 : entry.PositionAndShape.RelativePosition.x,
  })));
}

/** Where the time of an entry begins in its bar: a rest of the whole bar is drawn in the middle, but begins at the front. */
function startOfEntry(entry: GraphicalStaffEntry) {
  const shifts = entry.graphicalVoiceEntries.map((voice) => (voice as unknown as { vfStaveNote?: { getCenterXShift?(): number } }).vfStaveNote?.getCenterXShift?.() ?? 0);
  return entry.PositionAndShape.RelativePosition.x - (shifts.length ? Math.min(...shifts) : 0) / 10;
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

/** Where a time of the bar lies between the notes around it, and the end of the bar. */
export function placeBetween(share: number, notes: Array<{ share: number; x: number }>, end: number) {
  const before = notes.filter((note) => note.share <= share).at(-1);
  if (!before) return Number.NEGATIVE_INFINITY;
  const after = notes.find((note) => note.share > share) ?? { share: 1, x: end };
  return before.x + (after.x - before.x) * (share - before.share) / (after.share - before.share);
}

/** Moves a chord symbol between two notes to its time, and to the right of the symbol before it. */
export function keepChordSymbolsApart(measure: GraphicalMeasure, spacing: number) {
  const length = measure.parentSourceMeasure?.Duration?.RealValue ?? 0;
  const notes = (measure.staffEntries ?? []).filter((entry) => entry.graphicalVoiceEntries.length > 0)
    .map((entry) => ({ share: entry.relInMeasureTimestamp.RealValue / length, x: startOfEntry(entry) }));
  const end = measure.PositionAndShape?.Size.width ?? 0;
  // The engraver counts from the entry it draws, which a rest of the whole bar has in the middle: too far to the right.
  const fromMiddle = (measure.staffEntries ?? []).some((entry) => entry.graphicalVoiceEntries.length > 0 && startOfEntry(entry) < entry.PositionAndShape.RelativePosition.x - 0.01);
  let free = Number.NEGATIVE_INFINITY;
  for (const { container, share, betweenNotes, noteX } of chordsOfBar(measure)) {
    const position = container.PositionAndShape.RelativePosition;
    const label = container.GraphicalLabel.PositionAndShape.RelativePosition.x;
    const start = position.x + label + (betweenNotes ? 0 : noteX);
    const place = Math.min(placeBetween(share, notes, end), end - labelWidth(container));
    const shift = betweenNotes ? Math.max(fromMiddle ? place - start : 0, free - start, place - start) : 0;
    position.x += shift;
    free = start + shift + labelWidth(container) + spacing;
  }
}

/** The engraver knows a rehearsal mark by its bar only. One that stands on a later beat goes there, as in MuseScore. */
function patchRehearsalMarks({ ExpressionReader, VexFlowMusicSheetCalculator }: EngraverModule) {
  const times = new WeakMap<object, number>();
  interface Bar { rehearsalExpression?: object; measureListIndex: number; Duration: { RealValue: number } }
  const reader = ExpressionReader.prototype as unknown as { interpretRehearsalMark(text: string, bar: Bar, time: { RealValue: number } | undefined, ...rest: unknown[]): void };
  const read = reader.interpretRehearsalMark;
  reader.interpretRehearsalMark = function readItsBeat(text, bar, time, ...rest) {
    read.call(this, text, bar, time, ...rest);
    if (bar.rehearsalExpression && time) times.set(bar.rehearsalExpression, time.RealValue);
  };
  interface Calculator { graphicalMusicSheet: { MeasureList: GraphicalMeasure[][] }; calculateRehearsalMark(bar: Bar): void }
  const calculator = VexFlowMusicSheetCalculator.prototype as unknown as Calculator;
  const calculate = calculator.calculateRehearsalMark;
  calculator.calculateRehearsalMark = function placeAtItsBeat(bar) {
    calculate.call(this, bar);
    const time = bar.rehearsalExpression && times.get(bar.rehearsalExpression);
    if (!time || !bar.Duration.RealValue) return;
    const measure = this.graphicalMusicSheet.MeasureList[bar.measureListIndex]?.find((entry) => entry?.isVisible());
    const section = (measure as unknown as { getVFStave(): { getModifiers(): Array<{ getCategory(): string; x: number }> } } | undefined)?.getVFStave().getModifiers().findLast((modifier) => modifier.getCategory() === 'stavesection');
    if (!measure || !section) return;
    const notes = measure.staffEntries.filter((entry) => entry.graphicalVoiceEntries.length > 0).map((entry) => ({ share: entry.relInMeasureTimestamp.RealValue / bar.Duration.RealValue, x: startOfEntry(entry) }));
    const place = placeBetween(time / bar.Duration.RealValue, notes, measure.PositionAndShape.Size.width);
    if (notes.length && Number.isFinite(place)) section.x += (place - notes[0]!.x) * 10;
  };
}

interface PlaceCalculator {
  getRelativePositionInStaffLineFromTimestamp(...args: unknown[]): { x: number; y: number };
  getFirstLeftNotNullStaffEntryFromContainer(...args: unknown[]): GraphicalStaffEntry | null;
  getFirstRightNotNullStaffEntryFromContainer(...args: unknown[]): GraphicalStaffEntry | null;
}

/**
 * The engraver takes the place of a time from the entry that is drawn there. A rest of the whole bar is drawn in the middle,
 * so a dynamic or a text at the start of an empty bar stood in its middle, and one on the third beat near its end.
 */
function patchPlacesInEmptyBars({ MusicSheetCalculator }: EngraverModule) {
  const calculator = MusicSheetCalculator.prototype as unknown as PlaceCalculator;
  let starts: Map<GraphicalStaffEntry, GraphicalStaffEntry> | null = null;
  const atStart = (entry: GraphicalStaffEntry | null) => {
    if (!starts || !entry) return entry;
    const x = startOfEntry(entry);
    const { PositionAndShape: box } = entry;
    if (Math.abs(x - box.RelativePosition.x) < 0.01) return entry;
    if (!starts.has(entry)) {
      starts.set(entry, Object.create(entry, { PositionAndShape: { value: Object.create(box, { RelativePosition: { value: { x, y: box.RelativePosition.y } } }) } }) as GraphicalStaffEntry);
    }
    return starts.get(entry)!;
  };
  for (const side of ['getFirstLeftNotNullStaffEntryFromContainer', 'getFirstRightNotNullStaffEntryFromContainer'] as const) {
    const find = calculator[side];
    calculator[side] = function findAtStart(...args) { return atStart(find.apply(this, args)); };
  }
  const placeOf = calculator.getRelativePositionInStaffLineFromTimestamp;
  calculator.getRelativePositionInStaffLineFromTimestamp = function placeOfTime(...args) {
    starts = new Map();
    try { return placeOf.apply(this, args); } finally { starts = null; }
  };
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

/** A "D.S." with no segno before it leads nowhere, but it is in the score. The engraver left it out, the page shows it. */
function patchLoneJumps({ RepetitionCalculator, RepetitionInstructionEnum: { DalSegno, DalSegnoAlCoda, DalSegnoAlFine } }: EngraverModule) {
  const calculator = RepetitionCalculator.prototype;
  const calculate = calculator.calculateRepetitions;
  calculator.calculateRepetitions = function calculateAndKeepJumps(sheet, instructions) {
    const jumps = instructions.filter(({ type }) => type === DalSegno || type === DalSegnoAlCoda || type === DalSegnoAlFine);
    calculate.call(this, sheet, instructions);
    for (const jump of jumps) {
      const drawn = sheet.SourceMeasures[jump.measureIndex]?.LastRepetitionInstructions;
      if (drawn && !drawn.includes(jump)) drawn.push(jump);
    }
  };
}

/**
 * A start repeat without an end got an end repeat at the last bar of the score, and a start repeat that goes with a jump
 * lost its sign. The page shows the signs the score has, and no others.
 */
function patchLoneRepeats({ RepetitionCalculator, RepetitionInstructionEnum: { BackJumpLine } }: EngraverModule) {
  const calculator = RepetitionCalculator.prototype;
  const calculate = calculator.calculateRepetitions;
  calculator.calculateRepetitions = function calculateWithoutInventing(sheet, instructions) {
    const ends = new Set(instructions.filter(({ type }) => type === BackJumpLine).map(({ measureIndex }) => measureIndex));
    calculate.call(this, sheet, instructions);
    sheet.SourceMeasures.forEach((measure, index) => {
      if (ends.has(index)) return;
      const signs = measure.LastRepetitionInstructions;
      for (let at = signs.length - 1; at >= 0; at -= 1) if (signs[at]!.type === BackJumpLine) signs.splice(at, 1);
    });
  };
}

/** VexFlow `Repetition.type`: "D.C." to "Fine"; what comes before are signs, behind it is "To" and a sign. */
const FIRST_JUMP_WORD = 6;
const LAST_JUMP_WORD = 12;
const ROOM_OF_THE_SIGN = 20;

/** The engraver writes "D.S. al" and the sign of a coda; players read "D.S. al Coda", as MuseScore writes it. */
/** `leaveTextsPlain` hides words from the guesses of the engraver with a sign that must not come to the page, where a search for the word would miss it. */
function patchHiddenSigns({ SvgVexFlowBackend }: EngraverModule) {
  const backend = SvgVexFlowBackend.prototype;
  const draw = backend.renderText;
  backend.renderText = function withoutHiddenSigns(height, style, font, text, ...rest) {
    const node = draw.call(this, height, style, font, text.replace(/\u2060/g, ''), ...rest);
    if (text.endsWith(WITHOUT_NUMBER)) (node as unknown as Element | undefined)?.querySelector?.('text')?.setAttribute(TEMPO_WITHOUT_NUMBER, '');
    return node;
  };
}

function patchJumpWords({ VexFlowMeasure }: EngraverModule) {
  const measure = VexFlowMeasure.prototype as unknown as { addWordRepetition(jump: unknown): { symbol_type: number; text?: string; x_shift: number; setText(text: string): unknown } | undefined };
  const add = measure.addWordRepetition;
  measure.addWordRepetition = function addWholeWords(jump) {
    const words = add.call(this, jump);
    const whole = words && { 7: 'D.C. al Coda', 10: 'D.S. al Coda' }[words.symbol_type];
    if (whole && !words.text) words.setText(whole);
    // The engraver leaves room for the sign of a coda behind every word; the words end at the barline, as in MuseScore.
    if (words && words.symbol_type >= FIRST_JUMP_WORD && words.symbol_type <= LAST_JUMP_WORD) words.x_shift -= ROOM_OF_THE_SIGN;
    return words;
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

/** The number of an ending, in points: the largest that fits under the line of its bracket. */
const ENDING_NUMBER = 13;

/** How much further below its bracket the number of an ending stands, in tenths of a space. */
const ENDING_NUMBER_DOWN = 3;
/** Free space between the number of an ending and what stands under it, such as a chord symbol, in spaces. */
const UNDER_ENDING_NUMBER = 0.6;

interface Volta {
  getCategory(): string;
  font?: { size: number };
  number?: string;
  y_shift: number;
  draw(stave: { checkContext(): { fillText(text: string, x: number, y: number): void } }, x: number): unknown;
}

interface EndingMeasure {
  stave: { getModifiers(): Volta[] };
  ParentStaffLine: { Measures: EndingMeasure[]; SkyBottomLineCalculator: { getSkyLineMinInRange(from: number, to: number): number } };
}
const voltaOf = (measure: EndingMeasure | undefined) => measure?.stave?.getModifiers().find((entry) => entry.getCategory() === 'voltas');

/**
 * "1." under its bracket was half as large as the chord symbols beside it, touched the line and the symbol under it, and "1"
 * had no full stop. Where a sign stood high over the first bar of an ending, the bracket of the next bar went up without it.
 */
function patchEndingNumbers({ VexFlowMeasure }: EngraverModule) {
  const measure = VexFlowMeasure.prototype as unknown as { addVolta: (ending: unknown) => void };
  const add = measure.addVolta;
  measure.addVolta = function addLargeVolta(this: EndingMeasure, ending) {
    const before = this.stave.getModifiers().length;
    const { SkyBottomLineCalculator: sky, Measures: line } = this.ParentStaffLine;
    const own = Object.hasOwn(sky, 'getSkyLineMinInRange') ? sky.getSkyLineMinInRange : null;
    const least = sky.getSkyLineMinInRange;
    // The engraver asks for its own bar first, then for the bar before.
    sky.getSkyLineMinInRange = function leaveRoom(from, to) {
      sky.getSkyLineMinInRange = least;
      return least.call(this, from, to) - UNDER_ENDING_NUMBER;
    };
    try {
      add.call(this, ending);
    } finally {
      if (own) sky.getSkyLineMinInRange = own;
      else delete (sky as Partial<typeof sky>).getSkyLineMinInRange;
    }
    const here = voltaOf(this);
    for (let index = line.indexOf(this) - 1; here && index >= 0; index -= 1) {
      const earlier = voltaOf(line[index]);
      if (!earlier) break;
      earlier.y_shift = Math.min(earlier.y_shift, here.y_shift);
    }
    const last = this.stave.getModifiers().at(-1);
    if (!last?.font || last.getCategory() !== 'voltas' || this.stave.getModifiers().length === before) return;
    last.font.size = ENDING_NUMBER;
    if (/\d$/.test(last.number ?? '')) last.number += '.';
    const draw = last.draw;
    last.draw = function drawLower(stave, x) {
      const context = stave.checkContext();
      const write = context.fillText;
      context.fillText = (text, left, y) => write.call(context, text, left, y + ENDING_NUMBER_DOWN);
      try {
        return draw.call(this, stave, x);
      } finally {
        context.fillText = write;
      }
    };
  };
}

/** Lower edge of the number of a line over its staff, in staff spaces: a treble clef reaches 1.4 above it. */
const LINE_NUMBER = -1.6;

/** The number at the beginning of a line stood beside the head of the clef, where an 8 reads as an octave clef. */
function patchLineNumbers({ MusicSheetCalculator }: EngraverModule) {
  const calculator = MusicSheetCalculator.prototype as unknown as { calculateSingleMeasureNumberPlacement(bar: unknown, line: StaffLine, system: MusicSystem, shift?: number): void };
  const place = calculator.calculateSingleMeasureNumberPlacement;
  calculator.calculateSingleMeasureNumberPlacement = function placeAboveClef(bar, line, system, shift) {
    // The first bar has no number, after a pickup either.
    if ((bar as GraphicalMeasure).parentSourceMeasure.getPrintedMeasureNumber() <= 1) return;
    place.call(this, bar, line, system, shift);
    const number = system.MeasureNumberLabels.at(-1);
    if (!number || bar !== line.Measures[0]) return;
    const { RelativePosition: at } = number.PositionAndShape;
    at.y = Math.min(at.y, LINE_NUMBER);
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

interface SlurSide {
  slur: Engraver.Slur & { PlacementXml: unknown };
  placement: unknown;
  staffEntries: GraphicalStaffEntry[];
  calculatePlacement(...args: unknown[]): void;
}

/**
 * A rest of one of two voices keeps off the notes of the other that begin with it, but not off one that still sounds:
 * under a quarter E4 the second eighth rest of voice 2 stood in the staff. MuseScore keeps off that note too.
 */
function patchRestsUnderHeldNotes({ VexFlowConverter }: typeof Engraver) {
  interface Beside { otherVoicePresent: boolean; notesToAvoid: Engraver.GraphicalNote[]; crossStaffNoteLeftOut: boolean }
  const converter = VexFlowConverter as unknown as {
    otherVoicesNextToRest(rest: Engraver.GraphicalNote, entry: Engraver.GraphicalVoiceEntry, wholeMeasure: boolean): Beside;
    restMovesTowardsStaffOfVoice(own: number, other: number, isUpper: boolean, staves: number): boolean;
  };
  const beside = converter.otherVoicesNextToRest;
  converter.otherVoicesNextToRest = function besideHeldNotes(rest, entry, wholeMeasure) {
    const found = beside.call(this, rest, entry, wholeMeasure);
    if (wholeMeasure) return found;
    const own = entry.parentVoiceEntry.ParentVoice.VoiceId;
    const from = entry.parentVoiceEntry.Timestamp.RealValue;
    const staves = rest.sourceNote.ParentStaff.ParentInstrument.Staves.length;
    for (const other of entry.parentStaffEntry.parentMeasure.staffEntries.flatMap((staffEntry) => staffEntry.graphicalVoiceEntries)) {
      const voice = other.parentVoiceEntry.ParentVoice.VoiceId;
      const start = other.parentVoiceEntry.Timestamp.RealValue;
      if (voice === own || start > from - 1e-6 || this.restMovesTowardsStaffOfVoice(own, voice, own === 1 || own === 5, staves)) continue;
      found.notesToAvoid.push(...other.notes.filter(({ sourceNote }) => (
        !sourceNote.isRest() && sourceNote.isVisible() && !sourceNote.IsGraceNote && start + sourceNote.Length.RealValue > from + 1e-6
      )));
    }
    return found;
  };
}

/** The engraver draws no meter behind a pickup that has one, also when it is another: a pickup in 4/4 before bars of 3/4. */
function patchMeterBehindPickup({ MusicSystemBuilder, RhythmInstruction }: EngraverModule) {
  interface Bar { ImplicitMeasure: boolean; RhythmPrinted?: Engraver.RhythmInstruction; measureListIndex: number }
  interface Builder { measureList: GraphicalMeasure[][]; rules: { MinMeasureToDrawIndex: number }; AddInstructionsAtMeasureBegin(first: Engraver.SourceStaffEntry | undefined, measure: GraphicalMeasure, ...rest: unknown[]): number }
  const builder = MusicSystemBuilder.prototype as unknown as Builder;
  const add = builder.AddInstructionsAtMeasureBegin;
  builder.AddInstructionsAtMeasureBegin = function addAnotherMeter(first, measure, ...rest) {
    const meter = first?.Instructions.findLast((sign) => sign instanceof RhythmInstruction) as Engraver.RhythmInstruction | undefined;
    const index = (measure.parentSourceMeasure as unknown as Bar).measureListIndex - 1 - this.rules.MinMeasureToDrawIndex;
    const before = this.measureList[index]?.[0]?.parentSourceMeasure as unknown as Bar | undefined;
    const printed = before?.ImplicitMeasure ? before.RhythmPrinted : undefined;
    if (!before || !printed || !meter || (meter.Rhythm.Numerator === printed.Rhythm.Numerator && meter.Rhythm.Denominator === printed.Rhythm.Denominator)) return add.call(this, first, measure, ...rest);
    before.RhythmPrinted = undefined;
    try { return add.call(this, first, measure, ...rest); } finally { before.RhythmPrinted = printed; }
  };
}

interface PlacedRest { nexPlace?: Engraver.Pitch }

/**
 * A rest with a height of its own (`<display-step>`) was a note for the engraver in many ways: a rest of a whole bar got
 * the value of the bar, and stood at the front. It reads the height here and draws the rest like any other; see `patchWholeRests`.
 */
function patchRestHeights({ VoiceGenerator }: EngraverModule) {
  const reader = VoiceGenerator.prototype as unknown as { addRestNote(...args: unknown[]): PlacedRest & { pitch?: Engraver.Pitch } };
  const add = reader.addRestNote;
  reader.addRestNote = function readHeight(...args) {
    const rest = add.apply(this, args);
    [rest.nexPlace, rest.pitch] = [rest.pitch, undefined];
    return rest;
  };
}

/** The line a height stands on under a clef; 3 is the middle one. The engraver counts octaves from the third one on, but not those of a rest. */
function lineOfHeight(height: Engraver.Pitch, clef: Engraver.ClefInstruction) {
  const steps = [0, 2, 4, 5, 7, 9, 11];
  const count = (pitch: Engraver.Pitch) => pitch.Octave * 7 + steps.indexOf(pitch.FundamentalNote);
  return clef.ClefPitch ? clef.Line + (count(height) - 21 - count(clef.ClefPitch)) / 2 : null;
}

/** A whole rest hangs from the second line from above, also in a bar of 5/4 that it does not fill. The engraver hung it from the middle line there. */
function patchWholeRests({ VexFlowConverter }: EngraverModule) {
  interface Drawn { shiftRestVerticalDisabled?: boolean; isRest(): boolean; getDuration(): string; getKeys(): string[]; getKeyLine(index: number): number; setKeyLine(index: number, line: number): unknown }
  const converter = VexFlowConverter as unknown as { StaveNote(entry: Engraver.GraphicalVoiceEntry): Drawn };
  const make = converter.StaveNote;
  converter.StaveNote = function hangWholeRests(entry) {
    const note = make.call(this, entry);
    const rest = entry.notes[0] as (Engraver.GraphicalNote & { lineShift?: number; staffLine?: number; Clef(): Engraver.ClefInstruction }) | undefined;
    const height = (rest?.sourceNote as PlacedRest | undefined)?.nexPlace;
    const line = height ? lineOfHeight(height, rest!.Clef()) : null;
    if (line != null) {
      note.setKeyLine(0, line);
      note.shiftRestVerticalDisabled = true;
      rest!.staffLine = line;
      return note;
    }
    if (rest?.sourceNote.isRest() && !rest.sourceNote.Pitch && !rest.lineShift && note.getDuration() === 'w' && note.getKeyLine(0) === 3 && rest.sourceNote.ParentStaff.StafflineCount > 2) note.setKeyLine(0, 4);
    return note;
  };
}

/** Whether the notes under a slur have stems in both directions: MuseScore sets it above then. Also over the end of a line. */
function hasMixedStems({ StartNote, EndNote }: Engraver.Slur, { Up, Down }: typeof Engraver.StemDirectionType) {
  if (!StartNote || !EndNote || StartNote.IsGraceNote || EndNote.IsGraceNote) return false;
  const timeOf = (entry: Engraver.VoiceEntry) => entry.ParentSourceStaffEntry.AbsoluteTimestamp.RealValue;
  const entries = StartNote.ParentVoiceEntry.ParentVoice.VoiceEntries;
  const [from, to] = [timeOf(StartNote.ParentVoiceEntry), timeOf(EndNote.ParentVoiceEntry)];
  let [low, high] = [0, entries.length];
  while (low < high) { const middle = (low + high) >> 1; if (timeOf(entries[middle]!) < from) low = middle + 1; else high = middle; }
  const seen = new Set<unknown>();
  for (let index = low; index < entries.length && timeOf(entries[index]!) <= to; index += 1) {
    const entry = entries[index]!;
    if (!entry.IsGrace && !entry.Notes[0]?.isRest() && (entry.StemDirection === Up || entry.StemDirection === Down)) seen.add(entry.StemDirection);
  }
  return seen.size > 1;
}

/** Over words the engraver sets every slur above, through the brackets of triplets. MuseScore sets it at the heads, also there. */
function patchSlurSides({ GraphicalSlur, PlacementEnum, StemDirectionType }: EngraverModule) {
  const curve = GraphicalSlur.prototype as unknown as SlurSide;
  const calculate = curve.calculatePlacement;
  curve.calculatePlacement = function atTheHeads(...args) {
    calculate.apply(this, args);
    if (this.slur.PlacementXml !== PlacementEnum.NotYetDefined || this.staffEntries.some((entry) => entry.parentMeasure.hasMultipleVoices())) return;
    if (hasMixedStems(this.slur, StemDirectionType)) this.placement = PlacementEnum.Above;
    if (this.placement !== PlacementEnum.Above || !this.staffEntries.some((entry) => entry.LyricsEntries.length > 0)) return;
    if (this.staffEntries.every((entry) => entry.graphicalVoiceEntries[0]?.parentVoiceEntry.StemDirection === StemDirectionType.Up)) this.placement = PlacementEnum.Below;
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
 * - it counts a pickup as a bar: see `printed-bar-numbers.ts`;
 * - barlines: see `barline-patches.ts`;
 * - it reads past caesuras, falls and scoops, and past harmonics in tablature: see `note-mark-patches.ts`;
 * - it reads past chord diagrams: see `chord-diagrams.ts`;
 * - it leaves a tuplet of one note without number and in plain time: a dotted quarter that fills a
 *   triplet took one and a half beats and moved the other staves;
 * - it writes "To" at a coda sign that has none, and naturals at every change of key;
 * - it draws a slur from the system before through the clef, the numbers of endings very
 *   small, and the number of a line beside its clef;
 * - it shares out the width of a bar in proportion to the durations: see `note-spacing.ts`;
 * - it puts the last bar before a break of the score on a line of its own where it hardly fits: see `line-fill-patches.ts`;
 * - it writes the sign of a coda after "D.S. al";
 * - it leaves out a "D.S." that has no segno before it, and closes a repeat that has no end;
 * - it bends every tie alike, a long one is flat: see `tie-patches.ts`;
 * - stems of beams and beside grace notes, and the side of a tuplet: see `stem-patches.ts`;
 * - it sets a hairpin between the staves of two players, and words and dynamics over the barline: see `expression-patches.ts`;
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
  patchStems(engraver);
  patchTies(engraver);
  patchNoteSpacing(engraver);
  patchLineFill(engraver);
  patchExpressions(engraver);
  patchDrawnLines(engraver);
  patchLoneTupletNotes(engraver);
  patchRestsUnderHeldNotes(engraver);
  patchLoneCoda(engraver);
  patchLoneRepeats(engraver);
  patchLoneJumps(engraver);
  patchJumpWords(engraver);
  patchHiddenSigns(engraver);
  patchLineNumbers(engraver);
  patchPrintedBarNumbers(engraver);
  patchPlacesInEmptyBars(engraver);
  patchRehearsalMarks(engraver);
  patchRestHeights(engraver);
  patchWholeRests(engraver);
  patchMeterBehindPickup(engraver);
  patchKeyChanges(engraver);
  patchSlurContinuations(engraver);
  patchSlurSides(engraver);
  patchEndingNumbers(engraver);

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
    // The engraver would stretch the whole bar for its narrowest syllable, on top of the room each of them has got.
    const bar = measures.find(Boolean)?.parentSourceMeasure;
    return Math.max(hasRoomForTexts(bar) ? width : widthOf.call(this, measures, width), ...measures.filter(Boolean).map((measure) => widthForChordSymbols(measure, this.rules.ChordSymbolXSpacing)));
  };
  patchChordDiagrams(engraver);
}
