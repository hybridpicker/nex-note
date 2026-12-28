import type * as Engraver from 'opensheetmusicdisplay';
import type { GraphicalLabel, GraphicalMeasure, GraphicalStaffEntry } from 'opensheetmusicdisplay';

/*
 * How the width of a bar is shared among its notes. The engraver gives every note its own width and
 * shares the rest by duration: a half note gets four times the extra room of an eighth. MuseScore
 * multiplies the room by 1.5 with every doubling of the duration (`Segment::computeDurationStretch`,
 * `Sid::measureSpacing`), counted from head to head, so that equal notes stand at equal distances
 * unless a sign needs more. The width of a bar follows from the same rule, so that a quarter gets the same
 * room in every bar of a line.
 */

const PER_DOUBLING = 1.5;

/** Where notes begin together: how long until the next ones, and the shortest note that begins there. */
export interface Onset { ticks: number; shortest: number }

/** An eighth note in the ticks of the engraver. */
const EIGHTH_TICKS = 2048;

const stretch = (ticks: number) => PER_DOUBLING ** Math.log2(ticks);

/** The share of each onset. Where another voice comes in before the shortest note ends, it gets a part of that note's share. */
export function weightsOfOnsets(onsets: Onset[]) {
  return onsets.map(({ ticks, shortest }, index) => {
    if (ticks >= shortest) return stretch(ticks);
    const before = onsets[index - 1];
    const whole = before && before.ticks < before.shortest && before.shortest < shortest ? before.shortest : shortest;
    return stretch(whole) * ticks / whole;
  });
}

/** Distances that add up to `room`, by weight, none below its least. Null where the least ones do not fit. */
export function shareOut(least: number[], weights: number[], room: number): number[] | null {
  const free = new Set(least.keys());
  let rest = room;
  for (;;) {
    const total = [...free].reduce((sum, index) => sum + weights[index]!, 0);
    if (rest < 0 || (free.size === 0 && rest > 0.01)) return null;
    const unit = total > 0 ? rest / total : 0;
    const short = [...free].filter((index) => weights[index]! * unit < least[index]!);
    if (short.length === 0) return least.map((value, index) => (free.has(index) ? weights[index]! * unit : value));
    for (const index of short) { free.delete(index); rest -= least[index]!; }
  }
}

/** Two texts over or under the notes `from` and `to`, whose beginnings must lie `need` apart. */
export interface TextPair { from: number; to: number; need: number }

/** As `shareOut`, and wider where two texts would touch. If there is no room for that, the texts are left out. */
export function shareOutWithTexts(least: number[], weights: number[], room: number, pairs: TextPair[]) {
  let distances = shareOut(least, weights, room);
  const wider = [...least];
  for (let round = 0; distances && round < 8; round += 1) {
    const now = distances;
    const tight = pairs.flatMap(({ from, to, need }) => {
      const has = now.slice(from, to).reduce((sum, distance) => sum + distance, 0);
      return has < need - 0.01 ? [{ from, to, factor: need / has }] : [];
    });
    if (!tight.length) break;
    for (const { from, to, factor } of tight) for (let index = from; index < to; index += 1) wider[index] = Math.max(wider[index]!, now[index]! * factor);
    const next = shareOut(wider, weights, room);
    if (!next) break;
    distances = next;
  }
  return distances;
}

/**
 * What an eighth asks for from its head to the next one where the line is not stretched, in staff spaces.
 * MuseScore 4.3 (`MeasureLayout::computeWidth`): a head and 1.2 times the least distance of notes
 * (1.18 + 1.2 * 0.5), times 1.25 where an eighth is the shortest note, which is 2.22. With 2.2 all five jobs
 * break at the same bars as MuseScore's pages.
 */
const EIGHTH = 2.2;

/** The width the notes of a bar ask for before the line is stretched; `eighth` as above, in the unit of `least`. */
export function widthOfNotes(least: number[], weights: number[], pairs: TextPair[], eighth: number) {
  const unit = eighth / stretch(EIGHTH_TICKS);
  const distances = least.map((value, index) => Math.max(value, weights[index]! * unit));
  for (const { from, to, need } of pairs) {
    const has = distances.slice(from, to).reduce((sum, distance) => sum + distance, 0);
    if (has < need) for (let index = from; index < to; index += 1) distances[index]! *= need / has;
  }
  return distances.reduce((sum, distance) => sum + distance, 0);
}

interface Ticks { value(): number }
interface TickContext {
  tContexts: TickContext[];
  getMinTicks(): Ticks | null;
  getWidth(): number;
  getMetrics(): { extraLeftPx: number };
  getX(): number;
  setX(x: number): unknown;
  getCenterAlignedTickables(): Array<{ center_x_shift: number }>;
}
interface Voice { getTickables(): Array<{ getTicks(): Ticks; getTickContext(): TickContext | undefined; shouldIgnoreTicks(): boolean }> }
interface Measure {
  endsWithLineRepetition(): boolean;
  parentSourceMeasure: { endingBarStyleEnum?: number; VerticalMeasureList: Array<(GraphicalMeasure & { vfVoices?: Record<string, Voice> }) | undefined> };
  getVFStave(): { getNoteEndX(): number; getNoteStartX(): number };
}
type FormatVoices = (width: number, measure: Measure) => void;

/** The places in a bar where notes begin, over all its staves, and the end of the bar. The engraver keeps no times with them. */
function onsetsOfBar(measure: Measure) {
  const times = new Map<TickContext, number>();
  let end = 0;
  for (const voice of measure.parentSourceMeasure.VerticalMeasureList.flatMap((staff) => Object.values(staff?.vfVoices ?? {}))) {
    let at = 0;
    for (const note of voice.getTickables()) {
      const context = note.getTickContext();
      if (context && !times.has(context)) times.set(context, at);
      if (!note.shouldIgnoreTicks()) at += note.getTicks().value();
    }
    end = Math.max(end, at);
  }
  return { end, inOrder: [...times].map(([context, at]) => ({ context, at })).sort((left, right) => left.at - right.at) };
}

/** Between two words and between two syllables, where a hyphen stands, in staff spaces. */
const BETWEEN_WORDS = 0.8;
export const BETWEEN_SYLLABLES = 1.2;
/** From the end of the notes of a bar to the first note of the next one, in staff spaces. */
const OVER_THE_BARLINE = 1.3;

/** The verses and the chord symbols of a staff, each a row of texts that begin at their notes. */
function rowsOfTexts(entries: GraphicalStaffEntry[]) {
  const rows = new Map<string, Array<{ entry: GraphicalStaffEntry; label: GraphicalLabel; gap: number }>>();
  const add = (row: string, text: { entry: GraphicalStaffEntry; label: GraphicalLabel; gap: number }) => rows.set(row, [...rows.get(row) ?? [], text]);
  for (const entry of entries) {
    for (const { GraphicalLabel: label, LyricsEntry: { VerseNumber, SyllableIndex, Word } } of entry.LyricsEntries ?? []) {
      add(`verse ${VerseNumber}`, { entry, label, gap: Word && SyllableIndex < Word.Syllables.length - 1 ? BETWEEN_SYLLABLES : BETWEEN_WORDS });
    }
    const chord = entry.graphicalVoiceEntries.length ? entry.graphicalChordContainers?.[0] : undefined;
    if (chord) add('chords', { entry, label: chord.GraphicalLabel, gap: 1 });
  }
  return [...rows.values()];
}

function textPairs(measure: Measure, contexts: TickContext[]): TextPair[] {
  const place = (entry: GraphicalStaffEntry) => entry.graphicalVoiceEntries
    .map((voice) => contexts.indexOf((voice as unknown as { vfStaveNote?: { getTickContext(): TickContext } }).vfStaveNote?.getTickContext() as TickContext))
    .find((index) => index >= 0) ?? -1;
  return measure.parentSourceMeasure.VerticalMeasureList.flatMap((staff) => rowsOfTexts(staff?.staffEntries ?? [])).flatMap((row) => row.flatMap(({ entry, label, gap }, index) => {
    const next = row[index + 1];
    const from = place(entry);
    const need = label.PositionAndShape.Size.width + gap;
    // The last text may reach over the barline, but not to the first one of the next bar.
    if (!next) return from >= 0 && need > OVER_THE_BARLINE ? [{ from, to: contexts.length, need: (need - OVER_THE_BARLINE) * 10 }] : [];
    const to = place(next.entry);
    return from >= 0 && to > from ? [{ from, to, need: need * 10 }] : [];
  }));
}

/** Room for a tie from the system before, in pixels: before the first note there was hardly any. */
const TIE_FROM_BEFORE = 12;

/** A bar at the beginning of a system whose first note goes on from the system before. */
const opensWithTie = (measure: Measure) => measure.parentSourceMeasure.VerticalMeasureList.some((staff) => (
  staff?.ParentStaffLine?.Measures[0] === staff && staff?.staffEntries[0]?.graphicalVoiceEntries.some((voice) => (
    voice.notes.some(({ sourceNote: note }) => note.NoteTie && note.NoteTie.StartNote !== note))
  )
));

/** What the notes of a bar ask for: how much each needs at least, its share, and the texts at them. */
function needsOfBar(measure: Measure) {
  const { end, inOrder } = onsetsOfBar(measure);
  if (!inOrder.length || inOrder[0]!.context.tContexts.length !== inOrder.length) return null;
  const onsets = inOrder.map(({ context, at }, index) => {
    const ticks = (inOrder[index + 1]?.at ?? end) - at;
    return { ticks, shortest: context.getMinTicks()?.value() ?? ticks };
  });
  if (onsets.some(({ ticks, shortest }) => !(ticks > 0) || !(shortest > 0))) return null;
  const contexts = inOrder.map(({ context }) => context);
  const before = contexts.map((context) => context.getMetrics().extraLeftPx);
  const least = contexts.map((context, index) => context.getWidth() - before[index]! + (before[index + 1] ?? 0));
  return { contexts, start: before[0]! + (opensWithTie(measure) ? TIE_FROM_BEFORE : 0), least, weights: weightsOfOnsets(onsets), pairs: textPairs(measure, contexts) };
}
type Needs = NonNullable<ReturnType<typeof needsOfBar>>;

/** How much of the width of a bar only stretches its notes: without it they stand as near as heads, signs and texts allow. */
export function squeezableWidth(bar: object, width: number) {
  const known = widths.get(bar);
  // The engraver made the bar wider for other reasons.
  return known ? Math.max(0, Math.min(width, known.width) - known.least) : 0;
}
const widths = new WeakMap<object, { width: number; least: number }>();
/** A bar whose width already counts what its syllables and chord symbols need. */
export const hasRoomForTexts = (bar: object | undefined) => bar !== undefined && widths.has(bar);

/** Puts the notes at their distances, in a bar that has `width` pixels for them. */
function placeNotes({ contexts, start, least, weights, pairs }: Needs, width: number) {
  const distances = shareOutWithTexts(least, weights, width - start, pairs);
  if (!distances) return;
  let x = start;
  contexts.forEach((context, index) => {
    context.setX(x);
    // A rest of the whole bar stays in the middle of it.
    for (const rest of context.getCenterAlignedTickables()) rest.center_x_shift = width / 2 - x;
    x += distances[index]!;
  });
}

/** The engraver itself keeps this much free at the end of a bar, in pixels. */
const END_OF_BAR = 10;
/** How far a repeat sign reaches into the bar it ends, in pixels. The engraver leaves no room for a barline of several lines. */
const REPEAT_REACHES = 11;

interface Calculator { calculateMeasureXLayout(measures: GraphicalMeasure[]): number }

/**
 * Part of `patchEngraver`. The engraver hands each bar the function that places its notes; ours goes behind it.
 * It does so for the first time while it looks for the width of the bar, before the lines are broken.
 */
export function patchNoteSpacing({ VexFlowMeasure, MusicSheetCalculator, VexFlowMusicSheetCalculator, SystemLinesEnum }: Pick<typeof Engraver, 'VexFlowMeasure' | 'MusicSheetCalculator' | 'VexFlowMusicSheetCalculator' | 'SystemLinesEnum'>) {
  const reach = new Map<number | undefined, number>([[SystemLinesEnum.ThinBold, 9], [SystemLinesEnum.DoubleThin, 4]]);
  const endOfBar = (measure: Measure) => END_OF_BAR + (measure.endsWithLineRepetition() ? REPEAT_REACHES : reach.get(measure.parentSourceMeasure.endingBarStyleEnum) ?? 0);
  /** While the width of a bar is looked for: what was found. */
  let looking: { width: number | null; least: number; end: number } | null = null;
  // The engraver compares these functions to leave out what it has done, so one stays one.
  const spaced = new WeakMap<FormatVoices, FormatVoices>();
  const given = new WeakMap<object, FormatVoices | undefined>();
  Object.defineProperty(VexFlowMeasure.prototype, 'formatVoices', {
    configurable: true,
    get(this: object) { return given.get(this); },
    set(this: object, format: FormatVoices | undefined) {
      if (format && !spaced.has(format)) {
        spaced.set(format, (width, measure) => {
          format(width, measure);
          const needs = needsOfBar(measure);
          if (!needs) return;
          if (looking) {
            looking.width = widthOfNotes(needs.least, needs.weights, needs.pairs, EIGHTH * 10) + needs.start;
            looking.least = widthOfNotes(needs.least, needs.weights, needs.pairs, 0) + needs.start;
            looking.end = endOfBar(measure);
            placeNotes(needs, looking.width);
            return;
          }
          const stave = measure.getVFStave();
          placeNotes(needs, stave.getNoteEndX() - stave.getNoteStartX() - endOfBar(measure));
        });
      }
      given.set(this, format && spaced.get(format));
    },
  });

  const calculator = VexFlowMusicSheetCalculator.prototype as unknown as Calculator;
  const calculate = calculator.calculateMeasureXLayout;
  const { setMeasuresMinStaffEntriesWidth } = MusicSheetCalculator as unknown as { setMeasuresMinStaffEntriesWidth(measures: GraphicalMeasure[], width: number): void };
  calculator.calculateMeasureXLayout = function widthByNotes(measures) {
    const found = { width: null as number | null, least: 0, end: END_OF_BAR };
    looking = found;
    try {
      const regular = calculate.call(this, measures);
      if (found.width === null) return regular;
      const width = (found.width + found.end) / 10;
      setMeasuresMinStaffEntriesWidth(measures, width);
      const bar = measures.find(Boolean)?.parentSourceMeasure;
      if (bar) widths.set(bar, { width, least: (found.least + found.end) / 10 });
      return width;
    } finally {
      looking = null;
    }
  };
}
