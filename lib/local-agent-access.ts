import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { NextRequest } from 'next/server';
import { isLocalAiRequest } from '@/lib/public-ai-access';

const SHORTEST_FILE_SECRET = 32;

/**
 * The file of the desktop app (`electron/agent-connection.cjs`): there while the user allows an agent, gone when not.
 * It is read for every request, so the switch in the settings works at once.
 */
function secretOfDesktopApp() {
  const file = process.env.NEX_NOTE_AGENT_FILE?.trim();
  if (!file) return null;
  try {
    const { secret } = JSON.parse(readFileSync(/* turbopackIgnore: true */ file, 'utf8')) as { secret?: unknown };
    return typeof secret === 'string' && secret.length >= SHORTEST_FILE_SECRET ? secret : null;
  } catch {
    return null;
  }
}

/** Null while the agent interface is off, which it is unless someone switched it on. */
function agentSecret() {
  const own = process.env.NEX_NOTE_ENABLE_LOCAL_AGENT === 'true' ? process.env.NEX_NOTE_AGENT_SECRET?.trim() : '';
  return own || secretOfDesktopApp();
}

export function isLocalAgentEnabled() {
  return agentSecret() !== null;
}

/** Whether the request carries the secret as `Authorization: Bearer …`. */
export function hasAgentSecret(req: NextRequest) {
  const expected = agentSecret();
  const supplied = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

/**
 * A window of the app on this computer that may take edits of an agent. A window has no secret; the browser vouches
 * for it with `Sec-Fetch-Site`, a header no page can set, so another website cannot listen in or answer.
 */
export function isLiveAgentWindow(req: NextRequest) {
  return isLocalAgentEnabled() && isLocalAiRequest(req) && req.headers.get('sec-fetch-site') === 'same-origin';
}
