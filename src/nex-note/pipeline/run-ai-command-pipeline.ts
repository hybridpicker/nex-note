import type { AiProviderRequestSettings } from '@/lib/ai-model-settings';
import { askProvider } from '@/lib/ai-providers';
import { runCommandPipeline, type CommandPipelineParams, type RunAiCommandPipelineResult } from '@/src/nex-note/pipeline/command-pipeline';

export type { RunAiCommandPipelineErrorResult, RunAiCommandPipelineResult, RunAiCommandPipelineSuccessResult } from '@/src/nex-note/pipeline/command-pipeline';

export interface RunAiCommandPipelineParams extends Omit<CommandPipelineParams, 'ask'> {
  providerSettings?: AiProviderRequestSettings;
  ask?: CommandPipelineParams['ask'];
}

/** The pipeline on the server, where the providers can be reached. */
export function runAiCommandPipeline({ providerSettings, ask, ...params }: RunAiCommandPipelineParams): Promise<RunAiCommandPipelineResult> {
  return runCommandPipeline({
    ...params,
    ask: ask ?? ((prompt, provider, ollamaModel) => askProvider(prompt, provider, ollamaModel, providerSettings)),
  });
}
