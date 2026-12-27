'use client';

import { useEffect, useState, type ComponentType } from 'react';

/**
 * A dialog whose code comes when it is first wanted, or ahead of that with `load`. Once it is there it opens
 * with the very next drawing: React's own lazy components show their stand-in for 300 ms even then, and the
 * keys pressed meanwhile are lost. Until it is there an empty dialog keeps them away from the score.
 */
export function dialogOnDemand<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  let loaded: ComponentType<Props> | null = null;
  const loadOnce = () => load().then((module) => { loaded = module.default; });
  function DialogOnDemand(props: Props) {
    const [, setReady] = useState(loaded !== null);
    useEffect(() => {
      if (loaded) return;
      let left = false;
      void loadOnce().then(() => { if (!left) setReady(true); });
      return () => { left = true; };
    }, []);
    const Dialog = loaded;
    return Dialog ? <Dialog {...props} /> : <div role="dialog" aria-modal="true" aria-busy="true" />;
  }
  return Object.assign(DialogOnDemand, { load: loadOnce });
}
