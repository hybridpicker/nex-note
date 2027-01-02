/** Setlists of Nex Note Live. They live on the iPad only. */

export interface SetlistEntry {
  /** Of the entry, not of the score: one score may stand in a setlist twice. */
  key: string;
  scoreId: string;
  part?: string;
  zoom?: number;
  note?: string;
}

export interface Setlist { id: string; name: string; entries: SetlistEntry[] }

/** The setlist that is being played, kept over a restart of the app. */
export interface RunningSetlist { setlistId: string; index: number }

export function moveEntry(entries: SetlistEntry[], from: number, to: number) {
  if (from === to || !entries[from] || to < 0 || to >= entries.length) return entries;
  const next = [...entries];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function copySetlist(setlist: Setlist, name: string, newId: () => string): Setlist {
  return { id: newId(), name, entries: setlist.entries.map((entry) => ({ ...entry, key: newId() })) };
}

/** Scores that keep their version: the open one, and all of the running setlist. */
export function heldScores(setlists: Setlist[], running: RunningSetlist | null, openId: string | null): Set<string> {
  const held = new Set(setlists.find(({ id }) => id === running?.setlistId)?.entries.map(({ scoreId }) => scoreId));
  if (openId) held.add(openId);
  return held;
}
