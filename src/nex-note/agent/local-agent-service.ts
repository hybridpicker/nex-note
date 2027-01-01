import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { packXmlToMxl } from '@/lib/mxl-utils';
import { AGENT_COMMAND_REFERENCE } from '@/src/nex-note/agent/command-reference';
import type { AiProviderRequestSettings } from '@/lib/ai-model-settings';
import type { ProviderName } from '@/lib/ai-provider-config';
import { applyDocumentCommands, buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import { checkCommands } from '@/src/nex-note/agent/check-commands';
import { changedBars, describeSelection, readMeasures } from '@/src/nex-note/agent/read-measures';
import { describeScore, findingsOf, otherChanges } from '@/src/nex-note/agent/score-overview';
import { runAiCommandPipeline } from '@/src/nex-note/pipeline/run-ai-command-pipeline';
import type { WindowActionName } from '@/src/nex-note/agent/live-action';
import { ACTIONS_WITHOUT_SCORE } from '@/src/nex-note/agent/live-action';
import { actInLiveWindow, applyInLiveWindow, listLiveScores } from '@/src/nex-note/server/live-windows';
import { applyScoreSessionMutation, getScoreSession, storeScoreSession } from '@/src/nex-note/server/score-session-cache';
import { scoreFingerprint } from '@/src/score-core/score-fingerprint';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

const PREVIEW_TTL_MS = 5 * 60_000;
/** A preview shows the notes it makes in so many bars at most; more can be read after it is applied. */
const PREVIEWED_MEASURES = 8;

type Preview = {
  id: string;
  scoreKey: string;
  revision: number;
  /** The revision alone does not tell: its number comes again after an undo, with other notes. */
  fingerprint: string;
  commands: unknown[];
  requiresConfirmation: boolean;
  affectedMeasures: number[];
  explanation: string;
  createdAt: number;
};

declare global {
  // eslint-disable-next-line no-var
  var __NEX_NOTE_AGENT_PREVIEWS__: Map<string, Preview> | undefined;
}

function previews() {
  globalThis.__NEX_NOTE_AGENT_PREVIEWS__ ??= new Map<string, Preview>();
  const now = Date.now();
  for (const [id, preview] of globalThis.__NEX_NOTE_AGENT_PREVIEWS__) {
    if (now - preview.createdAt > PREVIEW_TTL_MS) globalThis.__NEX_NOTE_AGENT_PREVIEWS__.delete(id);
  }
  return globalThis.__NEX_NOTE_AGENT_PREVIEWS__;
}

function requireSession(scoreKey: string) {
  const session = getScoreSession(scoreKey);
  if (!session) throw new LocalAgentError('score_session_unavailable', 'The requested live score session is unavailable.', 404);
  return session;
}

function createPreview(input: Omit<Preview, 'id' | 'createdAt'>) {
  const preview: Preview = { ...input, id: randomBytes(12).toString('base64url'), createdAt: Date.now() };
  previews().set(preview.id, preview);
  return preview;
}

const numberOf = (value: unknown) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value);

/** A list, one command alone, or either as the text that some models send in place of it. */
function readCommandList(value: unknown): unknown[] {
  if (typeof value === 'string') {
    try { return readCommandList(JSON.parse(value)); } catch { throw new LocalAgentError('invalid_commands', 'commands is a text that is no JSON. Send a list of objects: [{"type":"setTitle","title":"Waltz"}].'); }
  }
  if (Array.isArray(value)) return value.map((entry) => { try { return typeof entry === 'string' ? JSON.parse(entry) as unknown : entry; } catch { return entry; } });
  return value && typeof value === 'object' ? [value] : [];
}

/** [1, 2, 3, 7] as "1-3, 7". */
function barRanges(bars: readonly number[]) {
  const ranges: Array<[number, number]> = [];
  for (const bar of bars) {
    const last = ranges.at(-1);
    if (last && last[1] === bar - 1) last[1] = bar; else ranges.push([bar, bar]);
  }
  return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(', ');
}

export class LocalAgentError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
    this.name = 'LocalAgentError';
  }
}

/** The scores in open windows that take edits. */
export function listOpenScores() {
  return { scores: listLiveScores() };
}

/** Every command with an example, as this version of the app knows them. */
export function describeScoreCommands() {
  return { reference: AGENT_COMMAND_REFERENCE };
}

/** Has an open window do something that is no edit: open, save, export, play, show. */
export async function runWindowAction(action: WindowActionName, scoreKey: string | undefined, args: Record<string, unknown> = {}) {
  const withoutScore = ACTIONS_WITHOUT_SCORE.includes(action);
  if (!withoutScore && !scoreKey) throw new LocalAgentError('invalid_request', 'scoreKey is required.');
  const answer = await actInLiveWindow({ action, args, scoreKey: withoutScore ? undefined : scoreKey });
  if (answer.status === 'done') return answer.result;
  if (answer.status === 'refused') throw new LocalAgentError('window_refused', answer.reason || 'Nex Note could not do this.', 422);
  if (answer.status === 'no-answer') {
    throw new LocalAgentError('window_no_answer', 'The open window did not answer. It may have done this all the same: check before trying again.', 504);
  }
  throw withoutScore
    ? new LocalAgentError('no_window', 'No window of Nex Note is ready. Ask the user to bring Nex Note to the front.', 404)
    : new LocalAgentError('score_not_open', 'No open window has this score. list_open_scores gives the scores that are open now.', 404);
}

export type LocalAgentToolName =
  | 'list_open_scores'
  | 'get_score_summary'
  | 'get_selection'
  | 'get_measures'
  | 'describe_score_commands'
  | 'validate_score'
  | 'plan_score_commands'
  | 'preview_score_commands'
  | 'apply_score_preview'
  | 'discard_score_preview'
  | 'export_score';

export async function runLocalAgentTool(params: {
  tool: LocalAgentToolName;
  scoreKey: string;
  arguments?: Record<string, unknown>;
  provider?: ProviderName;
  providerSettings?: AiProviderRequestSettings;
}) {
  const args = params.arguments ?? {};
  const session = requireSession(params.scoreKey);
  const state = buildDocumentState(session.xml);

  if (params.tool === 'get_score_summary') {
    if (!state.coreDocument) throw new LocalAgentError('score_unreadable', 'This score cannot be read.', 422);
    return {
      scoreKey: session.scoreKey,
      revision: session.revision,
      score: describeScore(state.coreDocument),
      problems: findingsOf(state.diagnostics),
      selected: describeSelection(state.coreDocument, session.selection),
    };
  }

  if (params.tool === 'get_selection') {
    return { scoreKey: session.scoreKey, revision: session.revision, selected: state.coreDocument ? describeSelection(state.coreDocument, session.selection) : [] };
  }

  if (params.tool === 'get_measures') {
    const start = numberOf(args.startMeasureNumber);
    const end = args.endMeasureNumber == null ? start : numberOf(args.endMeasureNumber);
    if (typeof start !== 'number' || typeof end !== 'number' || !(end >= start)) {
      throw new LocalAgentError('invalid_measures', 'startMeasureNumber is required, and endMeasureNumber must not be smaller.');
    }
    if (!state.coreDocument) throw new LocalAgentError('score_unreadable', 'This score cannot be read bar by bar.', 422);
    const last = state.coreDocument.score.parts[0]?.staves[0]?.measures.at(-1)?.measureNumber ?? 0;
    if (start > last) throw new LocalAgentError('invalid_measures', `The score ends with bar ${last}.`);
    const partId = typeof args.partId === 'string' && args.partId ? args.partId : undefined;
    const music = readMeasures(state.coreDocument, { startMeasureNumber: start, endMeasureNumber: end, partId, withIds: args.withIds === true });
    if (music.parts.length === 0) throw new LocalAgentError('unknown_part', 'The score has no such part. get_measures without partId names them.', 404);
    return { scoreKey: session.scoreKey, revision: session.revision, ...music };
  }

  if (params.tool === 'validate_score') {
    return { scoreKey: session.scoreKey, revision: session.revision, findings: findingsOf(state.diagnostics) };
  }

  if (params.tool === 'plan_score_commands') {
    const instruction = typeof args.instruction === 'string' ? args.instruction.trim() : '';
    if (!instruction) throw new LocalAgentError('invalid_instruction', 'A non-empty instruction is required.');
    const result = await runAiCommandPipeline({
      message: instruction,
      xml: session.xml,
      provider: params.provider ?? 'openai',
      providerSettings: params.providerSettings,
      selection: (args.scope ?? session.selection) as never,
    });
    if ('error' in result) throw new LocalAgentError('planning_failed', result.error, result.status);
    if (result.commands.length === 0) {
      return { scoreKey: session.scoreKey, revision: session.revision, analysisOnly: true, ...result };
    }
    const preview = createPreview({
      scoreKey: session.scoreKey,
      revision: session.revision,
      fingerprint: scoreFingerprint(session.xml),
      commands: result.commands,
      requiresConfirmation: result.requiresConfirmation,
      affectedMeasures: result.affectedMeasures,
      explanation: result.explanation,
    });
    return { ...result, xml: undefined, coreDocument: undefined, previewId: preview.id, expiresInMs: PREVIEW_TTL_MS };
  }

  if (params.tool === 'preview_score_commands') {
    const commands = readCommandList(args.commands);
    if (commands.length === 0) throw new LocalAgentError('invalid_commands', 'commands must be a list with at least one command.');
    if (!state.coreDocument) throw new LocalAgentError('score_unreadable', 'This score cannot be read bar by bar.', 422);
    const checked = checkCommands(state.coreDocument, commands);
    if (checked.problems.length > 0) {
      const told = checked.problems.map((entry) => `Command ${entry.command} (${entry.type}): ${entry.problem}`);
      throw new LocalAgentError('invalid_commands', `There is no preview, and the score is as it was. Mend ${told.length === 1 ? 'this command' : 'these commands'} and send the whole list again.\n${told.join('\n')}`);
    }
    const execution = applyDocumentCommands(state, checked.commands);
    const blocking = execution.diagnostics.filter((finding) => finding.level === 'error' || finding.code.endsWith('_rejected'));
    if (blocking.length > 0) {
      throw new LocalAgentError('validator_rejected', `There is no preview, and the score is as it was: ${[...new Set(blocking.map((item) => item.message))].join('; ')}`);
    }
    if (scoreFingerprint(execution.xml) === scoreFingerprint(state.xml)) {
      throw new LocalAgentError('no_effect', 'There is no preview: these commands change nothing. The score is like this already, or has nothing of the kind there. Read the bars again with get_measures.');
    }
    const changed = changedBars(state.coreDocument, execution.coreDocument!);
    const preview = createPreview({
      scoreKey: session.scoreKey,
      revision: session.revision,
      fingerprint: scoreFingerprint(session.xml),
      commands: checked.commands,
      requiresConfirmation: true,
      affectedMeasures: changed.bars,
      explanation: typeof args.explanation === 'string' ? args.explanation : 'Validated semantic score-command preview.',
    });
    const other = otherChanges(state.coreDocument, execution.coreDocument!);
    const shown = changed.bars.slice(0, PREVIEWED_MEASURES);
    return {
      previewId: preview.id,
      scoreKey: session.scoreKey,
      revision: session.revision,
      requiresConfirmation: true,
      changesScore: true,
      /** Every bar that reads otherwise afterwards, also those no command names. */
      changedMeasures: barRanges(changed.bars),
      ...(other.length ? { otherChanges: other } : {}),
      // Something the two lists do not know, for example the colour of a note.
      ...(!other.length && !changed.bars.length ? { otherChanges: ['a sign or a look that get_measures does not tell; see_page shows it after the change'] } : {}),
      ...(checked.withoutEffect.length ? { commandsWithoutEffect: checked.withoutEffect } : {}),
      newProblems: findingsOf(execution.diagnostics, state.diagnostics),
      music: shown.length
        ? readMeasures(execution.coreDocument!, { startMeasureNumber: shown[0], endMeasureNumber: shown.at(-1)!, only: { bars: shown, staves: changed.staves } }).measures
        : [],
      ...(changed.bars.length > shown.length ? { musicStopsAtMeasure: shown.at(-1) } : {}),
      expiresInMs: PREVIEW_TTL_MS,
    };
  }

  if (params.tool === 'apply_score_preview') {
    const previewId = typeof args.previewId === 'string' ? args.previewId : '';
    const preview = previews().get(previewId);
    if (!preview || preview.scoreKey !== session.scoreKey) throw new LocalAgentError('preview_unavailable', 'Preview is invalid, expired, discarded, or already applied.', 404);
    if (preview.revision !== session.revision || preview.fingerprint !== scoreFingerprint(session.xml)) throw new LocalAgentError('stale_preview', 'The score revision changed after this preview was created.', 409);
    if (preview.requiresConfirmation && args.confirm !== true) {
      throw new LocalAgentError('confirmation_required', 'Explicit confirmation is required for this score preview.', 409);
    }
    const execution = applyDocumentCommands(state, preview.commands);
    const blocking = execution.diagnostics.filter((finding) => finding.level === 'error');
    if (blocking.length > 0) throw new LocalAgentError('validator_rejected', 'Score validation rejected the preview; the score was not changed.', 422);
    // From here on the preview is used up: an edit that was sent must never go out twice.
    previews().delete(preview.id);
    const live = await applyInLiveWindow(session.scoreKey, {
      commands: preview.commands as ScoreCommand[],
      explanation: preview.explanation,
      baseFingerprint: preview.fingerprint,
    });
    if (live.status === 'applied') {
      storeScoreSession({ scoreKey: live.scoreKey, revision: live.revision, xml: live.xml, selection: session.selection });
      return { applied: true, live: true, scoreKey: live.scoreKey, revision: live.revision, canUndo: true, affectedMeasures: preview.affectedMeasures };
    }
    if (live.status === 'stale') throw new LocalAgentError('stale_preview', 'The score in the open window changed after this preview was created.', 409);
    if (live.status === 'rejected') throw new LocalAgentError('window_rejected', `The open window did not apply the edit: ${live.reason}`, 422);
    if (live.status === 'no-answer') {
      throw new LocalAgentError('window_no_answer', 'The open window did not answer. The edit may have been applied: read the score before trying again.', 504);
    }

    const applied = applyScoreSessionMutation({
      scoreKey: session.scoreKey,
      expectedRevision: session.revision,
      xml: execution.xml,
      revision: execution.revision,
    });
    if (!applied) throw new LocalAgentError('stale_preview', 'The score changed while the preview was being applied.', 409);
    return { applied: true, live: false, ...applied, affectedMeasures: preview.affectedMeasures };
  }

  if (params.tool === 'discard_score_preview') {
    const previewId = typeof args.previewId === 'string' ? args.previewId : '';
    const preview = previews().get(previewId);
    if (!preview || preview.scoreKey !== session.scoreKey) return { discarded: false };
    previews().delete(previewId);
    return { discarded: true, scoreKey: session.scoreKey, revision: session.revision };
  }

  if (params.tool === 'export_score') {
    const format = args.format === 'mxl' ? 'mxl' : args.format === 'musicxml' ? 'musicxml' : null;
    if (!format) throw new LocalAgentError('unsupported_export_format', 'Supported agent export formats are musicxml and mxl.');
    const basename = typeof args.basename === 'string' ? args.basename.trim() : 'nex-note-score';
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(basename) || basename.includes('..')) {
      throw new LocalAgentError('unsafe_export_path', 'Export basename must not contain paths or traversal segments.');
    }
    const directory = path.resolve(process.cwd(), '.nex', 'agent-exports');
    await mkdir(directory, { recursive: true });
    const filename = `${basename.replace(/\.(musicxml|mxl)$/i, '')}.${format}`;
    const destination = path.join(directory, filename);
    const data = format === 'mxl' ? await packXmlToMxl(session.xml, `${basename}.musicxml`) : session.xml;
    await writeFile(destination, data);
    return { exported: true, format, destination, scoreKey: session.scoreKey, revision: session.revision };
  }

  throw new LocalAgentError('unknown_tool', 'Unknown local agent tool.', 404);
}
