import { randomBytes } from 'node:crypto';
import type { LiveAction, LiveActionAnswer } from '@/src/nex-note/agent/live-action';
import type { LiveEdit, LiveEditAnswer } from '@/src/nex-note/agent/live-edit';

/** What goes to a window, by the name of its event, and what comes back. */
interface LiveMessages {
  edit: { message: LiveEdit; answer: LiveEditAnswer };
  action: { message: LiveAction; answer: LiveActionAnswer };
}
export type LiveMessageKind = keyof LiveMessages;
type SendToWindow = (kind: LiveMessageKind, message: LiveEdit | LiveAction) => void;

/**
 * The open windows that work for an agent. The window owns the score and its undo history, so an edit is sent
 * there and counts only when the window says so.
 */
interface LiveWindow {
  id: string;
  score?: { scoreKey: string; name: string; revision: number };
  send?: SendToWindow;
  connectedAt: number;
}

interface PendingAnswer {
  windowId: string;
  kind: LiveMessageKind;
  settle: (answer: LiveEditAnswer | LiveActionAnswer | null) => void;
}

const MAX_WINDOWS = 24;
const ANSWER_TIMEOUT_MS = 10_000;
/** An action can draw a long score or render its sound. */
const ACTION_TIMEOUT_MS = 110_000;
/** From the request for a window to the page that listens in it. */
const WINDOW_TIMEOUT_MS = 30_000;
const WINDOW_CHECK_MS = 100;

declare global {
  // eslint-disable-next-line no-var
  var __NEX_NOTE_LIVE_WINDOWS__: { windows: Map<string, LiveWindow>; pending: Map<string, PendingAnswer> } | undefined;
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

/** Null when the window has closed its score. */
export function noteLiveWindowScore(windowId: string, score: { scoreKey: string; name: string; revision: number } | null) {
  windowOf(windowId).score = score ?? undefined;
}

/** Returns what to call when the window is gone. */
export function connectLiveWindow(windowId: string, send: SendToWindow) {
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
  return [...getStore().windows.values()].filter((entry) => entry.send).sort((a, b) => b.connectedAt - a.connectedAt);
}

const windowsWith = (scoreKey: string) => connectedWindows().filter((entry) => entry.score?.scoreKey === scoreKey);

export function listLiveScores() {
  return connectedWindows().flatMap((entry) => (entry.score ? [{ ...entry.score }] : []));
}

function askWindow<Kind extends LiveMessageKind>(entry: LiveWindow, kind: Kind, message: LiveMessages[Kind]['message'], timeoutMs: number) {
  const { pending } = getStore();
  return new Promise<LiveMessages[Kind]['answer'] | null>((resolve) => {
    const settle = (answer: LiveEditAnswer | LiveActionAnswer | null) => {
      clearTimeout(timer);
      pending.delete(message.id);
      // `settleLiveMessage` lets through only an answer of this kind.
      resolve(answer as LiveMessages[Kind]['answer'] | null);
    };
    const timer = setTimeout(() => settle(null), timeoutMs);
    pending.set(message.id, { windowId: entry.id, kind, settle });
    try {
      entry.send!(kind, message);
    } catch {
      settle(null);
    }
  });
}

const messageId = () => randomBytes(12).toString('base64url');

/**
 * Hands an edit to the window with this score. `no-window`: nobody has it open. `no-answer`: it was sent, and whether
 * it was applied is not known.
 */
export async function applyInLiveWindow(
  scoreKey: string,
  edit: Omit<LiveEdit, 'id'>,
  timeoutMs = ANSWER_TIMEOUT_MS,
): Promise<LiveEditAnswer | { status: 'no-window' } | { status: 'no-answer' }> {
  const windows = windowsWith(scoreKey);
  if (windows.length === 0) return { status: 'no-window' };
  // Two windows can have the same score in different states; only the one the edit was planned for takes it.
  for (const entry of windows) {
    if (!entry.send) continue;
    const answer = await askWindow(entry, 'edit', { ...edit, id: messageId() }, timeoutMs);
    if (!answer) return { status: 'no-answer' };
    if (answer.status === 'applied') {
      entry.score = { ...entry.score!, scoreKey: answer.scoreKey, revision: answer.revision };
    }
    if (answer.status !== 'stale') return answer;
  }
  return { status: 'stale' };
}

/**
 * On macOS the desktop app runs on without a window. It has started this server as its utility process and opens a
 * window on this message (`electron/agent-connection.cjs`). A server without the app has nobody to ask.
 */
async function openWindow(timeoutMs: number) {
  const { parentPort } = process as typeof process & { parentPort?: { postMessage: (message: unknown) => void } };
  if (!parentPort) return;
  parentPort.postMessage({ type: 'nex-note:open-window' });
  const until = Date.now() + timeoutMs;
  while (connectedWindows().length === 0 && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, WINDOW_CHECK_MS));
}

/** Has the window with this score do something, or without a score the window that was opened last, or a new one. */
export async function actInLiveWindow(
  request: Omit<LiveAction, 'id'>,
  timeoutMs = ACTION_TIMEOUT_MS,
): Promise<LiveActionAnswer | { status: 'no-window' } | { status: 'no-answer' }> {
  const until = Date.now() + timeoutMs;
  if (!request.scoreKey && connectedWindows().length === 0) await openWindow(Math.min(WINDOW_TIMEOUT_MS, timeoutMs));
  const [entry] = request.scoreKey ? windowsWith(request.scoreKey) : connectedWindows();
  if (!entry) return { status: 'no-window' };
  return await askWindow(entry, 'action', { ...request, id: messageId() }, until - Date.now()) ?? { status: 'no-answer' };
}

/** False when nobody waits for this answer any more, or when another window gives it. */
export function settleLiveMessage<Kind extends LiveMessageKind>(windowId: string, kind: Kind, id: string, answer: LiveMessages[Kind]['answer']) {
  const pending = getStore().pending.get(id);
  if (!pending || pending.windowId !== windowId || pending.kind !== kind) return false;
  pending.settle(answer);
  return true;
}
