import { randomBytes } from 'node:crypto';
import type { LiveEdit, LiveEditAnswer } from '@/src/nex-note/agent/live-edit';

/**
 * The open windows that take edits of an agent. The window owns the score and its undo history, so an edit is sent
 * there and counts only when the window says so.
 */
interface LiveWindow {
  id: string;
  score?: { scoreKey: string; name: string; revision: number };
  send?: (edit: LiveEdit) => void;
  connectedAt: number;
}

interface PendingEdit {
  windowId: string;
  settle: (answer: LiveEditAnswer | null) => void;
}

const MAX_WINDOWS = 24;
const ANSWER_TIMEOUT_MS = 10_000;

declare global {
  // eslint-disable-next-line no-var
  var __NEX_NOTE_LIVE_WINDOWS__: { windows: Map<string, LiveWindow>; pending: Map<string, PendingEdit> } | undefined;
}

// On globalThis, because every route of the server has its own copy of this module.
function getStore() {
  globalThis.__NEX_NOTE_LIVE_WINDOWS__ ??= { windows: new Map(), pending: new Map() };
  return globalThis.__NEX_NOTE_LIVE_WINDOWS__;
}

function windowOf(id: string) {
  const { windows } = getStore();
  let entry = windows.get(id);
  if (!entry) {
    entry = { id, connectedAt: 0 };
    windows.set(id, entry);
    if (windows.size > MAX_WINDOWS) {
      const closed = [...windows.values()].find((other) => !other.send && other !== entry);
      if (closed) windows.delete(closed.id);
    }
  }
  return entry;
}

export function noteLiveWindowScore(windowId: string, score: { scoreKey: string; name: string; revision: number }) {
  windowOf(windowId).score = score;
}

/** Returns what to call when the window is gone. */
export function connectLiveWindow(windowId: string, send: (edit: LiveEdit) => void) {
  const entry = windowOf(windowId);
  entry.send = send;
  entry.connectedAt = Date.now();
  return () => {
    // A window that connected again has a new `send`; the end of its old stream must not cut it off.
    if (entry.send !== send) return;
    entry.send = undefined;
    for (const pending of [...getStore().pending.values()]) if (pending.windowId === windowId) pending.settle(null);
  };
}

function connectedWindows() {
  return [...getStore().windows.values()].filter((entry) => entry.send && entry.score).sort((a, b) => b.connectedAt - a.connectedAt);
}

export function listLiveScores() {
  return connectedWindows().map((entry) => ({ ...entry.score! }));
}

function askWindow(entry: LiveWindow, edit: LiveEdit, timeoutMs: number) {
  const { pending } = getStore();
  return new Promise<LiveEditAnswer | null>((resolve) => {
    const settle = (answer: LiveEditAnswer | null) => {
      clearTimeout(timer);
      pending.delete(edit.id);
      resolve(answer);
    };
    const timer = setTimeout(() => settle(null), timeoutMs);
    pending.set(edit.id, { windowId: entry.id, settle });
    try {
      entry.send!(edit);
    } catch {
      settle(null);
    }
  });
}

/**
 * Hands an edit to the window with this score. `no-window`: nobody has it open. `no-answer`: it was sent, and whether
 * it was applied is not known.
 */
export async function applyInLiveWindow(
  scoreKey: string,
  edit: Omit<LiveEdit, 'id'>,
  timeoutMs = ANSWER_TIMEOUT_MS,
): Promise<LiveEditAnswer | { status: 'no-window' } | { status: 'no-answer' }> {
  const windows = connectedWindows().filter((entry) => entry.score!.scoreKey === scoreKey);
  if (windows.length === 0) return { status: 'no-window' };
  // Two windows can have the same score in different states; only the one the edit was planned for takes it.
  for (const entry of windows) {
    if (!entry.send) continue;
    const answer = await askWindow(entry, { ...edit, id: randomBytes(12).toString('base64url') }, timeoutMs);
    if (!answer) return { status: 'no-answer' };
    if (answer.status === 'applied') {
      entry.score = { ...entry.score!, scoreKey: answer.scoreKey, revision: answer.revision };
    }
    if (answer.status !== 'stale') return answer;
  }
  return { status: 'stale' };
}

/** False when nobody waits for this answer any more, or when another window gives it. */
export function settleLiveEdit(windowId: string, editId: string, answer: LiveEditAnswer) {
  const pending = getStore().pending.get(editId);
  if (!pending || pending.windowId !== windowId) return false;
  pending.settle(answer);
  return true;
}
