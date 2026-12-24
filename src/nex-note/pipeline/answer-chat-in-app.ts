import type { EditorSelection } from '@/hooks/useNoteEditor';
import type { ProviderName } from '@/lib/ai-provider-config';
import type { AiSessionContext } from '@/lib/prompts';
import { runCommandPipeline } from '@/src/nex-note/pipeline/command-pipeline';
import { resolveChatScoreXml } from '@/src/nex-note/server/resolve-chat-score-xml';
import { mergeServerChatTaskState } from '@/src/nex-note/state/chat-task-state';

/** Code of the answer to a request that only a provider can work on. */
export const NEEDS_PROVIDER = 'needs_provider';

/**
 * The assistant of an app without a server, as on the iPad: it carries out what the local readers
 * understand. Providers need the server, which keeps their keys, so they are not asked here.
 */
export async function answerChatInApp(request: {
  message: string;
  xml: string;
  provider: ProviderName;
  selection?: EditorSelection;
  sessionContext: AiSessionContext;
}) {
  const { message, provider, selection, sessionContext } = request;
  const needsProvider = { ok: false, data: { error: NEEDS_PROVIDER, code: NEEDS_PROVIDER } };
  const xml = resolveChatScoreXml({ message, xml: request.xml });
  if (!xml) return needsProvider;
  const result = await runCommandPipeline({
    message,
    xml,
    provider,
    selection,
    sessionContext,
    ask: async () => ({ provider, model: '', text: '', latencyMs: 0, error: NEEDS_PROVIDER }),
  });
  if ('error' in result) return needsProvider;
  const taskState = mergeServerChatTaskState({
    scoreKey: sessionContext.taskState?.scoreKey,
    incoming: sessionContext.taskState,
    message,
    workflow: result.workflow,
    explanation: result.explanation,
  });
  return { ok: true, data: { ...result, taskState } };
}
