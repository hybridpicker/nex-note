/**
 * The engraver behind the drawing on screen and in the print view, for the page checks of
 * `scripts/page-triptych.mjs`: they compare its model with the file. Nothing in the app reads it.
 */
export function publishEngraver(which: 'screen' | 'print', osmd: unknown, container: HTMLElement) {
  if (typeof window === 'undefined') return;
  const target = window as typeof window & { __NEX_NOTE_OSMD__?: Record<string, { osmd: unknown; container: HTMLElement }> };
  target.__NEX_NOTE_OSMD__ = { ...target.__NEX_NOTE_OSMD__, [which]: { osmd, container } };
}
