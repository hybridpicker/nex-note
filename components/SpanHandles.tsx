'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

import { drawnMarks, isSameMark, outlineOf, scoreMarkOf, type DrawnMark, type ScoreMark } from '@/src/render-bridge/osmd/drawn-marks';
import { nextSpanPlace, spanPlaces, type SpanEnd, type SpanPlace } from '@/src/score-core/span-ends';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { useI18n } from '@/lib/i18n';

interface Point { x: number; y: number }

export interface SpanGeometry {
  notes: ReadonlyArray<{ note: { measureNumber: number; staffIndex: number; corePartId?: string | null; timestampNum: number; timestampDen: number }; domCenter: Point }>;
  bars: ReadonlyArray<{ measureNumber: number; domRect: { x: number; y: number; width: number; height: number } }>;
}

interface Props {
  mark: ScoreMark;
  coreDocument: ScoreDocumentModel | null;
  osmdRef: RefObject<OpenSheetMusicDisplay | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  geometry: () => SpanGeometry;
  /** Changes with every drawing. */
  drawing: number;
  offset: Point;
  onMove: (mark: ScoreMark, end: SpanEnd, place: SpanPlace) => void;
}

const bare = (id: string | null | undefined) => (id ?? '').replace(/^part:/, '');
const onset = (place: SpanPlace) => place.timestampNum / Math.max(place.timestampDen, 1);

/** The points whose outermost ones are the ends of a drawn piece: its outline, or its box where letters are a part of it. */
const endsOf = (drawn: DrawnMark): Point[] => (drawn.kind === 'wedge' || drawn.kind === 'slur' ? outlineOf(drawn.elements)
  : drawn.elements.map((element) => element.getBoundingClientRect()).flatMap(({ left, right, top, bottom }) => [left, right].flatMap((x) => [{ x, y: top }, { x, y: bottom }])));

/** Where the places of an end stand on the page, relative to the canvas. */
function pointsOf(places: SpanPlace[], mark: ScoreMark, { notes, bars }: SpanGeometry) {
  return places.flatMap((place) => {
    const bar = bars.find((entry) => entry.measureNumber === place.measureNumber);
    if (!bar) return [];
    const columns = notes.filter(({ note }) => note.measureNumber === place.measureNumber
      && Math.abs(note.timestampNum / Math.max(note.timestampDen, 1) - onset(place)) < 1e-6);
    const own = columns.find(({ note }) => note.staffIndex === mark.staffIndex && bare(note.corePartId) === bare(mark.corePartId)) ?? columns[0];
    return [{ place, x: own ? own.domCenter.x : bar.domRect.x + bar.domRect.width, y: bar.domRect.y + bar.domRect.height / 2 }];
  });
}

/** The two ends of the selected line or slur, to be dragged to another note or moved with the arrow keys. */
export default function SpanHandles({ mark, coreDocument, osmdRef, containerRef, geometry, drawing, offset, onMove }: Props) {
  const { t } = useI18n();
  const [ends, setEnds] = useState<Record<SpanEnd, Point> | null>(null);
  const [drag, setDrag] = useState<{ end: SpanEnd; at: Point; place: SpanPlace | null } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  useLayoutEffect(() => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) { setEnds(null); return; }
    const pieces = drawnMarks(osmdRef.current)
      .filter((drawn) => drawn.kind === mark.kind && isSameMark(scoreMarkOf(coreDocument, drawn), mark))
      .map((drawn) => endsOf(drawn)).filter((points) => points.length > 0);
    const outer = (points: Point[], side: -1 | 1): Point => {
      const x = side < 0 ? Math.min(...points.map((point) => point.x)) : Math.max(...points.map((point) => point.x));
      const there = points.filter((point) => Math.abs(point.x - x) < 1.5);
      return { x: x - box.left, y: (Math.min(...there.map((point) => point.y)) + Math.max(...there.map((point) => point.y))) / 2 - box.top };
    };
    setEnds(pieces.length ? { start: outer(pieces[0]!, -1), stop: outer(pieces.at(-1)!, 1) } : null);
  }, [containerRef, coreDocument, drawing, mark.directionId, mark.kind, osmdRef]);

  const giveUp = useCallback(() => setDrag(null), []);
  const dragging = drag != null;
  useEffect(() => {
    if (!dragging) return undefined;
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      giveUp();
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [dragging, giveUp]);

  if (!ends) return null;

  const follow = (end: SpanEnd, event: PointerEvent<HTMLButtonElement>) => {
    const box = containerRef.current?.getBoundingClientRect();
    const found = spanPlaces(coreDocument, mark.kind, mark.directionId, end);
    if (!box || !found) return;
    const at = { x: event.clientX - box.left, y: event.clientY - box.top };
    const points = pointsOf(found.places, mark, geometry());
    // The system under the pointer first, then the nearest beat in it.
    const system = Math.min(...points.map((point) => Math.abs(point.y - at.y)));
    const nearest = points.filter((point) => Math.abs(point.y - at.y) <= system + 2)
      .sort((left, right) => Math.abs(left.x - at.x) - Math.abs(right.x - at.x))[0];
    setDrag({ end, at: nearest ? { x: nearest.x, y: system > 60 ? nearest.y : ends[end].y } : ends[end], place: nearest?.place ?? null });
  };
  const drop = (end: SpanEnd) => {
    const { current } = dragRef;
    setDrag(null);
    const found = spanPlaces(coreDocument, mark.kind, mark.directionId, end);
    if (!current?.place || !found) return;
    if (current.place.measureNumber === found.current.measureNumber && Math.abs(onset(current.place) - onset(found.current)) < 1e-9) return;
    onMove(mark, end, current.place);
  };
  const keys = (end: SpanEnd, event: KeyboardEvent) => {
    // With Shift the key moves the end of the selected mark, and the score has done that already.
    if (event.defaultPrevented || event.shiftKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    event.stopPropagation();
    const found = spanPlaces(coreDocument, mark.kind, mark.directionId, end);
    const place = found && nextSpanPlace(found, event.key === 'ArrowRight' ? 1 : -1);
    if (place) onMove(mark, end, place);
  };

  const shown = drag ? { ...ends, [drag.end]: drag.at } : ends;
  return (
    <>
      {drag && (
        <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden data-testid="span-drag-line" data-takes-escape>
          <line x1={shown.start.x + offset.x} y1={shown.start.y + offset.y} x2={shown.stop.x + offset.x} y2={shown.stop.y + offset.y} stroke="#1a56db" strokeWidth="1.5" strokeDasharray="4 3" />
        </svg>
      )}
      {(['start', 'stop'] as const).map((end) => (
        <button
          key={end}
          type="button"
          data-testid={`span-handle-${end}`}
          aria-label={t(end === 'start' ? 'score.spanStart' : 'score.spanEnd')}
          title={t(end === 'start' ? 'score.spanStart' : 'score.spanEnd')}
          // The square is small, the area that takes a finger is not.
          className="pointer-events-auto absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center"
          style={{ left: shown[end].x + offset.x, top: shown[end].y + offset.y }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.focus({ preventScroll: true });
            setDrag({ end, at: ends[end], place: null });
          }}
          onPointerMove={(event) => { if (dragRef.current?.end === end) follow(end, event); }}
          onPointerUp={() => { if (dragRef.current?.end === end) drop(end); }}
          onPointerCancel={giveUp}
          onKeyDown={(event) => keys(end, event)}
        >
          <span className="h-2 w-2 border border-nex-accent bg-white" />
        </button>
      ))}
    </>
  );
}
