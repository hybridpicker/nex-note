import type { ScoreDocumentModel, StaffNode } from '@/src/score-core/model/types';

/**
 * Ids for events an edit creates. An id is built from the place or the event it comes from, and that
 * event may have moved on since while keeping its id. Two events with one id make every command
 * that goes by id (delete, tie, tuplet, selection) hit both, so a taken id gets a number.
 */
export type EventIds = (base: string) => string;

function claimIn(collect: () => Iterable<string>): EventIds {
  let taken: Set<string> | null = null;
  return (base) => {
    taken ??= new Set(collect());
    let id = base;
    for (let number = 2; taken.has(id); number += 1) id = `${base}:${number}`;
    taken.add(id);
    return id;
  };
}

function* staffEventIds(staff: StaffNode) {
  for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) yield event.id;
}

/** `also`: events of an edit in progress that are not in the document yet. A note may have come from another staff with its id, so one staff is not enough. */
export function eventIdsOfDocument(document: ScoreDocumentModel, also: Iterable<string> = []): EventIds {
  return claimIn(function* collect() {
    for (const part of document.score.parts) for (const staff of part.staves) yield* staffEventIds(staff);
    yield* also;
  });
}
