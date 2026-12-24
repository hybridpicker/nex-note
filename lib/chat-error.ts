import type { TranslationKey } from '@/lib/i18n';

/** An error of the assistant as a sentence that says what to do; `detail` is the cause without "Error:". */
export function explainChatError(raw: unknown): { key: TranslationKey; detail: string } {
  const detail = String(raw instanceof Error ? raw.message : raw ?? '').replace(/^(?:\w*Error:\s*)+/i, '').trim();
  if (detail === 'needs_provider') return { key: 'chat.errorNeedsProvider', detail: '' };
  if (/from ollama\.com with /.test(detail)) return { key: /OLLAMA_API_KEY/.test(detail) ? 'chat.errorOllamaEnvKey' : 'chat.errorOllamaKey', detail };
  if (/\b(401|403)\b|unauthori[sz]ed|invalid.{0,12}key/i.test(detail)) return { key: 'chat.errorKey', detail };
  if (/\b429\b|rate.?limit|quota/i.test(detail)) return { key: 'chat.errorLimit', detail };
  if (/fetch failed|failed to fetch|networkerror|load failed|econnrefused|not reachable/i.test(detail)) return { key: 'chat.errorOffline', detail };
  if (/timed? ?out|\b50[234]\b/i.test(detail)) return { key: 'chat.errorBusy', detail };
  return { key: 'chat.error', detail };
}
