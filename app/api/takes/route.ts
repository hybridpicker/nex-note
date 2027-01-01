import { NextRequest, NextResponse } from 'next/server';
import { listAmpBenchTakes, writeDownAmpBenchTake } from '@/lib/ampbench-takes';
import { isLocalAiRequest } from '@/lib/public-ai-access';

export const dynamic = 'force-dynamic';

/** The recordings belong to the person at this computer: no other device and no other site gets at them. */
function rejected(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site');
  if (isLocalAiRequest(req) && (!site || site === 'same-origin' || site === 'none')) return null;
  return NextResponse.json({ error: 'Recordings are read on this computer only.', code: 'localhost_required' }, { status: 403 });
}

export async function GET(req: NextRequest) {
  return rejected(req) ?? NextResponse.json({ takes: await listAmpBenchTakes() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const refusal = rejected(req);
  if (refusal) return refusal;
  const body = await req.json().catch(() => null) as { id?: unknown; title?: unknown; tablature?: unknown } | null;
  if (typeof body?.id !== 'string') return NextResponse.json({ error: 'id is required.', code: 'invalid_request' }, { status: 400 });
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : 'Recording';
  try {
    const notation = await writeDownAmpBenchTake(body.id, title, typeof body.tablature === 'boolean' ? body.tablature : undefined);
    return notation
      ? NextResponse.json({ notation })
      : NextResponse.json({ error: 'There is no such recording.', code: 'not_found' }, { status: 404 });
  } catch {
    // The message could name a file, so it stays here.
    return NextResponse.json({ error: 'No melody could be read from this recording.', code: 'unreadable' }, { status: 422 });
  }
}
