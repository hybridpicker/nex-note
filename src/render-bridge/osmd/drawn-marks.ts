import type * as Engraver from 'opensheetmusicdisplay';
import type {
  AbstractGraphicalExpression, GraphicalContinuousDynamicExpression, GraphicalInstantaneousDynamicExpression, GraphicalInstantaneousTempoExpression, GraphicalMeasure, GraphicalStaffEntry,
  GraphicalUnknownExpression, Note, OpenSheetMusicDisplay, Staff,
} from 'opensheetmusicdisplay';

import { isLineEnd } from '@/src/score-core/span-ends';
import type { DirectionNode, ScoreDocumentModel } from '@/src/score-core/model/types';
import { signAt } from '@/src/score-core/signs';

/*
 * What a click on a mark or a text of the page means (FB11, FB14, FB17 of
 * docs/first-class-editor-ledger.md). The engraver keeps the SVG node of every mark beside the bar,
 * staff and beat it was read from, so a drawn mark leads to its direction in the document without
 * comparing what is written there: the page shows `B♭7` where the document holds `Bb7`.
 */

export type DrawnMarkKind = 'dynamics' | 'wedge' | 'words' | 'harmony' | 'slur' | 'rehearsal' | 'tempo' | 'segno' | 'coda' | 'lyric' | 'fingering' | 'pedal' | 'octave-shift' | DrawnSignKind;
/** Signs of the bar, which are no directions: see `signs.ts`. */
type DrawnSignKind = 'time' | 'key' | 'clef' | 'barline' | 'ending';
/** The lines of the heading that the document holds and the page draws. */
export type HeadingField = 'title' | 'subtitle' | 'composer';

/** One direction of the document, as the selection and the commands name it. */
export interface ScoreMark {
  kind: string;
  directionId: string;
  text: string;
  corePartId: string;
  measureId: string;
  measureNumber: number;
  staffIndex: number;
  /** Of a syllable or a finger: the note it belongs to. */
  note?: { eventId: string; voiceId: number; timestampNum: number; timestampDen: number; verse?: number };
}

export interface DrawnMark {
  kind: DrawnMarkKind;
  partId: string;
  staffIndex: number;
  measureNumber: number;
  /** Onset in the bar, as a share of a whole note. */
  onset: number;
  text: string;
  elements: SVGElement[];
  /** Which one of its kind and text in the bar, or on the beat, counted from 0. */
  nth?: number;
  /** Of a syllable. */
  verse?: number;
  /** How far along the text the pointer is, from 0 to 1. */
  along?: number;
  /** Of a sign: whether it stands at the end of its bar, where the next one is prepared. */
  atEnd?: boolean;
  /** Of a slur: the voice of its first note, and where its last note stands. */
  slur?: { voiceId: number; stopMeasureNumber: number; stopOnset: number };
}

interface Box { left: number; top: number; right: number; bottom: number }

const elementOf = (node: Node | null | undefined): SVGElement[] => (node instanceof SVGElement ? [node] : []);
const barNumber = (measure: { MeasureNumberXML?: number; MeasureNumber?: number } | null | undefined) => (
  measure?.MeasureNumberXML ?? measure?.MeasureNumber ?? 0
);

function staffOf(staff: Staff) {
  return { partId: staff.ParentInstrument.IdString, staffIndex: staff.ParentInstrument.Staves.indexOf(staff) + 1 };
}

function ofExpression(expression: AbstractGraphicalExpression, staff: Staff): DrawnMark | null {
  const at = (multi: { Timestamp: { RealValue: number }; SourceMeasureParent: { MeasureNumberXML?: number } } | undefined) => (
    multi ? { ...staffOf(staff), measureNumber: barNumber(multi.SourceMeasureParent), onset: multi.Timestamp.RealValue } : null
  );
  const instantaneous = (expression as GraphicalInstantaneousDynamicExpression).InstantaneousDynamic;
  if (instantaneous) {
    const place = at(instantaneous.ParentMultiExpression);
    return place && { kind: 'dynamics', ...place, text: instantaneous.DynamicExpression, elements: elementOf(expression.Label?.SVGNode) };
  }
  const continuous = (expression as GraphicalContinuousDynamicExpression).ContinuousDynamic;
  if (continuous) {
    const place = at(continuous.StartMultiExpression);
    if (!place) return null;
    return continuous.Label
      ? { kind: 'words', ...place, text: continuous.Label, elements: elementOf(expression.Label?.SVGNode) }
      : { kind: 'wedge', ...place, text: '', elements: (expression as GraphicalContinuousDynamicExpression).Lines.flatMap((line) => elementOf(line.SVGElement)) };
  }
  const tempo = (expression as GraphicalInstantaneousTempoExpression).SourceExpression as { ParentMultiTempoExpression?: { Timestamp: { RealValue: number }; SourceMeasureParent: { MeasureNumberXML?: number } } } | undefined;
  const place = at(tempo?.ParentMultiTempoExpression ?? (expression as GraphicalUnknownExpression).sourceMultiExpression);
  return place && { kind: 'words', ...place, text: expression.Label?.Label?.text ?? '', elements: elementOf(expression.Label?.SVGNode) };
}

/** A slur over a line break is drawn in pieces; each of them stands for the whole slur. */
function ofSlur(start: Note | undefined, stop: Note | undefined, elements: SVGElement[]): DrawnMark | null {
  if (!start || !stop || !elements.length || start.IsGraceNote || stop.IsGraceNote) return null;
  const onset = (note: Note) => note.ParentVoiceEntry.Timestamp.RealValue;
  return {
    kind: 'slur', ...staffOf(start.ParentStaff), measureNumber: barNumber(start.SourceMeasure), onset: onset(start), text: 'slur', elements,
    slur: { voiceId: start.ParentVoiceEntry.ParentVoice.VoiceId, stopMeasureNumber: barNumber(stop.SourceMeasure), stopOnset: onset(stop) },
  };
}

type DrawnLine = { svgNode?: Element };
/** An octave line or a pedal line. Over a line break each piece stands for the whole. */
function ofLine(kind: 'octave-shift' | 'pedal', start: { Timestamp: { RealValue: number }; SourceMeasureParent: { MeasureNumberXML?: number } } | undefined, staff: Staff, { svgNode }: DrawnLine): DrawnMark[] {
  return start && svgNode instanceof SVGElement
    ? [{ kind, ...staffOf(staff), measureNumber: barNumber(start.SourceMeasureParent), onset: start.Timestamp.RealValue, text: '', elements: [svgNode] }] : [];
}

/** The engraver draws octave and pedal lines without a name of their own; each gets a group in the drawing that is kept with it. */
export function patchDrawnLines({ VexFlowMusicSheetDrawer }: Pick<typeof Engraver, 'VexFlowMusicSheetDrawer'>) {
  interface Context { openGroup?(name: string): Element | undefined; closeGroup?(): void }
  type Shape = { draw(): void };
  type Line = DrawnLine & { getTextBracket?(): Shape; getPedalMarking?(): Shape };
  type Row = { OctaveShifts: Line[]; Pedals: Line[] };
  const drawer = VexFlowMusicSheetDrawer.prototype as unknown as { backend: { getContext(): Context }; drawOctaveShifts(row: Row): void; drawPedals(row: Row): void };
  const inGroup = (lines: Line[], shape: 'getTextBracket' | 'getPedalMarking', name: string, context: Context) => {
    for (const line of lines) {
      if (!line) continue;
      const make = Object.getPrototypeOf(line)[shape] as () => Shape;
      line[shape] = () => {
        const made = make.call(line);
        const draw = made.draw.bind(made);
        made.draw = () => {
          line.svgNode = context.openGroup?.(name);
          try { draw(); } finally { context.closeGroup?.(); }
        };
        return made;
      };
    }
  };
  const { drawOctaveShifts, drawPedals } = drawer;
  drawer.drawOctaveShifts = function drawNamedOctaveShifts(row) {
    inGroup(row.OctaveShifts, 'getTextBracket', 'nex-octave', this.backend.getContext());
    drawOctaveShifts.call(this, row);
  };
  drawer.drawPedals = function drawNamedPedals(row) {
    inGroup(row.Pedals, 'getPedalMarking', 'nex-pedal', this.backend.getContext());
    drawPedals.call(this, row);
  };
}

const SIGNS: Record<string, DrawnSignKind> = { '.vf-clef': 'clef', '.vf-keysignature': 'key', '.vf-timesignature': 'time', '.vf-stavebarline': 'barline', '.vf-volta': 'ending' };

/** What hangs on the bar itself: rehearsal marks, metronome marks, segno, coda and the words of a jump. */
function ofBar(measure: GraphicalMeasure, staff: Staff): DrawnMark[] {
  const group = (measure as GraphicalMeasure & { svgGElement?: SVGElement }).svgGElement;
  if (!group) return [];
  let tempi = 0;
  let bar: DOMRect | undefined;
  return Array.from(group.children).flatMap((element): DrawnMark[] => {
    if (!(element instanceof SVGElement)) return [];
    const sign = Object.entries(SIGNS).find(([name]) => element.matches(name))?.[1];
    if (sign) {
      // Only a barline with dots is a sign, not the plain one.
      if (sign === 'barline' && !element.querySelector('path')) return [];
      const box = element.getBoundingClientRect();
      bar ??= group.querySelector('.vf-stave')?.getBoundingClientRect();
      if (!bar || !box.width) return [];
      return [{ kind: sign, ...staffOf(staff), measureNumber: barNumber(measure.parentSourceMeasure), onset: 0, text: sign, elements: [element], atEnd: box.left + box.width / 2 > bar.left + bar.width / 2 }];
    }
    const text = element.textContent?.trim() ?? '';
    const kind: DrawnMarkKind | null = element.matches('.vf-stavesection') ? 'rehearsal'
      : element.matches('.vf-stavetempo') ? 'tempo'
        : !element.matches('.vf-repetition') ? null
          : !text ? 'segno' : text === 'Coda' ? 'coda' : 'words';
    if (!kind) return [];
    return [{
      kind, ...staffOf(staff), measureNumber: barNumber(measure.parentSourceMeasure), onset: 0, text: text === 'To' ? 'To Coda' : text, elements: [element],
      ...(kind === 'tempo' ? { nth: tempi++ } : {}),
    }];
  });
}

/** The syllables and the fingers of the notes on one beat of a staff. */
function ofNotes(entry: GraphicalStaffEntry, measureNumber: number, staff: Staff): DrawnMark[] {
  const place = { ...staffOf(staff), measureNumber, onset: entry.relInMeasureTimestamp.RealValue };
  const seen = new Map<string, number>();
  return [
    ...(entry.LyricsEntries ?? []).map((lyric): DrawnMark => ({
      kind: 'lyric', ...place, text: lyric.GraphicalLabel?.Label?.text ?? '', elements: elementOf(lyric.GraphicalLabel?.SVGNode),
      verse: Number.parseInt(String(lyric.LyricsEntry.VerseNumber), 10) || 1,
    })),
    ...(entry.FingeringEntries ?? []).map((label): DrawnMark => {
      const text = label.Label?.text ?? '';
      const nth = seen.get(text) ?? 0;
      seen.set(text, nth + 1);
      return { kind: 'fingering', ...place, text, elements: elementOf(label.SVGNode), nth };
    }),
  ].filter((mark) => mark.elements.length > 0);
}

/** Every mark of the drawing that stands for a direction of the document, a syllable or a finger. */
export function drawnMarks(osmd: OpenSheetMusicDisplay | null | undefined): DrawnMark[] {
  const sheet = osmd?.GraphicSheet;
  if (!sheet) return [];
  const marks: DrawnMark[] = [];
  const dashes = (sheet.MusicPages ?? []).flatMap((page) => page.MusicSystems).flatMap((system) => system.StaffLines).flatMap((line) => line.ExpressionDashes ?? []);
  for (const page of sheet.MusicPages ?? []) {
    for (const system of page.MusicSystems) {
      for (const line of system.StaffLines) {
        for (const expression of line.AbstractExpressions ?? []) {
          const mark = ofExpression(expression, line.ParentStaff);
          if (!mark?.elements.length) continue;
          marks.push(mark);
          // The dashes behind words are drawn apart from them, in the next system too.
          for (const { TextLabel, Line, ContinuationLabel } of dashes) {
            if (TextLabel === expression.Label) marks.push({ ...mark, elements: [...elementOf(Line.SVGElement), ...elementOf(ContinuationLabel?.SVGNode)] });
          }
        }
        for (const drawn of line.OctaveShifts ?? []) marks.push(...ofLine('octave-shift', drawn.getOctaveShift?.ParentStartMultiExpression, line.ParentStaff, drawn as DrawnLine));
        for (const drawn of line.Pedals ?? []) marks.push(...ofLine('pedal', drawn.getPedal?.ParentStartMultiExpression, line.ParentStaff, drawn as DrawnLine));
        for (const drawn of line.GraphicalSlurs ?? []) {
          const mark = ofSlur(drawn.slur?.StartNote, drawn.slur?.EndNote, elementOf(drawn.SVGElement));
          if (mark) marks.push(mark);
        }
        for (const measure of line.Measures as GraphicalMeasure[]) {
          marks.push(...ofBar(measure, line.ParentStaff));
          for (const entry of measure.staffEntries ?? []) {
            marks.push(...ofNotes(entry, barNumber(measure.parentSourceMeasure), line.ParentStaff));
            for (const chord of entry.graphicalChordContainers ?? []) {
              const elements = elementOf(chord.GraphicalLabel?.SVGNode);
              if (!elements.length) continue;
              marks.push({
                kind: 'harmony', ...staffOf(line.ParentStaff), measureNumber: barNumber(measure.parentSourceMeasure),
                onset: entry.relInMeasureTimestamp.RealValue, text: chord.GraphicalLabel.Label?.text ?? '', elements,
              });
            }
          }
        }
      }
    }
  }
  return marks;
}

/** The syllable drawn at one of these nodes: its verse and where it stands. */
export function drawnLyricAt(osmd: OpenSheetMusicDisplay | null | undefined, path: Node[]) {
  const nodes = new Set(path);
  for (const page of osmd?.GraphicSheet?.MusicPages ?? []) for (const system of page.MusicSystems) for (const line of system.StaffLines) {
    for (const measure of line.Measures as GraphicalMeasure[]) for (const entry of measure.staffEntries ?? []) for (const lyric of entry.LyricsEntries ?? []) {
      const [element] = elementOf(lyric.GraphicalLabel?.SVGNode);
      if (!element || !(nodes.has(element) || path.some((node) => element.contains(node)))) continue;
      return {
        ...staffOf(line.ParentStaff), measureNumber: barNumber(measure.parentSourceMeasure), element,
        onset: entry.relInMeasureTimestamp.RealValue, verse: Number.parseInt(String(lyric.LyricsEntry.VerseNumber), 10) || 1,
      };
    }
  }
  return null;
}

/** Points along what is drawn, in the coordinates of the window. */
export function outlineOf(elements: SVGElement[]): Array<{ x: number; y: number }> {
  return elements.flatMap((element) => (element instanceof SVGGeometryElement ? [element] : [...element.querySelectorAll<SVGGeometryElement>('path, line')])).flatMap((shape) => {
    const matrix = shape.getScreenCTM();
    const length = shape.getTotalLength();
    if (!matrix || !(length > 0)) return [];
    // Close enough together that no point of a long line is further than a few pixels from one of them.
    const steps = Math.max(40, Math.ceil((length * Math.abs(matrix.a || 1)) / 5));
    return Array.from({ length: steps + 1 }, (_, index) => {
      const { x, y } = shape.getPointAtLength((length * index) / steps).matrixTransform(matrix);
      return { x, y };
    });
  });
}

function boxOf(elements: SVGElement[]): Box | null {
  const rects = elements.map((element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 || rect.height > 0);
  if (!rects.length) return null;
  return {
    left: Math.min(...rects.map((rect) => rect.left)), top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)), bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
}

const OUTLINED = new Set<DrawnMarkKind>(['slur', 'octave-shift', 'pedal']);

/** The mark under the pointer; `exact` when the pointer is on what is drawn and not only close to it. */
export function drawnMarkAt(marks: DrawnMark[], path: Node[], point: { clientX: number; clientY: number }, tolerance: number): { mark: DrawnMark; exact: boolean } | null {
  const nodes = new Set(path);
  const direct = marks.find((mark) => mark.elements.some((element) => nodes.has(element)
    || path.some((node) => node instanceof SVGElement && element.contains(node))));
  if (direct) {
    const box = boxOf(direct.elements);
    return { mark: box && box.right > box.left ? { ...direct, along: (point.clientX - box.left) / (box.right - box.left) } : direct, exact: true };
  }
  let best: { mark: DrawnMark; distance: number } | null = null;
  for (const mark of marks) {
    const box = boxOf(mark.elements);
    if (!box) continue;
    const dx = Math.max(box.left - point.clientX, 0, point.clientX - box.right);
    const dy = Math.max(box.top - point.clientY, 0, point.clientY - box.bottom);
    const near = Math.hypot(dx, dy);
    // The box of a slur or a line is mostly empty, and may be full of notes: only what is drawn counts.
    const distance = mark.kind === 'ending' && near <= tolerance ? Math.min(...mark.elements.flatMap((element) => Array.from(element.children)).map((line) => {
      const own = line.getBoundingClientRect();
      return Math.hypot(Math.max(own.left - point.clientX, 0, point.clientX - own.right), Math.max(own.top - point.clientY, 0, point.clientY - own.bottom));
    })) : OUTLINED.has(mark.kind) && near <= tolerance
      ? Math.min(...outlineOf(mark.elements).map((entry) => Math.hypot(entry.x - point.clientX, entry.y - point.clientY)))
      : near;
    if (distance <= tolerance && (!best || distance < best.distance)) best = { mark, distance };
  }
  return best && { mark: best.mark, exact: false };
}

const bare = (id: string | null | undefined) => (id ?? '').replace(/^part:/, '');
const onsetOf = (direction: DirectionNode) => (direction.timestampNum ?? 0) / Math.max(direction.timestampDen ?? 1, 1);
const KINDS: Record<Exclude<DrawnMarkKind, 'slur' | 'lyric' | 'fingering' | 'pedal' | 'octave-shift' | DrawnSignKind>, (direction: DirectionNode) => boolean> = {
  dynamics: (direction) => direction.kind === 'dynamics',
  wedge: (direction) => direction.kind === 'wedge' && direction.value !== 'stop',
  words: (direction) => !['dynamics', 'wedge', 'harmony', 'pedal', 'dashes', 'octave-shift'].includes(direction.kind),
  harmony: (direction) => direction.kind === 'harmony',
  rehearsal: (direction) => direction.kind === 'rehearsal',
  tempo: (direction) => direction.kind === 'metronome',
  segno: (direction) => direction.kind === 'segno',
  coda: (direction) => direction.kind === 'coda',
};
const isDrawnSign = (kind: DrawnMarkKind): kind is DrawnSignKind => Object.values(SIGNS).includes(kind as DrawnSignKind);
/** The engraver gets an invisible sign (U+2060) before words it would otherwise take for something else. */
const letters = (text: string | undefined) => (text ?? '').replace(/\u2060-$/, '').replace(/[\s\u2060]+/g, '').toLowerCase();

function slurMarkOf(document: ScoreDocumentModel, part: ScoreDocumentModel['score']['parts'][number], drawn: DrawnMark): ScoreMark | null {
  const staff = part.staves.find((entry) => entry.staffIndex === drawn.staffIndex);
  const eventsAt = (measureNumber: number, onset: number, staves = part.staves) => staves.flatMap((entry) => (
    entry.measures.find((measure) => measure.measureNumber === measureNumber)?.voices ?? []
  )).flatMap((voice) => voice.events.filter((event) => Math.abs(event.timestampNum / Math.max(event.timestampDen, 1) - onset) < 1e-6).map((event) => ({ id: event.id, voiceId: voice.voiceId })));
  const starts = new Map(eventsAt(drawn.measureNumber, drawn.onset, staff ? [staff] : []).map((event) => [event.id, event.voiceId]));
  const stops = new Set(eventsAt(drawn.slur!.stopMeasureNumber, drawn.slur!.stopOnset).map((event) => event.id));
  const fitting = document.slurs.filter((slur) => starts.has(slur.startEventId ?? '') && stops.has(slur.stopEventId ?? ''));
  const slur = fitting.find((entry) => starts.get(entry.startEventId!) === drawn.slur!.voiceId) ?? fitting[0];
  const measure = staff?.measures.find((entry) => entry.measureNumber === drawn.measureNumber);
  return slur && measure ? {
    kind: 'slur', directionId: slur.id, text: 'slur', corePartId: part.id, measureId: measure.id, measureNumber: drawn.measureNumber, staffIndex: drawn.staffIndex,
  } : null;
}

/** What the page writes at an octave line: "down:8" is 8va. */
export const octaveLineText = (value: string | undefined) => (value === 'down:15' ? '15ma' : value === 'up:15' ? '15mb' : value?.startsWith('up') ? '8vb' : '8va');

/** The start of an octave or pedal line: at the place of the drawing, or before it where a pedal is changed on the way. */
function lineMarkOf(document: ScoreDocumentModel, part: ScoreDocumentModel['score']['parts'][number], drawn: DrawnMark): ScoreMark | null {
  const measures = part.staves.find((entry) => entry.staffIndex === drawn.staffIndex)?.measures ?? [];
  for (const measure of measures.filter((entry) => entry.measureNumber <= drawn.measureNumber).reverse()) {
    const direction = measure.directions.filter((entry) => entry.kind === drawn.kind && !isLineEnd(entry) && !/^(change|continue)/.test(entry.value ?? '')
      && (measure.measureNumber < drawn.measureNumber || onsetOf(entry) <= drawn.onset + 1e-6)).sort((a, b) => onsetOf(a) - onsetOf(b)).at(-1);
    if (direction) {
      return {
        kind: drawn.kind, directionId: direction.id, text: drawn.kind === 'pedal' ? 'Ped.' : octaveLineText(direction.value), corePartId: part.id, measureId: measure.id,
        measureNumber: measure.measureNumber, staffIndex: drawn.staffIndex,
      };
    }
  }
  return null;
}

/** The note behind a syllable or a finger. */
function noteMarkOf(document: ScoreDocumentModel, part: ScoreDocumentModel['score']['parts'][number], drawn: DrawnMark): ScoreMark | null {
  const measure = part.staves.find((entry) => entry.staffIndex === drawn.staffIndex)?.measures.find((entry) => entry.measureNumber === drawn.measureNumber);
  const here = measure?.voices.flatMap((voice) => voice.events.filter((event) => (
    Math.abs(event.timestampNum / Math.max(event.timestampDen, 1) - drawn.onset) < 1e-6
  )).map((event) => ({ event, voiceId: voice.voiceId }))) ?? [];
  const has = ({ event }: (typeof here)[number]) => (drawn.kind === 'lyric'
    ? document.lyricLines.some((line) => line.eventId === event.id && line.verseNumber === drawn.verse && line.text)
    : event.kind === 'note' && /<fingering[^>]*>([^<]*)</.exec(event.preservedXml?.notationChildren?.join('') ?? '')?.[1]?.trim() === drawn.text.trim());
  const found = here.filter(has)[drawn.nth ?? 0];
  return found && measure ? {
    kind: drawn.kind, directionId: `${drawn.kind}:${found.event.id}:${drawn.verse ?? 0}`, text: drawn.text, corePartId: part.id, measureId: measure.id,
    measureNumber: drawn.measureNumber, staffIndex: drawn.staffIndex,
    note: {
      eventId: found.event.id, voiceId: found.voiceId, timestampNum: found.event.timestampNum, timestampDen: found.event.timestampDen,
      ...(drawn.verse ? { verse: drawn.verse } : {}),
    },
  } : null;
}

/**
 * What a drawn mark can stand for, the best first: same kind, part, bar and staff, nearest in time. Two texts on
 * one beat are drawn as one, "Swing Lively"; then each of them is meant, in the order of the line.
 */
export function scoreMarksOf(document: ScoreDocumentModel | null, drawn: DrawnMark): ScoreMark[] {
  const part = document?.score.parts.find((entry) => bare(entry.sourcePartId) === bare(drawn.partId) || bare(entry.id) === bare(drawn.partId));
  if (!part) return [];
  if (drawn.kind === 'slur' || drawn.kind === 'lyric' || drawn.kind === 'fingering') {
    const mark = drawn.kind === 'slur' ? slurMarkOf(document!, part, drawn) : noteMarkOf(document!, part, drawn);
    return mark ? [mark] : [];
  }
  if (drawn.kind === 'pedal' || drawn.kind === 'octave-shift') return [lineMarkOf(document!, part, drawn) ?? []].flat();
  if (isDrawnSign(drawn.kind)) {
    const sign = signAt(part, drawn.staffIndex, { kind: drawn.kind, measureNumber: drawn.measureNumber, atEnd: Boolean(drawn.atEnd) });
    const measure = sign && part.staves[0]?.measures.find((entry) => entry.measureNumber === sign.measureNumber);
    return measure ? [{
      kind: sign.kind, directionId: `${sign.kind}:${sign.measureNumber}:${drawn.staffIndex}`, text: sign.text, corePartId: part.id, measureId: measure.id,
      measureNumber: sign.measureNumber, staffIndex: drawn.staffIndex,
    }] : [];
  }
  const says = KINDS[drawn.kind];
  const wanted = letters(drawn.text);
  const found = part.staves.flatMap((staff) => {
    const measure = staff.measures.find((entry) => entry.measureNumber === drawn.measureNumber);
    return (measure?.directions ?? []).filter(says).map((direction) => ({ direction, staff, measure: measure! }));
  }).map(({ direction, staff, measure }) => ({
    own: [letters(direction.value), letters(direction.text)].filter(Boolean),
    onset: onsetOf(direction),
    away: Math.abs(onsetOf(direction) - drawn.onset) + ((direction.staffIndex ?? staff.staffIndex) === drawn.staffIndex ? 0 : 10),
    mark: {
      kind: direction.kind, directionId: direction.id, text: (direction.kind === 'metronome' && direction.text) || direction.value || '', corePartId: part.id,
      measureId: measure.id, measureNumber: drawn.measureNumber, staffIndex: direction.staffIndex ?? staff.staffIndex,
    } satisfies ScoreMark,
  }));
  if (drawn.kind === 'tempo') return [found.sort((a, b) => a.onset - b.onset)[drawn.nth ?? 0]?.mark ?? []].flat();
  const same = found.filter((entry) => entry.own.includes(wanted));
  if (drawn.kind === 'words' && !same.length) {
    const length = Math.max(wanted.length, 1);
    return found.map((entry) => ({ ...entry, word: entry.own.find((word) => wanted.includes(word)) })).filter((entry) => entry.word && entry.away < 1e-6)
      .map((entry) => ({ ...entry, from: wanted.indexOf(entry.word!) / length }))
      .sort((a, b) => a.from - b.from)
      .sort((a, b) => Number(isAt(b, drawn.along, length)) - Number(isAt(a, drawn.along, length)))
      .map((entry) => entry.mark);
  }
  const cost = (entry: (typeof found)[number]) => entry.away + (drawn.kind !== 'dynamics' || same.includes(entry) ? 0 : 0.001);
  return (drawn.kind === 'words' ? same : found).sort((a, b) => cost(a) - cost(b)).slice(0, 1).map((entry) => entry.mark);
}

const isAt = (entry: { word?: string; from: number }, along: number | undefined, length: number) => (
  along != null && along >= entry.from && along <= entry.from + entry.word!.length / length
);

/** Marks are numbered in each part anew, so the number alone also finds the mark of another part. */
export const isSameMark = (a: ScoreMark | null | undefined, b: ScoreMark | null | undefined) => Boolean(a && b && a.directionId === b.directionId && a.corePartId === b.corePartId);

/** The direction of the document behind a drawn mark. */
export const scoreMarkOf = (document: ScoreDocumentModel | null, drawn: DrawnMark): ScoreMark | null => scoreMarksOf(document, drawn)[0] ?? null;

const HEADINGS: Record<string, HeadingField> = { 'osmd-title': 'title', 'osmd-subtitle': 'subtitle', 'osmd-composer': 'composer' };

/** The line of the heading a click landed on. */
export function headingAt(path: Node[]): { field: HeadingField; element: SVGElement } | null {
  for (const node of path) {
    if (!(node instanceof SVGElement)) continue;
    const field = Object.keys(HEADINGS).find((name) => node.classList.contains(name));
    if (field) return { field: HEADINGS[field]!, element: node };
  }
  return null;
}
