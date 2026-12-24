'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { EngravedNoteGlyph } from '@/components/EngravedNoteGlyph';
import type { NoteDuration } from '@/hooks/useNoteEditor';
import type { GhostStemDirection } from '@/src/render-bridge/utils/svg-helpers';
import type { Finger } from '@/src/score-input/finger-gesture';

const WIDTH = 232;
const HEIGHT = 176;
/** From the touch point to the loupe: a fingertip covers about this much around it. */
const CLEAR_OF_FINGER = 52;
const EDGE = 8;
/** Under the status bar of the iPad. */
const TOP_EDGE = 28;
/** Between two staff lines in the loupe; the engraver draws a note for lines 10 px apart. */
const SPACE = 14;
const STAFF_AREA = { top: 40, height: 102 };

/** Above the finger; beside it where the window ends, never under it, where the hand is. */
export function placeLoupe(finger: { x: number; y: number }, window: { width: number; height: number }) {
  const inside = (value: number, size: number, end: number, start = EDGE) => Math.max(start, Math.min(value, end - size - EDGE));
  const above = finger.y - CLEAR_OF_FINGER - HEIGHT;
  if (above >= TOP_EDGE) return { side: 'above' as const, left: inside(finger.x - WIDTH / 2, WIDTH, window.width), top: above };
  const left = finger.x - CLEAR_OF_FINGER - WIDTH;
  const side = left >= EDGE ? 'left' as const : 'right' as const;
  return { side, left: side === 'left' ? left : finger.x + CLEAR_OF_FINGER, top: inside(finger.y - HEIGHT / 2, HEIGHT, window.height, TOP_EDGE) };
}

/** Where the top staff line stands in the loupe, so that both the note and most of the staff are seen. */
export function loupeStaffTop(staffStep: number, lineCount: number) {
  const staffHeight = (lineCount - 1) * SPACE;
  const centred = STAFF_AREA.top + (STAFF_AREA.height - staffHeight) / 2;
  const note = centred + staffStep * (SPACE / 2);
  const highest = STAFF_AREA.top + SPACE;
  const lowest = STAFF_AREA.top + STAFF_AREA.height - SPACE;
  return centred + (note < highest ? highest - note : note > lowest ? lowest - note : 0);
}

export interface PitchLoupeProps {
  /** The finger that holds the note, where it began to. */
  finger: Finger;
  pitch: string;
  /** "Bar 3, beat 2". */
  where: string;
  /** Half spaces under the top line; negative above it. */
  staffStep: number;
  lineCount: number;
  duration: NoteDuration;
  dotted: boolean;
  alter: number;
  stemDirection: GhostStemDirection;
  color: string;
  /** On a tablature staff the fret stands in the place of the note. */
  fret?: number | null;
}

/** The note a finger holds, drawn large and clear of the finger, at its true place on the staff. */
export function PitchLoupe({ finger, pitch, where, staffStep, lineCount, duration, dotted, alter, stemDirection, color, fret = null }: PitchLoupeProps) {
  const [at, setAt] = useState({ x: finger.x, y: finger.y });
  useEffect(() => {
    setAt({ x: finger.x, y: finger.y });
    const follow = (event: PointerEvent) => {
      if (event.pointerId === finger.id) setAt({ x: event.clientX, y: event.clientY });
    };
    window.addEventListener('pointermove', follow, true);
    return () => window.removeEventListener('pointermove', follow, true);
  }, [finger]);
  if (typeof document === 'undefined') return null;

  const place = placeLoupe(at, { width: window.innerWidth, height: window.innerHeight });
  const top = loupeStaffTop(staffStep, lineCount);
  const noteY = top + staffStep * (SPACE / 2);
  const middle = WIDTH / 2;
  const lastStep = (lineCount - 1) * 2;
  const ledgerSteps: number[] = [];
  if (fret == null) {
    for (let step = -2; step >= staffStep; step -= 2) ledgerSteps.push(step);
    for (let step = lastStep + 2; step <= staffStep; step += 2) ledgerSteps.push(step);
  }
  return createPortal(
    <div
      role="status"
      data-testid="pitch-loupe"
      data-loupe-placement={place.side}
      data-loupe-pitch={pitch}
      data-loupe-staff-step={staffStep}
      aria-label={`${pitch}, ${where}`}
      className="pointer-events-none fixed z-[70] overflow-hidden rounded-2xl border border-slate-300/90 bg-white shadow-[0_16px_44px_-14px_rgba(15,23,42,0.45)]"
      style={{ left: `${place.left}px`, top: `${place.top}px`, width: `${WIDTH}px`, height: `${HEIGHT}px` }}
    >
      <div className="absolute inset-x-3 top-2 flex items-center justify-between gap-2">
        <span className="rounded-full bg-nex-accent px-3 py-0.5 text-base font-bold text-white">{pitch}</span>
        <span className="truncate text-[13px] font-semibold text-slate-600">{where}</span>
      </div>
      <svg className="absolute inset-0" width={WIDTH} height={HEIGHT} aria-hidden>
        {Array.from({ length: lineCount }, (_, line) => (
          <line key={`line:${line}`} x1="16" x2={WIDTH - 16} y1={top + line * SPACE} y2={top + line * SPACE} stroke="#64748b" strokeWidth="1.2" />
        ))}
        {ledgerSteps.map((step) => (
          <line key={`ledger:${step}`} x1={middle - 15} x2={middle + 15} y1={top + step * (SPACE / 2)} y2={top + step * (SPACE / 2)} stroke="#64748b" strokeWidth="1.4" />
        ))}
        {fret != null && (
          <text x={middle} y={noteY} textAnchor="middle" dominantBaseline="central" fontSize="20" fontWeight="700" fill={color} stroke="#fff" strokeWidth="5" paintOrder="stroke">{fret}</text>
        )}
      </svg>
      {fret == null && (
        <div className="absolute left-0 top-0" style={{ transform: `translate(${middle}px, ${noteY}px) scale(${SPACE / 10})`, transformOrigin: '0 0' }}>
          <EngravedNoteGlyph
            duration={duration}
            dotted={dotted}
            stemDirection={stemDirection}
            accidentalAlter={alter}
            noteheadCenterX={0}
            noteheadCenterY={0}
            color={color}
          />
        </div>
      )}
    </div>,
    document.body,
  );
}
