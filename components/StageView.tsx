'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { atLastView, halfTurn, stageActionOf, stageTurn, type HalfTurn } from '@/lib/stage-view';

const CONTROLS_SHOWN_MS = 2500;
const SWIPE_PX = 50;
/** In a still view a tap up here shows the buttons, and no other does: they would lie over the music at every turn. */
const CONTROLS_STRIP_PX = 90;
/** So long the button to leave is held while the stage is locked. */
const HOLD_TO_LEAVE_MS = 800;

type StageKeys = RefObject<((event: KeyboardEvent) => void) | null>;

/**
 * Call it before any other hook that listens for keys: in the stage view no key may reach the editor, and the listener
 * that was added first hears a key first.
 */
export function useStageKeys(): StageKeys {
  const keysRef = useRef<((event: KeyboardEvent) => void) | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => keysRef.current?.(event);
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);
  return keysRef;
}

interface StageViewProps {
  children: ReactNode;
  keysRef: StageKeys;
  playing?: boolean;
  /** Without it there is nothing to play. */
  onPlayPause?: () => void;
  onZoom: (direction: 'zoom-in' | 'zoom-out') => void;
  onLeave: () => void;
  /** One more turn at the last or before the first view. */
  onPastEnd?: () => void;
  onPastStart?: () => void;
  /** Turn in two steps: the upper half shows what comes next while the lower one is played. */
  halfTurns?: boolean;
  /** Only turning is left, and a button that is held to leave. */
  locked?: boolean;
  dark?: boolean;
  /** The view does not scroll under a finger; swipes turn, and a tap at the top shows the buttons. */
  still?: boolean;
  /** Names the drawing that is shown; another one ends a half turn. */
  sheetKey?: string;
  /** A small line while the last view is shown. */
  lastLine?: string;
  /** More buttons. */
  controls?: ReactNode;
  texts: { label: string; play: string; pause: string; bigger: string; smaller: string; leave: string };
}

/** The lower ends of the systems, from the top of the sheet. */
function systemEnds(view: HTMLElement) {
  const origin = view.getBoundingClientRect().top - view.scrollTop;
  return [...view.querySelectorAll('[data-layout-system-guide]')].map((guide) => guide.getBoundingClientRect().top - origin).sort((left, right) => left - right);
}

/** The score alone on the whole screen, to play from. It is only read here. */
export default function StageView({ children, keysRef, playing = false, onPlayPause, onZoom, onLeave, onPastEnd, onPastStart, halfTurns = false, locked = false, dark = false, still = false, sheetKey, lastLine, controls, texts }: StageViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [controlsShown, setControlsShown] = useState(true);
  const hideTimerRef = useRef(0);
  const [half, setHalf] = useState<HalfTurn | null>(null);
  const halfRef = useRef<HalfTurn | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [atEnd, setAtEnd] = useState(false);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  const showControls = useCallback(() => {
    setControlsShown(true);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setControlsShown(false), CONTROLS_SHOWN_MS);
  }, []);
  useEffect(() => {
    showControls();
    return () => window.clearTimeout(hideTimerRef.current);
  }, [showControls]);

  const showHalf = useCallback((view: HTMLElement | null, next: HalfTurn | null) => {
    halfRef.current = next;
    setHalf(next);
    const sheet = next && view?.querySelector<HTMLElement>('[data-stage-sheet]');
    if (!next || !sheet || !overlayRef.current) { overlayRef.current?.replaceChildren(); return; }
    const copy = sheet.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[data-layout-system-guide]').forEach((guide) => guide.remove());
    copy.style.transform = `translateY(${-next.next}px)`;
    overlayRef.current.replaceChildren(copy);
  }, []);

  const turn = useCallback((to: 'next' | 'previous' | 'start' | 'end') => {
    const view = rootRef.current?.querySelector<HTMLElement>('[data-testid="score-viewport"]');
    if (!view) return;
    const ends = systemEnds(view);
    const { scrollTop, clientHeight } = view;
    const open = halfRef.current;
    if (to === 'next') {
      if (!open && ends.length && atLastView(ends, scrollTop, clientHeight)) { act.current.onPastEnd?.(); return; }
      const first = !open && act.current.halfTurns ? halfTurn(ends, scrollTop, clientHeight) : null;
      if (first) { showHalf(view, first); return; }
    } else if (to === 'previous') {
      if (open) { showHalf(view, null); return; }
      if (scrollTop <= 0) { act.current.onPastStart?.(); return; }
    }
    const top = to === 'start' ? 0 : to === 'end' ? view.scrollHeight : open && to === 'next' ? open.next : stageTurn(ends, scrollTop, clientHeight, to);
    view.scrollTo({ top, behavior: 'instant' });
    showHalf(view, null);
  }, [showHalf]);

  // Whether the last view is shown changes with every turn, every size and every score.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || lastLine == null) return;
    let frame = 0;
    const look = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const view = root.querySelector<HTMLElement>('[data-testid="score-viewport"]');
        const ends = view ? systemEnds(view) : [];
        setAtEnd(Boolean(view && ends.length && atLastView(ends, view.scrollTop, view.clientHeight)));
      });
    };
    look();
    root.addEventListener('scroll', look, { capture: true });
    window.addEventListener('resize', look);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('scroll', look, { capture: true });
      window.removeEventListener('resize', look);
    };
  }, [sheetKey, lastLine]);

  // Another score, size or width: a half turn of the old drawing means nothing there.
  useEffect(() => { showHalf(null, null); }, [sheetKey, halfTurns, showHalf]);
  useEffect(() => {
    const onResize = () => showHalf(null, null);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [showHalf]);

  const act = useRef({ turn, onPlayPause, onZoom, onLeave, onPastEnd, onPastStart, halfTurns, locked });
  act.current = { turn, onPlayPause, onZoom, onLeave, onPastEnd, onPastStart, halfTurns, locked };
  useEffect(() => {
    keysRef.current = (event) => {
      const action = stageActionOf(event);
      // Keys with Cmd or Ctrl belong to the menus of the app and the system.
      if (!action && (event.metaKey || event.ctrlKey)) { event.stopImmediatePropagation(); return; }
      // Tab and Enter reach the buttons, and so does the space bar on one of them.
      if (['Tab', 'Enter'].includes(event.key)) { event.stopImmediatePropagation(); showControls(); return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (act.current.locked && action && !['next', 'previous', 'start', 'end'].includes(action)) return;
      // A pedal that is held down must not run through the score.
      if (event.repeat && (action === 'next' || action === 'previous')) return;
      if (action === 'play') { if (!event.repeat) act.current.onPlayPause?.(); }
      else if (action === 'bigger') act.current.onZoom('zoom-in');
      else if (action === 'smaller') act.current.onZoom('zoom-out');
      else if (action === 'leave') act.current.onLeave();
      else if (action) act.current.turn(action);
    };
    return () => { keysRef.current = null; };
  }, [keysRef, showControls]);

  // Escape ends the whole screen without a key event, and that leaves the view too.
  useEffect(() => {
    let entered = Boolean(document.fullscreenElement);
    const onChange = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) act.current.onLeave();
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // The screen stays on while nobody touches the computer. The system takes the lock back when the window is hidden.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      void navigator.wakeLock?.request('screen').then((held) => {
        if (gone) void held.release();
        else lock = held;
      }).catch(() => undefined);
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  /** A tap on the left third goes back, one elsewhere goes on. */
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button, select')) return;
    if (swipedRef.current) { swipedRef.current = false; return; }
    if (still && event.clientY < CONTROLS_STRIP_PX) { showControls(); return; }
    turn(event.clientX < window.innerWidth / 3 ? 'previous' : 'next');
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swipedRef.current = false;
    swipeRef.current = event.pointerType !== 'mouse' && !(event.target as HTMLElement).closest('button, select') && event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
  };
  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || !event.isPrimary) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    const along = Math.abs(x) > Math.abs(y) ? x : still ? y : 0;
    if (Math.abs(along) < SWIPE_PX) return;
    swipedRef.current = true;
    turn(along < 0 ? 'next' : 'previous');
  };

  const button = 'flex h-11 min-w-11 items-center justify-center rounded-lg px-3 text-lg text-nex-ink hover:bg-slate-100';
  return (
    <div ref={rootRef} className={`nex-stage nex-score-only-embed h-screen w-screen overflow-hidden bg-white ${dark ? 'nex-stage-dark' : ''} ${still ? 'nex-stage-still' : ''} ${controlsShown ? '' : 'cursor-none'}`} data-testid="stage-view" role="region" aria-label={texts.label} onClick={handleClick} onPointerMove={(event) => { if (!still || event.pointerType === 'mouse') showControls(); }} onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onPointerCancel={() => { swipeRef.current = null; }}>
      {children}
      <div className="nex-stage-next" data-testid="stage-half" aria-hidden="true" style={{ height: half?.height ?? 0 }}>
        <div ref={overlayRef} style={{ height: half?.shown ?? 0, overflow: 'hidden' }} />
      </div>
      {atEnd && lastLine && <p className="nex-stage-last-line" data-testid="stage-last-line">{lastLine}</p>}
      <div data-testid="stage-controls" className={`nex-stage-controls fixed right-4 z-30 flex items-center gap-1 rounded-xl border border-nex-border bg-white/95 p-1 shadow-lg transition-opacity ${controlsShown ? 'opacity-100' : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100'}`}>
        {!locked && <>
          {controls}
          <button type="button" className={button} aria-label={texts.smaller} title={`${texts.smaller} (-)`} onClick={() => onZoom('zoom-out')}>−</button>
          <button type="button" className={button} aria-label={texts.bigger} title={`${texts.bigger} (+)`} onClick={() => onZoom('zoom-in')}>+</button>
          {onPlayPause && <button type="button" className={button} aria-label={playing ? texts.pause : texts.play} title={playing ? texts.pause : texts.play} onClick={onPlayPause}>{playing ? '❚❚' : '▶'}</button>}
        </>}
        {locked ? <HoldButton className={button} label={texts.leave} onHeld={onLeave} />
          : <button type="button" className={button} aria-label={texts.leave} title={texts.leave} onClick={onLeave}>✕</button>}
      </div>
    </div>
  );
}

/** A stray touch does nothing; a press that lasts does. */
function HoldButton({ className, label, onHeld }: { className: string; label: string; onHeld: () => void }) {
  const timer = useRef(0);
  const [held, setHeld] = useState(false);
  const stop = () => { window.clearTimeout(timer.current); setHeld(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button type="button" className={`${className} nex-stage-hold ${held ? 'is-held' : ''}`} aria-label={label} title={label}
      onPointerDown={() => { setHeld(true); timer.current = window.setTimeout(onHeld, HOLD_TO_LEAVE_MS); }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(event) => event.preventDefault()}>✕</button>
  );
}
