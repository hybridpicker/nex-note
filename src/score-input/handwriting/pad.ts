import type { ScoreCommand } from '@/lib/score-commands';
import { isTabStaff } from '@/src/score-core/guitar-octave';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { DirectionNode, NoteEvent, ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import {
  isPercussionStaffAtMeasure, keyFifthsAlterForStep, resolveClefAtMeasure, resolveKeyFifthsAtMeasure, resolveStaffStepPitch,
} from '@/src/score-input/staff-pitch';
import type { WrittenAccidental } from '@/src/shared/music/accidentals';

import { boundsOf, groupTouchingStrokes, type DrawnStroke } from './gesture';
import { chordTextFromInk, planHandwriting, type HandwritingProblem, type HandwritingRecognizer, type InkChord, type InkEvent, type InkStroke } from './read-handwriting';
import { pencilEdit } from './pencil-edit';
import { thinSlashes, type SlashFlags } from './thick-slash';

/**
 * The writing window: a few empty bars that keep their size while somebody writes. All the ink of a bar is
 * read anew after every stroke, so a sign may be finished late, and nothing reaches the score before
 * it is inserted. Values are in 64ths (a quarter has 16), places in staff spaces from the top line of the staff.
 */
export interface PadHead { pos: number; accidental?: WrittenAccidental }
export interface PadEvent {
  type: 'note' | 'rest' | 'slash';
  base: number;
  dots: number;
  x: number;
  heads: PadHead[];
  stemUp: boolean;
  /** The stem somebody drew on a rhythm slash; a quarter without one has none. */
  stem?: 'up' | 'down';
  /** Events with the same number hang on one beam. */
  beam?: number;
  tie?: boolean;
  /** Somebody corrected it by hand. */
  corrected?: boolean;
  /** The written value of a note of a tuplet, whose `base` is what it lasts. */
  look?: number;
  tuplet?: number;
}
/** A chord symbol; `direction` is the one of the score it comes from. */
export interface PadChord { text: string; x: number; direction?: DirectionNode }
/** A chord symbol somebody changed by hand; `null` takes it away. */
export interface PadChordCorrection { x: number; text: string | null }
export interface PadBar {
  events: PadEvent[];
  chords: PadChord[];
  /** Strokes that no sign explains: they are shown, and nothing is made up for them. */
  unread: number[];
  /** Sum of the values, and what the bar holds. */
  total: number;
  capacity: number;
  /** The bar has music in the score: the ink and the corrections change it, with these commands. */
  edit?: { commands: ScoreCommand[]; problem: HandwritingProblem | null };
  /** Chord symbols of the score that were taken away. */
  removed?: DirectionNode[];
}
/** What the writer says is being written: it settles what the shape alone leaves open. */
export type PadMode = 'auto' | 'notes' | 'slashes';
/** A correction belongs to the sign that stands at its place; `null` takes the sign away. */
export interface PadCorrection { x: number; event: Omit<PadEvent, 'x'> | null }

export const PAD_VALUES = [64, 32, 16, 8, 4, 2] as const;
const TYPES: Record<number, string> = { 64: 'whole', 32: 'half', 16: 'quarter', 8: 'eighth', 4: '16th', 2: '32nd', 1: '64th' };
const ALTER: Record<string, number> = { 'double-sharp': 2, sharp: 1, natural: 0, flat: -1, 'double-flat': -2 };
export const padLength = (event: Pick<PadEvent, 'base' | 'dots'>) => event.base * (event.dots ? 1.5 : 1);
const CORRECTION_REACH = 1;

interface RawEvent { type: PadEvent['type']; base: number; dots: number; x: number; heads?: Array<{ pos?: number; y?: number; accidental?: WrittenAccidental }>; stemUp?: boolean; stem?: 'up' | 'down'; beams?: unknown[]; tie?: boolean; at?: number }

function asPadEvents(raw: RawEvent[]): PadEvent[] {
  const beams: unknown[] = [];
  return raw.map((event) => {
    const heads = (event.heads ?? []).map((head) => ({ pos: head.pos ?? Math.round((head.y ?? 2) * 2), ...(head.accidental ? { accidental: head.accidental } : {}) }));
    const beam = event.beams?.[0];
    if (beam && !beams.includes(beam)) beams.push(beam);
    return {
      type: event.type, base: event.base, dots: event.dots ? 1 : 0, x: event.at ?? event.x, heads: event.type === 'rest' ? [] : heads,
      stemUp: event.stemUp ?? (heads[0]?.pos ?? 4) > 4, ...(event.type === 'slash' && event.stem ? { stem: event.stem } : {}), ...(beam ? { beam: beams.indexOf(beam) } : {}), ...(event.tie ? { tie: true } : {}),
    };
  });
}

const near = <T extends { x: number }>(list: T[], x: number, reach: number) => list.reduce<T | null>((best, entry) => (Math.abs(entry.x - x) < Math.min(reach, best ? Math.abs(best.x - x) : Infinity) ? entry : best), null);

/**
 * A dot behind a note, slash or rest is a tiny mark that stands alone. It is taken out of the ink before the signs
 * are read, so that it is never a part of one, whatever the sign is: a note with a flag, under a beam, or a slash.
 */
function dotsOf(ink: InkStroke[]) {
  const boxes = ink.map((stroke) => boundsOf([stroke]));
  return ink.filter((stroke, index) => {
    const box = boxes[index]!;
    const length = stroke.reduce((sum, [x, y], at) => (at ? sum + Math.hypot(x - stroke[at - 1]![0], y - stroke[at - 1]![1]) : 0), 0);
    if (Math.hypot(box.right - box.x, box.bottom - box.y) > 0.55 || length > 2.5) return false;
    const [x, y] = [(box.x + box.right) / 2, (box.y + box.bottom) / 2];
    // Above the staff it may belong to a letter, and a sign has to stand before it.
    const gap = (other: InkStroke) => Math.min(...other.map(([ox, oy]) => Math.hypot(ox - x, oy - y)));
    return y > -4.5 && ink.every((other, at) => at === index || gap(other) > 0.25) && ink.some((other, at) => at !== index && boxes[at]!.x < x - 0.4 && boxes[at]!.right > x - 3.4 && boxes[at]!.bottom > y - 1.5);
  });
}

/** The sign on the left of a dot that can have it. */
function dotHost(events: PadEvent[], dot: InkStroke) {
  const box = boundsOf([dot]);
  const [x, y] = [(box.x + box.right) / 2, (box.y + box.bottom) / 2];
  const host = [...events].reverse().find((event) => x - event.x > 0.5);
  return host && x - host.x < 3.4 && (host.type === 'note' ? host.heads.some((head) => Math.abs(head.pos / 2 - y) < 1) : y > -0.2 && y < 4.2) ? host : null;
}

function setFlags(events: Array<{ type: string; x: number; base: number }>, flagged: SlashFlags[]) {
  for (const { x, count } of flagged) {
    const slash = near(events, x, 1.2);
    if (slash?.type === 'slash' && slash.base === 16) slash.base >>= count;
  }
}

/** The signs of a bar without music, as the recogniser sees them. */
function readSigns(ink: InkStroke[], capacity: number, recognizer: HandwritingRecognizer, mode: PadMode) {
  const flagged: SlashFlags[] = [];
  const { strokes, source } = mode === 'notes' ? { strokes: ink, source: ink.map((stroke) => [stroke]) } : thinSlashes(ink, flagged);
  const empty = { type: 'rest', base: capacity, dots: 0, x: 1e3, beams: [], strokes: [] };
  const bar = { events: [empty] as RawEvent[], beams: [], ties: [], chords: [] as PadChord[], total: capacity, capacity, mayRunOver: false, writtenUntil: null };
  const edit = pencilEdit(bar, strokes, recognizer) as { lostRaws: InkStroke[]; last: RawEvent | null; did: string[] };
  let events: PadEvent[];
  let unread = edit.lostRaws;
  if (edit.did.includes('write') && edit.last) {
    events = asPadEvents(bar.events.slice(0, bar.events.indexOf(edit.last) + 1));
  } else {
    // More than the bar holds, or nothing the editing rules accept: show what the signs look like one by one.
    const read = recognizer.readBar(strokes, { capacity, complete: false }) as { events: Array<RawEvent & { strokes: Array<{ raw?: InkStroke }> }>; chords: Array<PadChord & { raws: InkStroke[] }> };
    events = asPadEvents(read.events);
    if (read.events.length > 0 || read.chords.length > 0) { bar.chords = read.chords; unread = []; }
  }
  setFlags(events, flagged);
  if (mode === 'slashes') events = events.map((event) => (event.type === 'note' ? { ...event, type: 'slash', heads: [{ pos: 4 }] } : event));
  if (mode === 'notes') events = events.map((event) => (event.type === 'slash' ? { ...event, type: 'note' } : event));
  return { events, chords: bar.chords, unread: unread.flatMap((stroke) => source[strokes.indexOf(stroke)] ?? []) };
}

/** Reads one bar of the window. */
export function readPadBar(ink: InkStroke[], capacity: number, recognizer: HandwritingRecognizer, mode: PadMode = 'auto', corrections: PadCorrection[] = []): PadBar {
  if (ink.length === 0) return { events: [], chords: [], unread: [], total: 0, capacity };
  const dots = dotsOf(ink);
  let read = readSigns(ink, capacity, recognizer, mode);
  let stray: InkStroke[] = [];
  // A dot that came to nothing was taken for a part of a sign: the signs are read without it.
  if (dots.some((dot) => read.unread.includes(dot) || !dotHost(read.events, dot)?.dots)) {
    read = readSigns(ink.filter((stroke) => !dots.includes(stroke)), capacity, recognizer, mode);
    stray = dots.filter((dot) => { const host = dotHost(read.events, dot); if (host) host.dots = 1; return !host; });
  }
  let { events } = read;
  for (const correction of corrections) {
    const found = near(events, correction.x, CORRECTION_REACH);
    if (found) events = events.flatMap((event) => (event !== found ? [event] : correction.event ? [{ ...correction.event, x: event.x, corrected: true }] : []));
  }
  return {
    events, chords: read.chords.map(({ text, x }) => ({ text: chordTextFromInk(text), x })), unread: [...read.unread, ...stray].map((stroke) => ink.indexOf(stroke)),
    total: events.reduce((sum, event) => sum + padLength(event), 0), capacity,
  };
}

/** Every value of a bar gets its share of the width, short ones more than their time. */
function padPlaces(events: TimedEvent[], width: number) {
  const columns: TimedEvent[][] = [];
  for (const event of events) if (event.isChord && columns.length > 0) columns[columns.length - 1]!.push(event); else columns.push([event]);
  const wide = columns.map(([event]) => Math.sqrt(Math.max(event!.durationDivisions, 1e-3)));
  const all = wide.reduce((sum, share) => sum + share, 0);
  const places = new Map<string, number>();
  let share = 0;
  columns.forEach((column, index) => {
    const x = columns.length === 1 && column[0]!.kind === 'rest' ? width / 2 : 2.4 + ((width - 3) * share) / all;
    column.forEach((event) => places.set(event.id, x));
    share += wide[index]!;
  });
  return places;
}

/** A value of another length takes its time from what follows, or leaves rests. */
function resize(events: InkEvent[], index: number, units: number) {
  const rests = (count: number): InkEvent[] => restsFor(count).map((rest) => ({ type: 'rest', ...rest, x: 0, beams: [], strokes: [] }));
  let need = units - padLength(events[index]!);
  const from = events[index]!.x;
  if (need < 0) events.splice(index + 1, 0, ...rests(-need));
  while (need > 0 && events[index + 1]) {
    const next = events[index + 1]!;
    const left = padLength(next) - need;
    need = Math.max(0, -left);
    if (left <= 0) { events.splice(index + 1, 1); continue; }
    const value = next.type === 'rest' ? null : [64, 32, 16, 8, 4, 2].flatMap((base) => [{ base, dots: 1 }, { base, dots: 0 }]).find((entry) => padLength(entry) <= left);
    const rest = rests(left - (value ? padLength(value) : 0));
    events.splice(index + 1, 1, ...(value ? [Object.assign(next, value, value.base >= 16 ? { beams: [] } : {})] : []), ...rest);
  }
  // What is new stands between its neighbours.
  for (let at = index + 1; at < events.length; at += 1) {
    if (events[at]!.x > 0) continue;
    const next = events.findIndex((event, place) => place > at && event.x > 0);
    const before = at > 0 ? events[at - 1]!.x : from;
    events[at]!.x = next < 0 ? before + 2.2 : before + (events[next]!.x - before) / (next - at + 1);
  }
}

/** A bar of the score in the window: what is printed, with the ink and the corrections on it. `null` where the bar is empty. */
export function readPrintedBar(
  document: ScoreDocumentModel, target: PadTarget, width: number, ink: InkStroke[], recognizer: HandwritingRecognizer,
  mode: PadMode = 'auto', corrections: PadCorrection[] = [], chordCorrections: PadChordCorrection[] = [],
): PadBar | null {
  const part = document.score.parts.find((entry) => entry.id === target.corePartId);
  const measure = part?.staves.find((entry) => entry.staffIndex === target.staffIndex)?.measures.find((entry) => entry.measureNumber === target.measureNumber);
  const graces = new Set(document.graceNotes.map((grace) => grace.eventId));
  const events = (measure?.voices.find((voice) => voice.voiceId === target.voiceId)?.events ?? []).filter((event) => event.durationDivisions > 0 && !graces.has(event.id));
  if (!measure || events.every((event) => event.kind === 'rest')) return null;
  const places = padPlaces(events, width);
  // Where only a rest stands there is nothing to rub out: a fat line is a slash.
  const overRest = (stroke: InkStroke) => {
    const box = boundsOf([stroke]);
    const x = (box.x + box.right) / 2;
    const closest = events.reduce((best, event) => (Math.abs(places.get(event.id)! - x) < Math.abs(places.get(best.id)! - x) ? event : best));
    return closest.kind === 'rest' && mode !== 'notes';
  };
  const loose = ink.filter(overRest);
  const flagged: SlashFlags[] = [];
  const thin = thinSlashes(loose, flagged);
  const kept = ink.filter((stroke) => !loose.includes(stroke));
  const strokes = [...kept, ...thin.strokes];
  const sources = new Map<InkStroke, InkStroke[]>(kept.map((stroke) => [stroke, [stroke]]));
  thin.strokes.forEach((stroke, index) => sources.set(stroke, thin.source[index]!));
  const removed: DirectionNode[] = [];
  const plan = planHandwriting(document, { ...target, measureId: measure.id, width, eventX: places }, strokes, recognizer, (bar) => {
    let changed = false;
    for (const { x, count } of flagged) {
      const slash = near(bar.events, x, 1.2);
      if (slash?.type !== 'slash' || slash.source || slash.base !== 16) continue;
      resize(bar.events, bar.events.indexOf(slash), 16 >> count);
      slash.base >>= count;
      changed = true;
    }
    bar.events.forEach((event, index) => {
      if (event.source || !(mode === 'slashes' ? event.type === 'note' : mode === 'notes' && event.type === 'slash')) return;
      bar.events[index] = { ...event, type: mode === 'slashes' ? 'slash' : 'note', heads: [{ pos: 4 }] };
      changed = true;
    });
    for (const { x, event } of corrections) {
      const found = near(bar.events, x, CORRECTION_REACH);
      if (!found) continue;
      changed = true;
      let at = bar.events.indexOf(found);
      const now = event ?? { type: 'rest' as const, base: found.base, dots: found.dots, heads: [], stemUp: false };
      const length = padLength(now);
      if (length !== padLength(found)) resize(bar.events, at, length);
      at = bar.events.indexOf(found);
      if (now.type === found.type && now.type !== 'rest') {
        found.heads = now.heads.map((head, index) => ({ ...found.heads?.[index], pos: head.pos, accidental: head.accidental }));
      } else if (now.type !== found.type) {
        bar.events[at] = { type: now.type, base: now.base, dots: now.dots, x: found.x, beams: [], strokes: [], ...(now.type === 'rest' ? {} : { heads: now.heads.map((head) => ({ ...head })), stemUp: now.stemUp }) };
      }
      if (length !== padLength(found)) Object.assign(bar.events[at]!, { base: now.base, dots: now.dots, ...(now.base >= 16 ? { beams: [] } : {}) });
    }
    for (const { x, text } of chordCorrections) {
      const found = near(bar.chords, x, 1);
      if (!found || found.direction) continue;
      changed = true;
      if (text) found.text = text; else bar.chords.splice(bar.chords.indexOf(found), 1);
    }
    return changed;
  });
  if (!plan.bar) return null;
  const tuplets = document.tuplets.filter((tuplet) => tuplet.eventIds.some((id) => places.has(id)));
  const shown = asPadEvents(plan.bar.events as unknown as RawEvent[]).map((event, index): PadEvent => {
    const source = plan.bar!.events[index]!.source?.[0];
    const tuplet = source && tuplets.find((entry) => entry.eventIds.includes(source.id));
    const look = tuplet && Number(Object.keys(TYPES).find((value) => TYPES[Number(value)] === source.durationType));
    return { ...event, ...(look ? { look } : {}), ...(tuplet && tuplet.eventIds[0] === source.id ? { tuplet: tuplet.actualNotes ?? tuplet.number } : {}) };
  });
  return {
    events: shown, unread: plan.bar.lost.flatMap((stroke) => sources.get(stroke) ?? []).map((stroke) => ink.indexOf(stroke)), total: plan.bar.total, capacity: plan.bar.capacity,
    edit: { commands: plan.commands, problem: plan.problem }, ...correctPrintedChords(plan.bar.chords.map(asPadChord), chordCorrections, removed),
  };
}

const asPadChord = ({ text, x, direction }: InkChord): PadChord => ({ text: direction ? text : chordTextFromInk(text), x, ...(direction ? { direction } : {}) });

function correctPrintedChords(chords: PadChord[], corrections: PadChordCorrection[], removed: DirectionNode[]) {
  const left = chords.flatMap((chord): PadChord[] => {
    const fix = chord.direction && near(corrections, chord.x, 1);
    if (!fix) return [chord];
    if (fix.text) return [{ ...chord, text: fix.text }];
    removed.push(chord.direction!);
    return [];
  });
  return { chords: left, removed };
}

/** The chord symbols of the score over a bar without notes. */
export function printedChordsAt(document: ScoreDocumentModel, target: PadTarget, width: number, corrections: PadChordCorrection[] = []) {
  const part = document.score.parts.find((entry) => entry.id === target.corePartId);
  const capacity = padStaffAt(document, target)?.capacity ?? 64;
  const chords = (part?.staves ?? []).flatMap((staff) => staff.measures.filter((measure) => measure.measureNumber === target.measureNumber)).flatMap((measure) => measure.directions)
    .filter((direction) => direction.kind === 'harmony' && direction.value)
    .map((direction): PadChord => ({ text: direction.value!, direction, x: 1.8 + ((width - 3) * tickOf(direction)) / capacity }));
  return correctPrintedChords(chords, corrections, []);
}
const tickOf = (event: { timestampNum?: number; timestampDen?: number }) => ((event.timestampNum ?? 0) / Math.max(event.timestampDen ?? 1, 1)) * 64;

/** Something is written in the bar that the score does not have yet. */
export const padBarChanged = (bar: PadBar) => (bar.edit ? bar.edit.commands.length > 0 : bar.events.length > 0)
  || Boolean(bar.removed?.length) || bar.chords.some((chord) => (chord.direction ? chord.text !== chord.direction.value : !bar.edit));

/** Where a bar of the window lies, in pixels of the window. */
export interface PadBox { left: number; right: number; staffTop: number; rowTop: number; rowBottom: number }

/** Sorts the strokes into the bars; strokes that touch stay together. Returns their places in `strokes`. */
export function padBarsOf(strokes: DrawnStroke[], boxes: PadBox[], space: number): number[][] {
  const bars: number[][] = boxes.map(() => []);
  for (const group of groupTouchingStrokes(strokes, 0.35 * space)) {
    const box = boundsOf(group);
    const x = (box.x + box.right) / 2;
    const y = (box.y + box.bottom) / 2;
    const away = (at: PadBox) => Math.max(at.left - x, x - at.right, 0) + 4 * Math.max(at.rowTop - y, y - at.rowBottom, 0);
    const index = boxes.reduce((best, entry, at) => (away(entry) < away(boxes[best]!) ? at : best), 0);
    bars[index]?.push(...group.map((stroke) => strokes.indexOf(stroke)));
  }
  return bars.map((bar) => bar.sort((left, right) => left - right));
}

/** A long zigzag over things that are written rubs them out; a filled head is a small one. Returns the strokes that stay, or `null`. */
export function rubOut(strokes: DrawnStroke[], space: number): DrawnStroke[] | null {
  const last = strokes[strokes.length - 1];
  if (!last || strokes.length < 2) return null;
  const box = boundsOf([last]);
  const width = box.right - box.x;
  const diagonal = Math.hypot(width, box.bottom - box.y);
  if (width < 2.2 * space || diagonal < 2.6 * space) return null;
  let turns = 0; let heading = 0; let from = last[0]![0]; let length = 0;
  last.forEach(([x, y], index) => {
    if (index > 0) length += Math.hypot(x - last[index - 1]![0], y - last[index - 1]![1]);
    if (Math.abs(x - from) < 0.6 * space) { if (Math.sign(x - from) === heading) from = x; return; }
    const now = Math.sign(x - from);
    if (heading !== 0 && now !== heading) turns += 1;
    heading = now; from = x;
  });
  if (turns < 3 || length < 2.6 * diagonal) return null;
  const reach = 0.25 * space;
  const covered = (stroke: DrawnStroke) => stroke.filter(([x, y]) => x > box.x - reach && x < box.right + reach && y > box.y - reach && y < box.bottom + reach).length >= 0.5 * stroke.length;
  const stay = strokes.slice(0, -1).filter((stroke) => !covered(stroke));
  return stay.length < strokes.length - 1 ? stay : null;
}

export interface PadTarget { corePartId: string; staffIndex: number; voiceId: number; measureNumber: number }

/** What the staff has at a bar; `null` where writing by hand does not work. */
export function padStaffAt(document: ScoreDocumentModel, target: PadTarget) {
  const part = document.score.parts.find((entry) => entry.id === target.corePartId);
  const staff = part?.staves.find((entry) => entry.staffIndex === target.staffIndex);
  const last = staff?.measures[staff.measures.length - 1];
  // Behind the end of the score the last bar goes on.
  const measure = staff?.measures.find((entry) => entry.measureNumber === target.measureNumber) ?? last;
  const timing = staff && measure ? getEffectiveMeasureTimingFromStaff(staff, { measureId: measure.id }) : null;
  if (!part || !staff || !measure || !timing || isTabStaff(part, staff.staffIndex)) return null;
  const scope = { corePartId: part.id, measureId: measure.id };
  if (isPercussionStaffAtMeasure(document, measure.measureNumber, staff.staffIndex, scope)) return null;
  return {
    capacity: (timing.durationDivisions / timing.divisions) * 16,
    clef: resolveClefAtMeasure(document, measure.measureNumber, staff.staffIndex, scope),
    fifths: resolveKeyFifthsAtMeasure(document, { measureNumber: measure.measureNumber, staffIndex: staff.staffIndex, partId: part.id }),
    exists: measure.measureNumber === target.measureNumber,
  };
}

/** Writing begins at the first bar nobody has written in, or at the first of a full score. */
export function firstEmptyBar(document: ScoreDocumentModel): number {
  const measures = document.score.parts[0]?.staves[0]?.measures ?? [];
  return (measures.find((measure) => measure.voices.every((voice) => voice.events.every((event) => event.kind === 'rest'))) ?? measures[0])?.measureNumber ?? 1;
}

/** Rests that fill a gap, the short ones first, as they stand behind a note. */
function restsFor(units: number): Array<Pick<PadEvent, 'base' | 'dots'>> {
  const rests: Array<Pick<PadEvent, 'base' | 'dots'>> = [];
  for (let left = units; left > 0;) {
    const base = [64, 32, 16, 8, 4, 2, 1].find((value) => value <= left);
    if (!base) break;
    rests.unshift({ base, dots: 0 });
    left -= base;
  }
  return rests;
}

/** The bars as edits of the score; bars without ink stay as they are. Bars behind the end of the score are added. */
export function padCommands(document: ScoreDocumentModel, target: PadTarget, bars: PadBar[]): ScoreCommand[] {
  const commands: ScoreCommand[] = [];
  const end = Math.max(...(document.score.parts[0]?.staves[0]?.measures ?? []).map((measure) => measure.measureNumber));
  const lastWritten = bars.reduce((last, bar, index) => (padBarChanged(bar) ? target.measureNumber + index : last), 0);
  for (let after = end; after < lastWritten; after += 1) commands.push({ type: 'insertMeasureAfter', measureNumber: after });
  bars.forEach((bar, index) => {
    const measureNumber = target.measureNumber + index;
    const at = padStaffAt(document, { ...target, measureNumber });
    if (!at || !padBarChanged(bar)) return;
    for (const direction of bar.removed ?? []) commands.push({ type: 'removeDirection', text: direction.value!, measureNumber, kind: 'harmony', corePartId: target.corePartId, directionId: direction.id } as ScoreCommand);
    for (const { direction, text } of bar.chords) {
      if (direction && text !== direction.value) commands.push({ type: 'setHarmonyAt', value: text, measureNumber, staffIndex: target.staffIndex, timestampNum: tickOf(direction), timestampDen: 64, corePartId: target.corePartId });
    }
    if (bar.edit) { commands.push(...bar.edit.commands); return; }
    const starts: Array<{ x: number; tick: number }> = [];
    if (bar.events.length > 0) {
      const accidentals = new Map<number, number>();
      const timeline: Array<{ sourceStaffIndex: number; sourceVoiceId: number; absStart: number; event: TimedEvent }> = [];
      let tick = 0;
      const written: Array<Partial<PadEvent> & Pick<PadEvent, 'base' | 'dots'>> = [...bar.events, ...restsFor(bar.capacity - bar.total)];
      written.forEach((event, order) => {
        const common = {
          measureNumber, staffIndex: target.staffIndex, voiceId: target.voiceId, timestampNum: tick, timestampDen: 64,
          durationDivisions: padLength(event), durationType: TYPES[event.base]!, isDotted: event.dots > 0,
        };
        const push = (value: unknown) => timeline.push({ sourceStaffIndex: target.staffIndex, sourceVoiceId: target.voiceId, absStart: tick, event: value as TimedEvent });
        if (event.type !== 'note' && event.type !== 'slash') push({ id: `pad:${index}:${order}`, kind: 'rest', isChord: false, ...common });
        else {
          [...event.heads!].sort((left, right) => right.pos - left.pos).forEach((head, tone) => {
            const { step, octave } = resolveStaffStepPitch(event.type === 'slash' ? 4 : head.pos, at.clef);
            const alter = event.type === 'slash' ? 0 : head.accidental ? ALTER[head.accidental]! : accidentals.get(head.pos) ?? keyFifthsAlterForStep(at.fifths, step);
            if (event.type === 'note') accidentals.set(head.pos, alter);
            push({
              id: `pad:${index}:${order}:${tone}`, kind: 'note', isChord: tone > 0, ...common, pitch: { step, octave, alter },
              ...(head.accidental && event.type === 'note' ? { writtenAccidental: head.accidental } : {}),
              ...(event.type === 'slash' ? { notehead: 'slash' as const, ...(event.stem ? { stem: event.stem } : event.base === 16 ? { stem: 'none' as const } : {}) } : {}),
              ...(event.tie ? { tieStart: true } : {}),
            } as NoteEvent);
          });
        }
        if (event.x !== undefined) starts.push({ x: event.x, tick });
        tick += padLength(event);
      });
      commands.push({
        type: 'pasteContent', targetPartId: target.corePartId, targetStaffIndex: target.staffIndex,
        targetOffset: { measureNumber, timestampNum: 0, timestampDen: 64 }, mode: 'overwrite',
        clipboardData: {
          kind: 'score-content', version: 1, sourceDivisions: 16, durationDivisions: tick,
          lanes: [{ sourceStaffIndex: target.staffIndex, sourceVoiceId: target.voiceId }], timeline, noteSpanners: [], timedDirections: [],
        },
      } as ScoreCommand);
    }
    const taken = new Set<number>();
    for (const chord of bar.chords) {
      if (chord.direction) continue;
      const near = starts.length > 0 ? starts.reduce((best, entry) => (Math.abs(entry.x - 0.6 - chord.x) < Math.abs(best.x - 0.6 - chord.x) ? entry : best)).tick : 0;
      const free = [near, ...starts.map((entry) => entry.tick).filter((tick) => tick > near)].find((tick) => !taken.has(tick)) ?? near;
      taken.add(free);
      commands.push({ type: 'setHarmonyAt', value: chord.text, measureNumber, staffIndex: target.staffIndex, timestampNum: free, timestampDen: 64, corePartId: target.corePartId });
    }
  });
  return commands;
}
