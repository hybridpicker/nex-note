'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Whether somebody works with a pencil on this touch screen. No device says that it has one, so the
 * first event of a pen tells, hovering or in contact. From then on fingers write nothing until
 * `writeWithFingers` is called: a hand that rests on the screen beside the pencil must not enter notes.
 *
 * `onFirstStroke` runs when the pencil is lifted for the first time, so that a layout for the pencil
 * does not move the score while the pencil aims.
 */
export function usePencilInUse(touchDevice: boolean, onFirstStroke: () => void) {
  const [pencilInUse, setPencilInUse] = useState(false);
  const onFirstStrokeRef = useRef(onFirstStroke);
  onFirstStrokeRef.current = onFirstStroke;
  const strokeSeenRef = useRef(false);

  useEffect(() => {
    if (!touchDevice) return;
    const notice = (event: PointerEvent) => {
      if (event.pointerType === 'pen') setPencilInUse(true);
    };
    const lifted = (event: PointerEvent) => {
      if (event.pointerType !== 'pen' || strokeSeenRef.current) return;
      strokeSeenRef.current = true;
      onFirstStrokeRef.current();
    };
    window.addEventListener('pointerdown', notice, true);
    window.addEventListener('pointermove', notice, true);
    window.addEventListener('pointerup', lifted);
    return () => {
      window.removeEventListener('pointerdown', notice, true);
      window.removeEventListener('pointermove', notice, true);
      window.removeEventListener('pointerup', lifted);
    };
  }, [touchDevice]);

  const writeWithFingers = useCallback(() => {
    strokeSeenRef.current = false;
    setPencilInUse(false);
  }, []);
  return { pencilInUse, writeWithFingers };
}
