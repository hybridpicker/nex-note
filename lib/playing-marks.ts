// What the score asks of each note that is played: its articulation, the slur it stands under, the
// technique the words above the staff have set ("pizz.", "con sord."). The rendering that makes the sound
// has notes alone, so each of them is led back to its place in the score. Used for the MIDI output.
import type { PlaybackTimeline } from './playback-timeline';
import { slotFor, type ExpressionMap, type ExpressionSlot, type PlayingMark } from './expression-map';
import type { NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from '@/src/score-core/model/types';
import { drumKeyOf } from '@/src/score-core/drums';
import { withRepeatedBars } from '@/src/score-core/measure-repeat';
import { transpositionIn } from '@/src/score-core/query/clipboard';

/** The part of a played note this module reads. */
interface PlayedNote { time: number; duration: number; midi: number; partId?: string }

export interface NotePlan {
  marks: readonly PlayingMark[];
  /** Under a slur, and the slur goes on: the note is held into the next one. */
  bound: boolean;
  /**
   * The rendering writes a tremolo or a trill out as many short notes. A library that has the
   * articulation plays it from one long note: the first carries the length in seconds, the others say `rest`.
   */
  written?: { by: 'tremolo' | 'trill'; seconds: number } | { by: 'tremolo' | 'trill'; rest: true };
}

interface PlacedNote {
  start: number;
  end: number;
  key: number;
  marks: PlayingMark[];
  bound: boolean;
  /** The first note of a tie, which stands for all of them; the note itself without a tie. */
  head: string;
  /** Goes on from the note before; nothing is struck. */
  tied: boolean;
  held?: 'tremolo' | 'trill';
}

const PLAIN: NotePlan = { marks: ['long'], bound: false };
const NEAR = 1e-3;

// ── Words ───────────────────────────────────────────────────────────────────

interface Technique { pluck?: PlayingMark; place?: PlayingMark; mute?: true; stroke?: PlayingMark; flutter?: true }

/** What a word above the staff changes in the way of playing, until another word changes it back. */
export function techniqueAfter(before: Technique, words: string): Technique {
  const text = words.toLowerCase();
  const next = { ...before };
  if (/\barco\b/.test(text)) delete next.pluck;
  if (/\b(ord\b|ordinario|modo ord|nat\b|naturale|normal|gewöhnl|pos\. nat)/.test(text)) { delete next.pluck; delete next.place; delete next.stroke; delete next.flutter; }
  if (/\b(senza|ohne|sans|without)\s+(sord|dämpfer|sourd|mute)|^\s*open\s*$|\bvia sord/.test(text)) delete next.mute;
  else if (/\b(con|mit|avec|with)\s+(sord|dämpfer|sourd|mute)|\bmuted\b|\bmit dpf/.test(text)) next.mute = true;
  if (/\b(snap|bart[oó]k)\b/.test(text)) next.pluck = 'snap-pizzicato';
  else if (/\bpizz/.test(text)) next.pluck = 'pizzicato';
  else if (/\bcol legno/.test(text)) next.pluck = 'col-legno';
  if (/\bsul pont|\bam steg/.test(text)) next.place = 'sul-ponticello';
  else if (/\bsul tasto|\bsulla tastiera|\bam griffbrett|\bflautando/.test(text)) next.place = 'sul-tasto';
  if (/\b(détaché|detache|détache|non leg|sost)/.test(text)) delete next.stroke;
  else if (/\bspicc/.test(text)) next.stroke = 'spiccato';
  else if (/\bstacc/.test(text)) next.stroke = 'staccato';
  else if (/\bmarc/.test(text)) next.stroke = 'marcato';
  else if (/\b(legato|leg\.)/.test(text)) next.stroke = 'legato';
  if (/\b(flz|flutter|frull)/.test(text)) next.flutter = true;
  return next;
}

const techniqueMarks = (technique: Technique): PlayingMark[] => [
  ...(technique.pluck ? [technique.pluck] : []),
  ...(technique.place ? [technique.place] : []),
  ...(technique.mute ? ['con-sordino' as const] : []),
  ...(technique.stroke ? [technique.stroke] : []),
  ...(technique.flutter ? ['tremolo' as const] : []),
];

// ── Signs at the note ───────────────────────────────────────────────────────

const ARTICULATIONS: Readonly<Record<string, readonly PlayingMark[]>> = {
  staccato: ['staccato'], staccatissimo: ['staccatissimo'], spiccato: ['spiccato'], tenuto: ['tenuto'],
  accent: ['accent'], 'strong-accent': ['marcato'],
};

const notationsOf = (event: TimedEvent) => event.preservedXml?.notationChildren?.join('') ?? '';

function signsOf(event: TimedEvent): PlayingMark[] {
  const notations = notationsOf(event);
  const plucked = /<snap-pizzicato[\s/>]/.test(notations);
  const harmonic = /<harmonic[\s/>]/.test(notations) || (event.kind === 'note' && event.guitar?.techniques?.includes('harmonic'));
  return [
    ...(event.articulations ?? []).flatMap((name) => ARTICULATIONS[name] ?? []),
    ...(plucked ? ['snap-pizzicato' as const] : []),
    ...(harmonic ? ['harmonic' as const] : []),
  ];
}

// ── The notes of a part, by bar ─────────────────────────────────────────────

const STEPS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const startOf = (event: TimedEvent) => event.timestampNum / event.timestampDen;
const endOf = (event: TimedEvent) => (event.timestampNum + event.durationDivisions) / event.timestampDen;

function placeStaff(document: ScoreDocumentModel, part: PartNode, staff: StaffNode, bars: Map<number, PlacedNote[]>) {
  const slurEnds = new Map<string, string[]>();
  for (const slur of document.slurs) if (slur.startEventId && slur.stopEventId) slurEnds.set(slur.startEventId, [...slurEnds.get(slur.startEventId) ?? [], slur.stopEventId]);
  const tremolos = new Set(document.tremolos.filter((tremolo) => tremolo.type === 'single' && tremolo.lines === 3).map((tremolo) => tremolo.eventId));
  let technique: Technique = {};
  /** The slurs open in each voice, by the note they end at. */
  const slurs = new Map<number, Set<string>>();
  const trilling = new Set<number>();
  /** Notes tied to the next one, by voice and key. */
  const ties = new Map<string, PlacedNote[]>();

  for (const measure of staff.measures) {
    const transposition = transpositionIn(part, measure).chromatic + (part.capo ?? 0);
    const words = measure.directions.filter((direction) => direction.kind === 'words' && direction.value)
      .map((direction) => ({ at: (direction.timestampNum ?? 0) / (direction.timestampDen || 1), value: direction.value! }))
      .sort((left, right) => left.at - right.at);
    const techniqueAt = (position: number) => words.filter((word) => word.at <= position + NEAR).reduce((state, word) => techniqueAfter(state, word.value), technique);
    const bar = bars.get(measure.measureNumber) ?? [];
    for (const voice of measure.voices) {
      const open = slurs.get(voice.voiceId) ?? new Set<string>();
      slurs.set(voice.voiceId, open);
      const chords = new Map<number, NoteEvent[]>();
      for (const event of voice.events) if (event.kind === 'note' && event.durationDivisions > 0) chords.set(startOf(event), [...chords.get(startOf(event)) ?? [], event]);
      // A slur may begin or end at a grace note; it then counts for the note after it.
      const graces = voice.events.filter((event) => event.kind === 'note' && event.durationDivisions === 0);
      for (const [start, chord] of [...chords].sort(([left], [right]) => left - right)) {
        const together = [...graces.filter((event) => Math.abs(startOf(event) - start) < NEAR), ...chord];
        const wasOpen = open.size > 0;
        for (const event of together) for (const end of slurEnds.get(event.id) ?? []) open.add(end);
        const under = wasOpen || open.size > 0;
        for (const event of together) open.delete(event.id);
        const notations = chord.map(notationsOf).join('');
        const trill = /<trill-mark[\s/>]/.test(notations) || trilling.has(voice.voiceId);
        if (/<trill-mark[\s/>]/.test(notations) && /<wavy-line\b[^>]*type="start"/.test(notations)) trilling.add(voice.voiceId);
        if (/<wavy-line\b[^>]*type="stop"/.test(notations)) trilling.delete(voice.voiceId);
        const tremolo = chord.some((event) => tremolos.has(event.id));
        const marks = [...new Set<PlayingMark>([
          'long',
          ...techniqueMarks(techniqueAt(start)),
          ...chord.flatMap(signsOf),
          ...(under ? ['legato' as const] : []),
          ...(tremolo ? ['tremolo' as const] : []),
          ...(trill ? ['trill' as const] : []),
        ])];
        for (const event of chord) {
          const key = event.unpitched ? drumKeyOf(event, part.drums) : (event.pitch.octave + 1) * 12 + (STEPS[event.pitch.step] ?? 0) + event.pitch.alter + transposition;
          const tie = `${voice.voiceId}:${key}`;
          const before = ties.get(tie) ?? [];
          const placed: PlacedNote = {
            start, end: endOf(event), key, marks, bound: open.size > 0,
            head: before[0]?.head ?? event.id, tied: before.length > 0,
            ...(tremolo ? { held: 'tremolo' as const } : trill ? { held: 'trill' as const } : {}),
          };
          // Whether a tied note is held into the next one is decided at its end.
          for (const other of before) other.bound = placed.bound;
          if (event.tieStart) ties.set(tie, [...before, placed]);
          else ties.delete(tie);
          bar.push(placed);
        }
      }
    }
    technique = techniqueAt(Number.POSITIVE_INFINITY);
    bars.set(measure.measureNumber, bar);
  }
}

function placeNotes(document: ScoreDocumentModel) {
  const parts = new Map<string, Map<number, PlacedNote[]>>();
  const written = withRepeatedBars(document);
  for (const part of written.score.parts) {
    const bars = new Map<number, PlacedNote[]>();
    for (const staff of part.staves) placeStaff(written, part, staff, bars);
    parts.set(part.id, bars);
    if (part.sourcePartId) parts.set(part.sourcePartId, bars);
  }
  return parts;
}

/** The plan of every note of a rendering, in the order of the notes. */
export function planNotes(notes: readonly PlayedNote[], document: ScoreDocumentModel | null | undefined, timeline: Pick<PlaybackTimeline, 'locate'>): NotePlan[] {
  if (!document) return notes.map(() => PLAIN);
  const parts = placeNotes(document);
  /** The notes that write out one tremolo or trill. */
  const groups: Array<{ by: 'tremolo' | 'trill'; notes: number[]; marks: readonly PlayingMark[]; bound: boolean; key: number; pass: number }> = [];
  const current = new Map<string, (typeof groups)[number]>();

  const plans = notes.map((note, index): NotePlan => {
    const { measureNumber, positionWholes, spanIndex } = timeline.locate(note.time + NEAR);
    const covering = (parts.get(note.partId ?? '')?.get(measureNumber) ?? []).filter((placed) => placed.start <= positionWholes + NEAR && placed.end > positionWholes + NEAR);
    const latest = (candidates: PlacedNote[]) => candidates.reduce<PlacedNote | null>((best, placed) => (!best || placed.start > best.start ? placed : best), null);
    const placed = latest(covering.filter((candidate) => candidate.key === note.midi)) ?? latest(covering);
    if (!placed) return PLAIN;
    if (placed.held) {
      const chain = `${note.partId}:${placed.head}`;
      let group = current.get(chain);
      // The same bar played once more is a new note; behind a tie the note goes on in the next bar.
      if (!group || (group.pass !== spanIndex && !placed.tied)) {
        group = { by: placed.held, notes: [], marks: placed.marks, bound: placed.bound, key: placed.key, pass: spanIndex };
        groups.push(group);
        current.set(chain, group);
      }
      group.pass = spanIndex;
      group.notes.push(index);
    }
    return { marks: placed.marks, bound: placed.bound };
  });

  for (const group of groups) {
    const played = group.notes.map((index) => notes[index]!);
    const holder = group.notes.find((index) => notes[index]!.midi === group.key);
    if (holder == null || group.notes.length < 2) continue;
    const end = Math.max(...played.map((note) => note.time + note.duration));
    const width = Math.max(...played.map((note) => Math.abs(note.midi - group.key)));
    const marks = group.by === 'trill' ? [...group.marks, width <= 1 ? 'trill-half' as const : 'trill-whole' as const] : group.marks;
    for (const index of group.notes) {
      plans[index] = { marks, bound: group.bound, written: index === holder ? { by: group.by, seconds: end - notes[index]!.time } : { by: group.by, rest: true } };
    }
  }
  return plans;
}

/** A legato patch goes from note to note only while the first is still held. */
const LEGATO_OVERLAP_SECONDS = 0.03;

/**
 * How a library plays a note: with which articulation, and for how many seconds. Null for a note that is
 * part of a tremolo or trill the library plays by itself.
 */
export function performNote(plan: NotePlan, map: ExpressionMap | null, seconds: number): { slot: ExpressionSlot | null; seconds: number } | null {
  const slot = map ? slotFor(map, plan.marks) : null;
  if (slot && plan.written && slot.marks.some((mark) => mark === plan.written!.by || (plan.written!.by === 'trill' && mark.startsWith('trill-')))) {
    return 'rest' in plan.written ? null : { slot, seconds: plan.written.seconds };
  }
  return { slot, seconds: seconds + (plan.bound && slot?.marks.includes('legato') ? LEGATO_OVERLAP_SECONDS : 0) };
}
