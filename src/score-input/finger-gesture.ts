/*
 * What one or two fingers on the score mean while notes are entered without a pencil (IP2 in
 * docs/first-class-editor-ledger.md):
 *
 * - a short tap moves the input cursor;
 * - a finger that rests takes hold of a note, which is written where it is lifted;
 * - a swipe scrolls, which is left to the browser;
 * - two fingers zoom or move the page, whichever they do first.
 *
 * A finger that began as one of these never turns into a note, so scrolling writes nothing.
 */

/** Long enough that a tap or the start of a swipe is not a hold, short enough to feel immediate. */
export const HOLD_MS = 220;
/** A finger rolls while it rests; less than this is no movement. */
export const TAP_SLOP_PX = 10;
/** How far two fingers move before they have decided between zoom and scroll. */
export const PINCH_DECISION_PX = 14;

export interface Finger { id: number; x: number; y: number }
interface Pair { ids: [number, number]; distance: number; x: number; y: number }

export type FingerState =
  | { phase: 'idle'; fingers: Finger[] }
  | { phase: 'pressing'; fingers: Finger[]; start: Finger }
  | { phase: 'holding'; fingers: Finger[]; id: number }
  | { phase: 'pinching'; fingers: Finger[]; doing: 'undecided' | 'zoom' | 'pan'; start: Pair; last: Pair }
  /** The gesture is over or belongs to the browser; nothing happens until every finger is up. */
  | { phase: 'spent'; fingers: Finger[] };

export type FingerAct =
  | { type: 'tap' | 'hold'; finger: Finger }
  /** The note that was held is let go of without being written. */
  | { type: 'drop' }
  | { type: 'zoom'; factor: number; x: number; y: number }
  | { type: 'pan'; dx: number; dy: number };

export interface FingerStep { state: FingerState; act?: FingerAct }

export const NO_FINGER: FingerState = { phase: 'idle', fingers: [] };

function pairOf([first, second]: Finger[]): Pair {
  return {
    ids: [first!.id, second!.id],
    distance: Math.max(Math.hypot(first!.x - second!.x, first!.y - second!.y), 1),
    x: (first!.x + second!.x) / 2,
    y: (first!.y + second!.y) / 2,
  };
}

export function fingerDown(state: FingerState, finger: Finger): FingerStep {
  const fingers = [...state.fingers.filter((entry) => entry.id !== finger.id), finger];
  if (fingers.length === 1) return { state: { phase: 'pressing', fingers, start: finger } };
  const act: FingerAct | undefined = state.phase === 'holding' ? { type: 'drop' } : undefined;
  if (fingers.length === 2 && (state.phase === 'pressing' || state.phase === 'holding')) {
    const start = pairOf(fingers);
    return { state: { phase: 'pinching', fingers, doing: 'undecided', start, last: start }, act };
  }
  return { state: { phase: 'spent', fingers }, act };
}

export function fingerMove(state: FingerState, finger: Finger): FingerStep {
  if (!state.fingers.some((entry) => entry.id === finger.id)) return { state };
  const fingers = state.fingers.map((entry) => (entry.id === finger.id ? finger : entry));
  if (state.phase === 'pressing') {
    const travelled = Math.hypot(finger.x - state.start.x, finger.y - state.start.y);
    return { state: travelled > TAP_SLOP_PX ? { phase: 'spent', fingers } : { ...state, fingers } };
  }
  if (state.phase !== 'pinching') return { state: { ...state, fingers } };

  const now = pairOf(fingers);
  let { doing, last } = state;
  if (doing === 'undecided') {
    const spread = Math.abs(now.distance - state.start.distance);
    const travelled = Math.hypot(now.x - state.start.x, now.y - state.start.y);
    if (Math.max(spread, travelled) < PINCH_DECISION_PX) return { state: { ...state, fingers } };
    doing = spread >= travelled ? 'zoom' : 'pan';
    // From here on, not from the first contact: the page does not jump when it starts to follow.
    last = now;
    return { state: { phase: 'pinching', fingers, doing, start: state.start, last } };
  }
  return {
    state: { ...state, fingers, last: now },
    act: doing === 'zoom'
      ? { type: 'zoom', factor: now.distance / last.distance, x: state.start.x, y: state.start.y }
      : { type: 'pan', dx: now.x - last.x, dy: now.y - last.y },
  };
}

/** The finger has rested for `HOLD_MS`. */
export function fingerRested(state: FingerState): FingerStep {
  if (state.phase !== 'pressing') return { state };
  const finger = state.fingers[0]!;
  return { state: { phase: 'holding', fingers: state.fingers, id: finger.id }, act: { type: 'hold', finger } };
}

/** There is no place for a note under the finger: the touch goes back to the browser, which may scroll. */
export function holdRefused(state: FingerState): FingerState {
  return state.phase === 'holding' ? { phase: 'spent', fingers: state.fingers } : state;
}

export function fingerUp(state: FingerState, id: number): FingerStep {
  const fingers = state.fingers.filter((entry) => entry.id !== id);
  const act: FingerAct | undefined = state.phase === 'pressing' && state.start.id === id
    ? { type: 'tap', finger: state.fingers[0]! }
    : undefined;
  return { state: fingers.length === 0 ? NO_FINGER : { phase: 'spent', fingers }, act };
}

/** The browser took the touch, for a scroll or a system gesture. */
export function fingerCancelled(state: FingerState, id: number): FingerStep {
  const fingers = state.fingers.filter((entry) => entry.id !== id);
  return {
    state: fingers.length === 0 ? NO_FINGER : { phase: 'spent', fingers },
    act: state.phase === 'holding' && state.id === id ? { type: 'drop' } : undefined,
  };
}

/** Whether the browser must not scroll with this touch. */
export function keepsTouch(state: FingerState) {
  return state.phase === 'holding' || state.phase === 'pinching';
}

interface Place {
  measureNumber: number;
  staffIndex: number;
  corePartId?: string | null;
  voiceId: number;
}

/** The note or rest a tap in a bar means: the nearest in time on that staff, first of the input voice. */
export function nearestPlaceForTap<T extends { note: Place; domCenter: { x: number; y: number } }>(
  entries: T[],
  staff: { measureNumber: number; staffIndex: number; corePartId?: string | null },
  point: { x: number; y: number },
  voiceId: number,
): T | null {
  const partOf = (id: string | null | undefined) => id?.replace(/^part:/, '') ?? null;
  const onStaff = entries.filter(({ note }) => (
    note.measureNumber === staff.measureNumber
    && note.staffIndex === staff.staffIndex
    && (!partOf(note.corePartId) || !partOf(staff.corePartId) || partOf(note.corePartId) === partOf(staff.corePartId))
  ));
  const inVoice = onStaff.filter(({ note }) => note.voiceId === voiceId);
  let best: T | null = null;
  for (const entry of inVoice.length > 0 ? inVoice : onStaff) {
    if (!best) { best = entry; continue; }
    // The tones of a chord share their x to within a notehead: there the nearer one counts.
    const across = Math.abs(entry.domCenter.x - point.x) - Math.abs(best.domCenter.x - point.x);
    const along = Math.abs(entry.domCenter.y - point.y) - Math.abs(best.domCenter.y - point.y);
    if (across < -1 || (Math.abs(across) <= 1 && along < 0)) best = entry;
  }
  return best;
}
