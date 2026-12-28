import { NextRequest, NextResponse } from 'next/server';
import { isLiveAgentWindow } from '@/lib/local-agent-access';
import type { LiveActionAnswer } from '@/src/nex-note/agent/live-action';
import type { LiveEditAnswer } from '@/src/nex-note/agent/live-edit';
import { connectLiveWindow, noteLiveWindowScore, settleLiveMessage } from '@/src/nex-note/server/live-windows';

export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 15_000;
const WINDOW_ID = /^[A-Za-z0-9-]{8,64}$/;

const notHere = () => NextResponse.json({ error: 'No live agent connection here.', code: 'live_agent_unavailable' }, { status: 404 });

/** The stream on which an open window receives the edits and requests of an agent. */
export async function GET(req: NextRequest) {
  const windowId = req.nextUrl.searchParams.get('window') ?? '';
  if (!isLiveAgentWindow(req) || !WINDOW_ID.test(windowId)) return notHere();

  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => controller.enqueue(encoder.encode(text));
      const disconnect = connectLiveWindow(windowId, (kind, message) => write(`event: ${kind}\ndata: ${JSON.stringify(message)}\n\n`));
      const heartbeat = setInterval(() => {
        try { write(': still here\n\n'); } catch { close(); }
      }, HEARTBEAT_MS);
      close = () => {
        clearInterval(heartbeat);
        disconnect();
        try { controller.close(); } catch { /* the reader closed it first */ }
      };
      req.signal.addEventListener('abort', close, { once: true });
      write(': connected\n\n');
    },
    cancel() { close(); },
  });
  return new Response(stream, {
    // no-transform: a compressed stream would hold an edit back until its buffer is full.
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' },
  });
}

function readAnswer(value: unknown): LiveEditAnswer | null {
  const answer = value as Partial<Record<string, unknown>> | null;
  if (answer?.status === 'stale') return { status: 'stale' };
  if (answer?.status === 'rejected') return { status: 'rejected', reason: String(answer.reason ?? '').slice(0, 300) };
  if (answer?.status === 'applied' && typeof answer.xml === 'string' && answer.xml && typeof answer.scoreKey === 'string'
    && answer.scoreKey && typeof answer.revision === 'number') {
    return { status: 'applied', xml: answer.xml, scoreKey: answer.scoreKey, revision: answer.revision };
  }
  return null;
}

function readActionAnswer(value: unknown): LiveActionAnswer | null {
  const answer = value as Partial<Record<string, unknown>> | null;
  if (answer?.status === 'refused') return { status: 'refused', reason: String(answer.reason ?? '').slice(0, 4000) };
  if (answer?.status === 'done' && answer.result && typeof answer.result === 'object' && !Array.isArray(answer.result)) {
    return { status: 'done', result: answer.result as Record<string, unknown> };
  }
  return null;
}

/** The answer of the window to an edit or an action, or `closed`: its score is closed. */
export async function POST(req: NextRequest) {
  if (!isLiveAgentWindow(req)) return notHere();
  const body = await req.json().catch(() => null) as { window?: unknown; edit?: unknown; action?: unknown; answer?: unknown; closed?: unknown } | null;
  const windowId = body?.window;
  if (typeof windowId === 'string' && WINDOW_ID.test(windowId)) {
    if (body?.closed === true) {
      noteLiveWindowScore(windowId, null);
      return NextResponse.json({ ok: true });
    }
    const edit = readAnswer(body?.answer);
    if (typeof body?.edit === 'string' && edit) return NextResponse.json({ ok: settleLiveMessage(windowId, 'edit', body.edit, edit) });
    const action = readActionAnswer(body?.answer);
    if (typeof body?.action === 'string' && action) return NextResponse.json({ ok: settleLiveMessage(windowId, 'action', body.action, action) });
  }
  return NextResponse.json({ error: 'window, edit or action, and answer required', code: 'invalid_request' }, { status: 400 });
}
