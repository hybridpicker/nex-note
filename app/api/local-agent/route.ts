import { NextRequest, NextResponse } from 'next/server';
import { hasAgentSecret, isLocalAgentEnabled } from '@/lib/local-agent-access';
import { isLocalAiRequest } from '@/lib/public-ai-access';
import { normalizeAiProviderRequestSettings } from '@/lib/ai-model-settings';
import type { ProviderName } from '@/lib/ai-provider-config';
import {
  LocalAgentError,
  describeScoreCommands,
  listOpenScores,
  runLocalAgentTool,
  runWindowAction,
  type LocalAgentToolName,
} from '@/src/nex-note/agent/local-agent-service';
import { WINDOW_ACTIONS, isWindowAction, type WindowActionName } from '@/src/nex-note/agent/live-action';

const TOOL_NAMES: LocalAgentToolName[] = [
  'list_open_scores',
  'get_score_summary',
  'get_selection',
  'get_measures',
  'describe_score_commands',
  'validate_score',
  'plan_score_commands',
  'preview_score_commands',
  'apply_score_preview',
  'discard_score_preview',
  'export_score',
];

function accessError(req: NextRequest) {
  if (!isLocalAgentEnabled()) {
    return NextResponse.json({ error: 'Local agent interface is disabled.', code: 'agent_disabled' }, { status: 404 });
  }
  if (!isLocalAiRequest(req)) {
    return NextResponse.json({ error: 'Local agent interface accepts localhost requests only.', code: 'localhost_required' }, { status: 403 });
  }
  if (!hasAgentSecret(req)) {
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
    tools: [...TOOL_NAMES, ...WINDOW_ACTIONS],
  });
}

export async function POST(req: NextRequest) {
  const rejected = accessError(req);
  if (rejected) return rejected;
  try {
    const body = await req.json() as {
      tool?: LocalAgentToolName | WindowActionName;
      scoreKey?: string;
      arguments?: Record<string, unknown>;
      provider?: ProviderName;
      aiSettings?: unknown;
    };
    // The tools without a score: which there are, and what the commands look like.
    if (body.tool === 'list_open_scores') return NextResponse.json({ ok: true, result: listOpenScores() });
    if (body.tool === 'describe_score_commands') return NextResponse.json({ ok: true, result: describeScoreCommands() });
    if (isWindowAction(body.tool)) {
      return NextResponse.json({ ok: true, result: await runWindowAction(body.tool, body.scoreKey, body.arguments) });
    }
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
