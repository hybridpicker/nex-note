'use client';

import { useI18n, type TranslationKey } from '@/lib/i18n';
import { AI_PROVIDER_ORDER, normalizeAiModelSettings, type AiModelSettings } from '@/lib/ai-model-settings';
import type { ProviderName } from '@/lib/ai-provider-config';

export type AiConnectionState = 'checking' | 'connected' | 'offline' | 'rejected';

export interface AiStatusProps {
  aiModelSettings: AiModelSettings;
  aiSettingsHydrated: boolean;
  aiProvider: ProviderName | 'benchmark';
  ollamaModel: string;
  ollamaConnectionState: AiConnectionState;
  /** Browser Preview: cloud providers with a Session Key only; Ollama is not offered. */
  browserPreview?: boolean;
}

const PROVIDER_LABELS: Record<ProviderName, string> = {
  ollama: 'Ollama',
  openai: 'OpenAI',
  claude: 'Claude',
  gemini: 'Gemini',
};

function providerReadyLabel(provider: ProviderName, settings: AiModelSettings, ollamaConnectionState: AiConnectionState): TranslationKey {
  const config = settings.providers[provider];
  if (!config.enabled) return 'start.off';
  if (provider === 'ollama') {
    if (ollamaConnectionState === 'rejected') return 'start.keyRejected';
    if (config.apiKey.trim()) return 'start.cloud';
    if (ollamaConnectionState === 'connected') return 'start.local';
    if (ollamaConnectionState === 'checking') return 'start.checking';
    return 'start.setup';
  }
  return config.apiKey.trim() ? 'start.key' : 'start.missing';
}

/** Whether the assistant can be asked right now, and what each provider still needs. */
export default function AiStatus({ aiModelSettings, aiSettingsHydrated, aiProvider, ollamaModel, ollamaConnectionState, browserPreview = false }: AiStatusProps) {
  const { t } = useI18n();
  const settings = normalizeAiModelSettings(aiModelSettings);
  const requestedProvider = aiProvider === 'benchmark' ? 'ollama' : aiProvider;
  const activeProvider: ProviderName = browserPreview && requestedProvider === 'ollama' ? 'claude' : requestedProvider;
  const listedProviders = browserPreview ? AI_PROVIDER_ORDER.filter((name) => name !== 'ollama') : AI_PROVIDER_ORDER;
  const providerConfig = settings.providers[activeProvider];

  let aiStatusTitle = t('welcome.aiCheckingTitle');
  let aiStatusDescription = browserPreview ? t('aiKeys.browserPreviewSessionOnly') : t('welcome.aiCheckingDescription');
  let aiReady = false;

  if (aiSettingsHydrated) {
    if (activeProvider === 'ollama') {
      const rejected = ollamaConnectionState === 'rejected';
      aiReady = !rejected && (Boolean(providerConfig.apiKey.trim()) || ollamaConnectionState === 'connected');
      aiStatusTitle = aiReady ? t('welcome.aiReadyTitle') : t('welcome.aiSetupTitle');
      aiStatusDescription = rejected
        ? t(providerConfig.apiKey.trim() ? 'chat.errorOllamaKey' : 'chat.errorOllamaEnvKey')
        : providerConfig.apiKey.trim()
        ? t('welcome.aiOllamaCloudDescription', { model: providerConfig.selectedModel || ollamaModel })
        : aiReady
          ? t('welcome.aiOllamaLocalDescription', { model: providerConfig.selectedModel || ollamaModel })
          : t('welcome.aiOllamaSetupDescription');
    } else {
      aiReady = Boolean(providerConfig.apiKey.trim());
      aiStatusTitle = aiReady ? t('welcome.aiReadyTitle') : t('welcome.aiSetupTitle');
      aiStatusDescription = aiReady
        ? t('welcome.aiCloudReadyDescription', { provider: PROVIDER_LABELS[activeProvider], model: providerConfig.selectedModel })
        : t('welcome.aiCloudSetupDescription', { provider: PROVIDER_LABELS[activeProvider] });
    }
  }

  return (
    <div className="text-sm text-slate-600" data-testid="ai-status">
      <p className="flex items-center gap-2 font-medium text-nex-ink"><span className={`h-2 w-2 rounded-full ${aiReady ? 'bg-emerald-600' : 'bg-amber-700'}`} />{aiStatusTitle}</p>
      <p className="mt-1 leading-5">{aiStatusDescription}</p>
      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
        {listedProviders.map((name) => (
          <div key={name} className="contents"><dt className="font-medium text-nex-ink">{PROVIDER_LABELS[name]}</dt><dd>{t(providerReadyLabel(name, settings, ollamaConnectionState))}</dd></div>
        ))}
        <dt className="font-medium text-nex-ink">{t('welcome.aiLocalFallbacks')}</dt><dd>{t('welcome.aiAlwaysOn')}</dd>
      </dl>
    </div>
  );
}
