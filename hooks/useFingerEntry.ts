'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  fingerCancelled, fingerDown, fingerMove, fingerRested, fingerUp, HOLD_MS, holdRefused, keepsTouch, NO_FINGER,
  type Finger, type FingerState, type FingerStep,
} from '@/src/score-input/finger-gesture';

interface Actions {
  /** Take hold of a note under the finger. False when there is no place for one. Without it fingers only move and zoom. */
  hold?: (event: PointerEvent) => boolean;
  /** Let go of the note that this pointer holds, without writing it. */
  drop: (pointerId: number) => void;
  tap: (point: { clientX: number; clientY: number }) => void;
}

const CONTROLS = 'button, a, input, select, textarea, [role="button"], [role="dialog"], [contenteditable="true"]';

/**
 * Fingers on the score while notes are entered without a pencil: `src/score-input/finger-gesture.ts`
 * says what they mean, this hook listens to them. The held note itself is the tablet entry of the
 * score, so preview, refinement and commit are the same as for a pencil.
 *
 * Returns the finger that holds a note, for the loupe above it.
 */
export function useFingerEntry(
  viewportRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  actions: Actions,
  /** Changes when the viewport is mounted anew. */
  mounted: unknown,
): Finger | null {
  const [holding, setHolding] = useState<Finger | null>(null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || !viewport) return;
    let state: FingerState = NO_FINGER;
    let timer: number | undefined;

    const take = (step: FingerStep) => {
      const held = state.phase === 'holding' ? state.id : null;
      state = step.state;
      if (state.phase !== 'pressing') window.clearTimeout(timer);
      if (state.phase !== 'holding') setHolding(null);
      const { act } = step;
      if (act?.type === 'drop' && held != null) actionsRef.current.drop(held);
      if (act?.type === 'tap') actionsRef.current.tap({ clientX: act.finger.x, clientY: act.finger.y });
      if (act?.type === 'pan') viewport.scrollBy({ left: -act.dx, top: -act.dy });
      if (act?.type === 'zoom') {
        // The event by which every browser reports a pinch on a touchpad; the score zooms by it.
        viewport.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100 * Math.log(act.factor), clientX: act.x, clientY: act.y,
        }));
      }
      if (act?.type === 'hold') {
        const { id, x, y } = act.finger;
        const taken = actionsRef.current.hold?.(new PointerEvent('pointerdown', {
          pointerId: id, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true, cancelable: true,
        }));
        if (taken) setHolding(act.finger);
        else state = holdRefused(state);
      }
    };
    const fingerOf = (event: PointerEvent): Finger => ({ id: event.pointerId, x: event.clientX, y: event.clientY });

    const handleDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      if (event.target instanceof Element && event.target.closest(CONTROLS)) return;
      take(fingerDown(state, fingerOf(event)));
      window.clearTimeout(timer);
      if (state.phase === 'pressing' && actionsRef.current.hold) timer = window.setTimeout(() => take(fingerRested(state)), HOLD_MS);
    };
    const handleMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') take(fingerMove(state, fingerOf(event)));
    };
    const handleUp = (event: PointerEvent) => {
      if (event.pointerType === 'touch') take(fingerUp(state, event.pointerId));
    };
    const handleCancel = (event: PointerEvent) => {
      if (event.pointerType === 'touch') take(fingerCancelled(state, event.pointerId));
    };
    // The one way to keep a touch from scrolling after it has begun; it must not be passive.
    const handleTouchMove = (event: TouchEvent) => {
      if (keepsTouch(state) && event.cancelable) event.preventDefault();
    };
    // A resting finger opens the menu of a right click in some browsers.
    const handleContextMenu = (event: Event) => {
      if (state.phase === 'idle') return;
      event.preventDefault();
      event.stopPropagation();
    };

    viewport.addEventListener('pointerdown', handleDown);
    window.addEventListener('pointermove', handleMove, true);
    window.addEventListener('pointerup', handleUp, true);
    window.addEventListener('pointercancel', handleCancel, true);
    viewport.addEventListener('touchmove', handleTouchMove, { passive: false });
    viewport.addEventListener('contextmenu', handleContextMenu, true);
    return () => {
      window.clearTimeout(timer);
      // A pencil that comes into use takes the note out of the hand that held it.
      if (state.phase === 'holding') actionsRef.current.drop(state.id);
      setHolding(null);
      viewport.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('pointermove', handleMove, true);
      window.removeEventListener('pointerup', handleUp, true);
      window.removeEventListener('pointercancel', handleCancel, true);
      viewport.removeEventListener('touchmove', handleTouchMove);
      viewport.removeEventListener('contextmenu', handleContextMenu, true);
    };
  }, [enabled, mounted, viewportRef]);

  return holding;
}
