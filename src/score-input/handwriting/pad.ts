import type { ScoreCommand } from '@/lib/score-commands';
import { isTabStaff } from '@/src/score-core/guitar-octave';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { NoteEvent, ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import {
  isPercussionStaffAtMeasure, keyFifthsAlterForStep, resolveClefAtMeasure, resolveKeyFifthsAtMeasure, resolveStaffStepPitch,
} from '@/src/score-input/staff-pitch';
import type { WrittenAccidental } from '@/src/shared/music/accidentals';

import { boundsOf, groupTouchingStrokes, type DrawnStroke } from './gesture';
import { chordTextFromInk, type HandwritingRecognizer, type InkStroke } from './read-handwriting';
import { pencilEdit } from './pencil-edit';
import { thinSlashes } from './thick-slash';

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
}
export interface PadChord { text: string; x: number }
export interface PadBar {
  events: PadEvent[];
  chords: PadChord[];
  /** Strokes that no sign explains: they are shown, and nothing is made up for them. */
  unread: number[];
  /** Sum of the values, and what the bar holds. */
  total: number;
  capacity: number;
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

interface RawEvent { type: PadEvent['type']; base: number; dots: number; x: number; heads?: Array<{ pos?: number; y?: number; accidental?: WrittenAccidental }>; stemUp?: boolean; stem?: 'up' | 'down'; beams?: unknown[]; tie?: boolean }

function asPadEvents(raw: RawEvent[]): PadEvent[] {
  const beams: unknown[] = [];
  return raw.map((event) => {
    const heads = (event.heads ?? []).map((head) => ({ pos: head.pos ?? Math.round((head.y ?? 2) * 2), ...(head.accidental ? { accidental: head.accidental } : {}) }));
    const beam = event.beams?.[0];
    if (beam && !beams.includes(beam)) beams.push(beam);
    return {
      type: event.type, base: event.base, dots: event.dots ? 1 : 0, x: event.x, heads: event.type === 'rest' ? [] : heads,
      stemUp: event.stemUp ?? (heads[0]?.pos ?? 4) > 4, ...(event.type === 'slash' && event.stem ? { stem: event.stem } : {}), ...(beam ? { beam: beams.indexOf(beam) } : {}), ...(event.tie ? { tie: true } : {}),
    };
  });
}

/** Reads one bar of the window. */
export function readPadBar(ink: InkStroke[], capacity: number, recognizer: HandwritingRecognizer, mode: PadMode = 'auto', corrections: PadCorrection[] = []): PadBar {
  if (ink.length === 0) return { events: [], chords: [], unread: [], total: 0, capacity };
  const { strokes, source } = mode === 'notes' ? { strokes: ink, source: ink.map((stroke) => [stroke]) } : thinSlashes(ink);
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
  if (mode === 'slashes') events = events.map((event) => (event.type === 'note' ? { ...event, type: 'slash', heads: [{ pos: 4 }] } : event));
  if (mode === 'notes') events = events.map((event) => (event.type === 'slash' ? { ...event, type: 'note' } : event));
  for (const correction of corrections) {
    const near = events.reduce<PadEvent | null>((best, event) => (Math.abs(event.x - correction.x) < Math.min(CORRECTION_REACH, best ? Math.abs(best.x - correction.x) : Infinity) ? event : best), null);
    if (near) events = events.flatMap((event) => (event !== near ? [event] : correction.event ? [{ ...correction.event, x: event.x, corrected: true }] : []));
  }
  return {
    events, chords: bar.chords.map(({ text, x }) => ({ text: chordTextFromInk(text), x })), unread: unread.flatMap((stroke) => source[strokes.indexOf(stroke)] ?? []).map((stroke) => ink.indexOf(stroke)),
    total: events.reduce((sum, event) => sum + padLength(event), 0), capacity,
  };
}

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
  const lastWritten = bars.reduce((last, bar, index) => (bar.events.length > 0 || bar.chords.length > 0 ? target.measureNumber + index : last), 0);
  for (let after = end; after < lastWritten; after += 1) commands.push({ type: 'insertMeasureAfter', measureNumber: after });
  bars.forEach((bar, index) => {
    const measureNumber = target.measureNumber + index;
    const at = padStaffAt(document, { ...target, measureNumber });
    if (!at || (bar.events.length === 0 && bar.chords.length === 0)) return;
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
      const near = starts.length > 0 ? starts.reduce((best, entry) => (Math.abs(entry.x - 0.6 - chord.x) < Math.abs(best.x - 0.6 - chord.x) ? entry : best)).tick : 0;
      const free = [near, ...starts.map((entry) => entry.tick).filter((tick) => tick > near)].find((tick) => !taken.has(tick)) ?? near;
      taken.add(free);
      commands.push({ type: 'setHarmonyAt', value: chord.text, measureNumber, staffIndex: target.staffIndex, timestampNum: free, timestampDen: 64, corePartId: target.corePartId });
    }
  });
  return commands;
}
