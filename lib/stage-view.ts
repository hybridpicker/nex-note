// The stage view: what a key means there, and where the next turn of the page goes.

export type StageAction = 'next' | 'previous' | 'start' | 'end' | 'play' | 'bigger' | 'smaller' | 'leave';

/** Foot pedals send arrows or page keys; the space bar plays, as in the editor. */
export function stageActionOf(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>): StageAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  switch (event.key) {
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': return 'next';
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': return 'previous';
    case 'Home': return 'start';
    case 'End': return 'end';
    case ' ': return 'play';
    case '+': case '=': return 'bigger';
    case '-': return 'smaller';
    case 'Escape': return 'leave';
    default: return null;
  }
}

/**
 * Where the view goes at a turn. `ends` are the lower ends of the systems: between two of them nothing is cut, so a
 * view begins there, with the chords of its first system. A system higher than the view is turned by most of a view.
 */
export function stageTurn(ends: number[], top: number, height: number, direction: 'next' | 'previous') {
  const starts = [0, ...ends.slice(0, -1)];
  if (direction === 'next') {
    const last = ends[ends.length - 1];
    if (last != null && last <= top + height) return top;
    const next = starts.filter((start) => start > top + 4 && start <= top + height).pop();
    return next ?? top + height * 0.9;
  }
  const previous = starts.find((start) => start >= top - height && start < top - 4);
  return Math.max(0, previous ?? top - height * 0.9);
}
