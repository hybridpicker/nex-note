'use client';

import { useEffect, useRef, useState, type MutableRefObject } from 'react';

import type { TranslationKey } from '@/lib/i18n';
import type { ScoreCommand } from '@/lib/score-commands';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { addInkPoint, planGesture, waitAfterStrokes, type DrawnRect, type DrawnStroke, type InkPlace } from '@/src/score-input/handwriting/gesture';
import { loadHandwritingRecognizer, type HandwritingEnd, type HandwritingProblem } from '@/src/score-input/handwriting/read-handwriting';

const PROBLEMS: Record<HandwritingProblem, TranslationKey> = {
  'nothing-read': 'handwriting.problem.nothingRead',
  'partly-read': 'handwriting.problem.partlyRead',
  tablature: 'handwriting.problem.tablature',
  percussion: 'handwriting.problem.percussion',
  tuplet: 'handwriting.problem.tuplet',
  'no-room': 'handwriting.problem.noRoom',
  'no-bar': 'handwriting.problem.noBar',
};

interface Props {
  coreDocument: ScoreDocumentModel | null;
  /** The bar and staff nearest to what was drawn; `null` beside the music. */
  placeOf: (bounds: DrawnRect) => InkPlace | null;
  /** Writes the commands as one undo step. */
  onApply: (commands: ScoreCommand[]) => { ok: boolean; message?: string };
  onEnd: () => void;
  /** Is set while there is ink that is not read yet. */
  inkPendingRef: MutableRefObject<boolean>;
  t: (key: TranslationKey) => string;
  /** Messages of the editor in the language of the interface. */
  say: (message: string) => string;
}

const pathOf = (stroke: DrawnStroke) => (stroke.length === 1
  ? `M${stroke[0]![0]} ${stroke[0]![1]}l0.1 0.1`
  : stroke.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''));

/**
 * Lies over the sheet while somebody writes by hand. A pencil or the mouse draws; a finger goes on
 * scrolling, and two of them zoom the score (`useFingerEntry`). A short pause ends what was written, and it becomes music.
 */
export default function HandwritingLayer({ coreDocument, placeOf, onApply, onEnd, inkPendingRef, t, say }: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  const livePathRef = useRef<SVGPathElement>(null);
  const [ink, setInk] = useState<DrawnStroke[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const latest = useRef({ coreDocument, placeOf, onApply, onEnd, t, say });
  latest.current = { coreDocument, placeOf, onApply, onEnd, t, say };

  useEffect(() => {
    const layer = layerRef.current!;
    let strokes: DrawnStroke[] = [];
    let active: { pointerId: number; stroke: DrawnStroke } | null = null;
    let timer: number | undefined;
    let messageTimer: number | undefined;
    let ended = false;
    let resume: HandwritingEnd | null = null;
    void loadHandwritingRecognizer().catch(() => undefined);

    const show = (text: string | null) => {
      window.clearTimeout(messageTimer);
      setMessage(text);
      if (text) messageTimer = window.setTimeout(() => setMessage(null), 4000);
    };
    const clear = () => { strokes = []; inkPendingRef.current = false; setInk([]); };
    const firstPlace = () => {
      for (const stroke of strokes) {
        const place = latest.current.placeOf({ x: stroke[0]![0], y: stroke[0]![1], right: stroke[0]![0], bottom: stroke[0]![1] });
        if (place) return place;
      }
      return null;
    };
    const spaceOf = () => firstPlace()?.space ?? 10;
    const wait = () => waitAfterStrokes(strokes, spaceOf(), firstPlace()?.hasRoom);
    const read = async () => {
      const written = strokes;
      try {
        const recognizer = await loadHandwritingRecognizer();
        // Somebody wrote on while the networks were loading: the next pause reads it all.
        if (ended || active || strokes !== written) return;
        const { coreDocument: document, placeOf: place, onApply: apply, t: text, say: spoken } = latest.current;
        if (!document) return;
        const plan = planGesture(document, written, spaceOf(), place, recognizer, resume);
        clear();
        const result = plan.commands.length > 0 ? apply(plan.commands) : { ok: true };
        if (result.ok) resume = plan.end;
        if (!result.ok) show(result.message ? spoken(result.message) : text('handwriting.problem.nothingRead'));
        else show(plan.problem ? text(PROBLEMS[plan.problem]) : null);
      } catch (error) {
        console.error('[handwriting]', error);
        if (ended) return;
        clear();
        show(latest.current.t('handwriting.problem.failed'));
      }
    };
    const point = (event: PointerEvent): [number, number] => {
      const box = layer.getBoundingClientRect();
      // The sheet is scaled while two fingers zoom it.
      const scale = layer.offsetWidth > 0 ? box.width / layer.offsetWidth : 1;
      return [(event.clientX - box.left) / scale, (event.clientY - box.top) / scale];
    };
    const draw = () => livePathRef.current?.setAttribute('d', active ? pathOf(active.stroke) : '');

    const down = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.button !== 0 || active) return;
      event.preventDefault();
      window.clearTimeout(timer);
      show(null);
      inkPendingRef.current = true;
      active = { pointerId: event.pointerId, stroke: [point(event)] };
      layer.setPointerCapture?.(event.pointerId);
      draw();
    };
    const move = (event: PointerEvent) => {
      // Chromium scrolls with a pen unless the place under it says no before the pen touches it.
      if (event.pointerType === 'pen') layer.style.touchAction = 'none';
      if (event.pointerId !== active?.pointerId) return;
      const parts = event.getCoalescedEvents?.() ?? [];
      for (const part of parts.length > 0 ? parts : [event]) addInkPoint(active.stroke, point(part));
      draw();
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== active?.pointerId) return;
      strokes = [...strokes, active.stroke];
      active = null;
      setInk(strokes);
      draw();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void read(); }, wait());
    };
    const cancel = (event: PointerEvent) => {
      if (event.pointerId !== active?.pointerId) return;
      active = null;
      draw();
      inkPendingRef.current = strokes.length > 0;
      if (strokes.length > 0) timer = window.setTimeout(() => { void read(); }, wait());
    };
    const leave = (event: PointerEvent) => { if (event.pointerType === 'pen' && !active) layer.style.touchAction = ''; };
    // Safari: the only way to keep the pencil from scrolling while fingers may; it must not be passive.
    const holdStylus = (event: TouchEvent) => {
      if (event.cancelable && [...event.changedTouches].some((touch) => (touch as Touch & { touchType?: string }).touchType === 'stylus')) event.preventDefault();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      event.stopPropagation();
      window.clearTimeout(timer);
      if (active || strokes.length > 0) { active = null; draw(); clear(); } else latest.current.onEnd();
    };
    const quiet = (event: Event) => event.stopPropagation();

    layer.addEventListener('pointerdown', down);
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', cancel);
    layer.addEventListener('pointerleave', leave);
    layer.addEventListener('touchstart', holdStylus, { passive: false });
    layer.addEventListener('touchmove', holdStylus, { passive: false });
    layer.addEventListener('click', quiet);
    layer.addEventListener('contextmenu', quiet);
    window.addEventListener('keydown', key, true);
    return () => {
      ended = true;
      inkPendingRef.current = false;
      window.clearTimeout(timer);
      window.clearTimeout(messageTimer);
      layer.removeEventListener('pointerdown', down);
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', up);
      layer.removeEventListener('pointercancel', cancel);
      layer.removeEventListener('pointerleave', leave);
      layer.removeEventListener('touchstart', holdStylus);
      layer.removeEventListener('touchmove', holdStylus);
      layer.removeEventListener('click', quiet);
      layer.removeEventListener('contextmenu', quiet);
      window.removeEventListener('keydown', key, true);
    };
  }, [inkPendingRef]);

  return (
    <div ref={layerRef} data-handwriting data-testid="handwriting-layer" className="absolute inset-0 z-30 cursor-crosshair select-none [touch-action:pan-x_pan-y]">
      <svg className="pointer-events-none h-full w-full overflow-visible" fill="none" stroke="#1d4ed8" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {ink.map((stroke, index) => <path key={index} data-testid="handwriting-ink" d={pathOf(stroke)} />)}
        <path ref={livePathRef} />
      </svg>
      {message && (
        <div role="status" data-testid="handwriting-message" className="pointer-events-none fixed bottom-24 left-1/2 z-50 max-w-[min(40rem,90vw)] -translate-x-1/2 rounded-lg bg-slate-900/90 px-4 py-2 text-center text-sm font-medium text-white shadow-lg">
          {message}
        </div>
      )}
    </div>
  );
}
