/**
 * What the app did and when, for the browser tests. A test that looks from outside sees a short
 * message only if it happens to look in time; here it can read that the message was up, and for how
 * long. Holds no music and no file content, only event names and the text of the message.
 */
export interface E2ELogEntry {
  /** `performance.now()` of the page. */
  at: number;
  event: 'save-key' | 'save-written' | 'save-not-written' | 'status';
  /** For `status`: the message on screen from now on, empty when it went away. */
  text?: string;
}

const MAX_ENTRIES = 200;

type LogWindow = typeof globalThis & { __NEX_NOTE_E2E_LOG__?: E2ELogEntry[] };

export function logForE2E(event: E2ELogEntry['event'], text?: string) {
  if (typeof window === 'undefined') return;
  const target = window as unknown as LogWindow;
  const log = target.__NEX_NOTE_E2E_LOG__ ??= [];
  log.push(text === undefined ? { at: performance.now(), event } : { at: performance.now(), event, text });
  if (log.length > MAX_ENTRIES) log.splice(0, log.length - MAX_ENTRIES);
}
