import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { estimateOpening, readOpeningTimes, rememberOpeningTime, type OpeningKind } from '@/lib/opening-estimate';

export interface OpeningProgressState { startedAt: number; estimateMs: number; phase: 'converting' | 'drawing' | 'done' }

/** Short work shows no bar, it would only flash: what is expected to be short gets more time before one appears. */
export const openingBarDelay = (estimateMs: number) => (estimateMs < 2000 ? 2000 : 500);
/** A file that is open already is not drawn again; then nobody reports that it is ready. */
const NO_DRAWING_MS = 3000;

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Follows a file from the choice to the drawn score. `onEnd` runs once, when the score stands or the work failed. */
export function useOpeningProgress(onEnd: () => void) {
  const [state, setState] = useState<OpeningProgressState | null>(null);
  const workRef = useRef<{ startedAt: number; kind: OpeningKind; bytes: number; estimateMs: number; phase: 'converting' | 'drawing' } | null>(null);
  const timerRef = useRef(0);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const end = useCallback((drawn: boolean) => {
    const work = workRef.current;
    window.clearTimeout(timerRef.current);
    workRef.current = null;
    const elapsed = work ? performance.now() - work.startedAt : 0;
    if (work && drawn) rememberOpeningTime(storage(), { kind: work.kind, bytes: work.bytes, ms: elapsed });
    const close = () => {
      setState(null);
      onEndRef.current();
    };
    if (work && drawn && elapsed > openingBarDelay(work.estimateMs)) {
      setState((current) => current && { ...current, phase: 'done' });
      timerRef.current = window.setTimeout(close, 350);
    } else {
      close();
    }
  }, []);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return useMemo(() => ({
    state,
    start(kind: OpeningKind, bytes: number) {
      window.clearTimeout(timerRef.current);
      const startedAt = performance.now();
      const estimateMs = estimateOpening(kind, bytes, readOpeningTimes(storage()));
      workRef.current = { startedAt, estimateMs, kind, bytes, phase: 'converting' };
      setState({ startedAt, estimateMs, phase: 'converting' });
    },
    /** The score is loaded; what is left is drawing it. */
    draw() {
      if (!workRef.current) return;
      workRef.current.phase = 'drawing';
      setState((current) => current && { ...current, phase: 'drawing' });
      timerRef.current = window.setTimeout(() => end(false), NO_DRAWING_MS);
    },
    drawingStarted() {
      if (workRef.current?.phase === 'drawing') window.clearTimeout(timerRef.current);
    },
    drawn() {
      if (workRef.current?.phase === 'drawing') end(true);
    },
    fail() {
      if (workRef.current) end(false);
    },
  }), [end, state]);
}
