import { askServer } from '@/lib/ask-server';
import type { answerChatInApp } from '@/src/nex-note/pipeline/answer-chat-in-app';

/** An answer of the assistant; its type is as loose as the JSON it comes from. */
export interface AssistantAnswer {
  ok: boolean;
  data: ReturnType<typeof JSON.parse>;
}

/** Asks the assistant on the server, or the one in the app where no server answers. */
export async function askAssistant(
  body: Record<string, unknown>,
  inApp: Parameters<typeof answerChatInApp>[0],
): Promise<AssistantAnswer> {
  const response = await askServer('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response) return { ok: response.ok, data: await response.json() };
  const { answerChatInApp: answer } = await import('@/src/nex-note/pipeline/answer-chat-in-app');
  return answer(inApp);
}
