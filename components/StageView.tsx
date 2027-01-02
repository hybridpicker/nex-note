'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { stageActionOf, stageTurn } from '@/lib/stage-view';

const CONTROLS_SHOWN_MS = 2500;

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
  playing: boolean;
  onPlayPause: () => void;
  onZoom: (direction: 'zoom-in' | 'zoom-out') => void;
  onLeave: () => void;
  texts: { label: string; play: string; pause: string; bigger: string; smaller: string; leave: string };
}

/** The score alone on the whole screen, to play from. It is only read here. */
export default function StageView({ children, keysRef, playing, onPlayPause, onZoom, onLeave, texts }: StageViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [controlsShown, setControlsShown] = useState(true);
  const hideTimerRef = useRef(0);

  const showControls = useCallback(() => {
    setControlsShown(true);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setControlsShown(false), CONTROLS_SHOWN_MS);
  }, []);
  useEffect(() => {
    showControls();
    return () => window.clearTimeout(hideTimerRef.current);
  }, [showControls]);

  const turn = useCallback((to: 'next' | 'previous' | 'start' | 'end') => {
    const view = rootRef.current?.querySelector<HTMLElement>('[data-testid="score-viewport"]');
    if (!view) return;
    const origin = view.getBoundingClientRect().top - view.scrollTop;
    const ends = [...view.querySelectorAll('[data-layout-system-guide]')].map((guide) => guide.getBoundingClientRect().top - origin).sort((left, right) => left - right);
    const top = to === 'start' ? 0 : to === 'end' ? view.scrollHeight : stageTurn(ends, view.scrollTop, view.clientHeight, to);
    view.scrollTo({ top, behavior: 'instant' });
  }, []);

  const act = useRef({ turn, onPlayPause, onZoom, onLeave });
  act.current = { turn, onPlayPause, onZoom, onLeave };
  useEffect(() => {
    keysRef.current = (event) => {
      const action = stageActionOf(event);
      // Keys with Cmd or Ctrl belong to the menus of the app and the system.
      if (!action && (event.metaKey || event.ctrlKey)) { event.stopImmediatePropagation(); return; }
      // Tab and Enter reach the buttons, and so does the space bar on one of them.
      if (['Tab', 'Enter'].includes(event.key)) { event.stopImmediatePropagation(); showControls(); return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (action === 'play') { if (!event.repeat) act.current.onPlayPause(); }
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
    if ((event.target as HTMLElement).closest('button')) return;
    turn(event.clientX < window.innerWidth / 3 ? 'previous' : 'next');
  };

  const button = 'flex h-11 min-w-11 items-center justify-center rounded-lg px-3 text-lg text-nex-ink hover:bg-slate-100';
  return (
    <div ref={rootRef} className={`nex-stage nex-score-only-embed h-screen w-screen overflow-hidden bg-white ${controlsShown ? '' : 'cursor-none'}`} data-testid="stage-view" role="region" aria-label={texts.label} onClick={handleClick} onPointerMove={showControls}>
      {children}
      <div data-testid="stage-controls" className={`nex-stage-controls fixed right-4 z-30 flex items-center gap-1 rounded-xl border border-nex-border bg-white/95 p-1 shadow-lg transition-opacity ${controlsShown ? 'opacity-100' : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100'}`}>
        <button type="button" className={button} aria-label={texts.smaller} title={`${texts.smaller} (-)`} onClick={() => onZoom('zoom-out')}>−</button>
        <button type="button" className={button} aria-label={texts.bigger} title={`${texts.bigger} (+)`} onClick={() => onZoom('zoom-in')}>+</button>
        <button type="button" className={button} aria-label={playing ? texts.pause : texts.play} title={playing ? texts.pause : texts.play} onClick={onPlayPause}>{playing ? '❚❚' : '▶'}</button>
        <button type="button" className={button} aria-label={texts.leave} title={texts.leave} onClick={onLeave}>✕</button>
      </div>
    </div>
  );
}
