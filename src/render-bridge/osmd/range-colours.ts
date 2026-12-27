import { pitchRanges } from '@/lib/pitch-range';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { RenderedNote } from './note-selection';

/**
 * Marks the heads of notes their instrument cannot play, or only a good player (WF48). The colours stand
 * in `app/globals.css`, for the screen alone; the colour of a selection lies over them. A drawing keeps
 * the marks of the systems an edit does not touch, so only what changes is written.
 */
export function markNotesOutOfRange(notes: readonly RenderedNote[], document: ScoreDocumentModel | null, on: boolean) {
  const faultOf = on && document ? pitchRanges(document) : null;
  const tablature = new Set(document?.score.parts.flatMap((part) => (part.tabTunings ?? []).map(({ staffIndex }) => `${part.id}:${staffIndex}`)));
  for (const { note, tintElement } of notes) {
    if (!tintElement || note.isRest) continue;
    const fault = faultOf && note.corePartId && !tablature.has(`${note.corePartId}:${note.staffIndex}`)
      ? faultOf(note.corePartId, note.measureNumber, note) : null;
    const mark = fault && (fault.endsWith('Amateurs') ? 'hard' : 'out');
    if (tintElement.getAttribute('data-pitch-range') === mark) continue;
    if (mark) tintElement.setAttribute('data-pitch-range', mark);
    else tintElement.removeAttribute('data-pitch-range');
  }
}
