import type { NextRequest } from 'next/server';
import { isLocalAiRequest } from '@/lib/public-ai-access';

/** The agent interface is off unless both the switch and a secret are set. */
export function isLocalAgentEnabled() {
  return process.env.NEX_NOTE_ENABLE_LOCAL_AGENT === 'true' && Boolean(process.env.NEX_NOTE_AGENT_SECRET?.trim());
}

/**
 * A window of the app on this computer that may take edits of an agent. A window has no secret; the browser vouches
 * for it with `Sec-Fetch-Site`, a header no page can set, so another website cannot listen in or answer.
 */
export function isLiveAgentWindow(req: NextRequest) {
  return isLocalAgentEnabled() && isLocalAiRequest(req) && req.headers.get('sec-fetch-site') === 'same-origin';
}
