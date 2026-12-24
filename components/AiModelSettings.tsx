'use client';

import { useState } from 'react';
import type { ProviderName } from '@/lib/ai-provider-config';
import {
  AI_PROVIDER_ORDER,
  type AiModelOption,
  type AiModelSettings,
  mergeModelOptions,
  normalizeAiModelSettings,
} from '@/lib/ai-model-settings';
import { isSessionKeyProvider } from '@/lib/ai-access-surface';
import { useI18n } from '@/lib/i18n';

const PROVIDER_LABELS: Record<ProviderName, string> = {
  ollama: 'Ollama',
  openai: 'OpenAI',
  claude: 'Claude',
  gemini: 'Gemini',
};

interface Props {
  settings: AiModelSettings;
  onSettingsChange: (settings: AiModelSettings) => void;
  onProviderChange: (provider: ProviderName) => void;
  onOllamaModelChange: (model: string) => void;
  liveOllamaModels: AiModelOption[];
  /** Browser Preview: cloud providers only, keys for this session only. */
  browserPreview?: boolean;
  /** Desktop: the OS keychain store is available. */
  secureKeysAvailable?: boolean;
  savedKeyProviders?: ProviderName[];
  onSaveKey?: (provider: ProviderName, key: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteSavedKey?: (provider: ProviderName) => Promise<{ ok: boolean; error?: string }>;
}

export default function AiModelSettingsPanel({
  settings,
  onSettingsChange,
  onProviderChange,
  onOllamaModelChange,
  liveOllamaModels,
  browserPreview = false,
  secureKeysAvailable = false,
  savedKeyProviders = [],
  onSaveKey,
  onDeleteSavedKey,
}: Props) {
  const { t } = useI18n();
  const [keyMessages, setKeyMessages] = useState<Partial<Record<ProviderName, string>>>({});
  const visibleProviders = browserPreview ? AI_PROVIDER_ORDER.filter(isSessionKeyProvider) : AI_PROVIDER_ORDER;

  function keyStatusLabel(provider: ProviderName, apiKey: string) {
    if (savedKeyProviders.includes(provider)) return t('aiKeys.savedInKeychain');
    return apiKey.trim() ? t('aiKeys.sessionOnly') : t('aiKeys.noKey');
  }

  async function runKeyAction(provider: ProviderName, action: () => Promise<{ ok: boolean; error?: string }>) {
    const result = await action();
    setKeyMessages((current) => ({ ...current, [provider]: result.ok ? '' : (result.error ?? '') }));
  }
  const [newModelInputs, setNewModelInputs] = useState<Record<ProviderName, string>>({
    ollama: '',
    openai: '',
    claude: '',
    gemini: '',
  });
  const normalizedSettings = normalizeAiModelSettings(settings);
  const enabledProviderCount = AI_PROVIDER_ORDER.filter((provider) => normalizedSettings.providers[provider].enabled).length;

  function updateProvider(provider: ProviderName, patch: Partial<AiModelSettings['providers'][ProviderName]>) {
    const next = normalizeAiModelSettings({
      ...normalizedSettings,
      providers: {
        ...normalizedSettings.providers,
        [provider]: {
          ...normalizedSettings.providers[provider],
          ...patch,
        },
      },
    });
    onSettingsChange(next);
  }

  function setSelectedModel(provider: ProviderName, model: string) {
    updateProvider(provider, { selectedModel: model });
    if (provider === 'ollama') onOllamaModelChange(model);
  }

  function addModel(provider: ProviderName) {
    const id = newModelInputs[provider].trim();
    if (!id) return;
    const current = normalizedSettings.providers[provider];
    const models = mergeModelOptions(current.models, [{ id, label: id }]);
    updateProvider(provider, { models, selectedModel: id });
    if (provider === 'ollama') onOllamaModelChange(id);
    setNewModelInputs((prev) => ({ ...prev, [provider]: '' }));
  }

  function removeModel(provider: ProviderName, modelId: string) {
    const current = normalizedSettings.providers[provider];
    if (current.models.length <= 1) return;
    const models = current.models.filter((model) => model.id !== modelId);
    const selectedModel = current.selectedModel === modelId ? models[0].id : current.selectedModel;
    updateProvider(provider, { models, selectedModel });
    if (provider === 'ollama' && current.selectedModel === modelId) onOllamaModelChange(selectedModel);
  }

  function importLiveOllamaModels() {
    const current = normalizedSettings.providers.ollama;
    const models = mergeModelOptions(current.models, liveOllamaModels);
    updateProvider('ollama', { models });
  }

  return (
    <section data-testid="ai-model-settings-panel">
      <h3 className="border-b border-nex-border pb-3 text-base font-semibold text-nex-ink">{t('start.models')}</h3>
      <p className="mt-2 text-xs leading-5 text-slate-600">{browserPreview ? t('aiKeys.browserPreviewSessionOnly') : t('start.configure')}</p>
          <div className="mt-4 grid gap-4">
            {visibleProviders.map((provider) => {
              const config = normalizedSettings.providers[provider];
              return (
                <section key={provider} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-semibold text-nex-ink">
                      <input
                        type="checkbox"
                        checked={config.enabled}
                        disabled={config.enabled && enabledProviderCount <= 1}
                        onChange={(event) => updateProvider(provider, { enabled: event.target.checked })}
                        className="h-4 w-4 accent-nex-accent"
                      />
                      {PROVIDER_LABELS[provider]}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        updateProvider(provider, { enabled: true });
                        onProviderChange(provider);
                      }}
                      className="rounded-md border border-nex-border px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-nex-surface hover:text-nex-ink"
                    >
                      {t('start.use')}
                    </button>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <label className="block text-xs font-medium text-slate-600">
                      {t('start.api')}
                      <input
                        type="password"
                        value={config.apiKey}
                        onChange={(event) => updateProvider(provider, { apiKey: event.target.value })}
                        placeholder={t(provider === 'ollama' ? 'start.optional' : 'start.paste')}
                        autoComplete="off"
                        spellCheck={false}
                        className="mt-1 h-8 w-full rounded-md border border-nex-border px-2 text-xs text-slate-700 outline-none focus:border-nex-accent"
                      />
                      <span className="mt-1 block text-[11px] font-normal text-slate-600">{keyStatusLabel(provider, config.apiKey)}</span>
                      {!browserPreview && secureKeysAvailable && (
                        <span className="mt-1 flex flex-wrap gap-2 text-[11px] font-medium">
                          {config.apiKey.trim() && onSaveKey && (
                            <button
                              type="button"
                              onClick={() => { void runKeyAction(provider, () => onSaveKey(provider, config.apiKey.trim())); }}
                              className="text-nex-accent hover:text-nex-ink"
                            >
                              {t('aiKeys.saveToKeychain')}
                            </button>
                          )}
                          {savedKeyProviders.includes(provider) && onDeleteSavedKey && (
                            <button
                              type="button"
                              onClick={() => { void runKeyAction(provider, () => onDeleteSavedKey(provider)); }}
                              className="text-slate-600 hover:text-rose-600"
                            >
                              {t('aiKeys.removeSaved')}
                            </button>
                          )}
                        </span>
                      )}
                      {keyMessages[provider] && (
                        <span role="alert" className="mt-1 block text-[11px] font-normal text-rose-600">{keyMessages[provider]}</span>
                      )}
                    </label>

                    <label className="block text-xs font-medium text-slate-600">
                      {t('start.default')}
                      <select
                        value={config.selectedModel}
                        onChange={(event) => setSelectedModel(provider, event.target.value)}
                        className="mt-1 h-8 w-full rounded-md border border-nex-border bg-white px-2 text-xs text-slate-700 outline-none focus:border-nex-accent"
                      >
                        {config.models.map((model) => (
                          <option key={model.id} value={model.id}>{model.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {provider === 'ollama' && (
                    <label className="mt-3 block text-xs font-medium text-slate-600">
                      {t('start.url')}
                      <input
                        value={config.baseUrl ?? ''}
                        onChange={(event) => updateProvider(provider, { baseUrl: event.target.value })}
                        placeholder="http://localhost:11434"
                        spellCheck={false}
                        className="mt-1 h-8 w-full rounded-md border border-nex-border px-2 text-xs text-slate-700 outline-none focus:border-nex-accent"
                      />
                    </label>
                  )}

                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">{t('start.available')}</span>
                      {provider === 'ollama' && liveOllamaModels.length > 0 && (
                        <button
                          type="button"
                          onClick={importLiveOllamaModels}
                          className="text-xs font-medium text-nex-accent hover:text-nex-ink"
                        >
                          {t('start.detected')}
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-auto">
                      {config.models.map((model) => (
                        <span key={model.id} className="inline-flex items-center gap-1 rounded-md bg-nex-surface px-2 py-1 text-xs text-slate-600">
                          {model.label}
                          <button
                            type="button"
                            onClick={() => removeModel(provider, model.id)}
                            aria-label={t('start.remove', { model: model.label })}
                            className="text-slate-600 hover:text-rose-700"
                          >
                            x
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={newModelInputs[provider]}
                        onChange={(event) => setNewModelInputs((prev) => ({ ...prev, [provider]: event.target.value }))}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') addModel(provider);
                        }}
                        placeholder={t('start.modelId')}
                        spellCheck={false}
                        className="h-8 min-w-0 flex-1 rounded-md border border-nex-border px-2 text-xs text-slate-700 outline-none focus:border-nex-accent"
                      />
                      <button
                        type="button"
                        onClick={() => addModel(provider)}
                        className="rounded-md border border-nex-border px-3 text-xs font-medium text-slate-600 hover:bg-nex-surface hover:text-nex-ink"
                      >
                        {t('provider.add')}
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
    </section>
  );
}
