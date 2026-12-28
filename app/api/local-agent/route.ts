import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isLocalAiRequest } from '@/lib/public-ai-access';
import { normalizeAiProviderRequestSettings } from '@/lib/ai-model-settings';
import type { ProviderName } from '@/lib/ai-provider-config';
import {
  LocalAgentError,
  listOpenScores,
  runLocalAgentTool,
  type LocalAgentToolName,
} from '@/src/nex-note/agent/local-agent-service';

const TOOL_NAMES: LocalAgentToolName[] = [
  'list_open_scores',
  'get_score_summary',
  'get_selection',
  'validate_score',
  'plan_score_commands',
  'preview_score_commands',
  'apply_score_preview',
  'discard_score_preview',
  'export_score',
];

function isAuthorized(req: NextRequest) {
  const expected = process.env.NEX_NOTE_AGENT_SECRET?.trim();
  const supplied = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

function accessError(req: NextRequest) {
  if (process.env.NEX_NOTE_ENABLE_LOCAL_AGENT !== 'true') {
    return NextResponse.json({ error: 'Local agent interface is disabled.', code: 'agent_disabled' }, { status: 404 });
  }
  if (!isLocalAiRequest(req)) {
    return NextResponse.json({ error: 'Local agent interface accepts localhost requests only.', code: 'localhost_required' }, { status: 403 });
  }
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Local agent authorization failed.', code: 'unauthorized' }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const rejected = accessError(req);
  if (rejected) return rejected;
  return NextResponse.json({
    name: 'nex-note-local-agent',
    transport: 'authenticated-local-http',
    productionReadyMcp: false,
    tools: TOOL_NAMES,
  });
}

export async function POST(req: NextRequest) {
  const rejected = accessError(req);
  if (rejected) return rejected;
  try {
    const body = await req.json() as {
      tool?: LocalAgentToolName;
      scoreKey?: string;
      arguments?: Record<string, unknown>;
      provider?: ProviderName;
      aiSettings?: unknown;
    };
    // The one tool without a score: it tells which there are.
    if (body.tool === 'list_open_scores') return NextResponse.json({ ok: true, result: listOpenScores() });
    if (!body.tool || !TOOL_NAMES.includes(body.tool) || !body.scoreKey) {
      return NextResponse.json({ error: 'A supported tool and scoreKey are required.', code: 'invalid_request' }, { status: 400 });
    }
    const result = await runLocalAgentTool({
      tool: body.tool,
      scoreKey: body.scoreKey,
      arguments: body.arguments,
      provider: body.provider,
      providerSettings: normalizeAiProviderRequestSettings(body.aiSettings),
    });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    if (error instanceof LocalAgentError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json({ error: 'Local agent tool failed safely.', code: 'agent_failure' }, { status: 500 });
  }
}
