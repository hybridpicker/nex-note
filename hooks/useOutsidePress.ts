import { useEffect, useRef } from 'react';

/**
 * Closes a field when the pointer goes down outside of it. `onOutside` is asked during the press what
 * there is to do; its answer runs after the press has done its own work, so the field that closes
 * sees the selection and the document the press has left behind.
 */
export function useOutsidePress<T extends HTMLElement>(onOutside: () => () => void) {
  const elementRef = useRef<T>(null);
  const latest = useRef(onOutside);
  latest.current = onOutside;
  useEffect(() => {
    let timer: number | undefined;
    const onPress = (event: PointerEvent) => {
      if (timer !== undefined || !elementRef.current || event.composedPath().includes(elementRef.current)) return;
      const leave = latest.current();
      timer = window.setTimeout(() => { timer = undefined; leave(); }, 0);
    };
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('pointerdown', onPress, true);
    };
  }, []);
  return elementRef;
}
