import type { ScoreCommand } from '@/lib/score-commands';
import { isTabStaff } from '@/src/score-core/guitar-octave';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { DirectionNode, NoteEvent, ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import {
  isPercussionStaffAtMeasure, keyFifthsAlterForStep, resolveClefAtMeasure, resolveKeyFifthsAtMeasure, resolveStaffStepPitch, topLineDiatonicIndex, diatonicPitchIndex,
} from '@/src/score-input/staff-pitch';
import type { WrittenAccidental } from '@/src/shared/music/accidentals';

import { pencilEdit } from './pencil-edit';
import { createRecognizer } from './recognizer';
import { thinSlashes } from './thick-slash';

/** A place in staff spaces: x from the left edge of the bar, y from the top line of the staff down. */
export type InkPoint = [x: number, y: number];
export type InkStroke = InkPoint[];

/** Where the drawing has the bar somebody wrote in. */
export interface HandwritingBar {
  corePartId: string;
  staffIndex: number;
  measureId: string;
  measureNumber: number;
  voiceId: number;
  /** Width of the bar and the places of its notes and rests by event id, in staff spaces. */
  width: number;
  eventX: ReadonlyMap<string, number>;
  /** Where the last writing by hand in this bar ended: the next one goes on there. */
  resume?: HandwritingEnd | null;
}

/** The end of what was written, in 64ths, and the rhythm before it: after an undo it does not count. */
export interface HandwritingEnd { measureId: string; tick: number; rhythm: string }

export type HandwritingProblem = 'nothing-read' | 'partly-read' | 'tablature' | 'percussion' | 'tuplet' | 'no-room' | 'no-bar';

export interface HandwritingPlan {
  /** One undo step; empty when nothing was understood. */
  commands: ScoreCommand[];
  /** Why nothing, or not everything, was written. */
  problem: HandwritingProblem | null;
  /** The music goes on in the next bar. */
  runsOver: boolean;
  end: HandwritingEnd | null;
  /** The bar as it is now, every sign where it was printed or written, and the strokes nothing came of. */
  bar?: { events: InkEvent[]; chords: InkChord[]; total: number; capacity: number; lost: InkStroke[] };
}

/** Changes the bar after the ink was read and before it becomes edits of the score. */
export type HandwritingCorrection = (bar: { events: InkEvent[]; chords: InkChord[] }) => boolean;

export type HandwritingRecognizer = ReturnType<typeof createRecognizer>;

let loading: Promise<HandwritingRecognizer> | null = null;

/** The networks are half a megabyte: they are fetched when somebody first writes by hand. */
export function loadHandwritingRecognizer(): Promise<HandwritingRecognizer> {
  loading ??= Promise.all([import('./signs-model.json'), import('./letters-model.json')])
    .then(([signs, letters]) => createRecognizer(signs.default, letters.default))
    .catch((error) => { loading = null; throw error; });
  return loading;
}

/** Units of the recogniser: 64ths, so a quarter note has 16. */
const QUARTER = 16;
const TYPES: Record<number, string> = { 64: 'whole', 32: 'half', 16: 'quarter', 8: 'eighth', 4: '16th', 2: '32nd', 1: '64th' };
const ALTER: Record<string, number> = { 'double-sharp': 2, sharp: 1, natural: 0, flat: -1, 'double-flat': -2 };

interface InkHead { pos: number; accidental?: WrittenAccidental; note?: NoteEvent; printed?: { pos: number; accidental?: WrittenAccidental } }
export interface InkEvent {
  type: 'note' | 'rest' | 'slash';
  base: number;
  dots: number;
  x: number;
  heads?: InkHead[];
  beams: unknown[];
  strokes: unknown[];
  stem?: 'up' | 'down';
  stemUp?: boolean;
  tie?: boolean;
  /** Where the pencil wrote it, before the bar was spaced anew. */
  at?: number;
  /** The events of the score this one was printed from: a chord has several. */
  source?: TimedEvent[];
}
export interface InkChord { text: string; name: string; x: number; direction?: DirectionNode }

const unitsOf = (event: InkEvent) => event.base * (event.dots ? 1.5 : 1);

/** "CT7", "FH7", "Co7" and "Cj7" of the recogniser as the score writes them. */
export function chordTextFromInk(text: string) {
  return text
    .replace(/^([A-G][b#]?)(?:-|mi(?!n)|min(?=6))/, '$1m')
    .replace(/^([A-G][b#]?)(?:m|min)\(?(?:T|maj|M)7?\)?(?=$|\/|[b#(])/, '$1m(maj7)')
    .replace(/^([A-G][b#]?)(?:T|j|M(?=11))(?=9|11|13)/, '$1maj')
    .replace(/^([A-G][b#]?)(?:T7?|j7)/, '$1maj7')
    .replace(/^([A-G][b#]?)H9/, '$1m9b5')
    .replace(/^([A-G][b#]?)H7?/, '$1m7b5')
    .replace(/^([A-G][b#]?)o/, '$1dim')
    .replace(/^([A-G][b#]?)(?:7\+|\+7)/, '$1aug7')
    .replace(/^([A-G][b#]?)\+/, '$1aug');
}

/** The accidental that has to stand before a note, from what is written before it in the bar. */
function contextAlter(earlier: Map<number, number>, pos: number, step: string, fifths: number) {
  return earlier.get(pos) ?? keyFifthsAlterForStep(fifths, step);
}

export function planHandwriting(
  document: ScoreDocumentModel,
  place: HandwritingBar,
  strokes: InkStroke[],
  recognizer: HandwritingRecognizer,
  correct?: HandwritingCorrection,
): HandwritingPlan {
  let shown: HandwritingPlan['bar'];
  const nothing = (problem: HandwritingProblem | null): HandwritingPlan => ({ commands: [], problem, runsOver: false, end: null, ...(shown ? { bar: shown } : {}) });
  const part = document.score.parts.find((entry) => entry.id === place.corePartId);
  const staff = part?.staves.find((entry) => entry.staffIndex === place.staffIndex);
  const measure = staff?.measures.find((entry) => entry.id === place.measureId);
  const timing = staff && measure ? getEffectiveMeasureTimingFromStaff(staff, { measureId: measure.id }) : null;
  if (!part || !staff || !measure || !timing) return nothing('no-bar');
  if (isTabStaff(part, staff.staffIndex)) return nothing('tablature');
  const scope = { corePartId: part.id, measureId: measure.id };
  if (isPercussionStaffAtMeasure(document, measure.measureNumber, staff.staffIndex, scope)) return nothing('percussion');

  const { divisions } = timing;
  const capacity = (timing.durationDivisions / divisions) * QUARTER;
  const fifths = resolveKeyFifthsAtMeasure(document, { measureNumber: measure.measureNumber, staffIndex: staff.staffIndex, partId: part.id });
  const clefAt = (tick: number) => resolveClefAtMeasure(document, measure.measureNumber, staff.staffIndex, { ...scope, timestampNum: tick, timestampDen: QUARTER * 4 });
  const positionOf = (note: NoteEvent, tick: number) => topLineDiatonicIndex(clefAt(tick)) - diatonicPitchIndex(note.pitch.step, note.pitch.octave);

  // The bar as it is printed.
  const graces = new Set(document.graceNotes.map((grace) => grace.eventId));
  const tupletIds = new Set(document.tuplets.flatMap((tuplet) => tuplet.eventIds));
  const voice = measure.voices.find((entry) => entry.voiceId === place.voiceId);
  const tickOf = (event: { timestampNum?: number; timestampDen?: number }) => ((event.timestampNum ?? 0) / Math.max(event.timestampDen ?? 1, 1)) * QUARTER * 4;
  const printed: InkEvent[] = [];
  const before: Array<{ event: InkEvent; tick: number; units: number }> = [];
  const accidentals = new Map<number, number>();
  const timed = (voice?.events ?? []).filter((event) => event.durationDivisions > 0 && !graces.has(event.id));
  for (const source of timed) {
    const tick = tickOf(source);
    const last = before[before.length - 1];
    if (source.isChord && last?.event.type === 'note' && source.kind === 'note') {
      const pos = positionOf(source, tick);
      last.event.heads!.push({ pos, accidental: source.writtenAccidental, note: source, printed: { pos, accidental: source.writtenAccidental } });
      last.event.source!.push(source);
      continue;
    }
    const units = (source.durationDivisions / divisions) * QUARTER;
    const plain = TYPES[units] ? { base: units, dots: 0 } : TYPES[units / 1.5] ? { base: units / 1.5, dots: 1 } : { base: units, dots: 0 };
    const x = place.eventX.get(source.id) ?? Number.NaN;
    const event: InkEvent = { type: 'rest', ...plain, x, beams: [], strokes: [], source: [source] };
    if (source.kind === 'note') {
      const pos = source.notehead === 'slash' ? 4 : positionOf(source, tick);
      event.type = source.notehead === 'slash' ? 'slash' : 'note';
      event.heads = [{ pos, accidental: source.writtenAccidental, note: source, printed: { pos, accidental: source.writtenAccidental } }];
      event.stemUp = source.stem === 'up' ? true : source.stem === 'down' ? false : pos > 4;
      if (source.stem === 'up' || source.stem === 'down') event.stem = source.stem;
    }
    printed.push(event);
    before.push({ event, tick, units });
  }
  if (printed.length === 0) printed.push({ type: 'rest', base: capacity, dots: 0, x: Number.NaN, beams: [], strokes: [] });
  // A place the drawing does not know lies between its neighbours, by time.
  const known = before.filter(({ event }) => Number.isFinite(event.x));
  const xAtTick = (tick: number) => {
    const left = [...known].reverse().find((entry) => entry.tick <= tick);
    const right = known.find((entry) => entry.tick >= tick);
    const from = left ? { tick: left.tick, x: left.event.x } : { tick: 0, x: 1.5 };
    const to = right ? { tick: right.tick, x: right.event.x } : { tick: capacity, x: place.width };
    return to.tick === from.tick ? from.x : from.x + ((to.x - from.x) * (tick - from.tick)) / (to.tick - from.tick);
  };
  printed.forEach((event, index) => { if (!Number.isFinite(event.x)) event.x = xAtTick(before[index]?.tick ?? 0); });

  const beams: Array<{ up: boolean }> = [];
  for (const group of document.beams) {
    const members = printed.filter((event) => event.source?.some((source) => group.eventIds.includes(source.id)) && event.base < QUARTER);
    if (members.length < 2) continue;
    for (let value = 8; value >= 2; value /= 2) {
      const level = members.filter((event) => event.base <= value);
      if (level.length === 0) break;
      const beam = { up: members[0]!.stemUp ?? false };
      beams.push(beam);
      level.forEach((event) => event.beams.push(beam));
    }
  }
  const harmonies = part.staves
    .flatMap((entry) => entry.measures.filter((candidate) => candidate.measureNumber === measure.measureNumber))
    .flatMap((entry) => entry.directions)
    .filter((direction) => direction.kind === 'harmony' && direction.value);
  const chords: InkChord[] = harmonies.map((direction) => ({ text: direction.value!, name: direction.value!, x: xAtTick(tickOf(direction)) - 0.6, direction }));

  // The score joins rests that follow each other: only their sum up to `end` counts.
  const rhythmUntil = (events: Array<{ event: InkEvent; tick: number; units: number }>, end: number) => {
    const rhythm: Array<{ type: string; units: number }> = [];
    for (const { event, tick, units } of events.filter((entry) => entry.tick < end)) {
      const previous = rhythm[rhythm.length - 1];
      const length = event.type === 'rest' ? Math.min(units, end - tick) : units;
      if (event.type === 'rest' && previous?.type === 'rest') previous.units += length; else rhythm.push({ type: event.type, units: length });
    }
    return rhythm.map((entry) => `${entry.type}${entry.units}`).join(' ');
  };
  const resume = place.resume?.measureId === measure.id && place.resume.rhythm === rhythmUntil(before.length > 0 ? before : [{ event: printed[0]!, tick: 0, units: capacity }], place.resume.tick) ? place.resume.tick : null;
  const inBar = printed.flatMap((event, index): InkEvent[] => {
    const from = before[index]?.tick ?? 0;
    if (resume === null || event.type !== 'rest' || resume <= from || resume >= from + unitsOf(event)) return [event];
    // A rest that was written by hand and joined with the empty rest of the bar: the next value begins inside it.
    const next = printed[index + 1]?.x ?? Math.max(place.width - 1, event.x + 2);
    const pieces = (units: number) => { const parts: number[] = []; for (let left = units; left > 0;) { const part = Object.keys(TYPES).map(Number).reverse().find((value) => value <= left); if (!part) break; parts.unshift(part); left -= part; } return parts; };
    const parts = [...pieces(resume - from), ...pieces(from + unitsOf(event) - resume)];
    return parts.map((base, place) => ({ type: 'rest', base, dots: 0, x: event.x + ((next - event.x) * place) / parts.length, beams: [], strokes: [] }));
  });
  const bar = { events: inBar, beams, ties: [] as unknown[], chords: [...chords], total: capacity, capacity, mayRunOver: true, writtenUntil: resume };
  // In an empty bar there is nothing to rub out: a fat line is a slash.
  const ink = before.every(({ event }) => event.type === 'rest') ? thinSlashes(strokes).strokes : strokes;
  const printedX = new Map(printed.map((event) => [event, event.x]));
  const result = (ink.length > 0 ? pencilEdit(bar, ink, recognizer) : { did: [], lost: 0, lostRaws: [], last: null }) as { did: string[]; lost: number; lostRaws: InkStroke[]; last: InkEvent | null };
  if (correct) {
    // Nothing moves while somebody writes: what was printed stays, and what was written stands on its ink.
    const places = bar.events.map((event) => event.at ?? printedX.get(event) ?? null);
    bar.events.forEach((event, index) => {
      const before = index > 0 ? bar.events[index - 1]!.x : -1;
      const next = places.findIndex((x, at) => at > index && x !== null);
      const to = next < 0 ? Math.max(place.width - 0.5, before + 2) : places[next]!;
      event.x = Math.max(places[index] ?? before + (to - before) / ((next < 0 ? places.length : next) - index + 1), before + 0.9);
    });
    if (correct(bar)) result.did.push('correct');
    shown = { events: [...bar.events], chords: [...bar.chords], total: bar.events.reduce((sum, event) => sum + unitsOf(event), 0), capacity, lost: result.lostRaws };
    if (ink.length === 0 && result.did.length === 0) return nothing(null);
  }

  if (result.did.length === 0) return nothing('nothing-read');

  // What changed, as edits of the score.
  const commands: ScoreCommand[] = [];
  const written = bar.events as InkEvent[];
  let tick = 0;
  const after = written.map((event) => { const at = tick; tick += unitsOf(event); return { event, tick: at, units: unitsOf(event) }; });
  const total = Math.max(tick, capacity);
  const endOfWriting = (): HandwritingEnd | null => {
    const last = after.find((entry) => entry.event === result.last);
    const end = last ? last.tick + last.units : capacity;
    return end < capacity ? { measureId: measure.id, tick: end, rhythm: rhythmUntil(after, end) } : null;
  };
  const stands = (index: number, old: number) => {
    const now = after[index]; const was = before[old];
    return Boolean(now && was && now.event === was.event && Math.abs(now.tick - was.tick) < 1e-6 && Math.abs(now.units - was.units) < 1e-6
      && (now.event.type === 'rest') === (was.event.source![0]!.kind === 'rest'));
  };
  let start = 0;
  while (start < after.length && start < before.length && stands(start, start)) start += 1;
  let end = 0;
  while (end < after.length - start && end < before.length - start && stands(after.length - 1 - end, before.length - 1 - end)) end += 1;
  // A deleted note alone needs no new rhythm.
  const sameRhythm = after.length === before.length && after.every((entry, index) => (
    entry.event === before[index]!.event && entry.units === before[index]!.units && (entry.event.type === 'rest' || before[index]!.event.source![0]!.kind === 'note')
  ));

  const headPitch = (head: InkHead, at: number) => {
    const { step, octave } = resolveStaffStepPitch(head.pos, clefAt(at));
    const same = head.note && head.printed && head.printed.pos === head.pos && head.printed.accidental === head.accidental;
    const alter = same ? head.note!.pitch.alter : head.accidental ? ALTER[head.accidental]! : contextAlter(accidentals, head.pos, step, fifths);
    accidentals.set(head.pos, alter);
    return { step, octave, alter, same: Boolean(same) };
  };
  const locator = (source: TimedEvent) => ({
    coreEntityId: source.id,
    coreMeasureId: measure.id,
    corePartId: part.id,
    measureNumber: measure.measureNumber,
    staffIndex: staff.staffIndex,
    voiceId: source.voiceId,
    timestampNum: source.timestampNum,
    timestampDen: source.timestampDen,
    ...(source.kind === 'note' ? { step: source.pitch.step, octave: source.pitch.octave, alter: source.pitch.alter } : {}),
  });

  const timeline: Array<{ sourceStaffIndex: number; sourceVoiceId: number; absStart: number; event: TimedEvent }> = [];
  const regionStart = sameRhythm ? after.length : start;
  const regionEnd = sameRhythm ? after.length : after.length - end;
  if (regionEnd > regionStart || (!sameRhythm && before.length - end > start)) {
    const touched = before.slice(start, before.length - end);
    if (touched.some(({ event }) => event.source?.some((source) => tupletIds.has(source.id)))) return nothing('tuplet');
    if (after.slice(regionStart, regionEnd).some(({ event }) => !TYPES[event.base])) return nothing('no-room');
  }
  after.forEach(({ event, tick: at, units }, index) => {
    const inRegion = index >= regionStart && index < regionEnd;
    const heads = event.type === 'rest' ? [] : event.heads!.map((head) => ({ head, ...headPitch(head, at) }));
    if (!inRegion) {
      if (event.type === 'rest') {
        event.source?.filter((source) => source.kind === 'note').reverse().forEach((source) => commands.push({ type: 'deleteNote', ...locator(source) } as ScoreCommand));
        return;
      }
      for (const { head, step, octave, alter, same } of heads) {
        if (event.type === 'note' && head.note && !same) commands.push({ type: 'changeNotePitch', ...locator(head.note), step, octave, alter, ...(head.accidental ? { writtenAccidental: head.accidental } : {}) } as ScoreCommand);
      }
      const source = event.source?.[0];
      if (event.type === 'slash' && source && event.stem && event.stem !== source.stem) commands.push({ type: 'setNoteStyle', ...locator(source), notehead: 'slash', stem: event.stem } as ScoreCommand);
      return;
    }
    const common = {
      measureNumber: measure.measureNumber,
      staffIndex: staff.staffIndex,
      voiceId: place.voiceId,
      timestampNum: at,
      timestampDen: QUARTER * 4,
      durationDivisions: units,
      durationType: TYPES[event.base],
      isDotted: event.dots > 0,
    };
    const push = (value: TimedEvent) => timeline.push({ sourceStaffIndex: staff.staffIndex, sourceVoiceId: place.voiceId, absStart: at - after[regionStart]!.tick, event: value });
    if (event.type === 'rest') {
      push({ id: `ink:${index}`, kind: 'rest', isChord: false, ...common });
      return;
    }
    // The root of a chord comes first; the events of the model that stay keep their marks.
    [...heads].sort((left, right) => right.head.pos - left.head.pos).forEach(({ head, step, octave, alter }, order) => {
      const kept = head.note ? { ...head.note, dotCount: undefined } : null;
      push({
        ...kept,
        id: kept?.id ?? `ink:${index}:${order}`,
        kind: 'note',
        isChord: order > 0,
        ...common,
        pitch: { step, octave, alter },
        ...(head.accidental ? { writtenAccidental: head.accidental } : { writtenAccidental: undefined }),
        ...(event.type === 'slash' ? { notehead: 'slash' as const, ...(event.stem ? { stem: event.stem } : event.base < QUARTER ? {} : { stem: 'none' as const }) } : {}),
        ...(event.tie ? { tieStart: true } : {}),
      } as NoteEvent);
    });
  });
  if (timeline.length > 0) {
    const from = after[regionStart]!.tick;
    commands.push({
      type: 'pasteContent',
      targetPartId: part.id,
      targetStaffIndex: staff.staffIndex,
      targetOffset: { measureNumber: measure.measureNumber, timestampNum: from, timestampDen: QUARTER * 4 },
      mode: 'overwrite',
      clipboardData: {
        kind: 'score-content',
        version: 1,
        sourceDivisions: QUARTER,
        durationDivisions: after[regionEnd - 1]!.tick + after[regionEnd - 1]!.units - from,
        lanes: [{ sourceStaffIndex: staff.staffIndex, sourceVoiceId: place.voiceId }],
        timeline,
        noteSpanners: [],
        timedDirections: [],
      },
    } as ScoreCommand);
  }

  // Chord symbols stand over the note or rest nearest to where they begin.
  const left = bar.chords as InkChord[];
  const taken = new Set<number>();
  for (const chord of left.filter((entry) => !entry.direction)) {
    const near = after.reduce((best, entry) => (Math.abs(entry.event.x - 0.6 - chord.x) < Math.abs(best.event.x - 0.6 - chord.x) ? entry : best), after[0]!);
    const free = after.find((entry) => entry.tick >= near.tick && !taken.has(entry.tick)) ?? near;
    taken.add(free.tick);
    if (free.tick >= total) continue;
    commands.push({
      type: 'setHarmonyAt', value: chordTextFromInk(chord.text), measureNumber: measure.measureNumber, staffIndex: staff.staffIndex,
      timestampNum: free.tick, timestampDen: QUARTER * 4, corePartId: part.id,
    });
  }
  for (const { direction } of chords) {
    if (!direction || left.some((entry) => entry.direction === direction) || taken.has(tickOf(direction))) continue;
    commands.unshift({ type: 'removeDirection', text: direction.value!, measureNumber: direction.measureNumber, kind: 'harmony', corePartId: part.id, directionId: direction.id });
  }

  // A stem drawn to a note that has one already is read, and changes nothing.
  if (commands.length === 0 && result.did.length > 0 && result.lost === 0 && result.did.every((did) => did === 'stem')) return nothing(null);
  if (commands.length === 0 && result.did.every((did) => did === 'correct')) return nothing(null);
  if (commands.length === 0) return nothing(result.did.includes('no room') ? 'no-room' : 'nothing-read');
  return { commands, problem: result.did.includes('no room') ? 'no-room' : result.lost > 0 ? 'partly-read' : null, runsOver: tick > capacity, end: endOfWriting(), ...(shown ? { bar: shown } : {}) };
}
