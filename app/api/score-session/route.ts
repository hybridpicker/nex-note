import { NextRequest, NextResponse } from 'next/server';
import { isLiveAgentWindow } from '@/lib/local-agent-access';
import { noteLiveWindowScore } from '@/src/nex-note/server/live-windows';
import { storeScoreSession } from '@/src/nex-note/server/score-session-cache';

export async function POST(req: NextRequest) {
  try {
    const { scoreKey, revision, xml, selection, windowId, name } = await req.json() as {
      scoreKey?: string;
      revision?: number;
      xml?: string;
      selection?: unknown;
      windowId?: string;
      name?: string;
    };

    if (!scoreKey || typeof scoreKey !== 'string' || !xml || typeof xml !== 'string') {
      return NextResponse.json({ error: 'scoreKey and xml required' }, { status: 400 });
    }

    const session = storeScoreSession({
      scoreKey,
      revision: typeof revision === 'number' ? revision : 0,
      xml,
      selection,
    });

    // Tells the window whether to listen for an agent; without this no window opens a connection.
    const liveAgent = isLiveAgentWindow(req);
    if (liveAgent && typeof windowId === 'string' && windowId) {
      noteLiveWindowScore(windowId, { scoreKey, name: typeof name === 'string' ? name : '', revision: session.revision });
    }

    return NextResponse.json({ ok: true, session, liveAgent });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
