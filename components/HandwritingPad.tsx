'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { EngravedNoteGlyph, loadGlyphOutlines } from '@/components/EngravedNoteGlyph';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import type { ScoreCommand } from '@/lib/score-commands';
import { shownBar } from '@/src/score-core/bar-numbers';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { addInkPoint, boundsOf, type DrawnStroke } from '@/src/score-input/handwriting/gesture';
import {
  padBarChanged, padBarsOf, padCommands, padStaffAt, printedChordsAt, readPadBar, readPrintedBar, rubOut,
  type PadBar, type PadBox, type PadChord, type PadChordCorrection, type PadCorrection, type PadEvent, type PadHead, type PadMode, type PadTarget,
} from '@/src/score-input/handwriting/pad';
import { loadHandwritingRecognizer, type HandwritingRecognizer } from '@/src/score-input/handwriting/read-handwriting';
import type { Clef } from '@/src/score-input/staff-pitch';

interface Props {
  coreDocument: ScoreDocumentModel;
  /** Where writing begins: the bar and staff of the selection. */
  start: { corePartId?: string | null; staffIndex?: number; measureNumber: number };
  /** A pencil is in use: fingers then only tap. */
  pencilInUse: boolean;
  /** Writes the commands as one undo step. */
  onApply: (commands: ScoreCommand[]) => { ok: boolean; message?: string };
  /** The bars that come next, so the score can show them. */
  onTarget?: (measureNumber: number) => void;
  /** Goes on writing directly on the page. */
  onWriteOnPage: () => void;
  onClose: () => void;
}

/** A hand writes at about this size: it is also the size the signs are read best at. */
const SPACE = 18.5;
const ABOVE = 5.5;
const BELOW = 4.5;
const ROW = ABOVE + 4 + BELOW;
const MIN_BAR_SPACES = 24;
const READ_AFTER_MS = 450;
/** From here on, in spaces behind the middle of a sign, a tap of the pencil is a dot and no choice of the sign. */
const DOT_FROM = 0.65;
const GLYPHS = ['vb', 'v81', 'v1d', 'v7c', 'va5', 'v3c', 'v55', 'v54', 'v9a', 'v3f', 'v8f', 'v18', 'v44', 'v4e', 'v83', 'v79', 'vad'] as const;
const ACCIDENTAL_GLYPH: Record<string, string> = { sharp: 'v18', flat: 'v44', natural: 'v4e' };
const DURATION = { 64: '1', 32: '2', 16: '4', 8: '8', 4: '16' } as const;
const VALUE_KEY: Record<number, TranslationKey> = { 64: 'pad.value.whole', 32: 'pad.value.half', 16: 'pad.value.quarter', 8: 'pad.value.eighth', 4: 'pad.value.sixteenth' };

interface BarFix { events: PadCorrection[]; chords: PadChordCorrection[] }
/** One step of the undo arrow: the ink and the corrections before it. */
interface PadStep { strokes: DrawnStroke[]; fixes: Record<number, BarFix> }
type Selection = { bar: number; kind: 'event' | 'chord'; x: number };
const NO_FIX: BarFix = { events: [], chords: [] };

const pathOf = (stroke: DrawnStroke) => (stroke.length === 1
  ? `M${stroke[0]![0]} ${stroke[0]![1]}l0.1 0.1`
  : stroke.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''));

/** Half spaces below the top line of the signs of a key. */
const KEY_SIGNS = { sharp: [0, 3, -1, 2, 5, 1, 4], flat: [4, 1, 5, 2, 6, 3, 7] };
function StaffHead({ clef, fifths, glyphs }: { clef: Clef; fifths: number; glyphs: Record<string, string> }) {
  const y = 5 - clef.line;
  const shift = clef.sign === 'F' ? 2 : clef.sign === 'C' ? (clef.line === 4 ? -1 : 1) : 0;
  const kind = fifths < 0 ? 'flat' : 'sharp';
  return (
    <g fill="#334155">
      <path d={glyphs[clef.sign === 'F' ? 'v79' : clef.sign === 'C' ? 'vad' : 'v83']} transform={`translate(0.6 ${y})`} />
      {clef.octaveChange ? <text x={1.5} y={clef.octaveChange < 0 ? 6.8 : -1.8} fontSize={1.5} fontStyle="italic">8</text> : null}
      {KEY_SIGNS[kind].slice(0, Math.abs(fifths)).map((pos, index) => (
        <path key={pos} d={glyphs[ACCIDENTAL_GLYPH[kind]!]} transform={`translate(${3.6 + index} ${(pos + shift) / 2})`} />
      ))}
    </g>
  );
}

const flagsOf = (base: number) => (base >= 16 ? 0 : base >= 8 ? 1 : base >= 4 ? 2 : 3);

/** What was read, set at the place of the ink. Everything is in staff spaces. */
function Engraved({ bar, glyphs, selected }: { bar: PadBar; glyphs: Record<string, string>; selected: Selection | null }) {
  const slashStem = (event: PadEvent) => event.type !== 'slash' || Boolean(event.stem) || event.base < 16;
  const groups = new Map<number, PadEvent[]>();
  const events = bar.events.map((event) => (event.look ? { ...event, base: event.look } : event));
  events.forEach((event) => { if (event.beam !== undefined && event.base < 16 && event.type !== 'rest') groups.set(event.beam, [...(groups.get(event.beam) ?? []), event]); });
  for (const [beam, group] of groups) if (group.length < 2) groups.delete(beam);
  const shapeOf = (event: PadEvent) => {
    const group = event.beam === undefined || event.base >= 16 ? undefined : groups.get(event.beam);
    const up = event.stem ? event.stem === 'up' : group ? group.filter((entry) => entry.stemUp).length * 2 >= group.length : event.stemUp;
    const low = Math.max(...event.heads.map((head) => head.pos)) / 2;
    const high = Math.min(...event.heads.map((head) => head.pos)) / 2;
    const beamY = group && (up ? Math.min(...group.flatMap((entry) => entry.heads.map((head) => head.pos))) / 2 - 3.2 : Math.max(...group.flatMap((entry) => entry.heads.map((head) => head.pos))) / 2 + 3.2);
    const x = event.x + (event.type === 'slash' ? (up ? 0.95 : -0.95) : up ? 0.53 : -0.53);
    return { group, up, x, from: up ? low : high, to: beamY ?? (up ? high - 3.4 : low + 3.4) };
  };
  return (
    <>
      {events.map((event) => (event.tuplet ? <text key={`t${event.x}`} x={event.x} y={-1.1} fontSize={1.1} fontStyle="italic" fill="#0f172a">{event.tuplet}</text> : null))}
      {events.map((event, index) => {
        const chosen = selected?.kind === 'event' && Math.abs(selected.x - event.x) < 0.5;
        const colour = chosen ? '#7c3aed' : '#0f172a';
        const dots = (y: number, x: number) => (event.dots ? <circle cx={event.x + x} cy={Math.round(y * 2) % 2 === 0 ? y - 0.5 : y} r={0.2} /> : null);
        if (event.type === 'rest') {
          return (
            <g key={index} data-testid="pad-event" data-read={`rest${event.base}${event.dots ? '.' : ''}`} fill={colour}>
              {event.base >= 32
                ? <rect x={event.x - 0.6} y={event.base === 64 ? 1 : 1.5} width={1.2} height={0.5} />
                : <path d={glyphs[event.base >= 16 ? 'v7c' : event.base >= 8 ? 'va5' : event.base >= 4 ? 'v3c' : 'v55']} transform={`translate(${event.x - 0.45} 2)`} />}
              {dots(1.5, 1.2)}
            </g>
          );
        }
        const stem = shapeOf(event);
        const stemmed = event.base < 64 && slashStem(event);
        const read = `${event.type === 'slash' ? 'slash' : ''}${event.base}${event.dots ? '.' : ''}${event.type === 'note' ? `@${event.heads.map((head) => `${head.pos}${head.accidental ?? ''}`).join()}` : ''}`;
        return (
          <g key={index} data-testid="pad-event" data-read={read} fill={colour}>
            {event.heads.map((head) => {
              const y = head.pos / 2;
              const ledgers = head.pos < -1 ? Array.from({ length: Math.floor(-head.pos / 2) }, (_, line) => -1 - line) : head.pos > 9 ? Array.from({ length: Math.floor((head.pos - 8) / 2) }, (_, line) => 5 + line) : [];
              return (
                <g key={head.pos}>
                  {event.type === 'slash'
                    ? <path d={`M${event.x - 1.1} 3L${event.x + 0.5} 1h0.6L${event.x - 0.5} 3Z`} fill={event.base >= 32 ? 'white' : colour} stroke={colour} strokeWidth={0.18} strokeLinejoin="round" />
                    : <path d={glyphs[event.base >= 64 ? 'v1d' : event.base >= 32 ? 'v81' : 'vb']} transform={`translate(${event.x - (event.base >= 64 ? 0.85 : 0.59)} ${y})`} />}
                  {event.type === 'note' && ledgers.map((line) => <rect key={line} x={event.x - 1} y={line - 0.07} width={2} height={0.14} />)}
                  {head.accidental && ACCIDENTAL_GLYPH[head.accidental] && <path d={glyphs[ACCIDENTAL_GLYPH[head.accidental]!]} transform={`translate(${event.x - 1.75} ${y})`} />}
                  {dots(y, event.type === 'slash' ? 1.6 : 1.15)}
                </g>
              );
            })}
            {stemmed && <path d={`M${stem.x} ${stem.from}V${stem.to}`} stroke={colour} strokeWidth={0.13} />}
            {stemmed && !stem.group && flagsOf(event.base) > 0 && (
              <path d={glyphs[flagsOf(event.base) === 1 ? (stem.up ? 'v54' : 'v9a') : stem.up ? 'v3f' : 'v8f']} transform={`translate(${stem.x} ${stem.to})`} />
            )}
          </g>
        );
      })}
      {[...groups].map(([beam, group]) => {
        const shapes = group.map((event) => ({ ...shapeOf(event), level: flagsOf(event.base) })).sort((left, right) => left.x - right.x);
        const { to, up } = shapes[0]!;
        return (
          <g key={beam} fill="#0f172a">
            {[1, 2, 3].flatMap((level) => shapes.map((shape, index) => {
              if (shape.level < level) return null;
              const next = shapes[index + 1];
              const joined = next && next.level >= level;
              const before = shapes[index - 1];
              if (!joined && before && before.level >= level) return null;
              const end = joined ? next.x : shape.x + (next ? 1 : -1);
              return <rect key={`${level}:${index}`} x={Math.min(shape.x, end)} y={to + (level - 1) * (up ? 0.75 : -0.75) - (up ? 0 : 0.5)} width={Math.abs(end - shape.x)} height={0.5} />;
            }))}
          </g>
        );
      })}
      {bar.chords.map((chord) => (
        <text key={chord.x} data-testid="pad-chord" x={chord.x} y={-2.2} fontSize={1.9} fontWeight={600} fill={selected?.kind === 'chord' && Math.abs(selected.x - chord.x) < 0.5 ? '#7c3aed' : '#0f172a'}>{chord.text}</text>
      ))}
    </>
  );
}

const fixed = (bar: PadBar, chords: PadChordCorrection[]): PadBar => (chords.length === 0 ? bar : {
  ...bar,
  chords: bar.chords.flatMap((chord): PadChord[] => {
    const fix = chords.find((entry) => Math.abs(entry.x - chord.x) < 1);
    return !fix ? [chord] : fix.text ? [{ ...chord, text: fix.text }] : [];
  }),
});

/**
 * A window to write in by hand. Its staves keep their size and place, the ink stays until it is inserted,
 * and the notes that were read stand on it at once. A tap on one of them corrects it.
 */
export default function HandwritingPad({ coreDocument, start, pencilInUse, onApply, onTarget, onWriteOnPage, onClose }: Props) {
  const { t, say } = useI18n();
  const surfaceRef = useRef<SVGSVGElement>(null);
  const livePathRef = useRef<SVGPathElement>(null);
  const [size, setSize] = useState({ width: 0, rows: 2 });
  const [glyphs, setGlyphs] = useState<Record<string, string>>({});
  const [recognizer, setRecognizer] = useState<HandwritingRecognizer | null>(null);
  const [strokes, setStrokes] = useState<DrawnStroke[]>([]);
  const [history, setHistory] = useState<PadStep[]>([]);
  const [readStrokes, setReadStrokes] = useState<DrawnStroke[]>([]);
  const [fixes, setFixes] = useState<Record<number, BarFix>>({});
  const [mode, setMode] = useState<PadMode>('auto');
  const [selected, setSelected] = useState<Selection | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Staves that can be written on by hand.
  const staves = useMemo(() => coreDocument.score.parts.flatMap((part) => part.staves.flatMap((staff) => {
    const target = { corePartId: part.id, staffIndex: staff.staffIndex, voiceId: 1, measureNumber: 1 };
    return padStaffAt(coreDocument, target) ? [{ ...target, name: `${part.name || t('pad.staff')}${part.staves.length > 1 ? ` ${staff.staffIndex}` : ''}` }] : [];
  })), [coreDocument, t]);
  const [staffKey, setStaffKey] = useState(() => `${start.corePartId ?? ''}:${start.staffIndex ?? 1}`);
  const staff = staves.find((entry) => `${entry.corePartId}:${entry.staffIndex}` === staffKey) ?? staves.find((entry) => entry.corePartId === start.corePartId) ?? staves[0];
  const [measureNumber, setMeasureNumber] = useState(Math.max(1, start.measureNumber));
  const target: PadTarget | null = useMemo(() => (staff ? { corePartId: staff.corePartId, staffIndex: staff.staffIndex, voiceId: 1, measureNumber } : null), [measureNumber, staff]);
  const head = target ? padStaffAt(coreDocument, target) : null;
  // Without a staff to write on there is no surface either.
  const writable = Boolean(head);

  const lead = head ? 4.2 + Math.abs(head.fifths) : 5;
  const inRow = Math.max(1, Math.min(4, Math.floor((size.width / SPACE - lead - 0.5) / MIN_BAR_SPACES)));
  const boxes = useMemo<PadBox[]>(() => {
    const width = (size.width - (lead + 0.5) * SPACE) / inRow;
    return size.width === 0 ? [] : Array.from({ length: inRow * size.rows }, (_, index) => {
      const row = Math.floor(index / inRow);
      const left = lead * SPACE + (index % inRow) * width;
      return { left, right: left + width, staffTop: (row * ROW + ABOVE) * SPACE, rowTop: row * ROW * SPACE, rowBottom: (row + 1) * ROW * SPACE };
    });
  }, [inRow, lead, size]);

  useLayoutEffect(() => {
    const surface = surfaceRef.current?.parentElement;
    if (!surface) return undefined;
    const measure = () => {
      const width = surface.clientWidth;
      setSize((current) => {
        const rows = Math.max(1, Math.min(3, Math.floor((window.innerHeight * 0.56) / (ROW * SPACE))));
        return current.width === width && current.rows === rows ? current : { width, rows };
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(surface);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [writable]);

  useEffect(() => {
    let gone = false;
    void loadGlyphOutlines(GLYPHS).then((loaded) => { if (!gone) setGlyphs(loaded); });
    void loadHandwritingRecognizer().then((loaded) => { if (!gone) setRecognizer(() => loaded); }).catch((error) => {
      console.error('[handwriting]', error);
      if (!gone) setMessage(t('handwriting.problem.failed'));
    });
    return () => { gone = true; };
  }, [t]);

  // The ink is read after a short rest of the hand, and only the bars that changed.
  const writingRef = useRef(false);
  useEffect(() => {
    if (strokes === readStrokes) return undefined;
    let timer = 0;
    const settle = () => { if (writingRef.current) timer = window.setTimeout(settle, READ_AFTER_MS); else setReadStrokes(strokes); };
    timer = window.setTimeout(settle, strokes.length === 0 ? 0 : READ_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [readStrokes, strokes]);

  const cacheRef = useRef(new Map<string, PadBar>());
  const strokeIds = useRef(new WeakMap<DrawnStroke, number>());
  const nextId = useRef(1);
  const sorted = useMemo(() => (boxes.length > 0 ? padBarsOf(readStrokes, boxes, SPACE) : []), [boxes, readStrokes]);
  const cachedDocument = useRef(coreDocument);
  const bars = useMemo<PadBar[]>(() => boxes.map((box, index) => {
    if (cachedDocument.current !== coreDocument) { cacheRef.current.clear(); cachedDocument.current = coreDocument; }
    const here = target && { ...target, measureNumber: target.measureNumber + index };
    const capacity = (here && padStaffAt(coreDocument, here)?.capacity) || 64;
    const width = (box.right - box.left) / SPACE;
    const inBar = ([x, y]: [number, number]): [number, number] => [(x - box.left) / SPACE, (y - box.staffTop) / SPACE];
    const mine = (sorted[index] ?? []).map((at) => readStrokes[at]!);
    if (!recognizer || !here) return { events: [], chords: [], unread: [], total: 0, capacity };
    const fix = fixes[index] ?? NO_FIX;
    const key = `${here.corePartId}:${here.staffIndex}:${here.measureNumber}|${capacity}|${mode}|${box.left}:${width}|${mine.map((stroke) => {
      if (!strokeIds.current.has(stroke)) strokeIds.current.set(stroke, nextId.current++);
      return strokeIds.current.get(stroke);
    }).join()}|${JSON.stringify(fix)}`;
    let read = cacheRef.current.get(key);
    if (!read) {
      try {
        const ink = mine.map((stroke) => stroke.map(inBar));
        read = readPrintedBar(coreDocument, here, width, ink, recognizer, mode, fix.events, fix.chords) ?? undefined;
        if (!read) {
          const printed = printedChordsAt(coreDocument, here, width, fix.chords);
          const written = fixed(readPadBar(ink, capacity, recognizer, mode, fix.events), fix.chords);
          read = { ...written, chords: [...printed.chords, ...written.chords], removed: printed.removed };
        }
      } catch (error) {
        console.error('[handwriting]', error);
        read = { events: [], chords: [], unread: mine.map((_, at) => at), total: 0, capacity };
      }
      if (cacheRef.current.size > 60) cacheRef.current.clear();
      cacheRef.current.set(key, read);
    }
    return read;
  }), [boxes, coreDocument, fixes, mode, readStrokes, recognizer, sorted, target]);
  const unread = useMemo(() => new Set(bars.flatMap((bar, index) => bar.unread.map((at) => readStrokes[sorted[index]![at]!]!))), [bars, readStrokes, sorted]);
  const readSet = useMemo(() => new Set(readStrokes), [readStrokes]);

  const state = useRef<PadStep>({ strokes, fixes });
  const show = useCallback((step: PadStep) => { state.current = step; setStrokes(step.strokes); setFixes(step.fixes); }, []);
  const change = useCallback((next: Partial<PadStep>) => {
    const before = state.current;
    setHistory((steps) => [...steps.slice(-199), before]);
    show({ ...before, ...next });
  }, [show]);
  const steps = useRef(history);
  steps.current = history;
  const undo = useCallback(() => {
    const last = steps.current[steps.current.length - 1];
    setSelected(null);
    if (!last) return;
    setHistory((all) => all.slice(0, -1));
    show(last);
  }, [show]);
  const changed = strokes.length > 0 || Object.keys(fixes).length > 0;

  const latest = useRef({ bars, boxes, pencilInUse, changed, undo, onClose, readCurrent: false });
  latest.current = { bars, boxes, pencilInUse, changed, undo, onClose, readCurrent: strokes === readStrokes };

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return undefined;
    let active: { id: number; stroke: DrawnStroke; type: string; began: number } | null = null;
    let penSeen = false;
    const point = (event: PointerEvent): [number, number] => {
      const box = surface.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    const draw = () => livePathRef.current?.setAttribute('d', active ? pathOf(active.stroke) : '');
    /** The sign that was read where somebody taps. */
    const signAt = ([x, y]: [number, number]): Selection | null => {
      for (const [index, box] of latest.current.boxes.entries()) {
        if (x < box.left || x > box.right || y < box.rowTop || y > box.rowBottom) continue;
        const [sx, sy] = [(x - box.left) / SPACE, (y - box.staffTop) / SPACE];
        const bar = latest.current.bars[index];
        const event = bar?.events.find((entry) => (entry.type === 'note' ? entry.heads : [{ pos: 4 }]).some((note) => sx - entry.x > -0.8 && sx - entry.x < DOT_FROM && Math.abs(note.pos / 2 - sy) < (entry.type === 'note' ? 0.75 : 1.3)));
        if (event) return { bar: index, kind: 'event', x: event.x };
        const chord = bar?.chords.find((entry) => sx > entry.x - 0.4 && sx < entry.x + 1.1 * entry.text.length + 0.4 && sy > -4.2 && sy < -1.6);
        if (chord) return { bar: index, kind: 'chord', x: chord.x };
      }
      return null;
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (event.pointerType === 'pen') {
        penSeen = true;
        // The hand that lies on the glass came first: it is no ink.
        if (active?.type === 'touch') active = null;
      }
      if (active) return;
      event.preventDefault();
      active = { id: event.pointerId, stroke: [point(event)], type: event.pointerType, began: performance.now() };
      writingRef.current = true;
      surface.setPointerCapture?.(event.pointerId);
      setMessage(null);
      draw();
    };
    const fingerOnlyTaps = (type: string) => type === 'touch' && (penSeen || latest.current.pencilInUse);
    const move = (event: PointerEvent) => {
      if (event.pointerId !== active?.id) return;
      const parts = event.getCoalescedEvents?.() ?? [];
      for (const part of parts.length > 0 ? parts : [event]) addInkPoint(active.stroke, point(part));
      if (!fingerOnlyTaps(active.type)) draw();
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== active?.id) return;
      const { stroke, type, began } = active;
      active = null;
      writingRef.current = false;
      draw();
      const box = boundsOf([stroke]);
      const tap = Math.hypot(box.right - box.x, box.bottom - box.y) < 0.35 * SPACE && performance.now() - began < 400;
      const sign = tap && (latest.current.readCurrent || type === 'touch') ? signAt(stroke[0]!) : null;
      if (sign) { setSelected(sign); return; }
      setSelected(null);
      if (fingerOnlyTaps(type)) return;
      const all = [...state.current.strokes, stroke];
      change({ strokes: rubOut(all, SPACE) ?? all });
    };
    const cancel = (event: PointerEvent) => {
      if (event.pointerId !== active?.id) return;
      active = null; writingRef.current = false; draw();
    };
    // Safari scrolls and selects with a pencil unless this is refused, and it must not be passive.
    const hold = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || document.querySelector('[role="dialog"]')) return;
      const isUndo = (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z';
      if (isUndo && !latest.current.changed) return;
      if (!isUndo && event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (isUndo) latest.current.undo(); else if (!latest.current.changed) latest.current.onClose(); else setSelected(null);
    };
    surface.addEventListener('pointerdown', down);
    surface.addEventListener('pointermove', move);
    surface.addEventListener('pointerup', up);
    surface.addEventListener('pointercancel', cancel);
    surface.addEventListener('touchstart', hold, { passive: false });
    surface.addEventListener('touchmove', hold, { passive: false });
    window.addEventListener('keydown', key, true);
    return () => {
      surface.removeEventListener('pointerdown', down);
      surface.removeEventListener('pointermove', move);
      surface.removeEventListener('pointerup', up);
      surface.removeEventListener('pointercancel', cancel);
      surface.removeEventListener('touchstart', hold);
      surface.removeEventListener('touchmove', hold);
      window.removeEventListener('keydown', key, true);
    };
  }, [change, writable]);

  const showTarget = useRef(onTarget);
  showTarget.current = onTarget;
  useEffect(() => { showTarget.current?.(measureNumber); }, [measureNumber]);

  const written = bars.reduce((last, bar, index) => (padBarChanged(bar) ? index + 1 : last), 0);
  const tooLong = bars.findIndex((bar) => padBarChanged(bar) && bar.total > bar.capacity);
  const problem = bars.find((bar) => bar.edit?.problem === 'tuplet' || bar.edit?.problem === 'no-room')?.edit?.problem;
  const waiting = strokes !== readStrokes;
  const clear = () => { change({ strokes: [], fixes: {} }); setSelected(null); };
  const insert = () => {
    if (!target || written === 0) return;
    const result = onApply(padCommands(coreDocument, target, bars));
    if (!result.ok) { setMessage(result.message ? say(result.message) : t('handwriting.problem.nothingRead')); return; }
    show({ strokes: [], fixes: {} }); setReadStrokes([]); setHistory([]); setSelected(null);
    // The last bar stays in sight, with the next empty ones behind it.
    setMeasureNumber(measureNumber + Math.max(written - (boxes.length > 1 ? 1 : 0), 0));
    setMessage(t('pad.inserted'));
  };

  const chosenBar = selected ? bars[selected.bar] : undefined;
  const nearest = <T extends { x: number }>(list: T[] | undefined) => list?.find((entry) => selected && Math.abs(entry.x - selected.x) < 0.5);
  const event = selected?.kind === 'event' ? nearest(chosenBar?.events) : undefined;
  const chord = selected?.kind === 'chord' ? nearest(chosenBar?.chords) : undefined;
  const correct = (next: Partial<PadEvent> | null) => {
    if (!selected || !event) return;
    const { x, look: _look, tuplet: _tuplet, ...rest } = event;
    // The rhythm of a tuplet stays as it is.
    if (event.look && next && ('base' in next || 'dots' in next || next.type === 'rest')) { setMessage(t('handwriting.problem.tuplet')); return; }
    const correction: PadCorrection = { x, event: next ? { ...rest, ...next } : null };
    const fix = fixes[selected.bar] ?? NO_FIX;
    change({ fixes: { ...fixes, [selected.bar]: { ...fix, events: [...fix.events.filter((entry) => Math.abs(entry.x - x) > 0.5), correction] } } });
    if (!next) setSelected(null);
  };
  const correctChord = (text: string | null) => {
    if (!selected || !chord) return;
    const fix = fixes[selected.bar] ?? NO_FIX;
    change({ fixes: { ...fixes, [selected.bar]: { ...fix, chords: [...fix.chords.filter((entry) => Math.abs(entry.x - chord.x) > 0.5), { x: chord.x, text }] } } });
    if (!text) setSelected(null);
  };
  const withHeads = (edit: (note: PadHead) => PadHead) => correct({ heads: event!.heads.map(edit) });
  const accidental = (kind: 'sharp' | 'flat' | 'natural') => withHeads((note) => ({ pos: note.pos, ...(note.accidental === kind ? {} : { accidental: kind }) }));

  const button = (active = false) => `flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-3 text-sm font-semibold disabled:opacity-40 ${active ? 'nex-brand-active' : 'nex-brand-button'}`;
  const firstBar = shownBar(coreDocument, measureNumber);

  if (!staff || !head) {
    return (
      <section data-testid="handwriting-pad" className="flex items-center gap-3 border-t border-nex-border bg-white p-4 text-sm text-slate-600">
        <span className="flex-1">{t('pad.noStaff')}</span>
        <button type="button" className={button()} onClick={onClose}>{t('pad.close')}</button>
      </section>
    );
  }

  return (
    <section data-testid="handwriting-pad" aria-label={t('pad.title')} className="nex-handwriting-pad relative z-30 shrink-0 select-none border-t border-nex-border bg-white shadow-[0_-8px_24px_-16px_rgba(15,23,42,0.4)]">
      <div className="flex items-center gap-2 overflow-x-auto px-3 py-1.5">
        {event ? (
          <div data-testid="pad-correction" className="flex items-center gap-1.5" role="toolbar" aria-label={t('pad.correct')}>
            {([64, 32, 16, 8, 4] as const).map((base) => (
              <button key={base} type="button" aria-label={t(VALUE_KEY[base]!)} title={t(VALUE_KEY[base]!)} aria-pressed={(event.look ?? event.base) === base} className={button((event.look ?? event.base) === base)} onClick={() => correct({ base, ...(base >= 16 ? { beam: undefined } : {}) })}>
                <EngravedNoteGlyph duration={DURATION[base]} rest={event.type === 'rest'} className="h-7 w-5" />
              </button>
            ))}
            <button type="button" aria-pressed={event.dots > 0} aria-label={t('pad.dot')} title={t('pad.dot')} className={button(event.dots > 0)} onClick={() => correct({ dots: event.dots ? 0 : 1 })}>•</button>
            <span className="mx-1 h-6 w-px bg-nex-border" />
            <button type="button" aria-pressed={event.type === 'note'} className={button(event.type === 'note')} onClick={() => correct({ type: 'note', heads: event.heads.length ? event.heads : [{ pos: 4 }] })}>{t('pad.note')}</button>
            <button type="button" aria-pressed={event.type === 'slash'} className={button(event.type === 'slash')} onClick={() => correct({ type: 'slash', heads: [{ pos: 4 }] })}>{t('pad.slash')}</button>
            <button type="button" aria-pressed={event.type === 'rest'} className={button(event.type === 'rest')} onClick={() => correct({ type: 'rest', heads: [], beam: undefined })}>{t('pad.rest')}</button>
            {event.type === 'note' && (
              <>
                <span className="mx-1 h-6 w-px bg-nex-border" />
                <button type="button" aria-label={t('pad.higher')} title={t('pad.higher')} className={button()} onClick={() => withHeads((note) => ({ ...note, pos: note.pos - 1 }))}>▲</button>
                <button type="button" aria-label={t('pad.lower')} title={t('pad.lower')} className={button()} onClick={() => withHeads((note) => ({ ...note, pos: note.pos + 1 }))}>▼</button>
                {(['flat', 'natural', 'sharp'] as const).map((kind) => (
                  <button key={kind} type="button" aria-label={t(`pad.${kind}`)} title={t(`pad.${kind}`)} aria-pressed={event.heads.some((note) => note.accidental === kind)} className={button(event.heads.some((note) => note.accidental === kind))} onClick={() => accidental(kind)}>
                    <svg viewBox="-0.3 -1.7 1.5 3.2" className="h-7 w-4" fill="currentColor" aria-hidden><path d={glyphs[ACCIDENTAL_GLYPH[kind]!]} /></svg>
                  </button>
                ))}
              </>
            )}
            <button type="button" className={button()} onClick={() => correct(null)}>{t('pad.delete')}</button>
            <button type="button" className={button()} onClick={() => setSelected(null)}>{t('pad.done')}</button>
          </div>
        ) : chord ? (
          <form key={`${selected!.bar}:${chord.x}`} data-testid="pad-chord-correction" className="flex items-center gap-1.5" onSubmit={(submit) => { submit.preventDefault(); correctChord(String(new FormData(submit.currentTarget).get('chord') ?? '').trim() || null); setSelected(null); }}>
            <input name="chord" defaultValue={chord.text} aria-label={t('pad.chord')} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="h-11 w-40 rounded-lg border border-nex-border px-3 text-base" />
            <button type="submit" className={button(true)}>{t('pad.done')}</button>
            <button type="button" className={button()} onClick={() => correctChord(null)}>{t('pad.delete')}</button>
          </form>
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t('pad.from')}>
              <button type="button" aria-label={t('pad.earlier')} className={button()} disabled={measureNumber <= 1 || changed} onClick={() => setMeasureNumber(measureNumber - 1)}>‹</button>
              <span data-testid="pad-target" className="min-w-20 text-center text-sm font-semibold tabular-nums">{t('pad.bar', { bar: firstBar })}</span>
              <button type="button" aria-label={t('pad.later')} className={button()} disabled={!head.exists || changed} onClick={() => setMeasureNumber(measureNumber + 1)}>›</button>
            </div>
            {staves.length > 1 && (
              <select aria-label={t('pad.staff')} className="h-11 max-w-44 rounded-lg border border-nex-border bg-white px-2 text-sm disabled:opacity-40" disabled={changed} value={`${staff.corePartId}:${staff.staffIndex}`} onChange={(pick) => setStaffKey(pick.target.value)}>
                {staves.map((entry) => <option key={`${entry.corePartId}:${entry.staffIndex}`} value={`${entry.corePartId}:${entry.staffIndex}`}>{entry.name}</option>)}
              </select>
            )}
            <div className="flex shrink-0 gap-1" role="group" aria-label={t('pad.mode')}>
              {(['auto', 'notes', 'slashes'] as const).map((entry) => (
                <button key={entry} type="button" data-testid={`pad-mode-${entry}`} aria-pressed={mode === entry} className={button(mode === entry)} onClick={() => setMode(entry)}>{t(`pad.mode.${entry}`)}</button>
              ))}
            </div>
            <button type="button" className={button()} onClick={onWriteOnPage}>{t('pad.onPage')}</button>
          </>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button type="button" data-testid="pad-undo" aria-label={t('pad.undo')} title={t('pad.undo')} className={button()} disabled={history.length === 0} onClick={undo}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
          </button>
          <button type="button" data-testid="pad-clear" className={button()} disabled={!changed} onClick={clear}>{t('pad.clear')}</button>
          <button type="button" data-testid="pad-insert" className={button(true)} disabled={written === 0 || tooLong >= 0 || Boolean(problem) || waiting} onClick={insert}>{t('pad.insert')}</button>
          <button type="button" data-testid="pad-close" aria-label={t('pad.close')} title={t('pad.close')} className={button()} onClick={onClose}>✕</button>
        </div>
      </div>
      <div className="relative w-full overflow-hidden" style={{ height: size.rows * ROW * SPACE }}>
        <svg ref={surfaceRef} data-testid="handwriting-surface" className="absolute inset-0 h-full w-full cursor-crosshair touch-none" role="img" aria-label={t('pad.hint')}>
          {Array.from({ length: size.rows }, (_, row) => (
            <g key={row} transform={`translate(0 ${(row * ROW + ABOVE) * SPACE}) scale(${SPACE})`}>
              {[0, 1, 2, 3, 4].map((line) => <path key={line} d={`M0.4 ${line}H${size.width / SPACE - 0.5}`} stroke="#94a3b8" strokeWidth={0.06} />)}
              {Object.keys(glyphs).length > 0 && <StaffHead clef={head.clef} fifths={head.fifths} glyphs={glyphs} />}
            </g>
          ))}
          {boxes.map((box, index) => {
            const bar = bars[index]!;
            const over = bar.total > bar.capacity;
            return (
              <g key={index} data-testid="pad-bar" data-left={box.left} data-top={box.staffTop} data-space={SPACE} transform={`translate(${box.left} ${box.staffTop}) scale(${SPACE})`}>
                <path d={`M${(box.right - box.left) / SPACE} 0V4`} stroke="#64748b" strokeWidth={0.12} />
                <text x={0.2} y={-0.6} fontSize={0.75} fill="#94a3b8">{shownBar(coreDocument, measureNumber + index)}</text>
                {padBarChanged(bar) && bar.events.length > 0 && Math.abs(bar.total - bar.capacity) > 0.01 && (over || !bar.edit) && (
                  <text data-testid={over ? 'pad-too-long' : 'pad-short'} x={(box.right - box.left) / SPACE - 0.5} y={7.9} textAnchor="end" fontSize={0.78} fill={over ? '#b91c1c' : '#64748b'}>
                    {t(over ? 'pad.tooLong' : 'pad.short', { have: +(bar.total / 16).toFixed(2), need: +(bar.capacity / 16).toFixed(2) })}
                  </text>
                )}
              </g>
            );
          })}
          <g fill="none" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            {strokes.map((stroke, index) => {
              const lost = unread.has(stroke);
              const done = readSet.has(stroke) && recognizer && !lost;
              return <path key={index} data-testid="handwriting-ink" data-unread={lost || undefined} d={pathOf(stroke)} stroke={lost ? '#dc2626' : '#1d4ed8'} style={{ opacity: done ? 0.2 : 1, transition: 'opacity 240ms' }} />;
            })}
          </g>
          {Object.keys(glyphs).length > 0 && boxes.map((box, index) => (
            <g key={index} className="pointer-events-none" transform={`translate(${box.left} ${box.staffTop}) scale(${SPACE})`}>
              <Engraved bar={bars[index]!} glyphs={glyphs} selected={selected?.bar === index ? selected : null} />
            </g>
          ))}
          <path ref={livePathRef} fill="none" stroke="#1d4ed8" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {!changed && !message && <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-sm text-slate-500">{t('pad.hint')}</p>}
        {(message || problem || unread.size > 0) && (
          <p role="status" data-testid="handwriting-message" className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-lg bg-slate-900/90 px-4 py-2 text-center text-sm font-medium text-white">{message ?? t(problem === 'tuplet' ? 'handwriting.problem.tuplet' : problem ? 'handwriting.problem.noRoom' : 'pad.unread')}</p>
        )}
      </div>
    </section>
  );
}
