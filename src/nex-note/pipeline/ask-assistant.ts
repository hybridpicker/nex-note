import { askServer } from '@/lib/ask-server';
import { barFromShown, renameBars, shownBar, shownBarNumbers } from '@/src/score-core/bar-numbers';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { answerChatInApp } from '@/src/nex-note/pipeline/answer-chat-in-app';

/** An answer of the assistant; its type is as loose as the JSON it comes from. */
export interface AssistantAnswer {
  ok: boolean;
  data: ReturnType<typeof JSON.parse>;
}

type InApp = Parameters<typeof answerChatInApp>[0];

const SPOKEN = ['explanation', 'plan', 'ambiguities', 'riskReasons', 'validatorFindings'] as const;

/** A request with every bar the user names by its number in the document. */
function withBarsOfDocument<T extends { message?: unknown; sessionContext?: unknown }>(request: T, document: ScoreDocumentModel): T {
  const say = (text: unknown) => (typeof text === 'string' ? renameBars(text, (bar) => barFromShown(document, bar)) : text);
  const context = request.sessionContext as { chatHistory?: Array<{ text: string }> } | undefined;
  return {
    ...request,
    message: say(request.message),
    ...(context ? { sessionContext: { ...context, chatHistory: context.chatHistory?.map((entry) => ({ ...entry, text: say(entry.text) })) } } : {}),
  };
}

/**
 * Asks the assistant on the server, or the one in the app where no server answers. The user counts no pickup, the document
 * does: with a `document` of that kind the bars are renamed on the way there and back.
 */
export async function askAssistant(body: Record<string, unknown>, inApp: InApp, document?: ScoreDocumentModel | null): Promise<AssistantAnswer> {
  if (!document || !shownBarNumbers(document)) return ask(body, inApp);
  const answer = await ask(withBarsOfDocument(body, document), withBarsOfDocument(inApp, document));
  const say = (text: unknown) => (typeof text === 'string' ? renameBars(text, (bar) => shownBar(document, bar)) : text);
  const data = answer.data && typeof answer.data === 'object' ? { ...answer.data } : answer.data;
  for (const key of SPOKEN) if (data?.[key]) data[key] = Array.isArray(data[key]) ? data[key].map(say) : say(data[key]);
  return { ...answer, data };
}

async function ask(body: Record<string, unknown>, inApp: InApp): Promise<AssistantAnswer> {
  const response = await askServer('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response) return { ok: response.ok, data: await response.json() };
  const { answerChatInApp: answer } = await import('@/src/nex-note/pipeline/answer-chat-in-app');
  return answer(inApp);
}
