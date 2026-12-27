import type {
  AbstractGraphicalExpression, GraphicalContinuousDynamicExpression, GraphicalInstantaneousDynamicExpression, GraphicalMeasure,
  GraphicalUnknownExpression, Note, OpenSheetMusicDisplay, Staff,
} from 'opensheetmusicdisplay';

import type { DirectionNode, ScoreDocumentModel } from '@/src/score-core/model/types';

/*
 * What a click on a mark or a text of the page means (FB11, FB14, FB17 of
 * docs/first-class-editor-ledger.md). The engraver keeps the SVG node of every mark beside the bar,
 * staff and beat it was read from, so a drawn mark leads to its direction in the document without
 * comparing what is written there: the page shows `B♭7` where the document holds `Bb7`.
 */

export type DrawnMarkKind = 'dynamics' | 'wedge' | 'words' | 'harmony' | 'slur';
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
  const words = (expression as GraphicalUnknownExpression).sourceMultiExpression;
  const place = at(words);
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

/** Every mark of the drawing that stands for a direction of the document. */
export function drawnMarks(osmd: OpenSheetMusicDisplay | null | undefined): DrawnMark[] {
  const sheet = osmd?.GraphicSheet;
  if (!sheet) return [];
  const marks: DrawnMark[] = [];
  for (const page of sheet.MusicPages ?? []) {
    for (const system of page.MusicSystems) {
      for (const line of system.StaffLines) {
        for (const expression of line.AbstractExpressions ?? []) {
          const mark = ofExpression(expression, line.ParentStaff);
          if (mark?.elements.length) marks.push(mark);
        }
        for (const drawn of line.GraphicalSlurs ?? []) {
          const mark = ofSlur(drawn.slur?.StartNote, drawn.slur?.EndNote, elementOf(drawn.SVGElement));
          if (mark) marks.push(mark);
        }
        for (const measure of line.Measures as GraphicalMeasure[]) {
          for (const entry of measure.staffEntries ?? []) {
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
export function outlineOf(elements: SVGElement[], steps = 40): Array<{ x: number; y: number }> {
  return elements.flatMap((element) => (element instanceof SVGGeometryElement ? [element] : [...element.querySelectorAll<SVGGeometryElement>('path, line')])).flatMap((shape) => {
    const matrix = shape.getScreenCTM();
    const length = shape.getTotalLength();
    if (!matrix || !(length > 0)) return [];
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

/** The mark under the pointer; `exact` when the pointer is on what is drawn and not only close to it. */
export function drawnMarkAt(marks: DrawnMark[], path: Node[], point: { clientX: number; clientY: number }, tolerance: number): { mark: DrawnMark; exact: boolean } | null {
  const nodes = new Set(path);
  const direct = marks.find((mark) => mark.elements.some((element) => nodes.has(element)
    || path.some((node) => node instanceof SVGElement && element.contains(node))));
  if (direct) return { mark: direct, exact: true };
  let best: { mark: DrawnMark; distance: number } | null = null;
  for (const mark of marks) {
    const box = boxOf(mark.elements);
    if (!box) continue;
    const dx = Math.max(box.left - point.clientX, 0, point.clientX - box.right);
    const dy = Math.max(box.top - point.clientY, 0, point.clientY - box.bottom);
    const near = Math.hypot(dx, dy);
    // The box of a slur is mostly empty, and full of notes: only its line counts.
    const distance = mark.kind === 'slur' && near <= tolerance
      ? Math.min(...outlineOf(mark.elements).map((entry) => Math.hypot(entry.x - point.clientX, entry.y - point.clientY)))
      : near;
    if (distance <= tolerance && (!best || distance < best.distance)) best = { mark, distance };
  }
  return best && { mark: best.mark, exact: false };
}

const bare = (id: string | null | undefined) => (id ?? '').replace(/^part:/, '');
const onsetOf = (direction: DirectionNode) => (direction.timestampNum ?? 0) / Math.max(direction.timestampDen ?? 1, 1);
const KINDS: Record<Exclude<DrawnMarkKind, 'slur'>, (direction: DirectionNode) => boolean> = {
  dynamics: (direction) => direction.kind === 'dynamics',
  wedge: (direction) => direction.kind === 'wedge' && direction.value !== 'stop',
  words: (direction) => !['dynamics', 'wedge', 'harmony', 'pedal', 'dashes', 'octave-shift'].includes(direction.kind),
  harmony: (direction) => direction.kind === 'harmony',
};
const letters = (text: string | undefined) => (text ?? '').replace(/\s+/g, '').toLowerCase();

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

/** The direction of the document behind a drawn mark: same kind, part, bar and staff, nearest in time. */
export function scoreMarkOf(document: ScoreDocumentModel | null, drawn: DrawnMark): ScoreMark | null {
  const part = document?.score.parts.find((entry) => bare(entry.sourcePartId) === bare(drawn.partId) || bare(entry.id) === bare(drawn.partId));
  if (!part) return null;
  if (drawn.kind === 'slur') return slurMarkOf(document!, part, drawn);
  const says = KINDS[drawn.kind];
  let best: { mark: ScoreMark; cost: number } | null = null;
  for (const staff of part.staves) {
    const measure = staff.measures.find((entry) => entry.measureNumber === drawn.measureNumber);
    for (const direction of measure?.directions ?? []) {
      if (!says(direction)) continue;
      const sameText = letters(direction.value) === letters(drawn.text) || letters(direction.text) === letters(drawn.text);
      if (drawn.kind === 'words' && !sameText) continue;
      const cost = Math.abs(onsetOf(direction) - drawn.onset)
        + ((direction.staffIndex ?? staff.staffIndex) === drawn.staffIndex ? 0 : 10)
        + (sameText || drawn.kind !== 'dynamics' ? 0 : 0.001);
      if (best && best.cost <= cost) continue;
      best = {
        cost,
        mark: {
          kind: direction.kind, directionId: direction.id, text: direction.value ?? '', corePartId: part.id,
          measureId: measure!.id, measureNumber: drawn.measureNumber, staffIndex: direction.staffIndex ?? staff.staffIndex,
        },
      };
    }
  }
  return best?.mark ?? null;
}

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
