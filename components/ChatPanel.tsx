'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import type { ProviderName } from '@/lib/ai-provider-config';
import type { AiProviderRequestSettings } from '@/lib/ai-model-settings';
import { dbg } from '@/lib/debug';
import type { ScoreCommand } from '@/lib/score-commands';
import type { EditorSelection } from '@/hooks/useNoteEditor';
import { serializeEditorSelection } from '@/lib/chat-selection';
import {
  readChatTaskState,
  writeChatTaskState,
  type PersistedChatTaskState,
} from '@/lib/chat-task-state';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { describeCommandChanges, type CommandChange } from '@/lib/command-preview';
import SparkleIcon from '@/components/SparkleIcon';
import { explainChatError } from '@/lib/chat-error';
import { ARRANGER_PRESETS, arrangerPresetText } from '@/lib/arranger-presets';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  /** Command names, reasons and findings: folded in the panel, in full in the copied transcript. */
  detail?: string;
  provider?: string;
  model?: string;
  latencyMs?: number;
}

// Recent conversation turns sent to the model so follow-up requests
// ("make it minor", "same for the bass") can be resolved server-side.
const CHAT_HISTORY_TURNS = 8;
const CHAT_HISTORY_TEXT_LIMIT = 400;

interface ChatSessionState {
  mode: string | null;
  pinnedScope: string | null;
  recentUserRequests: string[];
  taskState: PersistedChatTaskState;
}

interface PendingConfirmation {
  requestLabel: string;
  commands: ScoreCommand[];
  explanation: string;
  workflowLabel?: string;
  affectedMeasures: number[];
  ambiguities: string[];
  plan: string[];
  riskReasons: string[];
  validatorFindings: string[];
  provider?: string;
  model?: string;
  latencyMs?: number;
}

interface ApplyCommandsResult {
  applied: boolean;
  reason?: string;
  commandCount?: number;
  appliedCommandCount?: number;
  commandTypes?: string[];
  diagnosticCount?: number;
}

interface Props {
  xml: string;
  provider: ProviderName;
  ollamaModel: string;
  aiSettings?: AiProviderRequestSettings;
  scoreKey?: string;
  scoreRevision?: number;
  scoreSessionReady?: boolean;
  selection?: EditorSelection;
  onXmlUpdate: (xml: string, meta?: { label?: string; commands?: ScoreCommand[] }) => void;
  onApplyCommands: (commands: ScoreCommand[], label?: string) => void | ApplyCommandsResult;
  onUndo?: () => void;
  onRedo?: () => void;
  onBenchmark: (message: string) => void;
  isBenchmark: boolean;
  onOperationsApplied?: (ops: unknown[]) => void;
  onTranscriptChange?: (messages: Message[]) => void;
  /** ollama.com turned the key down: the status must not go on saying that the assistant is ready. */
  onOllamaKeyRejected?: () => void;
}

const MAJOR_KEYS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
function keyName(fifths: number, locale: string) {
  const name = MAJOR_KEYS[fifths + 7] ?? String(fifths);
  if (locale === 'de') return name === 'B' ? 'H' : name === 'B♭' ? 'B' : name;
  if (locale !== 'fr' && locale !== 'es') return name;
  const syllable: Record<string, string> = { C: 'Do', D: locale === 'fr' ? 'Ré' : 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  return `${syllable[name[0]!]}${name.slice(1)}`;
}

function getLocalAction(message: string): 'undo' | 'redo' | null {
  const normalized = message.trim().toLowerCase();
  if (['undo', 'make that undo', 'undo that', 'revert that', 'go back'].includes(normalized)) return 'undo';
  if (['redo', 'redo that', 'do that again'].includes(normalized)) return 'redo';
  return null;
}

function getConfirmationAction(message: string): 'confirm' | 'cancel' | null {
  const normalized = message.trim().toLowerCase();
  if (['apply', 'confirm', 'yes', 'go ahead', 'weiter', 'anwenden', 'bestätigen', 'ja'].includes(normalized)) return 'confirm';
  if (['cancel', 'stop', 'no', 'nein', 'abbrechen', 'verwerfen'].includes(normalized)) return 'cancel';
  return null;
}

function buildPreviewDetail(preview: PendingConfirmation, t: ReturnType<typeof useI18n>['t']) {
  const commandSummary = summarizeCommandTypes(preview.commands);
  return [
    `${t(preview.commands.length === 1 ? 'chat.preparedOne' : 'chat.preparedMany', { count: preview.commands.length })}${commandSummary ? `: ${commandSummary}` : ''}.`,
    t('chat.nothingAppliedYet'),
    t('chat.previewOnly'),
    preview.affectedMeasures.length ? `${t('chat.affectedMeasures')}: ${preview.affectedMeasures.join(', ')}` : '',
    preview.riskReasons.length ? `${t('chat.confirmationReason')}: ${preview.riskReasons.join('; ')}` : '',
    preview.plan.length ? `${t('chat.plan')}: ${preview.plan.join(' -> ')}` : '',
    preview.ambiguities.length ? `${t('chat.openQuestions')}: ${preview.ambiguities.join('; ')}` : '',
    preview.validatorFindings.length ? `${t('chat.validatorFindings')}: ${preview.validatorFindings.join('; ')}` : '',
  ].filter(Boolean).join('\n');
}

function summarizeCommandTypes(commands: ScoreCommand[] | undefined) {
  if (!Array.isArray(commands) || commands.length === 0) return '';
  const counts = new Map<string, number>();
  commands.forEach((command) => counts.set(command.type, (counts.get(command.type) ?? 0) + 1));
  return [...counts.entries()]
    .map(([type, count]) => (count === 1 ? type : `${type} x${count}`))
    .join(', ');
}

function buildApplyFailureText(preview: PendingConfirmation, result: ApplyCommandsResult | void, t: ReturnType<typeof useI18n>['t']) {
  const reason = result && 'reason' in result && result.reason ? result.reason : 'unknown';
  const commandSummary = summarizeCommandTypes(preview.commands);
  const appliedCount = result && 'appliedCommandCount' in result && typeof result.appliedCommandCount === 'number'
    ? ` Applied commands before rejection: ${result.appliedCommandCount}.`
    : '';
  const diagnosticCount = result && 'diagnosticCount' in result && typeof result.diagnosticCount === 'number'
    ? ` Blocking diagnostics: ${result.diagnosticCount}.`
    : '';
  return [
    `${preview.workflowLabel ? `${preview.workflowLabel}: ` : ''}I could not apply that preview because the score did not change (${reason}).`,
    commandSummary ? `Command batch: ${commandSummary}.` : '',
    appliedCount.trim(),
    diagnosticCount.trim(),
    t('chat.previewOnly'),
  ].filter(Boolean).join('\n');
}

function formatCommandDebug(commands: ScoreCommand[], maxCommands = 8) {
  const visible = commands.slice(0, maxCommands).map((command, index) => {
    try {
      return `  ${index + 1}. ${JSON.stringify(command)}`;
    } catch {
      return `  ${index + 1}. ${command.type}`;
    }
  });
  const hidden = commands.length - visible.length;
  return `${visible.join('\n')}${hidden > 0 ? `\n  ... ${hidden} more command${hidden === 1 ? '' : 's'}` : ''}`;
}

function formatPendingPreviewTranscript(preview: PendingConfirmation | null) {
  if (!preview) return '';
  return [
    '[pending-preview]',
    'status: NOT APPLIED',
    `request: ${preview.requestLabel}`,
    preview.workflowLabel ? `workflow: ${preview.workflowLabel}` : '',
    `commands: ${preview.commands.length}${summarizeCommandTypes(preview.commands) ? ` (${summarizeCommandTypes(preview.commands)})` : ''}`,
    preview.affectedMeasures.length ? `affectedMeasures: ${preview.affectedMeasures.join(', ')}` : 'affectedMeasures: none',
    preview.riskReasons.length ? `confirmationReasons: ${preview.riskReasons.join('; ')}` : '',
    preview.plan.length ? `plan: ${preview.plan.join(' -> ')}` : '',
    'commandPayload:',
    formatCommandDebug(preview.commands),
    'nextAction: click Apply or type "apply" to change the score; click Cancel or type "cancel" to discard.',
  ].filter(Boolean).join('\n');
}

function formatChatTranscript(messages: Message[], pendingPreview: PendingConfirmation | null = null) {
  const transcript = messages.map((message) => {
    const meta = message.model ? ` (${message.model}${typeof message.latencyMs === 'number' ? ` · ${message.latencyMs}ms` : ''})` : '';
    return `[${message.role}${meta}]\n${message.text}${message.detail ? `\n${message.detail}` : ''}`;
  }).join('\n\n');
  const pending = formatPendingPreviewTranscript(pendingPreview);
  return [transcript, pending].filter(Boolean).join('\n\n');
}

function buildTranscriptMessages(messages: Message[], pendingPreview: PendingConfirmation | null) {
  if (!pendingPreview) return messages;
  const pendingText = formatPendingPreviewTranscript(pendingPreview);
  if (!pendingText) return messages;
  return [...messages, {
    role: 'assistant' as const,
    text: pendingText,
    provider: pendingPreview.provider,
    model: pendingPreview.model,
    latencyMs: pendingPreview.latencyMs,
  }];
}

async function copyTextToClipboard(text: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }

  if (typeof document === 'undefined') return false;

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } finally {
    textarea.remove();
  }
}

function isSafeWholeScoreTransposePreview(
  commands: ScoreCommand[] | undefined,
  riskReasons: unknown,
) : commands is ScoreCommand[] {
  if (!Array.isArray(commands) || commands.length !== 2) return false;
  if (!Array.isArray(riskReasons) || riskReasons.length !== 1 || riskReasons[0] !== 'Multiple commands will be applied together') {
    return false;
  }

  let hasTranspose = false;
  let hasSetKey = false;

  for (const command of commands) {
    if (command?.type === 'transposeDocumentChromatic') {
      hasTranspose = true;
      continue;
    }
    if (command?.type === 'setKey') {
      hasSetKey = true;
      continue;
    }
    return false;
  }

  return hasTranspose && hasSetKey;
}

export default function ChatPanel({ xml, provider, ollamaModel, aiSettings, scoreKey, scoreRevision, scoreSessionReady = false, selection, onXmlUpdate, onApplyCommands, onUndo, onRedo, onBenchmark, isBenchmark, onOperationsApplied, onTranscriptChange, onOllamaKeyRejected }: Props) {
  const { locale, t } = useI18n();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [sessionState, setSessionState] = useState<ChatSessionState>({
    mode: null,
    pinnedScope: null,
    recentUserRequests: [],
    taskState: {},
  });
  // A request goes to the selection while there is one; the whole score can be asked for instead.
  const [wholeScore, setWholeScore] = useState(false);
  const scope: 'score' | 'selection' = selection?.selectionCount && !wholeScore ? 'selection' : 'score';
  const pendingPreview = useMemo(
    () => (pendingConfirmation ? describeCommandChanges(xml, pendingConfirmation.commands) : null),
    [pendingConfirmation, xml],
  );
  const bottomRef = useRef<HTMLDivElement>(null);

  function applyPendingPreview(preview: PendingConfirmation) {
    const result = onApplyCommands(preview.commands, preview.requestLabel);
    const commandSummary = summarizeCommandTypes(preview.commands);
    dbg.info('chat', 'assistant preview apply requested', {
      provider: preview.provider,
      model: preview.model,
      requestLabel: preview.requestLabel,
      commandCount: preview.commands.length,
      commandTypes: preview.commands.map((command) => command.type),
      result,
    });
    if (result && result.applied === false) {
      setMessages((m) => [...m, {
        role: 'assistant',
        text: buildApplyFailureText(preview, result, t),
        provider: preview.provider,
        model: preview.model,
        latencyMs: preview.latencyMs,
      }]);
      return false;
    }
    if (preview.commands.length && onOperationsApplied) {
      onOperationsApplied(preview.commands);
    }
    setMessages((m) => [...m, {
      role: 'assistant',
      text: `${preview.workflowLabel ? `${preview.workflowLabel}: ` : ''}${preview.explanation || t('chat.previewApplied')}${preview.affectedMeasures.length ? ` (m.${preview.affectedMeasures.join(', m.')})` : ''}`,
      detail: commandSummary ? `${t('chat.appliedOperations')}: ${commandSummary}.` : undefined,
      provider: preview.provider,
      model: preview.model,
      latencyMs: preview.latencyMs,
    }]);
    setPendingConfirmation(null);
    return true;
  }

  function cancelPendingPreview() {
    setPendingConfirmation(null);
    setMessages((m) => [...m, { role: 'assistant', text: t('chat.previewDiscarded') }]);
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingConfirmation]);

  useEffect(() => {
    onTranscriptChange?.(buildTranscriptMessages(messages, pendingConfirmation));
  }, [messages, pendingConfirmation, onTranscriptChange]);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timeout = globalThis.setTimeout(() => setCopyState('idle'), 1600);
    return () => globalThis.clearTimeout(timeout);
  }, [copyState]);

  useEffect(() => {
    const persisted = readChatTaskState(scoreKey);
    setSessionState((state) => ({
      ...state,
      taskState: persisted,
    }));
  }, [scoreKey]);

  async function send(preset?: string) {
    const msg = (preset ?? input).trim();
    if (!msg || (isBenchmark && !xml)) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: msg }]);
    dbg.info('chat', 'user', { provider, ollamaModel, selectionCount: selection?.selectionCount ?? 0, text: msg });

    if (msg.toLowerCase().startsWith('/mode ')) {
      const mode = msg.slice('/mode '.length).trim() || null;
      setSessionState((state) => ({ ...state, mode }));
      setMessages((m) => [...m, { role: 'assistant', text: mode ? t('chat.sessionSet', { mode }) : t('chat.sessionCleared') }]);
      return;
    }

    const confirmationAction = getConfirmationAction(msg);
    if (pendingConfirmation && confirmationAction === 'confirm') {
      applyPendingPreview(pendingConfirmation);
      return;
    }
    if (pendingConfirmation && confirmationAction === 'cancel') {
      cancelPendingPreview();
      return;
    }
    if (pendingConfirmation) {
      setPendingConfirmation(null);
      setMessages((m) => [...m, { role: 'assistant', text: t('chat.discardedNewRequest') }]);
    }

    const localAction = getLocalAction(msg);
    if (localAction === 'undo' && onUndo) {
      onUndo();
      setMessages((m) => [...m, { role: 'assistant', text: t('chat.undid') }]);
      return;
    }
    if (localAction === 'redo' && onRedo) {
      onRedo();
      setMessages((m) => [...m, { role: 'assistant', text: t('chat.redid') }]);
      return;
    }

    if (isBenchmark) {
      onBenchmark(msg);
      return;
    }

    setLoading(true);
    try {
      const scopedSelection = scope === 'selection' ? selection : undefined;
      const serializedSelection = serializeEditorSelection(scopedSelection);
      const nextSessionContext = {
        mode: sessionState.mode,
        pinnedScope: scopedSelection?.anchor ? `m.${scopedSelection.anchor.measureNumber} staff ${scopedSelection.anchor.staffIndex} voice ${scopedSelection.anchor.voiceId}` : scope === 'score' ? null : sessionState.pinnedScope,
        recentUserRequests: [...sessionState.recentUserRequests.slice(-2), msg],
        taskState: {
          ...sessionState.taskState,
          scoreKey: scoreKey ?? sessionState.taskState.scoreKey ?? null,
        },
      };
      const chatHistory = [...messages, { role: 'user' as const, text: msg }]
        .slice(-CHAT_HISTORY_TURNS)
        .map((entry) => ({
          role: entry.role,
          text: entry.text.length > CHAT_HISTORY_TEXT_LIMIT
            ? `${entry.text.slice(0, CHAT_HISTORY_TEXT_LIMIT - 3)}...`
            : entry.text,
        }));
      const chatRequestBody = {
        message: msg,
        scoreKey,
        scoreRevision,
        provider,
        ollamaModel,
        aiSettings,
        selection: serializedSelection,
        appLocale: locale,
        sessionContext: { ...nextSessionContext, chatHistory },
      };
      const postChat = (payloadXml: string | undefined) => fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...chatRequestBody, xml: payloadXml }),
      });
      let res = await postChat(scoreSessionReady ? undefined : xml);
      let data = await res.json();
      if (!res.ok && data?.code === 'score_session_unavailable' && xml) {
        // The server lost the synced score session (restart or cache
        // eviction); retry once with the full score, which also re-primes
        // the server-side session cache.
        dbg.warn('chat', 'score session unavailable, retrying with inline xml');
        res = await postChat(xml);
        data = await res.json();
      }
      const nextTaskState = typeof data.taskState === 'object' && data.taskState
        ? data.taskState as PersistedChatTaskState
        : nextSessionContext.taskState;
      setSessionState({
        ...nextSessionContext,
        taskState: nextTaskState,
      });
      writeChatTaskState(scoreKey ?? nextTaskState.scoreKey, nextTaskState);
      if (!res.ok) {
        const problem = explainChatError(data.error);
        if (problem.key === 'chat.errorOllamaKey' || problem.key === 'chat.errorOllamaEnvKey') onOllamaKeyRejected?.();
        setMessages((m) => [...m, { role: 'assistant', text: t(problem.key, { error: problem.detail }), detail: problem.key === 'chat.error' ? undefined : problem.detail }]);
        dbg.warn('chat', 'assistant error', data.error);
        return;
      }
      const appliedCommands = (data.commands ?? data.operations) as ScoreCommand[] | undefined;
      const hasAppliedCommands = Array.isArray(appliedCommands) && appliedCommands.length > 0;
      if (isSafeWholeScoreTransposePreview(appliedCommands, data.riskReasons)) {
        const applyResult = onApplyCommands(appliedCommands, msg);
        if (applyResult && applyResult.applied === false) {
          const failedPreview: PendingConfirmation = {
            requestLabel: msg,
            commands: appliedCommands,
            explanation: data.explanation || t('chat.previewPrepared'),
            workflowLabel: typeof data.workflowLabel === 'string' ? data.workflowLabel : undefined,
            affectedMeasures: Array.isArray(data.affectedMeasures) ? data.affectedMeasures : [],
            ambiguities: Array.isArray(data.ambiguities) ? data.ambiguities : [],
            plan: Array.isArray(data.plan) ? data.plan : [],
            riskReasons: Array.isArray(data.riskReasons) ? data.riskReasons : [],
            validatorFindings: Array.isArray(data.validatorFindings) ? data.validatorFindings : [],
            provider: data.provider,
            model: data.model,
            latencyMs: data.latencyMs,
          };
          setMessages((m) => [...m, {
            role: 'assistant',
            text: buildApplyFailureText(failedPreview, applyResult, t),
            provider: data.provider,
            model: data.model,
            latencyMs: data.latencyMs,
          }]);
          return;
        }
        if (onOperationsApplied) onOperationsApplied(appliedCommands);
        setMessages((m) => [...m, {
          role: 'assistant',
          text: `${typeof data.workflowLabel === 'string' ? `${data.workflowLabel}: ` : ''}${data.explanation || t('chat.changesApplied')}${Array.isArray(data.affectedMeasures) && data.affectedMeasures.length ? ` (m.${data.affectedMeasures.join(', m.')})` : ''}`,
          detail: `${t('chat.appliedOperations')}: ${summarizeCommandTypes(appliedCommands)}.`,
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs,
        }]);
        dbg.info('chat', 'assistant auto-applied safe transpose preview', {
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs,
          explanation: data.explanation,
          affectedMeasures: data.affectedMeasures,
        });
        return;
      }
      if (data.requiresConfirmation && hasAppliedCommands) {
        const preview: PendingConfirmation = {
          requestLabel: msg,
          commands: appliedCommands,
          explanation: data.explanation || t('chat.previewPrepared'),
          workflowLabel: typeof data.workflowLabel === 'string' ? data.workflowLabel : undefined,
          affectedMeasures: Array.isArray(data.affectedMeasures) ? data.affectedMeasures : [],
          ambiguities: Array.isArray(data.ambiguities) ? data.ambiguities : [],
          plan: Array.isArray(data.plan) ? data.plan : [],
          riskReasons: Array.isArray(data.riskReasons) ? data.riskReasons : [],
          validatorFindings: Array.isArray(data.validatorFindings) ? data.validatorFindings : [],
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs,
        };
        setPendingConfirmation(preview);
        setMessages((m) => [...m, {
          role: 'assistant',
          text: `${preview.workflowLabel ? `${preview.workflowLabel}: ` : ''}${preview.explanation || t('chat.previewWaiting')}`,
          detail: buildPreviewDetail(preview, t),
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs,
        }]);
        dbg.info('chat', 'assistant preview', {
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs,
          explanation: preview.explanation,
          affectedMeasures: preview.affectedMeasures,
          commandCount: preview.commands.length,
          commandTypes: preview.commands.map((command) => command.type),
        });
        return;
      }
      onXmlUpdate(data.xml, {
        label: msg,
        commands: appliedCommands,
      });
      if (hasAppliedCommands && onOperationsApplied) {
        onOperationsApplied(appliedCommands);
      }
      setMessages((m) => [...m, {
        role: 'assistant',
        text: `${typeof data.workflowLabel === 'string' ? `${data.workflowLabel}: ` : ''}${data.explanation || t('chat.changesApplied')}${Array.isArray(data.affectedMeasures) && data.affectedMeasures.length ? ` (m.${data.affectedMeasures.join(', m.')})` : ''}${Array.isArray(data.validatorFindings) && data.validatorFindings.length ? ` [validator: ${data.validatorFindings.join('; ')}]` : ''}`,
        provider: data.provider,
        model: data.model,
        latencyMs: data.latencyMs,
      }]);
      dbg.info('chat', 'assistant', {
        provider: data.provider,
        model: data.model,
        latencyMs: data.latencyMs,
        explanation: data.explanation,
        affectedMeasures: data.affectedMeasures,
        validatorFindings: data.validatorFindings,
      });
    } catch (err) {
      const problem = explainChatError(err);
      setMessages((m) => [...m, { role: 'assistant', text: t(problem.key === 'chat.error' ? 'chat.networkError' : problem.key, { error: problem.detail }), detail: problem.key === 'chat.error' ? undefined : problem.detail }]);
      dbg.error('chat', 'network error', err);
    } finally {
      setLoading(false);
    }
  }

  async function copyTranscript() {
    const transcript = formatChatTranscript(messages, pendingConfirmation);
    if (!transcript) return;
    try {
      const copied = await copyTextToClipboard(transcript);
      setCopyState(copied ? 'copied' : 'failed');
    } catch (error) {
      setCopyState('failed');
      dbg.warn('chat', 'copy transcript failed', error);
    }
  }

  const changeValue = (change: CommandChange, value: string) => {
    if (!value) return t('chat.none');
    if (change.kind === 'tempo') return `♩ = ${value}`;
    if (change.kind === 'key') return t('insp.majorKey', { key: keyName(Number(value), locale) });
    if (change.kind === 'transpose') return t('chat.semitones', { count: value });
    return value;
  };

  return (
    <div className="flex min-h-72 !shrink flex-1 flex-col px-2" data-chat-panel="true">
      <div className="flex items-center gap-3 border-b border-nex-border pb-3 pt-1">
        <label htmlFor="nex-note-ai-scope" className="text-sm font-medium text-nex-ink">{t('chat.scope')}</label>
        <select
          id="nex-note-ai-scope"
          className="nex-panel-field min-w-0 flex-1"
          value={scope}
          onChange={(event) => setWholeScore(event.target.value === 'score')}
        >
          <option value="score">{t('chat.scopeScore')}</option>
          <option value="selection" disabled={!selection?.selectionCount}>{t('chat.scopeSelection')}</option>
        </select>
        {(messages.length > 0 || pendingConfirmation) && (
          <button
            type="button"
            onClick={copyTranscript}
            className="flex h-9 shrink-0 items-center rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-nex-surface hover:text-nex-ink"
            title={t('chat.copyTranscript')}
            aria-label={t('chat.copyTranscript')}
          >
            {copyState === 'copied' ? t('chat.copied') : copyState === 'failed' ? t('chat.copyFailed') : t('chat.copyLog')}
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-4 pr-1">
        {messages.length === 0 && (
          <div className="space-y-3 text-sm leading-6 text-slate-600">
            <p>{t('chat.empty', { language: t('manual.languageName') })}</p>
            <ul className="space-y-1.5">
              {(['chat.example.remove', 'chat.example.key', 'chat.example.chords', 'chat.example.melody', 'chat.example.lyrics', 'chat.example.layout', 'chat.example.cleanup'] as const).map((key) => (
                <li key={key}>
                  <button type="button" className="text-left text-[13px] text-slate-600 hover:text-nex-accent" onClick={() => setInput(t(key))}>{t(key)}</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col gap-1 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div className={`max-w-full select-text whitespace-pre-wrap break-words text-sm leading-relaxed text-nex-ink ${m.role === 'user' ? 'rounded-md bg-nex-accent-muted px-3.5 py-2' : ''}`}>
              {m.text}
            </div>
            {m.detail && (
              <details className="max-w-full text-xs leading-5 text-slate-600">
                <summary className="cursor-pointer hover:text-nex-ink">{t('chat.details')}</summary>
                <p className="mt-1 select-text whitespace-pre-wrap break-words">{m.detail}</p>
                {m.model && <p className="mt-1">{m.model} · {m.latencyMs}ms</p>}
              </details>
            )}
          </div>
        ))}

        {pendingConfirmation && pendingPreview && (
          <section data-testid="chat-preview" aria-label={t('chat.preview')} className="border-t border-nex-border pt-4">
            <h3 className="flex items-center gap-2 text-base font-semibold text-nex-ink"><SparkleIcon />{t('chat.preview')}</h3>
            {pendingPreview.changes.map((change, index) => (
              <div key={index} className="mt-2" data-change={change.kind}>
                <p className="text-sm text-slate-600">
                  {change.measureNumber ? t('chat.changeInBar', { what: t(`chat.change.${change.kind}` as TranslationKey), bar: change.measureNumber }) : t(`chat.change.${change.kind}` as TranslationKey)}
                </p>
                <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3 text-lg font-medium text-nex-ink">
                  {change.kind !== 'transpose' && <><span>{changeValue(change, change.before)}</span><span aria-label={t('chat.becomes')}>→</span></>}
                  <span className="text-nex-accent">{changeValue(change, change.after)}</span>
                </p>
              </div>
            ))}
            {pendingPreview.otherCount > 0 && (
              <p className="mt-2 text-sm text-slate-600">
                {t(pendingPreview.otherCount === 1 ? 'chat.otherOne' : 'chat.otherMany', { count: pendingPreview.otherCount })}
                {pendingConfirmation.affectedMeasures.length > 0 && ` · ${t('chat.affectedMeasures')}: ${pendingConfirmation.affectedMeasures.join(', ')}`}
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" className="nex-panel-button" onClick={cancelPendingPreview} disabled={loading}>{t('chat.discard')}</button>
              <button type="button" className="nex-panel-primary" onClick={() => applyPendingPreview(pendingConfirmation)} disabled={loading}>{t('chat.apply')}</button>
            </div>
          </section>
        )}

        {loading && <p role="status" className="animate-pulse text-sm text-slate-600">{t('chat.thinking')}</p>}
        <div ref={bottomRef} />
      </div>

      {/* Arranger quick actions: one click sends the request, Alt/Option+click puts it in the input to edit. */}
      {xml && !isBenchmark && !pendingConfirmation && (
        <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={t('chat.arrange')} data-testid="arranger-presets">
          {ARRANGER_PRESETS.map((preset) => {
            const text = arrangerPresetText(preset, locale);
            return (
              <button
                key={preset.id}
                type="button"
                disabled={loading}
                data-arranger-preset={preset.id}
                title={`${text.hint}${scope === 'selection' ? ` (${t('chat.scopeSelection')})` : ''}`}
                onClick={(event) => {
                  if (event.altKey) setInput(preset.prompt);
                  else return send(preset.prompt);
                }}
                className="rounded-full border border-nex-border bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-nex-accent hover:text-nex-accent disabled:opacity-40"
              >
                {text.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="relative shrink-0">
        <textarea
          id="nex-note-ai-message"
          name="nex-note-ai-message"
          aria-label={t('chat.message')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={pendingConfirmation
            ? t('chat.applyPlaceholder')
            : (xml ? t('chat.editPlaceholder') : t('chat.melodyPlaceholder'))}
          disabled={loading || (isBenchmark && !xml)}
          rows={3}
          spellCheck
          autoCapitalize="sentences"
          autoCorrect="on"
          className="block max-h-40 min-h-[92px] w-full resize-none rounded-lg border border-nex-border py-2.5 pl-3.5 pr-14 text-sm leading-relaxed text-nex-ink transition-colors placeholder:text-slate-500 focus:border-nex-accent focus:outline-none focus:ring-2 focus:ring-nex-accent/20 disabled:bg-nex-surface"
        />
        <button
          type="button"
          onClick={() => send()}
          disabled={!input.trim() || loading || (isBenchmark && !xml)}
          title={isBenchmark ? t('chat.test') : t('chat.send')}
          aria-label={isBenchmark ? t('chat.test') : t('chat.send')}
          className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-md bg-nex-accent-muted text-nex-accent hover:bg-nex-accent hover:text-white disabled:pointer-events-none disabled:opacity-50"
        >
          <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 4.5 20.5 12 4 19.5 6.8 12zM6.8 12H13" /></svg>
        </button>
      </div>
    </div>
  );
}
