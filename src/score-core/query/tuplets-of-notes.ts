import type { ScoreDocumentModel, TupletSpan } from '@/src/score-core/model/types';

/** The innermost tuplet of every note that is in one, each once. */
export function tupletsOfNotes(document: Pick<ScoreDocumentModel, 'tuplets'>, eventIds: readonly string[]): TupletSpan[] {
  const wanted = new Set(eventIds);
  const inner = new Map<string, TupletSpan>();
  for (const tuplet of document.tuplets) {
    for (const id of tuplet.eventIds) {
      if (wanted.has(id) && !((inner.get(id)?.eventIds.length ?? Infinity) <= tuplet.eventIds.length)) inner.set(id, tuplet);
    }
  }
  return [...new Set(inner.values())];
}
