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

/** True when nothing is left to turn to. */
export const atLastView = (ends: number[], top: number, height: number) => stageTurn(ends, top, height, 'next') === top;

export interface HalfTurn {
  /** Where the next view begins. */
  next: number;
  /** How much of the view, from its top, shows the next one. The rest is still being played. */
  height: number;
  /** How much of that is music: a system that does not fit whole is left out. */
  shown: number;
}

/**
 * The first half of a turn: the upper systems, played already, make room for the next view. Null when there is no
 * place to cut, such as with one system in the view; then the whole view turns at once.
 */
export function halfTurn(ends: number[], top: number, height: number): HalfTurn | null {
  const next = stageTurn(ends, top, height, 'next');
  if (next <= top) return null;
  const cuts = [0, ...ends.slice(0, -1)].filter((start) => start > top + 4 && start < next - 4);
  if (!cuts.length) return null;
  const middle = top + height / 2;
  const cut = cuts.reduce((best, start) => (Math.abs(start - middle) < Math.abs(best - middle) ? start : best));
  const room = cut - top;
  const last = ends.filter((end) => end > next && end <= next + room).pop();
  return last == null ? null : { next, height: room, shown: last - next };
}
