'use client';

import OpeningProgress from '@/components/OpeningProgress';
import { documentConcertKey } from '@/src/score-core/part-key';
import { useOpeningProgress } from '@/hooks/useOpeningProgress';
import { openingKind } from '@/lib/opening-estimate';
import { shownBar, withBarNumbersOfFile } from '@/src/score-core/bar-numbers';
import { breaksForPart } from '@/src/layout/part-layout';
import { pageSetupOfPart, partViewOf } from '@/src/score-core/part-view';
import { buildDocumentState, prepareDocumentCommands } from '@/src/score-core/commands/apply-document-commands';
import { refreshActiveKeyboardLayout, shortcutLetter } from '@/src/score-input/keyboard-layout';
import { INLINE_ENTRY_SHORTCUT_LABELS, resolveInlineEntryShortcut } from '@/src/score-input/inline-entry';
import { resolveKeyboardHistoryShortcut } from '@/src/score-input/keyboard-resolver';
import { NOTE_COLORS } from '@/lib/note-colors';
import { formatShortcutHint, shortcutLabel } from '@/lib/shortcut-hints';
import { resolveWorkspaceShortcut } from '@/lib/workspace-shortcuts';
import { use, useState, useCallback, useEffect, useLayoutEffect, useRef, startTransition, useMemo, useDeferredValue, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react';
import dynamic from 'next/dynamic';
import { dialogOnDemand } from '@/components/dialog-on-demand';
import { flushSync } from 'react-dom';
import ProviderSelector from '@/components/ProviderSelector';
import AiModelSettingsPanel from '@/components/AiModelSettings';
import ConnectAiPanel from '@/components/ConnectAiPanel';
import { useAiKeyStore } from '@/hooks/useAiKeyStore';
import { SESSION_KEY_PROVIDERS, isSessionKeyProvider } from '@/lib/ai-access-surface';
import { readMissingToolPayload } from '@/lib/external-tools';
import type { BenchmarkResult, SuiteResult, OllamaSuiteRow } from '@/components/BenchmarkPanel';
import type { DialogTab } from '@/components/NewScoreDialog';
import type { EditPaletteSectionId } from '@/components/EditPalette';
import type { ScoreMark } from '@/src/render-bridge/osmd/drawn-marks';
import LeftNotationSidebar from '@/components/LeftNotationSidebar';
import IpadSelectionActions from '@/components/IpadSelectionActions';
import SelectUpToHint from '@/components/SelectUpToHint';
import DrumPads from '@/components/DrumPads';
import PianoPanel from '@/components/PianoPanel';
import TouchKeyboard from '@/components/TouchKeyboard';
import HandwritingPad from '@/components/HandwritingPad';
import { firstEmptyBar } from '@/src/score-input/handwriting/pad';
import TouchModeBar from '@/components/TouchModeBar';
import { usePencilInUse } from '@/hooks/usePencilInUse';
import { homeOctave, writtenKey, type KeyboardPitch } from '@/src/score-input/touch-keyboard';
import KeySheetPanel from '@/components/KeySheetPanel';
import NoteInputToolbar, { GUITAR_TECHNIQUES } from '@/components/NoteInputToolbar';
import { findEventReference } from '@/src/score-core/query/note-editor';
import NotationToolbar, { type ToolbarPanel } from '@/components/NotationToolbar';
import ScoreInspector from '@/components/ScoreInspector';
import type { CommandCenterAction } from '@/components/CommandCenter';
import ClaudeDesktopSettings from '@/components/ClaudeDesktopSettings';
import SettingsDialog from '@/components/SettingsDialog';
import RecordingDialog from '@/components/RecordingDialog';
import AbcTextDialog from '@/components/AbcTextDialog';
import { abcToMusicXml, looksLikeAbc } from '@/lib/abc-import';
import MenuIcon from '@/components/MenuIcon';
import StageView, { useStageKeys } from '@/components/StageView';
import FileMenu, { type FileMenuItem } from '@/components/FileMenu';
import NexNoteBrand from '@/components/NexNoteBrand';
import type { AiConnectionState } from '@/components/AiStatus';
import { IMPORT_FILE_ACCEPT, isScoreXml } from '@/lib/score-import-formats';
import { getKeySheet, pressOnSheet, setKeySheet } from '@/src/score-input/key-sheets';
import { applyKeyboardPreset, getActiveKeyboardPreset, isFormControl, KEYBOARD_PRESET_EVENT, NO_KEY } from '@/src/score-input/keyboard-preset';
import { drumKeyOfNote, drumStaffAt } from '@/src/score-core/drums';
import { stavesInOrder } from '@/src/score-core/spread-staves';
import { chordOf, commandOfChord, getOwnKeys, isCapturingKey, withOwnKeys } from '@/src/score-input/own-keys';
import { KEY_COMMANDS } from '@/src/score-input/key-commands';
import { getActiveKeyboardLayoutContext } from '@/src/score-input/keyboard-layout';
import type { ProviderName } from '@/lib/ai-provider-config';
import { BENCHMARK_SUITE, OLLAMA_MODEL_SUITE } from '@/lib/benchmark-suite';
import { OLLAMA_MODELS } from '@/lib/ai-provider-config';
import {
  AI_PROVIDER_ORDER,
  DEFAULT_AI_MODEL_SETTINGS,
  buildAiProviderRequestSettings,
  mergeModelOptions,
  normalizeAiModelSettings,
  readAiModelSettings,
  writeAiModelSettings,
  type AiModelSettings,
} from '@/lib/ai-model-settings';
import { askServer } from '@/lib/ask-server';
import { askAssistant } from '@/src/nex-note/pipeline/ask-assistant';
import { deliverFile, printPage } from '@/lib/deliver-file';
import { extractXmlFromMxl, packMxl } from '@/lib/mxl-utils';
import { buildNxnFilename, createNxnFile, downloadNxnFile, isNxnFilename, readNxnFile } from '@/lib/nxn-file';
import {
  chooseBugReportDirectoryHandle,
  formatBugReportDirectoryLabel,
  getSavedBugReportDirectoryHandle,
  supportsBugReportDirectoryExport,
} from '@/lib/bug-report-directory';
import {
  formatNxnProjectDirectoryLabel,
  chooseNxnProjectDirectoryHandle,
  clearSavedNxnProjectDirectoryHandle,
  ensureNxnProjectDirectoryPermission,
  getSavedNxnProjectDirectoryHandle,
  hasNxnProjectDirectoryPermission,
  readNxnProjectFile,
  supportsNxnProjectDirectoryStorage,
  writeNxnProjectFile,
} from '@/lib/nxn-project-directory';
// JSZip-backed exports (parts archive, bug bundle) load on demand, outside the first bundle.
import type { BugReportChatMessage } from '@/lib/bug-report-export';
import { isDebugEnabled } from '@/lib/debug';
import { serializeEditorSelection } from '@/lib/chat-selection';
import { recordBugReportEvent, setBugReportContext } from '@/lib/bug-report-recorder';
import { resolveClefAtMeasure } from '@/src/score-input/staff-pitch';
import { loadPlaybackMidiBuffer, usePlayback } from '@/hooks/usePlayback';
import { swingMidiFile } from '@/lib/midi-swing';
import type { PlaybackSampleBank } from '@/lib/playback-sample-bank';
import { AdvancedNoteInput } from '@/components/AdvancedNoteInput';
import WorkspaceModeSwitch, { type WorkspaceMode } from '@/components/WorkspaceModeSwitch';
import type { PageSetup } from '@/src/layout/page-setup';
import { removeBreaks, writtenBreaksOf } from '@/src/layout/written-breaks';
import SparkleIcon from '@/components/SparkleIcon';
import { PlaybackMixerPanel } from '@/components/PlaybackMixer';
import { keepPlayingStyle, readPlayingStyle, type PlayingStyle } from '@/lib/interpretation';
import { keepMixer, ofParts, readMixer, type MixerState } from '@/lib/playback-mixer';
import { useMidiRecording } from '@/hooks/useMidiRecording';
import { useMidiOutput } from '@/hooks/useMidiOutput';
import { useMidiInput } from '@/hooks/useMidiInput';
import { leavesNoteInputWithRecord } from '@/src/score-input/instrument-input-profile';
import {
  nextMicrophoneDetectionMode,
  useMicrophonePitchInput,
  type MicrophoneDetectionMode,
} from '@/hooks/useMicrophonePitchInput';
import { isTextEntryTarget, ownsSpaceKey, isTypingTarget, useNoteEditor, type ArticulationKind, type BarlineKind, type DynamicKind, type SelectedNote } from '@/hooks/useNoteEditor';
import { useScoreDocument, type ScoreDocumentSelectionAnchor } from '@/hooks/useScoreDocument';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { buildExtractedPartFilename, extractPartMusicXml } from '@/lib/part-extraction';
import {
  addFormerLibrary,
  getLibraryScore,
  hydrateLibrary,
  readLibraryScoreXml,
  resolveLibraryScoreId,
  saveLibraryScore,
  withoutFileEnding,
  setLibraryScoreFile,
  touchLibraryScore,
  type LibraryScore,
  type LibraryScoreFile,
} from '@/lib/score-library';
import { useAppDialog } from '@/components/AppDialog';
import UpdateNotice from '@/components/UpdateNotice';
import { ScoreAutosave, type SaveState } from '@/lib/score-autosave';
import { useScoreSync } from '@/hooks/useScoreSync';
import { BEAM_MODES } from './BeamGlyph';
import ContextMenu, { type ContextMenuItem } from './ContextMenu';
import { NOTE_MARKS, PLAYING_MARKS, noteMarkTitleKey } from '@/lib/note-marks';
import { clearAfterReading } from '@/lib/timed-status';
import { logForE2E } from '@/lib/e2e-log';
import { useAgentActions } from '@/hooks/useAgentActions';
import { useLiveAgent } from '@/hooks/useLiveAgent';
import { ASK_CLAUDE_SHORTCUT, askClaudeText } from '@/src/nex-note/agent/ask-claude';
import type { LiveEdit, LiveEditAnswer } from '@/src/nex-note/agent/live-edit';
import { scoreFingerprint } from '@/src/score-core/score-fingerprint';
import { createRandomId } from '@/lib/random-id';
import { addRecentFile } from '@/lib/recent-files';
import { getImportSourceFormat, type ImportSourceFormat } from '@/lib/import-source-format';
import { buildChatScoreKey } from '@/lib/chat-task-state';
import type { ScoreCommand } from '@/lib/score-commands';
import { buildNewScoreFilename, createDefaultNewScoreDraft, createNewScoreXml, type NewScoreDraft } from '@/lib/new-score';
import { buildScoreImageBatchBaseName, isScoreImageFilename, sortScoreImagePages } from '@/lib/score-image-pages';
import {
  dedupeUserTemplates,
  findUserTemplateForSamplePlayback,
  normalizeUserTemplatesFromFolder,
  type ElectronUserTemplateFolderPayload,
  type UserScoreTemplate,
} from '@/lib/score-templates';
import { buildSemanticSelectionEntries } from '@/src/score-core/query/note-editor';
import { timestampsEqual } from '@/src/shared/music/timestamp-match';
import { buildDocumentDoctorReport } from '@/src/debug/doctor/document-doctor';
import { readDoctorSettings } from '@/src/debug/doctor/flags';
import { getDoctorRuntimeState, publishDoctorReport, registerDoctorRunner } from '@/src/debug/doctor/runtime';
import type { DoctorDomain } from '@/src/debug/doctor/types';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { writeLeftNotationSidebarCollapsed } from '@/lib/left-notation-sidebar';
import { type NativeEditCommand, shouldUseNativeMenuClipboardCommand, shouldUseNativeMenuHistoryCommand } from '@/lib/native-clipboard-shortcuts';
import { preferFlatsForKeySignature } from '@/src/score-input/midi-input';
import { installPlaybackSyncProbe, probeMark, syncProbeRequested } from '@/lib/playback-sync-probe';

const ScoreEditor = dynamic(() => import('@/components/ScoreEditor'), { ssr: false });
const ScorePreview = dynamic(() => import('@/components/ScorePreview'), { ssr: false });
const ChatPanel = dynamic(() => import('@/components/ChatPanel'), { ssr: false });
const BenchmarkPanel = dynamic(() => import('@/components/BenchmarkPanel'), { ssr: false });
const PageLayoutPanel = dynamic(() => import('@/components/PageSetupDialog').then((module) => module.PageLayoutPanel), { ssr: false });
const PageSetupDialog = dialogOnDemand(() => import('@/components/PageSetupDialog'));
const InsertBarsDialog = dialogOnDemand(() => import('@/components/InsertBarsDialog'));
const TransposeDialog = dialogOnDemand(() => import('@/components/TransposeDialog'));
const ExpressionMapDialog = dialogOnDemand(() => import('@/components/ExpressionMapDialog'));
const SelectMoreDialog = dialogOnDemand(() => import('@/components/SelectMoreDialog'));
const InstrumentsDialog = dialogOnDemand(() => import('@/components/InstrumentsDialog'));
const NewScoreDialog = dynamic(() => import('@/components/NewScoreDialog'), { ssr: false });
const EditLibrary = dynamic(() => import('@/components/EditLibrary'), { ssr: false });
const EditPalette = dynamic(() => import('@/components/EditPalette'), { ssr: false });
const ScoreLibrary = dynamic(() => import('@/components/ScoreLibrary'), { ssr: false });
const BugReportDialog = dynamic(() => import('@/components/BugReportDialog'), { ssr: false });
const CommandCenter = dynamic(() => import('@/components/CommandCenter'), { ssr: false });
const WelcomeScreen = dynamic(() => import('@/components/WelcomeScreen'), { ssr: false });

/** The command search is no such dialog: its keys, Cmd+K for a chord symbol among them, work from its field too. */
const isMenuOpen = () => Boolean(document.querySelector('[role="menu"]'));
const isDialogOpen = () => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]:not([data-command-center])'));

const DEFERRED_IMPORT_XML_BYTES = 96 * 1024;

type ImportLifecyclePhase = 'idle' | 'received' | 'parsedXml' | 'coreBuilt' | 'osmdRendered' | 'debugGridReady' | 'midiReady';

interface ImportLifecycleState {
  phase: ImportLifecyclePhase;
  xml: string;
  filename: string;
  deferred: boolean;
  startedAt: number;
  osmdRenderedAt: number | null;
}

type ElectronOpenFilePayload = {
  name: string;
  type?: string;
  base64: string;
};

type ElectronOpenFilesPayload = {
  name?: string;
  files: ElectronOpenFilePayload[];
};

type ElectronOpenPayload = ElectronOpenFilePayload | ElectronOpenFilesPayload;

type NexNoteElectronApi = {
  isElectron: true;
  onMenuCommand: (callback: (commandId: string) => void) => () => void;
  onOpenFile: (callback: (payload: ElectronOpenPayload) => void) => () => void;
  onOpenFileNotice?: (callback: (notice: { state: 'reading' | 'unreadable'; name: string }) => void) => () => void;
  openFileDialog: () => Promise<void>;
  listUserTemplates: () => Promise<ElectronUserTemplateFolderPayload[]>;
  readUserTemplateSample: (payload: {
    sourceLabel: string;
    directory: string;
    filename: string;
  }) => Promise<ArrayBuffer | Uint8Array>;
  performNativeEditCommand: (command: NativeEditCommand) => Promise<void>;
  onCloseRequest?: (callback: () => Promise<boolean>) => () => void;
  chooseScoreFile?: (request: { suggestedName: string; format?: string; fileId?: string }) => Promise<
    { ok: true; fileId: string; name: string; format: string } | { ok: false; reason: string }
  >;
  writeScoreFile?: (fileId: string, data: string | Uint8Array) => Promise<{ ok: boolean; reason?: string }>;
  formerLibraries?: () => Promise<unknown>;
  formerLibrariesStored?: () => Promise<void>;
  exportPdf?: (suggestedName: string) => Promise<{ ok: boolean; reason?: string }>;
  updateMenuState: (state: {
    hasScore: boolean;
    hasCoreDocument: boolean;
    canUndo: boolean;
    canRedo: boolean;
    hasSelection: boolean;
    activeViewMode: ScoreViewModeCommand;
    printView: boolean;
    locale: string;
  }) => void;
};

declare global {
  interface Window {
    nexNoteElectron?: NexNoteElectronApi;
  }
}

function getNexNoteElectronApi() {
  if (typeof window === 'undefined') return undefined;
  return window.nexNoteElectron;
}

type OllamaModelOption = { id: string; label: string };

const COMMAND_CENTER_TRANSPOSE_ACTIONS = [
  { id: 'transpose-down-octave', titleKey: 'command.transpose.downOctave.title', semitones: -12, shortcut: 'Cmd+ArrowDown' },
  { id: 'transpose-down-semitone', titleKey: 'command.transpose.downSemitone.title', semitones: -1, shortcut: 'ArrowDown' },
  { id: 'transpose-up-semitone', titleKey: 'command.transpose.upSemitone.title', semitones: 1, shortcut: 'ArrowUp' },
  { id: 'transpose-up-octave', titleKey: 'command.transpose.upOctave.title', semitones: 12, shortcut: 'Cmd+ArrowUp' },
] as const;

const COMMAND_CENTER_ARTICULATION_ACTIONS: Array<{
  id: string;
  titleKey: 'command.articulation.staccato.title' | 'command.articulation.accent.title' | 'command.articulation.marcato.title' | 'command.articulation.tenuto.title' | 'command.articulation.staccatissimo.title' | 'command.articulation.fermata.title';
  articulation: ArticulationKind;
  shortcut?: string;
}> = [
  { id: 'articulation-staccato', titleKey: 'command.articulation.staccato.title', articulation: 'staccato', shortcut: 'Shift S' },
  { id: 'articulation-accent', titleKey: 'command.articulation.accent.title', articulation: 'accent', shortcut: 'Shift V' },
  { id: 'articulation-marcato', titleKey: 'command.articulation.marcato.title', articulation: 'strong-accent', shortcut: 'Shift O' },
  { id: 'articulation-tenuto', titleKey: 'command.articulation.tenuto.title', articulation: 'tenuto', shortcut: 'Shift N' },
  { id: 'articulation-staccatissimo', titleKey: 'command.articulation.staccatissimo.title', articulation: 'staccatissimo' },
  { id: 'articulation-fermata', titleKey: 'command.articulation.fermata.title', articulation: 'fermata' },
];

const COMMAND_CENTER_DYNAMIC_ACTIONS: Array<{
  id: string;
  titleKey: 'command.dynamic.pp.title' | 'command.dynamic.p.title' | 'command.dynamic.mp.title' | 'command.dynamic.mf.title' | 'command.dynamic.f.title' | 'command.dynamic.ff.title';
  dynamic: DynamicKind;
}> = [
  { id: 'dynamic-pp', titleKey: 'command.dynamic.pp.title', dynamic: 'pp' },
  { id: 'dynamic-p', titleKey: 'command.dynamic.p.title', dynamic: 'p' },
  { id: 'dynamic-mp', titleKey: 'command.dynamic.mp.title', dynamic: 'mp' },
  { id: 'dynamic-mf', titleKey: 'command.dynamic.mf.title', dynamic: 'mf' },
  { id: 'dynamic-f', titleKey: 'command.dynamic.f.title', dynamic: 'f' },
  { id: 'dynamic-ff', titleKey: 'command.dynamic.ff.title', dynamic: 'ff' },
];

const COMMAND_CENTER_BARLINE_ACTIONS: Array<{
  id: string;
  titleKey: 'command.barline.double.title' | 'command.barline.final.title' | 'command.barline.repeatStart.title' | 'command.barline.repeatEnd.title';
  barline: BarlineKind;
}> = [
  { id: 'barline-double', titleKey: 'command.barline.double.title', barline: 'double' },
  { id: 'barline-final', titleKey: 'command.barline.final.title', barline: 'final' },
  { id: 'barline-repeat-start', titleKey: 'command.barline.repeatStart.title', barline: 'repeat-start' },
  { id: 'barline-repeat-end', titleKey: 'command.barline.repeatEnd.title', barline: 'repeat-end' },
];

const COMMAND_CENTER_VOICE_ACTIONS = ([1, 2, 3, 4] as const).map((voice) => ({
  id: `set-active-voice-${voice}`,
  voice,
  shortcut: `Cmd Alt ${voice}`,
}));

const endingOver = (number: string, first: number, last: number): ScoreCommand[] => [
  { type: 'setEnding', measureNumber: first, number, endingType: 'start' },
  { type: 'setEnding', measureNumber: last, number, endingType: 'stop' },
];

const COMMAND_CENTER_STRUCTURE_ACTIONS = [
  {
    id: 'structure-add-start-repeat',
    titleKey: 'command.structure.startRepeat.title',
    descriptionKey: 'command.structure.startRepeat.description',
    keywords: ['repeat start', 'forward repeat', 'volta'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'addStartRepeat', measureNumber }],
    label: 'Start repeat',
  },
  {
    id: 'structure-add-end-repeat',
    titleKey: 'command.structure.endRepeat.title',
    descriptionKey: 'command.structure.endRepeat.description',
    keywords: ['repeat end', 'backward repeat', 'volta'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'addEndRepeat', measureNumber }],
    label: 'End repeat',
  },
  {
    id: 'structure-set-ending-1',
    titleKey: 'command.structure.firstEnding.title',
    descriptionKey: 'command.structure.firstEnding.description',
    keywords: ['ending 1', 'volta 1', 'first ending'],
    buildCommands: (measureNumber: number, lastMeasure: number): ScoreCommand[] => endingOver('1', measureNumber, lastMeasure),
    label: 'Ending 1',
  },
  {
    id: 'structure-set-ending-2',
    titleKey: 'command.structure.secondEnding.title',
    descriptionKey: 'command.structure.secondEnding.description',
    keywords: ['ending 2', 'volta 2', 'second ending'],
    buildCommands: (measureNumber: number, lastMeasure: number): ScoreCommand[] => endingOver('2', measureNumber, lastMeasure),
    label: 'Ending 2',
  },
  {
    id: 'structure-remove-start-repeat',
    titleKey: 'command.structure.removeStartRepeat.title',
    descriptionKey: 'command.structure.removeStartRepeat.description',
    keywords: ['delete repeat start', 'forward repeat'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'setBarline', measureNumber, barline: 'regular', side: 'left' }],
    label: 'Remove start repeat',
  },
  {
    id: 'structure-remove-ending',
    titleKey: 'command.structure.removeEnding.title',
    descriptionKey: 'command.structure.removeEnding.description',
    keywords: ['delete ending', 'volta', 'bracket'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'setEnding', measureNumber, number: '1', endingType: 'none' }],
    label: 'Remove ending',
  },
  {
    id: 'structure-insert-measure-after',
    titleKey: 'command.structure.insertMeasureAfter.title',
    descriptionKey: 'command.structure.insertMeasureAfter.description',
    keywords: ['measure insert bar add'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'insertMeasureAfter', measureNumber }],
    label: 'Insert measure',
  },
  {
    id: 'structure-delete-measure',
    titleKey: 'command.structure.deleteMeasure.title',
    descriptionKey: 'command.structure.deleteMeasure.description',
    keywords: ['measure delete remove bar'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'deleteMeasure', measureNumber }],
    label: 'Delete measure',
  },
  {
    id: 'structure-system-break',
    titleKey: 'command.structure.systemBreak.title',
    descriptionKey: 'command.structure.systemBreak.description',
    keywords: ['layout system break line break'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'setSystemBreak', measureNumber }],
    label: 'System break',
  },
  {
    id: 'structure-page-break',
    titleKey: 'command.structure.pageBreak.title',
    descriptionKey: 'command.structure.pageBreak.description',
    keywords: ['layout page break print break'],
    buildCommands: (measureNumber: number): ScoreCommand[] => [{ type: 'setPageBreak', measureNumber }],
    label: 'Page break',
  },
] as const;

function looksLikeCommandChordSymbol(value: string) {
  const compact = value.trim().replace(/\s+/g, '');
  if (!compact) return false;
  const englishRoot = '[A-G](?:#|b)?';
  const germanRoot = '(?:Cis|Ces|Des|Dis|Eis|Ees|Es|Fis|Fes|Gis|Ges|Ais|Aes|As|H)';
  const suffix = '(?:m|maj|min|mal|ma|M|dim|aug|sus|add|alt|o|ø|°|\\+|-|Δ|[0-9(])[A-Za-z0-9#+()./\\-°øΔ]*';
  const bass = `(?:/(?:${englishRoot}|${germanRoot}))?`;
  return new RegExp(`^(?:${germanRoot}|${englishRoot})(?:${suffix})?${bass}$`, 'i').test(compact);
}

type InspectorSectionTarget =
  | 'selection'
  | 'score-setup'
  | 'key'
  | 'repeats-endings'
  | 'time-clef'
  | 'measure'
  | 'text-rehearsal'
  | 'lyrics'
  | 'parts';

type InspectorFocusTarget =
  | 'staff-text'
  | 'rehearsal-mark'
  | 'lyric'
  | 'dynamic'
  | InspectorSectionTarget;
type ScoreViewCommandAction = 'toggle-navigator' | 'focus-find' | 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'set-view-mode';
type ScoreViewModeCommand = 'page' | 'continuous-vertical' | 'continuous-horizontal';

const SMART_OLLAMA_MODEL_IDS = [
  'nemotron-3-super',
  'nemotron-3-super:cloud',
  'qwen3-coder:480b-cloud',
  'qwen3-coder:480b',
  'gpt-oss:120b-cloud',
  'gemma4:31b-cloud',
  'gemma4:31b',
  'gemma4:12b',
  'mistral-large-3:675b-cloud',
  'ministral-3:14b-cloud',
  'deepseek-v4-flash:cloud',
];

const STAGE_ZOOM_STORAGE_KEY = 'nex-note:stage-zoom';
const DEFAULT_STAGE_ZOOM = 150;
const SPREAD_STORAGE_KEY = 'nex-note:pages-side-by-side';
const PIANO_STORAGE_KEY = 'nex-note:piano-keyboard';
const INPUT_AUDITION_STORAGE_KEY = 'nex-note:input-audition';
const RANGE_COLORS_STORAGE_KEY = 'nex-note:range-colors';

function readInputAuditionPreference() {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(INPUT_AUDITION_STORAGE_KEY) !== 'false';
}

function pickSmartOllamaModels(models: OllamaModelOption[]) {
  const byId = new Map(models.map((model) => [model.id, model]));
  const picked = SMART_OLLAMA_MODEL_IDS
    .map((id) => byId.get(id))
    .filter((model): model is OllamaModelOption => Boolean(model));

  return picked.length > 0 ? picked : models.slice(0, 6);
}

function buildSelectionAnchor(
  selection: {
    entityIds: string[];
    anchorEntityId: string | null;
    anchor: SelectedNote | null;
    selectionCount?: number;
  },
  selectedNotes: SelectedNote[],
): ScoreDocumentSelectionAnchor | null {
  if (!selection.selectionCount) return null;

  return {
    entityIds: selection.entityIds,
    anchorEntityId: selection.anchorEntityId,
    anchorLocator: selection.anchor ? {
      coreMeasureId: selection.anchor.coreMeasureId ?? null,
      corePartId: selection.anchor.corePartId ?? null,
      measureNumber: selection.anchor.measureNumber,
      staffIndex: selection.anchor.staffIndex,
      voiceId: selection.anchor.voiceId,
      timestampNum: selection.anchor.timestampNum,
      timestampDen: selection.anchor.timestampDen,
    } : null,
    selectionLocators: selectedNotes.map((note) => ({
      coreMeasureId: note.coreMeasureId ?? null,
      corePartId: note.corePartId ?? null,
      measureNumber: note.measureNumber,
      staffIndex: note.staffIndex,
      voiceId: note.voiceId,
      timestampNum: note.timestampNum,
      timestampDen: note.timestampDen,
    })),
  };
}

function toSelectedNote(entry: ReturnType<typeof buildSemanticSelectionEntries>[number]): SelectedNote {
  return {
    coreEntityId: entry.coreEntityId,
    coreVoiceId: entry.coreVoiceId,
    coreMeasureId: entry.coreMeasureId,
    corePartId: entry.corePartId,
    measureNumber: entry.measureNumber,
    staffIndex: entry.staffIndex,
    voiceId: entry.voiceId,
    timestampNum: entry.timestampNum,
    timestampDen: entry.timestampDen,
    step: entry.step,
    octave: entry.octave,
    alter: entry.alter,
    isRest: entry.isRest,
    durationType: entry.durationType,
    isDotted: entry.isDotted,
    graphicalNote: null,
  };
}

function resolveSimultaneousNoteSelection(coreDocument: ScoreDocumentModel | null, note: SelectedNote | null) {
  if (!coreDocument || !note || note.isRest) return note ? [note] : [];
  // A grace note has the place of its main note, but it sounds before it: a click means the one or the other.
  const grace = new Set(coreDocument.graceNotes.map((link) => link.eventId));
  const isGrace = (id: string | null | undefined) => id != null && grace.has(id);
  // Several grace notes before one note sound one after the other: only the tones of a chord belong together.
  const chord = isGrace(note.coreEntityId) ? coreDocument.chordGroups.find((group) => group.eventIds.includes(note.coreEntityId!))?.eventIds ?? [note.coreEntityId] : null;
  const entries = buildSemanticSelectionEntries(coreDocument)
    .filter((entry) => (
      !entry.isRest
      && isGrace(entry.coreEntityId) === isGrace(note.coreEntityId)
      && (!chord || chord.includes(entry.coreEntityId ?? ''))
      && entry.measureNumber === note.measureNumber
      && entry.staffIndex === note.staffIndex
      && (!note.coreMeasureId || entry.coreMeasureId === note.coreMeasureId)
      && (!note.corePartId || entry.corePartId === note.corePartId)
      && timestampsEqual(entry.timestampNum, entry.timestampDen, note.timestampNum, note.timestampDen)
    ))
    .map(toSelectedNote);
  return entries.length > 0 ? entries : [note];
}

function isLegacyXmlFilename(name: string) {
  return /\.(xml|musicxml)$/i.test(name);
}

function isAbcFilename(name: string) {
  return /\.abc$/i.test(name);
}

function isMidiFilename(name: string) {
  return /\.(mid|midi)$/i.test(name);
}

function isImageFilename(name: string) {
  return isScoreImageFilename(name);
}

function playbackNoteKey(note: Pick<SelectedNote, 'measureNumber' | 'staffIndex' | 'voiceId' | 'timestampNum' | 'timestampDen'>) {
  return [note.measureNumber, note.staffIndex, note.voiceId, note.timestampNum, note.timestampDen].join(':');
}

function fileFromBase64(payload: ElectronOpenFilePayload) {
  const binary = window.atob(payload.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], payload.name, { type: payload.type || 'application/octet-stream' });
}

function filesFromElectronOpenPayload(payload: ElectronOpenPayload) {
  return 'files' in payload
    ? payload.files.map(fileFromBase64)
    : [fileFromBase64(payload)];
}

function getElectronOpenPayloadName(payload: ElectronOpenPayload) {
  if ('files' in payload) return payload.name || buildScoreImageBatchBaseName(payload.files);
  return payload.name;
}

function getBrowserImageBatchName(files: File[]) {
  const firstFile = files[0] as (File & { webkitRelativePath?: string }) | undefined;
  const firstPath = firstFile?.webkitRelativePath;
  const folderName = firstPath?.split('/').filter(Boolean).at(-2);
  return folderName || buildScoreImageBatchBaseName(files);
}

function totalFileSize(files: File[]) {
  return files.reduce((sum, file) => sum + file.size, 0);
}

function waitForUiPaint() {
  return new Promise<void>((resolve) => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

function measureXmlBytes(xml: string) {
  if (typeof Blob !== 'undefined') return new Blob([xml]).size;
  return xml.length;
}

function shouldDeferImportPipeline(xml: string) {
  return measureXmlBytes(xml) >= DEFERRED_IMPORT_XML_BYTES;
}

function readChunkedE2EBootPayload() {
  try {
    const rawManifest = localStorage.getItem('nex-note:e2e-boot:manifest');
    if (!rawManifest) return null;
    const manifest = JSON.parse(rawManifest) as { filename?: string; chunks?: number; keyPrefix?: string };
    const chunkCount = Number(manifest.chunks ?? 0);
    const keyPrefix = manifest.keyPrefix || 'nex-note:e2e-boot:chunk:';
    if (!Number.isInteger(chunkCount) || chunkCount <= 0) return null;
    const chunks: string[] = [];
    for (let index = 0; index < chunkCount; index += 1) {
      chunks.push(localStorage.getItem(`${keyPrefix}${index}`) ?? '');
    }
    return {
      xml: chunks.join(''),
      filename: manifest.filename,
      cleanup: () => {
        localStorage.removeItem('nex-note:e2e-boot:manifest');
        for (let index = 0; index < chunkCount; index += 1) {
          localStorage.removeItem(`${keyPrefix}${index}`);
        }
      },
    };
  } catch {
    return null;
  }
}

type EmbedStartupPhase = 'idle' | 'fetching' | 'loading' | 'rendering' | 'ready' | 'error';

interface EmbedStartupState {
  phase: EmbedStartupPhase;
  message: string;
}

type SearchParamRecord = Record<string, string | string[] | undefined>;
type SearchParamInput = URLSearchParams | SearchParamRecord;

interface EmbedConfig {
  enabled: boolean;
  entryId: string;
  dataUrl: string;
  scoreOnly: boolean;
  initialLeftToolsCollapsed: boolean | null;
  initialWorkspaceCollapsed: boolean | null;
}

function truthyQueryFlag(value: string | null) {
  return value === '1' || value === 'true' || value === 'yes';
}

function chromeHiddenQueryFlag(value: string | null) {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '0' || normalized === 'false' || normalized === 'off' || normalized === 'none';
}

function queryValue(params: SearchParamInput, name: string) {
  if (params instanceof URLSearchParams) return params.get(name);
  const value = params[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function firstQueryValue(params: SearchParamInput, names: string[]) {
  for (const name of names) {
    const value = queryValue(params, name)?.trim();
    if (value) return value;
  }
  return '';
}

function collapsedQueryValue(value: string | null) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'collapsed', 'closed', 'hidden'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'expanded', 'open', 'visible'].includes(normalized)) return false;
  return null;
}

function firstCollapsedQueryValue(params: SearchParamInput, names: string[]) {
  for (const name of names) {
    const value = collapsedQueryValue(queryValue(params, name));
    if (value !== null) return value;
  }
  return null;
}

function appendEntryToUrl(url: string, entryId: string) {
  if (!entryId || /[?&]entry=/.test(url)) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}entry=${encodeURIComponent(entryId)}`;
}

function resolveEmbedDataUrl(params: SearchParamInput, entryId: string) {
  const configured = firstQueryValue(params, [
    'scoreDataUrl',
    'scoreDataURL',
    'scoreDataEndpoint',
    'dataUrl',
    'dataURL',
    'dataEndpoint',
    'endpoint',
  ]) || process.env.NEXT_PUBLIC_NEX_NOTE_EMBED_DATA_ENDPOINT?.trim() || '';

  if (configured) {
    const usesEntryTemplate = /\{entry(?:Id)?\}/.test(configured);
    const withEntry = configured
      .replace(/\{entry\}/g, encodeURIComponent(entryId))
      .replace(/\{entryId\}/g, encodeURIComponent(entryId));
    return usesEntryTemplate ? withEntry : appendEntryToUrl(withEntry, entryId);
  }

  if (truthyQueryFlag(queryValue(params, 'jarvisEmbed'))) {
    return `/api/guitar-mentor/knowledge/${encodeURIComponent(entryId)}/nex-note-data/`;
  }

  return appendEntryToUrl('/api/nex-note/score-data', entryId);
}

function readEmbedParams(params: SearchParamInput): EmbedConfig {
  const entryId = firstQueryValue(params, ['entry', 'entryId', 'score', 'scoreId']);
  const enabled = (
    truthyQueryFlag(queryValue(params, 'embed'))
    || truthyQueryFlag(queryValue(params, 'nexNoteEmbed'))
    || truthyQueryFlag(queryValue(params, 'jarvisEmbed'))
    || firstQueryValue(params, ['scoreDataUrl', 'scoreDataURL', 'scoreDataEndpoint', 'dataUrl', 'dataURL', 'dataEndpoint', 'endpoint']).length > 0
  ) && entryId.length > 0;
  return {
    enabled,
    entryId,
    dataUrl: enabled ? resolveEmbedDataUrl(params, entryId) : '',
    scoreOnly: enabled && (
      chromeHiddenQueryFlag(queryValue(params, 'chrome'))
      || truthyQueryFlag(queryValue(params, 'scoreOnly'))
      || firstQueryValue(params, ['view']).toLowerCase() === 'score'
    ),
    initialLeftToolsCollapsed: enabled ? firstCollapsedQueryValue(params, [
      'leftTools',
      'notationTools',
      'leftSidebar',
      'leftToolsCollapsed',
      'notationToolsCollapsed',
    ]) : null,
    initialWorkspaceCollapsed: enabled ? firstCollapsedQueryValue(params, [
      'assistant',
      'workspace',
      'rightWorkspace',
      'workspacePanel',
      'assistantCollapsed',
      'workspaceCollapsed',
    ]) : null,
  };
}

const EMBED_PHASE_TEXTS: Record<EmbedStartupPhase, TranslationKey> = {
  idle: 'embed.fetching',
  fetching: 'embed.fetching',
  loading: 'embed.loading',
  rendering: 'embed.rendering',
  ready: 'embed.rendering',
  error: 'embed.failed',
};

function EmbedStartupScreen({
  phase,
  message,
  children,
}: {
  phase: EmbedStartupPhase;
  message: string;
  children?: ReactNode;
}) {
  const isError = phase === 'error';
  const { t } = useI18n();
  const statusMessage = message || t(EMBED_PHASE_TEXTS[phase]);

  return (
    <div className="relative flex h-screen min-h-0 w-screen overflow-hidden bg-nex-score-bg" data-testid={isError ? 'embed-error' : 'embed-loading'}>
      {children && (
        <div className="absolute inset-0 opacity-0 pointer-events-none" aria-hidden="true">
          {children}
        </div>
      )}
      <div className="relative z-10 flex h-full w-full items-center justify-center px-6">
        <div className="w-full max-w-sm">
          <div className={`h-1.5 overflow-hidden rounded-full ${isError ? 'bg-red-100' : 'bg-slate-200'}`}>
            <div
              role={isError ? undefined : 'progressbar'}
              aria-label={isError ? undefined : t('embed.fetching')}
              data-testid={isError ? 'embed-error-bar' : 'embed-loading-bar'}
              className={`h-full rounded-full ${isError ? 'w-full bg-red-500' : 'w-2/3 animate-pulse bg-nex-accent'}`}
            />
          </div>
          <p className={`mt-3 text-center text-sm font-medium ${isError ? 'text-red-700' : 'text-slate-600'}`}>
            {statusMessage}
          </p>
        </div>
      </div>
    </div>
  );
}

interface HomeProps {
  searchParams?: Promise<SearchParamRecord>;
}

export default function Home({ searchParams }: HomeProps) {
  const resolvedSearchParams = searchParams ? use(searchParams) : {};
  const { locale, t, say } = useI18n();
  const embedConfig = useMemo(() => readEmbedParams(resolvedSearchParams), [resolvedSearchParams]);
  const [debugMode, setDebugMode] = useState(false);
  const [isElectronDesktop, setIsElectronDesktop] = useState(false);
  const [filename, setFilename] = useState('');
  const [currentScoreId, setCurrentScoreId] = useState<string | null>(null);
  const [provider, setProvider] = useState<ProviderName | 'benchmark'>('ollama');
  const [ollamaModel, setOllamaModel] = useState('gemma4:31b');
  const [aiModelSettings, setAiModelSettings] = useState<AiModelSettings>(DEFAULT_AI_MODEL_SETTINGS);
  const [aiModelSettingsHydrated, setAiModelSettingsHydrated] = useState(false);
  const [ollamaConnectionState, setOllamaConnectionState] = useState<AiConnectionState>('checking');
  const aiKeys = useAiKeyStore({ hydrated: aiModelSettingsHydrated, setAiModelSettings });
  const { applySessionKey } = aiKeys;
  const [connectAiDismissed, setConnectAiDismissed] = useState(false);
  // Without a server, as on the iPad, no provider can be reached: a key would be of no use.
  const [hasServer, setHasServer] = useState(true);
  const [workspaceTab, setWorkspaceTab] = useState<'assistant' | 'library' | 'inspector'>('inspector');
  /** A window with room for the palette, the paper and the inspector side by side (design concept, picture 01). */
  const roomyWindowRef = useRef(false);
  const initialLeftNotationSidebarCollapsed = embedConfig.enabled
    ? embedConfig.initialLeftToolsCollapsed ?? false
    : true;
  const initialWorkspaceCollapsed = (
    embedConfig.enabled
      ? embedConfig.initialWorkspaceCollapsed ?? embedConfig.scoreOnly
      : true
  );
  // Before every other hook that hears keys, see there.
  const stageKeysRef = useStageKeys();
  const [stageOpen, setStageOpen] = useState(false);
  const [stageZoom, setStageZoom] = useState(DEFAULT_STAGE_ZOOM);
  const [pencilFocus, setPencilFocus] = useState(false);
  const [handwritingMode, setHandwritingMode] = useState(false);
  const [touchDevice, setTouchDevice] = useState(false);
  const { pencilInUse, writeWithFingers } = usePencilInUse(touchDevice, () => setPencilFocus(true));
  useEffect(() => {
    // Playback sync measurement (docs/playback-sync.md); dormant unless requested.
    if (syncProbeRequested()) installPlaybackSyncProbe();
  }, []);
  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) setTouchDevice(true);
  }, []);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('write');
  const [mixerState, setMixerState] = useState<MixerState>({});
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(() => initialWorkspaceCollapsed);
  const [leftNotationSidebarCollapsed, setLeftNotationSidebarCollapsedState] = useState(() => initialLeftNotationSidebarCollapsed);
  /** The panel of the toolbar beside the score, in the place of the inspector. */
  const [pianoOpen, setPianoOpen] = useState(false);
  useEffect(() => { setPianoOpen(localStorage.getItem(PIANO_STORAGE_KEY) === 'open'); }, []);
  const togglePiano = useCallback(() => setPianoOpen((open) => {
    localStorage.setItem(PIANO_STORAGE_KEY, open ? 'closed' : 'open');
    return !open;
  }), []);
  const [notePanel, setNotePanel] = useState<'rhythm' | 'record' | null>(null);
  const [mixerOpen, setMixerOpen] = useState(true);
  const [masterVolume, setMasterVolumeState] = useState(1);
  const [playingStyle, setPlayingStyleState] = useState<PlayingStyle>('interpreted');
  useEffect(() => { setPlayingStyleState(readPlayingStyle()); }, []);
  const choosePlayingStyle = useCallback((style: PlayingStyle) => { keepPlayingStyle(style); setPlayingStyleState(style); }, []);
  const [followPlayback, setFollowPlayback] = useState(true);
  const [recordSlot, setRecordSlot] = useState<HTMLElement | null>(null);
  const [bottomBarSlot, setBottomBarSlot] = useState<HTMLElement | null>(null);
  const [navigatorSlot, setNavigatorSlot] = useState<HTMLElement | null>(null);
  const [colorOutOfRange, setColorOutOfRange] = useState(true);
  useEffect(() => { setColorOutOfRange(localStorage.getItem(RANGE_COLORS_STORAGE_KEY) !== 'off'); }, []);
  const [showMargins, setShowMargins] = useState(true);
  const [showBreaks, setShowBreaks] = useState(false);
  const [pagesSideBySide, setPagesSideBySide] = useState(false);
  useEffect(() => { setPagesSideBySide(localStorage.getItem(SPREAD_STORAGE_KEY) === 'on'); }, []);
  // Whoever opens a panel of the writing mode wants to see it.
  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    if (!collapsed) { setWorkspaceMode('write'); setNotePanel(null); }
    setSidebarCollapsedState(collapsed);
  }, []);
  const setLeftNotationSidebarCollapsed = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    if (next === false) setWorkspaceMode('write');
    setLeftNotationSidebarCollapsedState(next);
  }, []);
  useEffect(() => {
    if (embedConfig.enabled || !window.matchMedia('(min-width: 1440px) and (pointer: fine)').matches) return;
    roomyWindowRef.current = true;
    setLeftNotationSidebarCollapsedState(false);
    setSidebarCollapsedState(false);
    // Once, for the window the app starts in: later the panels are as the user left them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [leftNotationSidebarHydrated, setLeftNotationSidebarHydrated] = useState(false);
  const skipNextLeftNotationSidebarPersistRef = useRef(false);
  const [commandCenterOpen, setCommandCenterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Where the status bar shows bar, beat and voice; the notation toolbar fills it. */
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [shortcutsOnlyMode, setShortcutsOnlyMode] = useState(false);
  const [layoutCleanupLoading, setLayoutCleanupLoading] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [importError, setImportError] = useState('');
  const [scoreOpenStatus, setOpenStatusText] = useState('');
  const cancelStatusClearRef = useRef<() => void>(() => {});
  /** The message on screen has a clock of its own, such as "Saved …". */
  const statusIsBriefRef = useRef(false);
  /** Another message, such as "Drawing the score…", stands where this one would be. */
  const statusIsCoveredRef = useRef(false);
  const setScoreOpenStatus = useCallback((text: string) => {
    // The clock of an earlier message must not end this one.
    cancelStatusClearRef.current();
    statusIsBriefRef.current = false;
    setOpenStatusText(text);
  }, []);
  const showScoreStatusBriefly = useCallback((text: string) => {
    setScoreOpenStatus(text);
    statusIsBriefRef.current = true;
    cancelStatusClearRef.current = clearAfterReading(() => setOpenStatusText(''), 1_200, { isCovered: () => statusIsCoveredRef.current });
  }, [setScoreOpenStatus]);
  const [embedStartup, setEmbedStartup] = useState<EmbedStartupState>({ phase: 'idle', message: '' });
  const [nativeProjectCacheEnabled, setNativeProjectCacheEnabled] = useState(false);
  const [inputAuditionEnabled, setInputAuditionEnabled] = useState(readInputAuditionPreference);
  const [nxnProjectDirectoryLabel, setNxnProjectDirectoryLabel] = useState('');
  const [printView, setPrintView] = useState(false);
  const [pendingPrint, setPendingPrint] = useState(false);
  const [pendingPdfExport, setPendingPdfExport] = useState(false);
  const [printReadyXml, setPrintReadyXml] = useState<string | null>(null);
  const [newScoreDialogOpen, setNewScoreDialogOpen] = useState(false);
  const [newScoreInitialTab, setNewScoreInitialTab] = useState<DialogTab>('instruments');
  const [userTemplates, setUserTemplates] = useState<UserScoreTemplate[]>([]);
  const [userTemplateStatus, setUserTemplateStatus] = useState<{ key: TranslationKey; values?: Record<string, string | number> } | null>(null);
  const [pendingAutoNoteInput, setPendingAutoNoteInput] = useState(false);
  const [instrumentsOpen, setInstrumentsOpen] = useState(false);
  const [pageSetupOpen, setPageSetupOpen] = useState(false);
  const [selectMoreOpen, setSelectMoreOpen] = useState(false);
  const [transposeOpen, setTransposeOpen] = useState(false);
  const [insertBarsOpen, setInsertBarsOpen] = useState(false);
  const [abcTextOpen, setAbcTextOpen] = useState(false);
  const [recordingOpen, setRecordingOpen] = useState(false);
  // One part of the score, looked at and printed alone; the music is that of the score.
  const [viewedPartId, setViewedPartId] = useState('');
  const [printAllParts, setPrintAllParts] = useState(false);
  const [contextMenuAt, setContextMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [bugReportDialogOpen, setBugReportDialogOpen] = useState(false);
  const [bugReportDirectoryLabel, setBugReportDirectoryLabel] = useState('Browser download fallback');
  /** The score as the server has it. Not its revision: that number comes again after an undo, with other notes. */
  const [scoreSessionXml, setScoreSessionXml] = useState<string | null>(null);
  /** The server lets an agent on this computer edit the open score. */
  const [liveAgent, setLiveAgent] = useState(false);
  const [liveWindowId] = useState(createRandomId);
  const [liveReconnects, setLiveReconnects] = useState(0);
  // With a score the server says it (`/api/score-session`). On the start page nobody asks it: there the switch of the
  // desktop app does, so that an agent can open the first score.
  useEffect(() => {
    void window.nexNoteAgentAccess?.get().then((access) => setLiveAgent(access.on));
  }, [liveReconnects]);
  /** The bars an agent wants repeated. They are no selection: Delete must not reach them. */
  const [agentLoopBars, setAgentLoopBars] = useState<number[] | null>(null);
  /** The score as it is now, also between an edit and the drawing of it. */
  const currentXmlRef = useRef('');
  const [chatTranscript, setChatTranscript] = useState<BugReportChatMessage[]>([]);
  const [importLifecycle, setImportLifecycle] = useState<ImportLifecycleState>({
    phase: 'idle',
    xml: '',
    filename: '',
    deferred: false,
    startedAt: 0,
    osmdRenderedAt: null,
  });

  useEffect(() => {
    window.localStorage.setItem(INPUT_AUDITION_STORAGE_KEY, String(inputAuditionEnabled));
  }, [inputAuditionEnabled]);
  const offerToLibraryRef = useRef<(music: string) => void>(() => {});
  const {
    xml, openedCount, sourceMusicXml, coreDocument, diagnostics, session, updateSession, loadXml, hydrateCurrentXml, loadFromNxn, replaceXml, applyCommands, undo, redo, reset,
    canUndo, canRedo, lastCommands, historyMeta,
  } = useScoreDocument('', {
    onDocumentChange: (state) => {
      currentXmlRef.current = state.xml;
      offerToLibraryRef.current(state.xml);
    },
  });

  // Single benchmark
  const [benchmarkResults, setBenchmarkResults] = useState<BenchmarkResult[]>([]);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);

  useEffect(() => {
    setDebugMode(isDebugEnabled());
    setIsElectronDesktop(Boolean(getNexNoteElectronApi()?.isElectron));
  }, []);

  useEffect(() => {
    const electronApi = getNexNoteElectronApi();
    if (!electronApi?.listUserTemplates) {
      setUserTemplateStatus({ key: 'newScore.templatesInBrowser' });
      return;
    }

    let cancelled = false;
    electronApi.listUserTemplates()
      .then((folders) => {
        if (cancelled) return;
        const nextTemplates = dedupeUserTemplates(folders.flatMap((folder) => normalizeUserTemplatesFromFolder(folder)));
        const contentByKey = new Map<string, string>();
        for (const folder of folders) {
          for (const file of folder.files) {
            const key = `${file.sourceLabel ?? folder.sourceLabel ?? ''}:${file.filename}`;
            contentByKey.set(key, file.content);
          }
        }
        userTemplateContentRef.current = contentByKey;
        setUserTemplates(nextTemplates);
        setUserTemplateStatus(nextTemplates.length > 0
          ? { key: nextTemplates.length === 1 ? 'newScore.templatesLoaded1' : 'newScore.templatesLoaded', values: { count: nextTemplates.length } }
          : { key: 'newScore.templatesNone' });
      })
      .catch((error) => {
        if (cancelled) return;
        setUserTemplates([]);
        userTemplateContentRef.current = new Map();
        setUserTemplateStatus({ key: 'newScore.templatesFailed', values: { reason: error instanceof Error ? error.message : String(error) } });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (embedConfig.initialLeftToolsCollapsed !== null) {
      skipNextLeftNotationSidebarPersistRef.current = true;
      setLeftNotationSidebarCollapsed(embedConfig.initialLeftToolsCollapsed);
    } else {
      setLeftNotationSidebarCollapsed(initialLeftNotationSidebarCollapsed && !roomyWindowRef.current);
    }
    setLeftNotationSidebarHydrated(true);
  }, []);

  useEffect(() => {
    if (!leftNotationSidebarHydrated) return;
    if (skipNextLeftNotationSidebarPersistRef.current) {
      skipNextLeftNotationSidebarPersistRef.current = false;
      return;
    }
    writeLeftNotationSidebarCollapsed(leftNotationSidebarCollapsed);
  }, [leftNotationSidebarCollapsed, leftNotationSidebarHydrated]);

  useEffect(() => {
    if (!document.documentElement.classList.contains('nex-note-native')) return;

    const narrowIpad = window.matchMedia('(max-width: 900px)');
    const collapseForNarrowIpad = () => {
      if (!narrowIpad.matches) return;
      setLeftNotationSidebarCollapsed(true);
      setSidebarCollapsed(true);
    };

    collapseForNarrowIpad();
    narrowIpad.addEventListener('change', collapseForNarrowIpad);
    return () => narrowIpad.removeEventListener('change', collapseForNarrowIpad);
  }, [Boolean(xml)]);

  const [benchmarkPrompt, setBenchmarkPrompt] = useState('');

  // Provider suite
  const [suiteRunning, setSuiteRunning] = useState(false);
  const [suiteProgress, setSuiteProgress] = useState({ current: 0, total: 0, currentLabel: '' });
  const [suiteResults, setSuiteResults] = useState<SuiteResult[]>([]);

  const [lastOperations, setLastOperations] = useState<unknown[]>([]);
  const [selectedMeasureNumbers, setSelectedMeasureNumbers] = useState<number[]>([]);
  /** The bars a range of notes reaches over: what playback repeats when no bars are selected. */
  const [rangeMeasureNumbers, setRangeMeasureNumbers] = useState<number[]>([]);
  // What the page shows as selected right now. The state follows a moment later, and a Backspace in
  // between cleared the bars of the selection before.
  const shownMeasureNumbersRef = useRef<number[]>([]);
  /** The same bars, each on the staff it was clicked on. */
  const shownMeasureIdsRef = useRef<string[]>([]);
  /** The next click selects from the selection up to where it lands, as Shift+click does. */
  const [selectUpTo, setSelectUpTo] = useState(false);
  const endSelectUpTo = useCallback(() => setSelectUpTo(false), []);
  const [clearMeasureSelectionSignal, setClearMeasureSelectionSignal] = useState(0);
  const handleMeasureSelectionChange = useCallback(
    (selection: { measureIds: string[]; measureNumbers: number[] }) => {
      shownMeasureNumbersRef.current = selection.measureNumbers;
      shownMeasureIdsRef.current = selection.measureIds;
      setSelectedMeasureNumbers(selection.measureNumbers);
    },
    []
  );

  // Ollama model comparison suite
  const [ollamaSuiteRunning, setOllamaSuiteRunning] = useState(false);
  const [ollamaSuiteProgress, setOllamaSuiteProgress] = useState({ current: 0, total: 0, currentLabel: '' });
  const [ollamaSuiteRows, setOllamaSuiteRows] = useState<OllamaSuiteRow[]>([]);
  const [ollamaModels, setOllamaModels] = useState<OllamaModelOption[]>(OLLAMA_MODELS);
  const [ollamaSuiteMode, setOllamaSuiteMode] = useState<'smart' | 'all'>('smart');
  const e2eBootRef = useRef(false);
  const listUsedWithMouseRef = useRef<HTMLSelectElement | null>(null);
  const embedBootAttemptedRef = useRef(false);
  const nxnProjectDirectoryRef = useRef<FileSystemDirectoryHandle | null>(null);
  const userTemplateContentRef = useRef(new Map<string, string>());

  // OSMD ref for the editor — stable callback so ScoreEditor's useEffect never re-fires
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const osmdRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const playbackSelectedNoteRef = useRef<SelectedNote | null>(null);
  const smartOllamaModels = useMemo(() => pickSmartOllamaModels(ollamaModels), [ollamaModels]);
  const aiProviderRequestSettings = useMemo(() => buildAiProviderRequestSettings(aiModelSettings), [aiModelSettings]);
  const providerOptions = useMemo<Array<ProviderName | 'benchmark'>>(() => {
    const enabled = AI_PROVIDER_ORDER.filter((providerId) => aiModelSettings.providers[providerId].enabled);
    if (aiKeys.browserPreview) {
      // Browser Preview: only cloud providers that hold a Session Key; no Ollama, no benchmark.
      return enabled.filter((providerId) => isSessionKeyProvider(providerId) && aiModelSettings.providers[providerId].apiKey.trim());
    }
    return [...(enabled.length ? enabled : ['ollama' as ProviderName]), 'benchmark'];
  }, [aiKeys.browserPreview, aiModelSettings]);
  const activeAiProvider: ProviderName = provider === 'benchmark' ? 'ollama' : provider;
  const activeAiProviderHasKey = Boolean(aiModelSettings.providers[activeAiProvider].apiKey.trim());
  const aiUsable = aiKeys.browserPreview
    ? isSessionKeyProvider(activeAiProvider) && activeAiProviderHasKey
    : provider === 'benchmark' || activeAiProviderHasKey || (activeAiProvider === 'ollama' && ollamaConnectionState !== 'offline');
  const handleUseSessionKey = useCallback((providerId: ProviderName, key: string) => {
    applySessionKey(providerId, key);
    setProvider(providerId);
  }, [applySessionKey]);

  const handleAiModelSettingsChange = useCallback((nextSettings: AiModelSettings) => {
    setAiModelSettings(normalizeAiModelSettings(nextSettings));
  }, []);

  const handleOllamaModelsChange = useCallback((models: OllamaModelOption[]) => {
    setOllamaModels(models);
    setAiModelSettings((current) => normalizeAiModelSettings({
      ...current,
      providers: {
        ...current.providers,
        ollama: {
          ...current.providers.ollama,
          models,
        },
      },
    }));
  }, []);

  const handleOllamaModelChange = useCallback((model: string) => {
    const trimmed = model.trim();
    if (!trimmed) return;
    setOllamaModel(trimmed);
    setAiModelSettings((current) => {
      const existingModels = current.providers.ollama.models;
      const models = existingModels.some((option) => option.id === trimmed)
        ? existingModels
        : mergeModelOptions(existingModels, [{ id: trimmed, label: trimmed }]);
      return normalizeAiModelSettings({
        ...current,
        providers: {
          ...current.providers,
          ollama: {
            ...current.providers.ollama,
            selectedModel: trimmed,
            models,
          },
        },
      });
    });
  }, []);

  useEffect(() => {
    const storedSettings = readAiModelSettings();
    setAiModelSettings(storedSettings);
    setOllamaModels(storedSettings.providers.ollama.models);
    setOllamaModel(storedSettings.providers.ollama.selectedModel);
    setAiModelSettingsHydrated(true);
  }, []);

  useEffect(() => {
    if (!aiModelSettingsHydrated) return;
    writeAiModelSettings(aiModelSettings);
  }, [aiModelSettings, aiModelSettingsHydrated]);

  useEffect(() => {
    if (aiKeys.browserPreview) {
      if (provider !== 'benchmark' && isSessionKeyProvider(provider) && aiModelSettings.providers[provider].apiKey.trim()) return;
      const withKey = SESSION_KEY_PROVIDERS.find((providerId) => aiModelSettings.providers[providerId].apiKey.trim());
      if (withKey) setProvider(withKey);
      return;
    }
    if (provider === 'benchmark') return;
    if (aiModelSettings.providers[provider].enabled) return;
    const nextProvider = AI_PROVIDER_ORDER.find((providerId) => aiModelSettings.providers[providerId].enabled) ?? 'ollama';
    setProvider(nextProvider);
  }, [aiKeys.browserPreview, aiModelSettings, provider]);

  useEffect(() => {
    if (!aiModelSettingsHydrated) return;
    setOllamaConnectionState('checking');
    askServer('/api/ollama-models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aiSettings: aiProviderRequestSettings }),
    })
      .then((res) => {
        setHasServer(Boolean(res));
        if (!res) throw new Error('No server');
        return res.json();
      })
      .then((data) => {
        // `aiEnabled: false` is the server saying this page is the Browser Preview.
        aiKeys.noteServerAiAccess(data?.aiEnabled !== false);
        setOllamaConnectionState(
          data.source === 'live' || data.source === 'live+cloud' || data.source === 'cloud'
            ? 'connected'
            : 'offline',
        );
        if (Array.isArray(data.models) && data.models.length > 0) {
          const mergedModels = mergeModelOptions(aiModelSettings.providers.ollama.models, data.models);
          const currentModelIds = aiModelSettings.providers.ollama.models.map((model) => model.id).join('\n');
          const mergedModelIds = mergedModels.map((model) => model.id).join('\n');
          if (currentModelIds !== mergedModelIds) {
            handleOllamaModelsChange(mergedModels);
          }
          if (!mergedModels.some((model: { id: string }) => model.id === ollamaModel)) {
            handleOllamaModelChange(mergedModels[0].id);
          }
        }
      })
      .catch(() => {
        setOllamaConnectionState('offline');
        /* keep fallback model list */
      });
  }, [aiKeys.noteServerAiAccess, aiModelSettings.providers.ollama.models, aiModelSettingsHydrated, aiProviderRequestSettings, handleOllamaModelChange, handleOllamaModelsChange, ollamaModel]);

  useEffect(() => {
    if (!supportsNxnProjectDirectoryStorage()) return;
    void getSavedNxnProjectDirectoryHandle()
      .then(async (handle) => {
        if (!handle) return;
        nxnProjectDirectoryRef.current = handle;
        setNxnProjectDirectoryLabel(formatNxnProjectDirectoryLabel(handle));
        setNativeProjectCacheEnabled(true);
      })
      .catch(() => {
        nxnProjectDirectoryRef.current = null;
        setNxnProjectDirectoryLabel('');
      });
  }, []);

  const getImportProjectDirectory = useCallback(async () => {
    if (!supportsNxnProjectDirectoryStorage()) return null;

    let handle: FileSystemDirectoryHandle | null = null;
    try {
      handle = nxnProjectDirectoryRef.current ?? await getSavedNxnProjectDirectoryHandle();
      if (!handle) return null;
      if (!(await hasNxnProjectDirectoryPermission(handle))) return null;
    } catch {
      nxnProjectDirectoryRef.current = null;
      setNxnProjectDirectoryLabel('');
      return null;
    }

    nxnProjectDirectoryRef.current = handle;
    setNxnProjectDirectoryLabel(formatNxnProjectDirectoryLabel(handle));
    setNativeProjectCacheEnabled(true);
    return handle;
  }, []);
  const openingProgress = useOpeningProgress(useCallback(() => setImportStatus(''), []));
  const openingRef = useRef(openingProgress);
  openingRef.current = openingProgress;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleOsmdReady = useCallback((osmd: any) => {
    openingRef.current.drawn();
    osmdRef.current = osmd;
    setOsmd(osmd);
    // The score that was opened is drawn. Every edit ends here too, and must not take "Saved …" away.
    if (!statusIsBriefRef.current) setScoreOpenStatus('');
    setImportLifecycle((current) => (
      current.xml
        ? { ...current, phase: 'osmdRendered', osmdRenderedAt: performance.now() }
        : current
    ));
    void waitForUiPaint().then(() => {
      setImportLifecycle((current) => (
        current.phase === 'osmdRendered'
          ? { ...current, phase: 'debugGridReady' }
          : current
      ));
    });
    setEmbedStartup((current) => (
      current.phase === 'rendering' || current.phase === 'loading' || current.phase === 'fetching'
        ? { phase: 'ready', message: '' }
        : current
    ));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback
  const activeSampleTemplate = useMemo(
    () => findUserTemplateForSamplePlayback(userTemplates, coreDocument),
    [coreDocument, userTemplates],
  );
  const playbackSampleBank = useMemo<PlaybackSampleBank | null>(() => {
    const sampleBank = activeSampleTemplate?.sampleBank;
    const sourceLabel = activeSampleTemplate?.sourceLabel;
    const electronApi = getNexNoteElectronApi();
    if (!sampleBank || !sourceLabel || !electronApi?.readUserTemplateSample) return null;
    return {
      ...sampleBank,
      id: `${sourceLabel}:${activeSampleTemplate.id}:${sampleBank.directory}`,
      async loadSample(filename) {
        const data = await electronApi.readUserTemplateSample({
          sourceLabel,
          directory: sampleBank.directory,
          filename,
        });
        if (data instanceof ArrayBuffer) return data;
        if (ArrayBuffer.isView(data)) {
          return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
        }
        throw new TypeError(`Local template sample "${filename}" did not contain audio data.`);
      },
    };
  }, [activeSampleTemplate]);
  const {
    playbackState, currentMeasure, currentBeat, totalBeats, secondsAtBeat, midiLoading,
    ensureMidiLoaded, preloadMidi, prewarm, prepareToPlay, play, pause, stop, seek, seekToCursorTarget, startFromNote, previewNote, previewNotes, setTempo, resetTempo, tempoOverride, hasMidi, playbackError, playbackCursorTarget, playhead,
    metronomeEnabled, setMetronomeEnabled, setMixer, setPlayingStyle, setMidiRoutes, setMasterVolume, readLevels, loopEnabled, setLoop, renderAudioFile, transport: playbackTransport,
  } = usePlayback({ coreDocument, selectedNoteRef: playbackSelectedNoteRef, selectedMeasureNumbers: agentLoopBars ?? (selectedMeasureNumbers.length ? selectedMeasureNumbers : rangeMeasureNumbers), sampleBank: playbackSampleBank });
  const midiOutput = useMidiOutput({ scoreId: currentScoreId, onRoutes: setMidiRoutes });
  const { openScore: openMidiRouting, connect: connectMidiOutput } = midiOutput;
  const [expressionMapsOpen, setExpressionMapsOpen] = useState(false);

  const markMidiReady = useCallback((loadedXml: string) => {
    setImportLifecycle((current) => current.xml === loadedXml
      ? { ...current, phase: 'midiReady' }
      : current
    );
  }, []);

  // Note editor
  const drawnRestLineRef = useRef<((rest: SelectedNote) => number | null) | null>(null);
  const drawnRestLine = useCallback((rest: SelectedNote) => drawnRestLineRef.current?.(rest) ?? null, []);
  const {
    selection, noteInputAnchor, selectedText, selectedNote, selectedNotes, clipboardCount, noteInputMode, selectedDuration, selectedAccidental,
    isDotted, selectedVoice, entryMode, chordInputMode, stepInputKeyboardMode, inputByDurationMode, preparedDurationPitchLabel: preparedLabel, preparedDurationActivePitch, leadsheetMode, guitarInputMode, selectedGuitarString, selectedGuitarFret, selectedGuitarTuning, guitarTuning, guitarFretBuffer,
    editorError, setEditorError,
    toggleNoteInput, toggleEntryMode, toggleChordInputMode, toggleStepInputKeyboardMode, toggleInputByDurationMode, toggleLeadsheetMode, toggleGuitarInputMode, handleNoteClick, handleKeyDown, setDuration, setAccidental, navigateNote,
    toggleDotted, setVoice, insertRest, insertSlash, insertGuitarFret, setGuitarFretAtNote, setGuitarTuning, toggleGuitarTechnique, fillSlashMeasure, setHarmonyAtSelection, applyInlineEntryCommands, addHairpin, addLine, moveSpanEnd, deleteSelectedNote, canDeleteMark, selectedMark, selectedMarkText, duplicateSelection, copySelection, cutSelection, pasteClipboard, clearSelection, restoreSelection, setOsmd,
    changePitchToLetter, prepareInputByDurationPitch, prepareInputByDurationRest, changeInputByDurationOctave, replaceSelectedPitchAndAdvance, changeOctave, insertNote, pressDrum, insertMidiChord, toggleArticulation, toggleNoteMark, toggleDoubleDot, toggleCueNotes, toggleHidden, moveRests, toggleBend, setBeam, setAccidentalDisplay, clearArticulations, addDynamic, toggleTie, toggleSlur, moveLineEnd,
    transposeSemitones, moveSelectedNoteToAdjacentStaff, extendSelection, commitDraggedPitch, setNoteToInputValue, commitDraggedGuitarString, setBarline, addGraceNoteAtSelection, addAppoggiatura, addTupletToSelection, selectNotes, addIntervalAbove, addToneToLastEntry, takeBackLastEntry, placeNoteAt, resetInputVoice,
  } = useNoteEditor(
    xml,
    coreDocument,
    (commands, meta) => applyCommands(commands, {
      selectionAnchor: meta?.selectionAnchor ?? null,
      undoSelectionAnchor: meta?.undoSelectionAnchor,
      redoSelectionAnchor: meta?.redoSelectionAnchor,
      prepared: meta?.prepared,
    }),
    {
      locale,
      viewedPartId,
      onNoteInputActivated: () => {
        // Initialize audio in the mode-activation gesture, before a note click
        // needs to commit and paint. Prewarming never starts a note.
        if (inputAuditionEnabled) void prewarm().catch(() => undefined);
      },
      onActiveNotePreview: (note) => {
        if (inputAuditionEnabled && note && !note.isRest) void previewNote(note);
      },
      onActiveNotesPreview: (notes) => {
        if (inputAuditionEnabled) void previewNotes(notes);
      },
      drawnRestLine,
      hydratedSession: {
        selectedDuration: session.selectedDuration,
        selectedVoice: Math.max(1, Math.min(4, session.selectedVoice)) as 1 | 2 | 3 | 4,
      },
    },
  );

  const activePlaybackNote = noteInputAnchor ?? selectedNote;
  const activePlaybackNoteRef = useRef(activePlaybackNote);
  activePlaybackNoteRef.current = activePlaybackNote;
  const playbackStartNoteKeyRef = useRef<string | null>(null);

  const clefAtInput = activePlaybackNote ? resolveClefAtMeasure(
    coreDocument, activePlaybackNote.measureNumber, activePlaybackNote.staffIndex, {
      corePartId: activePlaybackNote.corePartId, timestampNum: activePlaybackNote.timestampNum, timestampDen: activePlaybackNote.timestampDen,
    },
  ) : null;
  const microphoneOctaveClef = clefAtInput?.octaveChange === -1;
  const preferFlatsForMidiInput = useMemo(() => {
    if (!coreDocument || !activePlaybackNote) return false;
    const part = coreDocument.score.parts.find((entry) => entry.id === activePlaybackNote.corePartId)
      ?? coreDocument.score.parts.find((entry) => entry.staves.some((staff) => (
        staff.staffIndex === activePlaybackNote.staffIndex
        && staff.measures.some((measure) => measure.measureNumber === activePlaybackNote.measureNumber)
      )));
    const staff = part?.staves.find((entry) => entry.staffIndex === activePlaybackNote.staffIndex);
    let keyFifths = 0;
    for (const measure of staff?.measures ?? []) {
      if (measure.measureNumber > activePlaybackNote.measureNumber) break;
      for (const attributes of measure.attributes) {
        if (attributes.keyFifths != null) keyFifths = attributes.keyFifths;
      }
    }
    return preferFlatsForKeySignature(keyFifths);
  }, [activePlaybackNote, coreDocument]);

  const midiRecording = useMidiRecording(noteInputMode, selectedNote, coreDocument);
  // Writing by hand and note input at the cursor exclude each other: the later one stays.
  useEffect(() => { if (noteInputMode) setHandwritingMode(false); }, [noteInputMode]);
  const handwriting = handwritingMode && !noteInputMode && !printView && workspaceMode === 'write' && Boolean(xml);
  /** By hand in a window of its own, or directly on the page. */
  const [handwritingOnPage, setHandwritingOnPage] = useState(false);
  const endHandwriting = useCallback(() => { setHandwritingMode(false); setHandwritingOnPage(false); }, []);
  const showPadBars = useCallback((measureNumber: number) => {
    window.dispatchEvent(new CustomEvent('nex-note:score-view-command', { detail: { action: 'go-to-measure', measureNumber } }));
  }, []);
  const toggleHandwriting = useCallback(() => {
    if (!handwriting && noteInputMode) toggleNoteInput();
    if (!handwriting && workspaceMode !== 'write') setWorkspaceMode('write');
    setHandwritingOnPage(false);
    setHandwritingMode(!handwriting);
  }, [handwriting, noteInputMode, toggleNoteInput, workspaceMode]);
  /** Notes are entered on a touch screen without a pencil: by the fingers on the score and the keys below it. */
  const fingerEntry = touchDevice && !pencilInUse && noteInputMode && !printView;
  const handleTouchKey = useCallback((pitch: KeyboardPitch, joinsLast: boolean) => {
    // Published at once, as for MIDI: the next finger finds the cursor where this one left it.
    flushSync(() => {
      if (!joinsLast || !addToneToLastEntry(pitch)) insertMidiChord([pitch], inputByDurationMode ? undefined : { anchorOnEntered: true });
      if (selectedAccidental) setAccidental(null);
    });
  }, [addToneToLastEntry, inputByDurationMode, insertMidiChord, selectedAccidental, setAccidental]);

  /** The piano below the score: it writes in note input, and is only heard outside it. */
  const handlePianoKey = useCallback((pitch: KeyboardPitch, joinsLast: boolean) => {
    if (noteInputMode) { handleTouchKey(pitch, joinsLast); return; }
    const place = selectedNote ?? { measureNumber: 1, staffIndex: 0, voiceId: 1, timestampNum: 0, timestampDen: 1, graphicalNote: null };
    void previewNote({ ...place, ...pitch, isRest: false }, 'key');
  }, [handleTouchKey, noteInputMode, previewNote, selectedNote]);
  const chosenKeys = useMemo(() => new Set(
    (selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : []).filter((note) => !note.isRest).map(writtenKey),
  ), [selectedNote, selectedNotes]);

  // The pads stand under the score while the cursor or the selection is on a drum staff.
  const onDrumStaff = Boolean(activePlaybackNote && drumStaffAt(coreDocument, activePlaybackNote));
  const activeDrum = selectedNote && !selectedNote.isRest && onDrumStaff ? drumKeyOfNote(coreDocument, selectedNote) : null;
  const handleDrum = useCallback((key: number, joinsLast: boolean) => { flushSync(() => { pressDrum(key, joinsLast); }); }, [pressDrum]);

  const handleMidiChord = useCallback((pitches: Parameters<typeof insertMidiChord>[0]) => {
    // CoreMIDI may deliver several attacks in one JavaScript task. Publish each
    // transaction and its cursor before interpreting the next physical onset.
    flushSync(() => { insertMidiChord(pitches); });
  }, [insertMidiChord]);

  const {
    enabled: midiInputEnabled,
    status: midiInputStatus,
    deviceNames: midiInputDevices,
    devices: midiDevices,
    selectedDeviceId: midiSelectedDeviceId,
    selectDevice: selectMidiDevice,
    toggle: toggleMidiInput,
    rescan: rescanMidiInput,
  } = useMidiInput({
    onChord: handleMidiChord,
    active: noteInputMode,
    onMessage: midiRecording.onMessage,
    onReset: midiRecording.cancel,
    preferFlats: preferFlatsForMidiInput,
  });

  useEffect(() => {
    if (midiInputStatus !== 'connected') midiRecording.cancel();
  }, [midiInputStatus, midiRecording.cancel]);

  const handleMicrophonePitches = useCallback((
    pitches: Parameters<typeof insertMidiChord>[0],
    mode: MicrophoneDetectionMode,
  ) => {
    if (mode === 'chord') {
      insertMidiChord(pitches, {
        addToMatchingChord: true,
        insertAtCursor: true,
        advanceCursor: false,
      });
      return;
    }
    insertMidiChord(pitches, { advanceCursor: true });
  }, [insertMidiChord]);

  const {
    enabled: microphoneInputEnabled,
    status: microphoneInputStatus,
    detectedPitchLabel: microphoneDetectedPitchLabel,
    detectedSoundingPitchLabel: microphoneDetectedSoundingPitchLabel,
    signalLevelDb: microphoneSignalLevelDb,
    signalQuality: microphoneSignalQuality,
    inputDevices: microphoneInputDevices,
    selectedDeviceId: microphoneSelectedDeviceId,
    detectionMode: microphoneDetectionMode,
    instrumentMode: microphoneInstrumentMode,
    inputProfile: microphoneInputProfile,
    ampInputChoice: microphoneAmpInputChoice,
    toggle: toggleMicrophoneInput,
    selectDevice: selectMicrophoneInput,
    selectDetectionMode: selectMicrophoneDetectionMode,
    selectInstrumentMode: selectMicrophoneInstrumentMode,
    selectInputProfile: selectMicrophoneInputProfile,
  } = useMicrophonePitchInput({
    onChord: handleMicrophonePitches,
    octaveClef: microphoneOctaveClef,
    preferFlats: preferFlatsForMidiInput,
    locale,
  });
  const preparedDurationPitchLabel = preparedLabel === 'REST' ? t('note.rest') : preparedLabel;

  // Note input that Instrument Record switched on ends with it: left on, it
  // keeps digits arming the next value and blocks measure selection after
  // recording, with nothing on screen that says why.
  const noteInputStartedByRecordRef = useRef(false);
  useEffect(() => {
    if (!noteInputMode) noteInputStartedByRecordRef.current = false;
  }, [noteInputMode]);
  const finishInstrumentRecordMode = useCallback((otherRecordSourceEnabled: boolean) => {
    const leave = leavesNoteInputWithRecord({
      noteInputStartedByRecord: noteInputStartedByRecordRef.current,
      noteInputMode,
      otherRecordSourceEnabled,
    });
    if (!leave) return;
    noteInputStartedByRecordRef.current = false;
    toggleNoteInput();
  }, [noteInputMode, toggleNoteInput]);

  const prepareInstrumentRecordMode = useCallback(() => {
    // Instrument Record has one deliberately narrow keyboard contract:
    // 1-9 select the duration, then the next detected note/chord commits it.
    // Disable modes that otherwise consume those digits or defer the commit.
    if (inputByDurationMode) toggleInputByDurationMode();
    if (stepInputKeyboardMode) toggleStepInputKeyboardMode();
    if (guitarInputMode) toggleGuitarInputMode();
    if (!noteInputMode) {
      noteInputStartedByRecordRef.current = true;
      toggleNoteInput();
    }
  }, [
    guitarInputMode,
    inputByDurationMode,
    noteInputMode,
    stepInputKeyboardMode,
    toggleGuitarInputMode,
    toggleInputByDurationMode,
    toggleNoteInput,
    toggleStepInputKeyboardMode,
  ]);

  const handleToggleMidiInput = useCallback(() => {
    if (!midiInputEnabled) prepareInstrumentRecordMode();
    else finishInstrumentRecordMode(microphoneInputEnabled);
    void toggleMidiInput();
  }, [finishInstrumentRecordMode, microphoneInputEnabled, midiInputEnabled, prepareInstrumentRecordMode, toggleMidiInput]);

  const handleToggleMicrophoneInput = useCallback(() => {
    if (!microphoneInputEnabled) prepareInstrumentRecordMode();
    else finishInstrumentRecordMode(midiInputEnabled);
    void toggleMicrophoneInput();
  }, [finishInstrumentRecordMode, microphoneInputEnabled, midiInputEnabled, prepareInstrumentRecordMode, toggleMicrophoneInput]);

  useLayoutEffect(() => {
    playbackSelectedNoteRef.current = activePlaybackNote;
  }, [activePlaybackNote]);

  const currentSelectionAnchor = useMemo(
    () => buildSelectionAnchor(selection, selectedNotes),
    [selectedNotes, selection],
  );

  useEffect(() => {
    const shouldRestoreEmptySelection = ['undo', 'redo', 'load', 'reset', 'replace'].includes(historyMeta.lastAction ?? '');
    if (historyMeta.currentSelectionAnchor == null && !shouldRestoreEmptySelection) return;
    restoreSelection(historyMeta.currentSelectionAnchor ?? null, historyMeta.lastAction ?? null);
  }, [historyMeta.currentSelectionAnchor, historyMeta.lastAction, historyMeta.lastTransaction?.id, restoreSelection]);

  useEffect(() => {
    updateSession({
      selectionAnchor: currentSelectionAnchor,
      selectedDuration,
      selectedVoice,
    });
  }, [currentSelectionAnchor, selectedDuration, selectedVoice, updateSession]);

  useEffect(() => {
    if (selectedMeasureNumbers.length === 0) return;
    if (!xml) {
      shownMeasureNumbersRef.current = [];
      setSelectedMeasureNumbers([]);
      return;
    }
  }, [selectedMeasureNumbers.length, xml]);

  useEffect(() => {
    const first = selectedNotes[0];
    const isRange = selectedNotes.some((note) => (
      note.measureNumber !== first?.measureNumber || !timestampsEqual(note.timestampNum, note.timestampDen, first.timestampNum, first.timestampDen)
    ));
    const bars = isRange ? [...new Set(selectedNotes.map((note) => note.measureNumber))].sort((left, right) => left - right) : [];
    setRangeMeasureNumbers((current) => (current.join() === bars.join() ? current : bars));
  }, [selectedNotes]);

  const clearSelectedMeasures = useCallback(() => {
    if (!coreDocument || shownMeasureNumbersRef.current.length === 0) return false;

    const targetMeasures = new Set(shownMeasureIdsRef.current);
    // One range for each voice of the bars that follow each other, so that lines over several of them go too.
    const commands = coreDocument.score.parts.flatMap((part) => part.staves.flatMap((staff) => {
      const runs: (typeof staff.measures)[] = [];
      staff.measures.forEach((measure, index) => {
        if (!targetMeasures.has(measure.id)) return;
        if (index && targetMeasures.has(staff.measures[index - 1]!.id)) runs.at(-1)!.push(measure);
        else runs.push([measure]);
      });
      return runs.flatMap((run) => [...new Set(run.flatMap((measure) => measure.voices.map((voice) => voice.voiceId)))].flatMap((voiceId): ScoreCommand[] => {
        const events = run.flatMap((measure) => measure.voices.filter((voice) => voice.voiceId === voiceId).flatMap((voice) => voice.events));
        const [start, end] = [events[0], events.at(-1)].map((event) => event && {
          corePartId: part.id, coreEntityId: event.id, measureNumber: event.measureNumber, staffIndex: event.staffIndex, voiceId, timestampNum: event.timestampNum, timestampDen: event.timestampDen,
        });
        return start && end ? [{ type: 'deleteRange', corePartId: part.id, range: { start, end } }] : [];
      }));
    }));

    if (commands.length === 0) return false;

    applyCommands(commands, { label: 'Clear selected measures', selectionAnchor: null });
    clearSelection();
    shownMeasureNumbersRef.current = [];
    setSelectedMeasureNumbers([]);
    setClearMeasureSelectionSignal((value) => value + 1);
    return true;
  }, [applyCommands, clearSelection, coreDocument]);

  const handleDeleteSelection = useCallback(() => {
    // As with the Delete key: bars are cleared only where bars are selected, not around selected notes.
    if (!selectedNote && selectedNotes.length === 0 && clearSelectedMeasures()) return;
    deleteSelectedNote();
  }, [clearSelectedMeasures, deleteSelectedNote, selectedNote, selectedNotes.length]);

  const canDelete = Boolean(selectedNote) || canDeleteMark || selectedMeasureNumbers.length > 0;
  const deleteTitle = canDeleteMark ? t('command.delete.mark') : selectedMeasureNumbers.length ? t('command.delete.measures') : t('command.delete.note');

  const selectedBarlineMeasureNumber = selectedMeasureNumbers[selectedMeasureNumbers.length - 1] ?? selectedMark?.measureNumber ?? null;
  const setBarlineAtSelection = useCallback((barline: BarlineKind) => {
    setBarline(barline, selectedBarlineMeasureNumber);
  }, [selectedBarlineMeasureNumber, setBarline]);

  useEffect(() => {
    if (commandCenterOpen || settingsOpen || newScoreDialogOpen || bugReportDialogOpen) return;
    if (typeof document === 'undefined') return;
    const shell = document.querySelector('.nex-app-shell');
    if (!shell) return;

    Array.from(shell.children).forEach((child) => {
      if (!(child instanceof HTMLElement)) return;
      if (child.hasAttribute('data-command-center-inerted')) return;
      if (!child.hasAttribute('inert') || child.getAttribute('aria-hidden') !== 'true') return;
      child.inert = false;
      child.removeAttribute('aria-hidden');
    });
  }, [bugReportDialogOpen, commandCenterOpen, newScoreDialogOpen, settingsOpen]);

  useEffect(() => {
    if (embedConfig.enabled || !xml || playbackState !== 'stopped' || noteInputMode) return;
    if (importLifecycle.deferred && !['debugGridReady', 'midiReady'].includes(importLifecycle.phase)) return;
    let idleCallback: number | null = null;
    let timeout: number | null = null;
    let left = false;
    const disarm = () => {
      if (timeout !== null) window.clearTimeout(timeout);
      if (idleCallback !== null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleCallback);
      timeout = null;
      idleCallback = null;
    };
    const stopListening = () => {
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
    };
    const preload = () => {
      stopListening();
      void preloadMidi(xml).then((ready) => {
        if (ready && !left) markMidiReady(xml);
      });
    };
    // A click or a key puts the work off until the user pauses again; it does not call it off.
    function arm() {
      disarm();
      timeout = window.setTimeout(() => {
        if (typeof window.requestIdleCallback === 'function') {
          idleCallback = window.requestIdleCallback(preload, { timeout: 2_000 });
        } else {
          preload();
        }
      }, 1_200);
    }
    window.addEventListener('pointerdown', arm, { passive: true });
    window.addEventListener('keydown', arm);
    arm();
    return () => {
      left = true;
      disarm();
      stopListening();
    };
  }, [embedConfig.enabled, importLifecycle.deferred, importLifecycle.phase, markMidiReady, noteInputMode, playbackState, preloadMidi, xml]);

  // The dialogs of the score are there before somebody asks for one.
  const hasOpenScore = Boolean(xml);
  useEffect(() => {
    if (!hasOpenScore || typeof window.requestIdleCallback !== 'function') return;
    const idle = window.requestIdleCallback(() => {
      for (const dialog of [InstrumentsDialog, PageSetupDialog, InsertBarsDialog, TransposeDialog, SelectMoreDialog]) void dialog.load().catch(() => {});
    }, { timeout: 5_000 });
    return () => window.cancelIdleCallback(idle);
  }, [hasOpenScore]);

  const focusInspectorTarget = useCallback((target: InspectorFocusTarget) => {
    setSidebarCollapsed(false);
    setWorkspaceTab('inspector');
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('nex-note:focus-inspector-field', { detail: { target } }));
    }, 0);
  }, []);

  const toggleInspectorPanel = useCallback(() => {
    if (!xml) return;
    if (sidebarCollapsed || workspaceTab !== 'inspector') {
      setSidebarCollapsed(false);
      setWorkspaceTab('inspector');
    } else {
      setSidebarCollapsed(true);
    }
  }, [sidebarCollapsed, workspaceTab, xml]);

  const focusEditPaletteSection = useCallback((section: EditPaletteSectionId) => {
    setPrintView(false);
    setLeftNotationSidebarCollapsed(false);
    // The palette is mounted only while the sidebar is open. It acknowledges the request by
    // cancelling the event; until then the request is repeated, so a command run with the sidebar
    // collapsed still opens its section.
    let attempts = 0;
    const request = () => {
      const unhandled = window.dispatchEvent(new CustomEvent('nex-note:focus-edit-palette-section', { detail: { section }, cancelable: true }));
      attempts += 1;
      if (unhandled && attempts < 40) window.setTimeout(request, 25);
    };
    window.setTimeout(request, 0);
  }, []);

  const dispatchScoreViewCommand = useCallback((action: ScoreViewCommandAction, viewMode?: ScoreViewModeCommand) => {
    window.dispatchEvent(new CustomEvent('nex-note:score-view-command', { detail: { action, viewMode } }));
  }, []);

  // Keyboard layout map (Chromium/Electron) for layout-aware shortcuts; refreshed on focus because
  // the user can switch input sources while the app runs.
  useEffect(() => {
    void refreshActiveKeyboardLayout();
    const onFocus = () => { void refreshActiveKeyboardLayout(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Tooltips and lists name the keys of the chosen preset.
  const [shownPreset, setShownPreset] = useState(0);
  useEffect(() => {
    const onPreset = () => {
      setKeySheet(null);
      setShownPreset((current) => current + 1);
    };
    window.addEventListener(KEYBOARD_PRESET_EVENT, onPreset);
    return () => window.removeEventListener(KEYBOARD_PRESET_EVENT, onPreset);
  }, []);

  const commandCenterActionsRef = useRef<CommandCenterAction[]>([]);
  /** Set while a command presses the key it stands for: neither a preset nor an own key may turn it into another. */
  const keyCommandRef = useRef(false);
  /** The line that the last key of a Sibelius preset wrote. */
  const lineKeyRef = useRef<'slur' | 'wedge' | null>(null);
  const pressKey = useCallback((init: KeyboardEventInit) => {
    keyCommandRef.current = true;
    try {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
    } finally {
      keyCommandRef.current = false;
    }
  }, []);

  // Global keyboard handler for note editing
  useEffect(() => {
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      // Escape first ends what is under way on the page (a range to click, the drag of an end) and leaves the selection.
      if (nativeEvent.key === 'Escape' && document.querySelector('[data-takes-escape]')) return;
      if (isCapturingKey()) return;
      // An open dialog or menu has the keys, also with the focus on one of its buttons.
      if (!keyCommandRef.current && (isDialogOpen() || isMenuOpen())) return;
      // A key somebody chose, or one the preset has for a command, goes before everything else, except where text is typed or a dialog is open.
      const fromCommand = keyCommandRef.current;
      const typing = isTextEntryTarget(nativeEvent.target as HTMLElement | null);
      if (!fromCommand) {
        const chord = chordOf(nativeEvent, getActiveKeyboardLayoutContext());
        const mine = chord && commandOfChord(chord, getOwnKeys(), 'nexnote');
        // The keypad layouts of Sibelius and Finale's letters for articulations go before the other keys of the preset. A focused button keeps its keys.
        const onControl = isFormControl(nativeEvent.target) && !/^F\d+$/.test(nativeEvent.key);
        const press = xml && !mine && !typing && !onControl ? pressOnSheet(getActiveKeyboardPreset(), getKeySheet(), nativeEvent) : null;
        if (press) {
          nativeEvent.preventDefault();
          nativeEvent.stopImmediatePropagation();
          if (nativeEvent.repeat) return;
          setKeySheet(press.sheet);
          const wanted = 'command' in press ? commandCenterActionsRef.current.find((entry) => entry.id === press.command) : undefined;
          if (wanted && !wanted.disabled) wanted.onRun();
          return;
        }
        // Sibelius: Space after S or H makes the slur or hairpin a note longer.
        const line = lineKeyRef.current;
        if (nativeEvent.key === ' ' && line && !mine && !typing && !onControl && !noteInputMode && !chord?.includes('Cmd') && moveLineEnd(line, nativeEvent.shiftKey ? -1 : 1)) {
          nativeEvent.preventDefault();
          nativeEvent.stopImmediatePropagation();
          return;
        }
        if (nativeEvent.key !== 'Shift') lineKeyRef.current = null;
        const own = mine || (chord && commandOfChord(chord, getOwnKeys()));
        const action = own ? commandCenterActionsRef.current.find((entry) => entry.id === own) : undefined;
        // With Cmd/Ctrl a key is a command in a text field too; without it, it is a letter there, and a note on the piano keys.
        const command = nativeEvent.metaKey || nativeEvent.ctrlKey || /^F\d+$/.test(nativeEvent.key);
        if (action && (command || (!typing && !(stepInputKeyboardMode && !nativeEvent.altKey)))) {
          nativeEvent.preventDefault();
          nativeEvent.stopImmediatePropagation();
          // One press, one time: a key held a moment too long would insert a row of bars.
          if (!action.disabled && !nativeEvent.repeat) action.onRun();
          return;
        }
      }
      // A Sibelius or Finale preset turns the pressed key into Nex Note's key for the same action.
      const e = fromCommand ? nativeEvent : applyKeyboardPreset(nativeEvent);
      if (e.key === NO_KEY.key && e !== nativeEvent) {
        nativeEvent.preventDefault();
        nativeEvent.stopImmediatePropagation();
        return;
      }
      const metaKey = e.metaKey || e.ctrlKey;
      if (!fromCommand && !typing && !metaKey && !e.altKey && e.key !== 'Shift' && getActiveKeyboardPreset().startsWith('sibelius')) {
        lineKeyRef.current = e.key === '<' || e.key === '>' ? 'wedge' : e.key === 's' ? 'slur' : null;
      }
      // Letters follow the printed key (QWERTZ Z/Y); see src/score-input/keyboard-layout.ts.
      const letter = shortcutLetter(e);
      const historyShortcut = resolveKeyboardHistoryShortcut(e);
      const isKeyK = letter === 'K';
      const isKeyT = letter === 'T';
      const isKeyM = letter === 'M';
      const isKeyC = letter === 'C';
      const target = e.target as HTMLElement | null;
      // Typing in the chat or an inspector field; a focused <select> or listbox also owns its keys.
      const isTypingField = isTypingTarget(target);
      const isTextEntry = isTextEntryTarget(target);
      if (
        microphoneInputEnabled
        && e.altKey
        && !metaKey
        && !e.shiftKey
        && isKeyC
        && !isTextEntry
      ) {
        e.preventDefault();
        e.stopPropagation();
        selectMicrophoneDetectionMode(nextMicrophoneDetectionMode(
          microphoneDetectionMode,
          microphoneInputProfile,
        ));
        return;
      }
      const workspaceShortcut = resolveWorkspaceShortcut({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        isTextEntry,
      });
      if (workspaceShortcut) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (workspaceShortcut === 'show-shortcuts') {
          setShortcutsOnlyMode(true);
          setCommandCenterOpen(true);
        } else if (workspaceShortcut === 'toggle-inspector') {
          toggleInspectorPanel();
        } else if (xml && !printView) {
          setLeftNotationSidebarCollapsed((collapsed) => !collapsed);
        }
        recordBugReportEvent('workspace', 'workspace-shortcut', { source: 'keyboard', action: workspaceShortcut });
        return;
      }
      // Keys typed into the inline-entry popover belong to it.
      if (target?.closest?.('[data-testid="inline-entry-popover"]')) return;
      // Inline entry at the caret or selection (K4 to K6 in docs/note-entry-mastery-ledger.md).
      const inlineEntryKind = xml && selectedNote && !isTextEntry && !printView ? resolveInlineEntryShortcut(e, letter) : null;
      if (inlineEntryKind && inlineEntryKind !== 'chord') {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        setCommandCenterOpen(false);
        window.dispatchEvent(new CustomEvent('nex-note:open-inline-entry', { detail: { kind: inlineEntryKind } }));
        recordBugReportEvent('workspace', 'open-inline-entry', { source: 'keyboard', kind: inlineEntryKind });
        return;
      }
      if (metaKey && isKeyK) {
        e.preventDefault();
        e.stopPropagation();
        if (xml && selectedNote && !e.shiftKey && !e.altKey) {
          setCommandCenterOpen(false);
          window.dispatchEvent(new CustomEvent('nex-note:focus-inline-chord-symbol'));
          recordBugReportEvent('workspace', 'focus-inline-chord-symbol', {
            source: 'keyboard',
          });
        } else {
          setCommandCenterOpen(true);
          recordBugReportEvent('workspace', 'open-command-center', {
            source: 'keyboard',
          });
        }
        return;
      }
      // Leave Space and Escape to the start screen buttons and popovers.
      if (!xml) return;
      // Cmd/Ctrl+T and +M jump to an inspector field, but not out of a field the user types in
      // (macOS text fields use Ctrl+T to swap letters).
      if (xml && metaKey && !e.shiftKey && !e.altKey && isKeyT && !isTypingField) {
        e.preventDefault();
        e.stopPropagation();
        focusInspectorTarget('staff-text');
        recordBugReportEvent('workspace', 'focus-inspector-text', {
          source: 'keyboard',
          target: 'staff-text',
        });
        return;
      }
      if (xml && metaKey && !e.shiftKey && !e.altKey && isKeyM && !isTypingField) {
        e.preventDefault();
        e.stopPropagation();
        focusInspectorTarget('rehearsal-mark');
        recordBugReportEvent('workspace', 'focus-inspector-text', {
          source: 'keyboard',
          target: 'rehearsal-mark',
        });
        return;
      }
      if (!getNexNoteElectronApi() && !isTypingField && historyShortcut === 'undo') {
        e.preventDefault();
        e.stopPropagation();
        recordBugReportEvent('commands', 'undo');
        undo();
        return;
      }
      if (!getNexNoteElectronApi() && !isTypingField && historyShortcut === 'redo') {
        e.preventDefault();
        e.stopPropagation();
        recordBugReportEvent('commands', 'redo');
        redo();
        return;
      }
      if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && xml && !isTypingField) {
        e.preventDefault();
        const box = document.querySelector('[data-testid="score-viewport"]')?.getBoundingClientRect();
        const caret = document.querySelector('[data-testid="note-input-caret"], [data-selected-note="true"]')?.getBoundingClientRect();
        if (box) setContextMenuAt(caret ? { x: caret.right, y: caret.bottom } : { x: box.left + box.width / 3, y: box.top + box.height / 3 });
        return;
      }
      if (e.key === ' ' && !ownsSpaceKey(target, listUsedWithMouseRef.current)) {
        e.preventDefault();
        if (e.repeat) return;
        if (playbackState === 'playing') pause();
        else {
          if (!xml) return;
          // Start at the active note when playback is stopped, or when the selection moved since the
          // playback started (e.g. arrow-key navigation while paused); otherwise resume where paused.
          const startNote = activePlaybackNoteRef.current;
          const startKey = playbackStartNoteKeyRef.current;
          const noteKey = startNote ? playbackNoteKey(startNote) : null;
          const fromNote = startNote && (playbackState === 'stopped' || noteKey !== startKey) ? startNote : null;
          probeMark('press');
          void (async () => {
            if (!await prepareToPlay(xml)) return;
            markMidiReady(xml);
            playbackStartNoteKeyRef.current = noteKey;
            if (fromNote) await startFromNote(fromNote);
            else await play();
          })();
        }
        return;
      }
      // Measures selected with the mouse hold no note selection, which is all
      // the note editor's Delete knows about; clear them here.
      if (
        (e.key === 'Delete' || e.key === 'Backspace')
        && !isTextEntry
        && !printView
        && !metaKey
        && !e.ctrlKey
        && !e.altKey
        && !selectedNote
        && selectedNotes.length === 0
        && shownMeasureNumbersRef.current.length > 0
      ) {
        e.preventDefault();
        e.stopPropagation();
        clearSelectedMeasures();
        return;
      }
      handleKeyDown(e);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [
    stepInputKeyboardMode,
    clearSelectedMeasures,
    selectedNotes,
    focusInspectorTarget,
    handleKeyDown,
    moveLineEnd,
    noteInputMode,
    printView,
    toggleInspectorPanel,
    markMidiReady,
    microphoneDetectionMode,
    microphoneInputProfile,
    microphoneInputEnabled,
    pause,
    play,
    playbackState,
    prepareToPlay,
    redo,
    selectMicrophoneDetectionMode,
    startFromNote,
    undo,
    xml,
  ]);

  // The write path to the library: every change of the open score goes through `scoreAutosave`, and
  // nothing is called saved before the library has written it. The .nxn project folder gets a copy.
  const openDocumentRef = useRef({ xml, coreDocument, session, sourceMusicXml, nativeProjectCacheEnabled });
  openDocumentRef.current = { xml, coreDocument, session, sourceMusicXml, nativeProjectCacheEnabled };
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const scoreIdentityRef = useRef<{ id: string; name: string } | null>(null);
  scoreIdentityRef.current = currentScoreId && filename ? { id: currentScoreId, name: filename } : null;
  const [scoreAutosave] = useState(() => new ScoreAutosave({
    write: async ({ id, name, xml: music }) => {
      const directory = nxnProjectDirectoryRef.current;
      const open = openDocumentRef.current;
      const copy = directory && open.nativeProjectCacheEnabled && open.coreDocument && open.xml === music
        ? { document: open.coreDocument, session: open.session, sourceMusicXml: open.sourceMusicXml || music }
        : null;
      await saveLibraryScore({ id, name, xml: music, nativeName: copy ? buildNxnFilename(name) : undefined });
      if (!directory || !copy) return;
      try {
        await writeNxnProjectFile(directory, name, copy);
        setNxnProjectDirectoryLabel(formatNxnProjectDirectoryLabel(directory));
      } catch (error) {
        // The library has the music; only the additional copy is missing.
        setScoreOpenStatus(t('status.nxnCopyFailed', { reason: String(error) }));
      }
    },
    onStateChange: (state) => setSaveState(state),
  }));

  const { ask, dialog: appDialog } = useAppDialog();

  /** The open score in the format of a file the user chose. */
  const buildScoreFile = useCallback(async (format: string): Promise<string | Uint8Array> => {
    const open = openDocumentRef.current;
    if (format === 'nxn' && open.coreDocument) {
      const project = createNxnFile({ document: open.coreDocument, session: open.session, sourceMusicXml: open.sourceMusicXml || open.xml });
      return JSON.stringify(project, null, 2);
    }
    const music = withBarNumbersOfFile(open.xml);
    return format === 'mxl' ? packMxl(music) : music;
  }, []);

  /** Desktop app: ask where to save and write the file. Null when the user cancels. */
  const saveToChosenFile = useCallback(async (suggestedName: string, currentFile?: LibraryScoreFile) => {
    const electron = getNexNoteElectronApi();
    if (!electron?.chooseScoreFile || !electron.writeScoreFile) return null;
    const chosen = await electron.chooseScoreFile({ suggestedName, format: currentFile?.format, fileId: currentFile?.id });
    if (!chosen.ok) return null;
    const result = await electron.writeScoreFile(chosen.fileId, await buildScoreFile(chosen.format));
    if (!result.ok) throw new Error(t('saveAs.fileFailed', { name: chosen.name }));
    return { id: chosen.fileId, name: chosen.name, format: chosen.format } satisfies LibraryScoreFile;
  }, [buildScoreFile, t]);

  /**
   * Before the open score goes away: store what is not stored, and ask only when that fails.
   * True when the score may go.
   */
  const mayLeaveScore = useCallback(async (): Promise<boolean> => {
    if (await scoreAutosave.flush()) return true;
    const identity = scoreIdentityRef.current;
    // Music of a score that is closed already keeps being tried in the background.
    if (!identity) return true;
    const answer = await ask({
      title: t('unsaved.title', { name: identity.name }),
      body: t('unsaved.body'),
      actions: [
        { id: 'discard', label: t('unsaved.discard'), kind: 'danger' },
        { id: 'cancel', label: t('dialog.cancel') },
        { id: 'file', label: t('unsaved.file'), kind: 'primary' },
      ],
    });
    if (!answer) return false;
    if (answer.action === 'file') {
      if (getNexNoteElectronApi()?.chooseScoreFile) {
        try {
          if (!(await saveToChosenFile(identity.name))) return false;
        } catch (error) {
          setImportError(error instanceof Error ? error.message : String(error));
          return false;
        }
      } else {
        const music = new Blob([withBarNumbersOfFile(openDocumentRef.current.xml)], { type: 'application/vnd.recordare.musicxml+xml' });
        try {
          // Closed without a choice: the music is nowhere but here, so the score stays open.
          if (!(await deliverFile(music, `${identity.name.replace(/\.[^.]+$/, '')}.musicxml`))) return false;
        } catch (error) {
          setImportError(error instanceof Error ? error.message : String(error));
          return false;
        }
      }
    }
    scoreAutosave.discard(identity.id);
    return true;
  }, [ask, saveToChosenFile, scoreAutosave, t]);
  const mayLeaveScoreRef = useRef(mayLeaveScore);
  mayLeaveScoreRef.current = mayLeaveScore;

  useEffect(() => {
    if (embedConfig.enabled) return;
    const electron = getNexNoteElectronApi();
    if (electron?.onCloseRequest) return electron.onCloseRequest(() => mayLeaveScoreRef.current());
    // A browser asks with a text of its own, and only when the last write has failed: a write that is
    // under way finishes without the page.
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const failed = scoreAutosave.state === 'failed';
      void scoreAutosave.flush();
      if (failed) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [embedConfig.enabled, scoreAutosave]);

  const handleProjectFolder = useCallback(async () => {
    const cancel = { id: 'cancel', label: t('dialog.cancel') };
    if (!supportsNxnProjectDirectoryStorage()) {
      await ask({ title: t('projectFolder.title'), body: t('projectFolder.unsupported'), actions: [{ ...cancel, kind: 'primary' }] });
      return;
    }
    const saved = nxnProjectDirectoryRef.current;
    const allowed = saved ? await hasNxnProjectDirectoryPermission(saved).catch(() => false) : false;
    const name = formatNxnProjectDirectoryLabel(saved);
    const answer = await ask({
      title: t('projectFolder.title'),
      body: !saved ? t('projectFolder.none') : t(allowed ? 'projectFolder.current' : 'projectFolder.reconnect', { name }),
      actions: [
        cancel,
        ...(saved ? [{ id: 'stop', label: t('projectFolder.stop') }] : []),
        { id: 'choose', label: t('projectFolder.choose'), kind: saved && !allowed ? 'plain' as const : 'primary' as const },
        ...(saved && !allowed ? [{ id: 'allow', label: t('projectFolder.allow'), kind: 'primary' as const }] : []),
      ],
    });
    if (!answer) return;
    try {
      let handle: FileSystemDirectoryHandle | null = null;
      if (answer.action === 'stop') await clearSavedNxnProjectDirectoryHandle();
      else if (answer.action === 'allow') handle = saved && await ensureNxnProjectDirectoryPermission(saved) ? saved : null;
      else handle = await chooseNxnProjectDirectoryHandle();
      if (!handle && answer.action !== 'stop') return;
      nxnProjectDirectoryRef.current = handle;
      setNxnProjectDirectoryLabel(formatNxnProjectDirectoryLabel(handle));
      setNativeProjectCacheEnabled(Boolean(handle));
    } catch (error) {
      // Closing the folder dialog is an answer, not an error.
      if ((error as { name?: string })?.name !== 'AbortError') setImportError(t('projectFolder.failed'));
    }
  }, [ask, t]);

  /** Set while a version from another device takes the place of the open score; what is written meanwhile waits here. */
  const replacingOpenRef = useRef<{ music: string | null } | null>(null);
  const lastEditAtRef = useRef(0);
  offerToLibraryRef.current = (music) => {
    lastEditAtRef.current = Date.now();
    if (replacingOpenRef.current) {
      replacingOpenRef.current.music = music;
      return;
    }
    // While another score is being loaded the identity is null; the load offers its music itself.
    if (music && scoreIdentityRef.current) scoreAutosave.offer({ ...scoreIdentityRef.current, xml: music });
  };

  useEffect(() => {
    if (embedConfig.enabled) return;
    void (async () => {
      await hydrateLibrary();
      const electron = getNexNoteElectronApi();
      if (!electron?.formerLibraries) return;
      await addFormerLibrary(await electron.formerLibraries());
      await electron.formerLibrariesStored?.();
    })().catch((error) => {
      console.error('The score library could not be read:', error);
    });
  }, [embedConfig.enabled]);

  useEffect(() => {
    const flush = () => { void scoreAutosave.flush(); };
    const onVisibilityChange = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush();
    };
  }, [scoreAutosave]);

  const handleXmlFileLoaded = useCallback((newXml: string, name: string, options: { cacheNativeProject?: boolean } = {}) => {
    const deferred = shouldDeferImportPipeline(newXml);
    const startedAt = performance.now();
    setImportLifecycle({
      phase: 'received',
      xml: newXml,
      filename: name,
      deferred,
      startedAt,
      osmdRenderedAt: null,
    });
    setScoreOpenStatus(t('status.renderingScore'));
    setNativeProjectCacheEnabled(Boolean(options.cacheNativeProject));
    setLeftNotationSidebarCollapsed(initialLeftNotationSidebarCollapsed && !roomyWindowRef.current);
    setSidebarCollapsed(initialWorkspaceCollapsed && !roomyWindowRef.current);
    const saved = { id: resolveLibraryScoreId({ name, xml: newXml, written: () => buildDocumentState(newXml).xml }), name };
    scoreAutosave.offer({ ...saved, xml: newXml });
    void scoreAutosave.flush();
    scoreIdentityRef.current = null;
    loadXml(newXml, { deferCoreHydration: deferred });
    resetInputVoice();
    setImportLifecycle((current) => current.xml === newXml
      ? { ...current, phase: deferred ? 'parsedXml' : 'coreBuilt' }
      : current
    );
    if (deferred) {
      void waitForUiPaint().then(() => {
        if (!hydrateCurrentXml(newXml)) return;
        setImportLifecycle((current) => current.xml === newXml
          ? { ...current, phase: 'coreBuilt' }
          : current
        );
      });
    }
    setFilename(name);
    setCurrentScoreId(saved.id);
    resetTempo();
    setMixerState(readMixer(saved.id));
    openMidiRouting(saved.id);
    setBenchmarkResults([]);
    setSuiteResults([]);
    setLastOperations([]);
    stop();
    recordBugReportEvent('workspace', 'file-loaded', {
      filename: name,
      scoreId: saved.id,
      measures: (newXml.match(/<measure\b/g) ?? []).length,
      format: 'xml',
    });
    return saved;
  }, [hydrateCurrentXml, initialLeftNotationSidebarCollapsed, initialWorkspaceCollapsed, loadXml, scoreAutosave, stop, t]);

  const handleEmbeddedXmlLoaded = useCallback((newXml: string, name: string) => {
    const deferred = shouldDeferImportPipeline(newXml);
    const startedAt = performance.now();
    setImportLifecycle({
      phase: 'received',
      xml: newXml,
      filename: name,
      deferred,
      startedAt,
      osmdRenderedAt: null,
    });
    setNativeProjectCacheEnabled(false);
    scoreIdentityRef.current = null;
    loadXml(newXml, { deferCoreHydration: deferred });
    resetInputVoice();
    setImportLifecycle((current) => current.xml === newXml
      ? { ...current, phase: deferred ? 'parsedXml' : 'coreBuilt' }
      : current
    );
    if (deferred) {
      void waitForUiPaint().then(() => {
        if (!hydrateCurrentXml(newXml)) return;
        setImportLifecycle((current) => current.xml === newXml
          ? { ...current, phase: 'coreBuilt' }
          : current
        );
      });
    }
    setFilename(name);
    setCurrentScoreId(null);
    resetTempo();
    setMixerState(readMixer(null));
    openMidiRouting(null);
    setBenchmarkResults([]);
    setSuiteResults([]);
    setLastOperations([]);
    stop();
    recordBugReportEvent('workspace', 'embed-loaded', {
      filename: name,
      entryId: embedConfig.entryId,
      measures: (newXml.match(/<measure\b/g) ?? []).length,
      format: 'xml',
    });
  }, [embedConfig.entryId, hydrateCurrentXml, loadXml, stop]);
  // The embed boot effect must not be cancelled when this callback changes identity
  // mid-fetch (its one-shot guard would then never retry), so it reads the latest via a ref.
  const handleEmbeddedXmlLoadedRef = useRef(handleEmbeddedXmlLoaded);
  handleEmbeddedXmlLoadedRef.current = handleEmbeddedXmlLoaded;

  useEffect(() => {
    const target = window as typeof window & {
      __NEX_NOTE_E2E_LOAD_XML__?: (nextXml: string, nextFilename?: string) => void;
    };
    target.__NEX_NOTE_E2E_LOAD_XML__ = (nextXml, nextFilename = 'score.musicxml') => {
      handleXmlFileLoaded(nextXml, nextFilename);
    };
    return () => {
      delete target.__NEX_NOTE_E2E_LOAD_XML__;
    };
  }, [handleXmlFileLoaded]);

  useEffect(() => {
    if (!embedConfig.enabled || embedBootAttemptedRef.current || e2eBootRef.current || xml) return;

    let cancelled = false;
    embedBootAttemptedRef.current = true;

    async function bootEmbed() {
      setEmbedStartup({ phase: 'fetching', message: '' });
      try {
        const response = await fetch(embedConfig.dataUrl, {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data?.success || typeof data.xml !== 'string' || !data.xml.trim()) {
          throw new Error(typeof data?.error === 'string' ? data.error : 'Embedded score data did not include MusicXML.');
        }
        if (cancelled) return;
        e2eBootRef.current = true;
        const embeddedFilename = typeof data.filename === 'string' && data.filename.trim()
          ? data.filename.trim()
          : typeof data.title === 'string' && data.title.trim()
            ? `${data.title.trim()}.musicxml`
            : `${embedConfig.entryId || 'embedded-score'}.musicxml`;
        setEmbedStartup({ phase: 'loading', message: '' });
        handleEmbeddedXmlLoadedRef.current(data.xml, embeddedFilename);
        setEmbedStartup({ phase: 'rendering', message: '' });
      } catch (error) {
        if (!cancelled) {
          setEmbedStartup({
            phase: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    void bootEmbed();
    return () => {
      cancelled = true;
      // React may tear the effect down mid-fetch (Strict Mode, a Suspense boundary hiding and
      // re-showing the tree). The in-flight result is then discarded, so allow the re-run to fetch.
      if (!e2eBootRef.current) embedBootAttemptedRef.current = false;
    };
  }, [embedConfig.dataUrl, embedConfig.enabled, embedConfig.entryId, xml]);

  const handleNxnFileLoaded = useCallback((fileData: Awaited<ReturnType<typeof readNxnFile>>, name: string, options: { cacheNativeProject?: boolean } = {}) => {
    setScoreOpenStatus(t('status.renderingScore'));
    const nativeName = buildNxnFilename(name);
    setNativeProjectCacheEnabled(Boolean(options.cacheNativeProject));
    // The edited document is the music of a project file; its source MusicXML is the import it began with.
    scoreIdentityRef.current = null;
    const loaded = loadFromNxn(fileData);
    const saved = { id: resolveLibraryScoreId({ name: nativeName, xml: loaded.xml }), name: nativeName };
    scoreAutosave.offer({ ...saved, xml: loaded.xml });
    void scoreAutosave.flush();
    setFilename(nativeName);
    setCurrentScoreId(saved.id);
    resetTempo();
    setMixerState(readMixer(saved.id));
    openMidiRouting(saved.id);
    setBenchmarkResults([]);
    setSuiteResults([]);
    setLastOperations([]);
    stop();
    recordBugReportEvent('workspace', 'file-loaded', {
      filename: name,
      scoreId: saved.id,
      measures: fileData.document.score.parts[0]?.staves[0]?.measures.length ?? 0,
      format: 'nxn',
    });
    return saved;
  }, [loadFromNxn, scoreAutosave, stop, t]);

  // A list used with the mouse gives the keys back to the score after a choice; with Tab it keeps them.
  // (`:focus-visible` cannot tell: the browser sets it with the first key pressed in the list.)
  useEffect(() => {
    const press = ({ target }: Event) => {
      listUsedWithMouseRef.current = target instanceof Element ? target.closest('select') : null;
    };
    const focus = ({ target }: Event) => {
      if (target !== listUsedWithMouseRef.current) listUsedWithMouseRef.current = null;
    };
    const release = ({ target }: Event) => {
      const list = listUsedWithMouseRef.current;
      if (list && target === list && !list.closest('[role="dialog"]')) list.blur();
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('change', release);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('change', release);
    };
  }, []);

  useEffect(() => {
    if (e2eBootRef.current || xml) return;
    const boot =
      (window as typeof window & {
        __NEX_NOTE_E2E_BOOT__?: { xml?: string; filename?: string };
      }).__NEX_NOTE_E2E_BOOT__
      ?? (() => {
        const chunked = readChunkedE2EBootPayload();
        if (chunked?.xml) return chunked;
        try {
          const raw = localStorage.getItem('nex-note:e2e-boot');
          return raw ? JSON.parse(raw) as { xml?: string; filename?: string } : null;
        } catch {
          return null;
        }
      })();
    if (!boot?.xml) return;
    e2eBootRef.current = true;
    handleXmlFileLoaded(boot.xml, boot.filename ?? 'score.musicxml');
    try {
      if ('cleanup' in boot && typeof boot.cleanup === 'function') boot.cleanup();
      localStorage.removeItem('nex-note:e2e-boot');
    } catch {}
    delete (window as typeof window & {
      __NEX_NOTE_E2E_BOOT__?: { xml?: string; filename?: string };
    }).__NEX_NOTE_E2E_BOOT__;
  }, [handleXmlFileLoaded, xml]);

  const handleOpenNewScoreDialog = useCallback((initialTab: DialogTab = 'instruments') => {
    setNewScoreInitialTab(initialTab);
    setNewScoreDialogOpen(true);
  }, []);

  const handleOpenTemplateDialog = useCallback(() => {
    handleOpenNewScoreDialog('templates');
  }, [handleOpenNewScoreDialog]);

  const handleCreateNewScore = useCallback(async (draft: NewScoreDraft) => {
    if (!(await mayLeaveScore())) return false;
    const xml = createNewScoreXml(draft, locale);
    handleXmlFileLoaded(xml, buildNewScoreFilename(draft.title));
    setPrintView(false);
    setWorkspaceTab('assistant');
    setLeftNotationSidebarCollapsed(initialLeftNotationSidebarCollapsed && !roomyWindowRef.current);
    setSidebarCollapsed(initialWorkspaceCollapsed && !roomyWindowRef.current);
    setNewScoreDialogOpen(false);
    return true;
  }, [handleXmlFileLoaded, initialLeftNotationSidebarCollapsed, initialWorkspaceCollapsed, mayLeaveScore]);

  const handleStartBlankScore = useCallback(() => {
    const draft = createDefaultNewScoreDraft();
    draft.instrumentIds = ['piano'];
    setPendingAutoNoteInput(true);
    void handleCreateNewScore(draft);
  }, [handleCreateNewScore]);

  useEffect(() => {
    if (!pendingAutoNoteInput || !xml) return;
    setPendingAutoNoteInput(false);
    if (!noteInputMode) toggleNoteInput();
  }, [noteInputMode, pendingAutoNoteInput, toggleNoteInput, xml]);

  const handleSelectedFiles = useCallback(async (selectedFiles: File[]) => {
    const receivedFiles = selectedFiles.filter(Boolean);
    if (receivedFiles.length === 0) return;

    const isMultiImageImport = receivedFiles.length > 1;
    const files = isMultiImageImport ? sortScoreImagePages(receivedFiles) : receivedFiles;
    const file = files[0];
    if (!file) return;
    const originalFilename = isMultiImageImport ? getBrowserImageBatchName(files) : file.name;
    // Saving the open score and looking up the project folder come first: say at once that the file arrived.
    setImportError('');
    setImportStatus(t('start.opening', { name: originalFilename }));
    if (!(await mayLeaveScore())) {
      setImportStatus('');
      return;
    }

    const originalSize = totalFileSize(files);
    // A question about the open score is over by now: from here on the time counts.
    openingRef.current.start(openingKind(file.name, isMultiImageImport || isImageFilename(file.name)), originalSize);
    let failed = false;
    const originalType = isMultiImageImport ? 'image/page-set' : file.type;

    recordBugReportEvent('workspace', 'import-file:start', {
      filename: originalFilename,
      filenames: isMultiImageImport ? files.map((entry) => entry.name) : undefined,
      size: originalSize,
      type: originalType,
      pageCount: isMultiImageImport ? files.length : undefined,
    });

    try {
      setImportError('');
      if (isMultiImageImport && files.some((entry) => !isImageFilename(entry.name))) {
        throw new Error(t('start.imagesOnly'));
      }

      const isMidiImport = !isMultiImageImport && isMidiFilename(file.name);
      const isImageImport = isMultiImageImport || isImageFilename(file.name);
      const projectDirectory = await getImportProjectDirectory();
      const projectDirectoryLabel = projectDirectory ? formatNxnProjectDirectoryLabel(projectDirectory) : '';
      setImportStatus(isMidiImport
        ? t('start.midi')
        : isMultiImageImport
          ? t('start.pages', { count: files.length })
          : isImageImport
            ? t('start.image')
          : t('start.import'));

      if (!isMultiImageImport && isNxnFilename(file.name)) {
        const data = await readNxnFile(file);
        const saved = handleNxnFileLoaded(data, file.name, { cacheNativeProject: Boolean(projectDirectory) });
        if (projectDirectory) {
          await writeNxnProjectFile(projectDirectory, saved.name, {
            document: data.document,
            session: data.session,
            sourceMusicXml: data.sourceMusicXml,
          });
          setScoreOpenStatus(t('status.savingIn', { name: buildNxnFilename(file.name), folder: projectDirectoryLabel }));
        }
        addRecentFile(file.name, file.size, {
          libraryScoreId: saved.id,
          importedName: saved.name,
        });
        recordBugReportEvent('workspace', 'import-file:success', {
          originalFilename: file.name,
          importedFilename: saved.name,
          format: 'nxn',
        });
        return;
      }

      if (!isMultiImageImport && isLegacyXmlFilename(file.name)) {
        const xmlText = await file.text();
        // An empty or damaged file is turned away before the open score is given up for it.
        if (!isScoreXml(xmlText)) throw new Error(t('import.damaged', { name: file.name }));
        const saved = handleXmlFileLoaded(xmlText, file.name, { cacheNativeProject: Boolean(projectDirectory) });
        if (projectDirectory) {
          setScoreOpenStatus(t('status.savingIn', { name: buildNxnFilename(file.name), folder: projectDirectoryLabel }));
        }
        addRecentFile(file.name, file.size, {
          libraryScoreId: saved.id,
          importedName: saved.name,
        });
        recordBugReportEvent('workspace', 'import-file:success', {
          originalFilename: file.name,
          importedFilename: file.name,
          format: 'xml',
        });
        return;
      }

      // Read in the app, so it works on the iPad too.
      if (!isMultiImageImport && isAbcFilename(file.name)) {
        const abc = await file.text();
        const tune = (() => { try { return abcToMusicXml(abc); } catch { return null; } })();
        if (!tune) throw new Error(t('import.notAbc', { name: file.name }));
        const saved = handleXmlFileLoaded(tune.xml, file.name, { cacheNativeProject: Boolean(projectDirectory) });
        addRecentFile(file.name, file.size, { libraryScoreId: saved.id, importedName: saved.name });
        if (tune.unevenBars.length) void ask({ title: t('abcText.label'), body: t('abcText.uneven', { bars: tune.unevenBars.join(', ') }), actions: [{ id: 'ok', label: t('abcText.ok'), kind: 'primary' }] });
        recordBugReportEvent('workspace', 'import-file:success', { originalFilename: file.name, importedFilename: file.name, format: 'abc' });
        return;
      }

      const form = new FormData();
      if (isMultiImageImport) {
        for (const imagePage of files) {
          form.append('files', imagePage);
        }
        form.append('batchName', originalFilename);
      } else {
        form.append('file', file);
      }

      const res = await askServer('/api/convert-pdf', { method: 'POST', body: form });
      if (!res) {
        if (isMultiImageImport || !/\.mxl$/i.test(file.name)) throw new Error(t('import.needsComputer', { name: originalFilename }));
        const { xml: unpackedXml } = await extractXmlFromMxl(await file.arrayBuffer());
        if (!isScoreXml(unpackedXml)) throw new Error(t('import.damaged', { name: file.name }));
        const saved = handleXmlFileLoaded(unpackedXml, file.name, { cacheNativeProject: Boolean(projectDirectory) });
        addRecentFile(file.name, file.size, { libraryScoreId: saved.id, importedName: saved.name });
        recordBugReportEvent('workspace', 'import-file:success', { originalFilename: file.name, importedFilename: file.name, format: 'mxl' });
        return;
      }
      const text = await res.text();
      const data = text
        ? (() => {
            try {
              return JSON.parse(text);
            } catch {
              return { error: text };
            }
          })()
        : {};
      if (!res.ok) {
        const missingTool = readMissingToolPayload(data);
        if (missingTool) {
          throw new Error(t('import.missingTool', { tool: missingTool.toolName, url: missingTool.downloadUrl }));
        }
        if (data.reason === 'musescore-stopped') throw new Error(t('import.converterStopped', { name: file.name }));
        if (data.reason === 'musescore-timeout') throw new Error(t('import.converterTimeout', { name: file.name }));
        throw new Error(data.error ?? 'Upload failed');
      }

      let importedXml = data.xml as string;
      const importedFilename = data.filename as string;
      const midiAnalysis = data.midiAnalysis;
      const importFormat: ImportSourceFormat = isMultiImageImport
        ? 'image'
        : getImportSourceFormat(file.name);

      if (isMidiImport && importedXml) {
        const analysisSummary = typeof midiAnalysis?.summary === 'string' ? midiAnalysis.summary : 'MIDI analysis complete.';
        setImportStatus(`${t('start.reconstruct')} ${analysisSummary}`);
        recordBugReportEvent('workspace', 'midi-ai-assist:start', {
          originalFilename: file.name,
          importedFilename,
          analysis: midiAnalysis ?? null,
        });

        const aiRes = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: '/midi-reconstruct rebuild readable notation and layout after MIDI import',
            xml: importedXml,
            provider: provider === 'benchmark' ? 'ollama' : provider,
            ollamaModel,
            aiSettings: aiProviderRequestSettings,
            sessionContext: {
              appLocale: locale,
              midiImport: midiAnalysis ?? null,
              taskState: {
                scoreKey: importedFilename,
              },
            },
            appLocale: locale,
          }),
        });
        const aiData = await aiRes.json().catch(() => ({}));
        if (aiRes.ok && typeof aiData.xml === 'string' && aiData.xml.trim() && !aiData.requiresConfirmation) {
          importedXml = aiData.xml;
          recordBugReportEvent('workspace', 'midi-ai-assist:success', {
            originalFilename: file.name,
            importedFilename,
            commandCount: Array.isArray(aiData.commands) ? aiData.commands.length : 0,
            workflow: aiData.workflow ?? null,
          });
        } else if (
          aiRes.ok
          && (aiData.workflow === 'layout-cleanup' || aiData.workflow === 'midi-reconstruct')
          && Array.isArray(aiData.commands)
          && aiData.commands.length > 0
        ) {
          const applyRes = await fetch('/api/apply-operations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              xml: importedXml,
              commands: aiData.commands,
            }),
          });
          const applied = await applyRes.json().catch(() => ({}));
          if (applyRes.ok && typeof applied.xml === 'string' && applied.xml.trim()) {
            importedXml = applied.xml;
            recordBugReportEvent('workspace', 'midi-ai-assist:success', {
              originalFilename: file.name,
              importedFilename,
              commandCount: applied.commands?.length ?? aiData.commands.length,
              workflow: aiData.workflow,
              appliedPreviewCommands: true,
            });
          } else {
            recordBugReportEvent('workspace', 'midi-ai-assist:skipped', {
              originalFilename: file.name,
              importedFilename,
              reason: applied.error ?? 'apply-layout-cleanup-failed',
            });
          }
        } else {
          recordBugReportEvent('workspace', 'midi-ai-assist:skipped', {
            originalFilename: file.name,
            importedFilename,
            reason: aiData.error ?? (aiData.requiresConfirmation ? 'requires-confirmation' : 'no-cleaned-xml'),
          });
        }
      }

      const saved = handleXmlFileLoaded(importedXml, importedFilename, { cacheNativeProject: Boolean(projectDirectory) });
      if (projectDirectory) {
        setScoreOpenStatus(t('status.savingIn', { name: buildNxnFilename(importedFilename), folder: projectDirectoryLabel }));
      }
      // The score opened, but not completely (for example only the first page of a PDF).
      const importWarnings = Array.isArray(data.warnings)
        ? data.warnings.filter((warning: unknown): warning is string => typeof warning === 'string')
        : [];
      if (importWarnings.length > 0) setImportError(importWarnings.join(' '));
      addRecentFile(originalFilename, originalSize, {
        libraryScoreId: saved.id,
        importedName: importedFilename,
      });
      recordBugReportEvent('workspace', 'import-file:success', {
        originalFilename,
        importedFilename,
        format: isMidiImport ? 'midi' : importFormat,
        pageCount: isMultiImageImport ? files.length : undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed = true;
      setImportError(message.replace(/^Error:\s*/, ''));
      recordBugReportEvent('workspace', 'import-file:failed', {
        filename: originalFilename,
        size: originalSize,
        type: originalType,
        pageCount: isMultiImageImport ? files.length : undefined,
        message,
      });
    } finally {
      if (failed) {
        openingRef.current.fail();
      } else {
        setImportStatus(t('opening.drawing'));
        openingRef.current.draw();
      }
    }
  }, [aiProviderRequestSettings, ask, getImportProjectDirectory, handleNxnFileLoaded, handleXmlFileLoaded, locale, mayLeaveScore, ollamaModel, provider, t]);

  const handleSelectedFile = useCallback(async (file: File) => {
    await handleSelectedFiles([file]);
  }, [handleSelectedFiles]);

  const openAbcText = useCallback((text: string) => {
    const title = /^\s*T:\s*(.+)$/m.exec(text)?.[1]?.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 80) || 'ABC';
    void handleSelectedFiles([new File([text], `${title}.abc`, { type: 'text/vnd.abc' })]);
  }, [handleSelectedFiles]);

  // A tune pasted on the start screen opens. Over an open score, pasting belongs to the notes.
  useEffect(() => {
    if (xml) return;
    const paste = (event: ClipboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.defaultPrevented || target?.closest('input, textarea, [contenteditable="true"]') || document.querySelector('[aria-modal="true"]')) return;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!looksLikeAbc(text)) return;
      event.preventDefault();
      openAbcText(text);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [openAbcText, xml]);

  // A file dropped anywhere opens, also over an open score: unhandled, the browser would leave the
  // app for the file (FB2). The start screen has a drop area of its own.
  const [fileOverWindow, setFileOverWindow] = useState(false);
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      const blocked = Boolean(document.querySelector('[aria-modal="true"]'));
      event.dataTransfer.dropEffect = blocked ? 'none' : 'copy';
      setFileOverWindow(!blocked);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setFileOverWindow(false);
    };
    const drop = (event: DragEvent) => {
      setFileOverWindow(false);
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      const files = Array.from(event.dataTransfer.files);
      if (files.length > 0 && !document.querySelector('[aria-modal="true"]')) void handleSelectedFiles(files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [handleSelectedFiles]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const electronApi = getNexNoteElectronApi();
    if (electronApi) {
      let chain = Promise.resolve();
      const stopNotices = electronApi.onOpenFileNotice?.(({ state, name }) => {
        if (state === 'reading') {
          setImportError('');
          setImportStatus(t('start.opening', { name }));
        } else {
          setImportStatus('');
          setImportError(t('import.unreadable', { name }));
        }
      });
      const stopFiles = electronApi.onOpenFile((payload) => {
        chain = chain.then(async () => {
          await handleSelectedFiles(filesFromElectronOpenPayload(payload));
        }).catch((error) => {
          setImportStatus('');
          setScoreOpenStatus(t('status.couldNotOpen', { name: getElectronOpenPayloadName(payload), reason: String(error) }));
        });
      });
      return () => {
        stopNotices?.();
        stopFiles();
      };
    }

    const target = window as typeof window & {
      __NEX_NOTE_OPEN_FILE__?: (payload: ElectronOpenPayload) => void;
      __NEX_NOTE_PENDING_OPEN_FILES__?: ElectronOpenPayload[];
    };
    let chain = Promise.resolve();
    const openPayload = (payload: ElectronOpenPayload) => {
      chain = chain.then(async () => {
        await handleSelectedFiles(filesFromElectronOpenPayload(payload));
      }).catch((error) => {
        setImportStatus('');
        setScoreOpenStatus(t('status.couldNotOpen', { name: getElectronOpenPayloadName(payload), reason: String(error) }));
      });
    };

    target.__NEX_NOTE_OPEN_FILE__ = openPayload;
    const pending = target.__NEX_NOTE_PENDING_OPEN_FILES__ ?? [];
    target.__NEX_NOTE_PENDING_OPEN_FILES__ = [];
    pending.forEach(openPayload);

    return () => {
      if (target.__NEX_NOTE_OPEN_FILE__ === openPayload) {
        delete target.__NEX_NOTE_OPEN_FILE__;
      }
    };
  }, [handleSelectedFiles, t]);

  /** True once the score is there; otherwise the window says why not. */
  const openLibraryScore = useCallback(async (score: LibraryScore) => {
    if (!(await mayLeaveScore())) return false;
    setScoreOpenStatus(`${t('library.opening')} ${score.name}…`);
    await waitForUiPaint();
    let storedXml: string | null = null;
    try {
      storedXml = await readLibraryScoreXml(score);
    } catch (error) {
      setScoreOpenStatus('');
      setImportError(t('library.unreadable', { name: score.name, reason: String(error) }));
      return false;
    }
    setImportError('');
    if (storedXml) {
      scoreIdentityRef.current = null;
      loadXml(storedXml);
      setFilename(score.name);
      setNativeProjectCacheEnabled(Boolean(nxnProjectDirectoryRef.current));
    } else {
      // Entries of older versions kept their music only in the .nxn project folder.
      try {
        const directory = nxnProjectDirectoryRef.current ?? await getSavedNxnProjectDirectoryHandle();
        if (!score.nativeName || !directory || !(await hasNxnProjectDirectoryPermission(directory))) {
          throw new Error('no project folder');
        }
        const nativeProject = await readNxnProjectFile(directory, score.nativeName);
        nxnProjectDirectoryRef.current = directory;
        setNxnProjectDirectoryLabel(formatNxnProjectDirectoryLabel(directory));
        scoreIdentityRef.current = null;
        loadFromNxn(nativeProject);
        setFilename(score.nativeName);
        setNativeProjectCacheEnabled(true);
      } catch {
        setScoreOpenStatus('');
        setImportError(score.nativeName
          ? t('library.noAccess', { name: score.nativeName })
          : t('library.notThere', { name: score.name }));
        return false;
      }
    }
    void touchLibraryScore(score.id).catch(() => {});
    setCurrentScoreId(score.id);
    resetTempo();
    setMixerState(readMixer(score.id));
    openMidiRouting(score.id);
    setBenchmarkResults([]);
    setSuiteResults([]);
    setWorkspaceTab('assistant');
    setLeftNotationSidebarCollapsed(initialLeftNotationSidebarCollapsed && !roomyWindowRef.current);
    setSidebarCollapsed(initialWorkspaceCollapsed && !roomyWindowRef.current);
    setLastOperations([]);
    stop();
    recordBugReportEvent('library', 'open-score', {
      scoreId: score.id,
      filename: score.name,
      format: score.nativeName ? 'nxn' : 'xml',
    });
    return true;
  }, [initialLeftNotationSidebarCollapsed, initialWorkspaceCollapsed, loadFromNxn, loadXml, mayLeaveScore, stop, t]);

  const scoreSync = useScoreSync({
    enabled: !embedConfig.enabled,
    beforeRun: () => scoreAutosave.flush(),
    open: {
      id: () => scoreIdentityRef.current?.id ?? null,
      // Not while somebody writes or listens.
      mayReplace: () => !scoreAutosave.hasUnwrittenMusic && Date.now() - lastEditAtRef.current > 3_000
        && playbackState !== 'playing' && !document.querySelector('[data-testid="handwriting-ink"]'),
      async replace({ name, xml: music }, store) {
        const identity = scoreIdentityRef.current;
        if (!identity) return store();
        const replacing: { music: string | null } = { music: null };
        replacingOpenRef.current = replacing;
        let stored = false;
        try {
          stored = await store();
        } finally {
          replacingOpenRef.current = null;
        }
        if (!stored || scoreIdentityRef.current?.id !== identity.id) {
          if (replacing.music) scoreAutosave.offer({ ...identity, xml: replacing.music });
          return stored;
        }
        // Written in the moment the other version came: it stays as a score of its own.
        if (replacing.music) await saveLibraryScore({ id: createRandomId(), name: identity.name, xml: replacing.music });
        scoreIdentityRef.current = { id: identity.id, name };
        clearSelection();
        loadXml(music);
        setFilename(name);
        showScoreStatusBriefly(t('sync.replaced', { name: withoutFileEnding(name) }));
        return true;
      },
    },
    onConflict: (names) => showScoreStatusBriefly(t('sync.conflict', { name: names.map(withoutFileEnding).join(', ') })),
  });

  const handleLibraryOpen = useCallback(async (score: LibraryScore) => { await openLibraryScore(score); }, [openLibraryScore]);

  const viewedPartName = coreDocument?.score.parts.find((part) => part.sourcePartId === viewedPartId)?.name ?? viewedPartId;
  const handleOpenExtractedPart = useCallback(async (partId: string, partName: string) => {
    if (!xml || !(await mayLeaveScore())) return;
    const extractedXml = extractPartMusicXml(xml, partId);
    const extractedName = buildExtractedPartFilename(filename || 'score.musicxml', partName);
    handleXmlFileLoaded(extractedXml, extractedName);
    setWorkspaceTab('inspector');
    recordBugReportEvent('workspace', 'open-extracted-part', {
      partId,
      partName,
      extractedName,
    });
  }, [filename, handleXmlFileLoaded, mayLeaveScore, xml]);

  const handlePrintViewToggle = useCallback(() => {
    setPrintAllParts(false);
    setPrintReadyXml(null);
    setPrintView((current) => !current);
    recordBugReportEvent('workspace', 'toggle-print-view');
  }, []);

  const handleStageOpen = useCallback(() => {
    if (!xml) return;
    if (noteInputMode) toggleNoteInput();
    setPrintView(false);
    setCommandCenterOpen(false);
    setStageZoom(Number(localStorage.getItem(STAGE_ZOOM_STORAGE_KEY)) || DEFAULT_STAGE_ZOOM);
    setStageOpen(true);
    // Asked for in the click or key itself; where the system refuses, the view fills the window.
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    recordBugReportEvent('workspace', 'open-stage-view');
  }, [noteInputMode, toggleNoteInput, xml]);
  const handleStageLeave = useCallback(() => {
    setStageOpen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);
  const handleStageZoom = useCallback((zoomPercent: number) => {
    setStageZoom(zoomPercent);
    localStorage.setItem(STAGE_ZOOM_STORAGE_KEY, String(zoomPercent));
  }, []);

  // A part that is gone has no say: its solo would silence all the others. Undo brings its settings back.
  const mixerParts = coreDocument?.score.parts.map((part) => part.id).join('\n');
  const heardMixer = useMemo(() => (mixerParts == null ? mixerState : ofParts(mixerState, mixerParts.split('\n'))), [mixerParts, mixerState]);
  useEffect(() => { setMixer(heardMixer); }, [heardMixer, setMixer]);
  useEffect(() => { if (currentScoreId) keepMixer(currentScoreId, heardMixer); }, [currentScoreId, heardMixer]);
  useEffect(() => { setMasterVolume(masterVolume); }, [masterVolume, setMasterVolume]);
  useEffect(() => { setPlayingStyle(playingStyle); }, [playingStyle, setPlayingStyle]);

  /** The view the score had before the layout mode showed its pages. */
  const viewBeforeLayoutRef = useRef<ScoreViewModeCommand | null>(null);
  const handleWorkspaceMode = useCallback((mode: WorkspaceMode) => {
    if (printView) handlePrintViewToggle();
    if (mode !== 'write' && noteInputMode) toggleNoteInput();
    if (mode === 'layout' && workspaceMode !== 'layout') {
      viewBeforeLayoutRef.current = session.viewMode ?? 'continuous-vertical';
      dispatchScoreViewCommand('set-view-mode', 'page');
    } else if (mode !== 'layout' && workspaceMode === 'layout' && viewBeforeLayoutRef.current) {
      dispatchScoreViewCommand('set-view-mode', viewBeforeLayoutRef.current);
      viewBeforeLayoutRef.current = null;
    }
    setWorkspaceMode(mode);
  }, [dispatchScoreViewCommand, handlePrintViewToggle, noteInputMode, printView, session.viewMode, toggleNoteInput, workspaceMode]);

  // Note input belongs to the writing mode, however it is switched on.
  useEffect(() => {
    if (noteInputMode && workspaceMode !== 'write') handleWorkspaceModeRef.current('write');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteInputMode]);
  const handleWorkspaceModeRef = useRef(handleWorkspaceMode);
  handleWorkspaceModeRef.current = handleWorkspaceMode;

  const handlePrintScore = useCallback(() => {
    if (!xml) return;
    if (printAllParts) {
      setPrintAllParts(false);
      setPrintReadyXml(null);
    }
    if (!printView) {
      setPrintReadyXml(null);
      setPrintView(true);
      setPendingPrint(true);
      return;
    }
    setPendingPrint(true);
    recordBugReportEvent('workspace', 'print-score', {
      fromPrintView: printView,
    });
  }, [printAllParts, printView, xml]);

  const handlePrintAllParts = useCallback(() => {
    if (!xml) return;
    if (!printView || !printAllParts) setPrintReadyXml(null);
    setPrintAllParts(true);
    setPrintView(true);
    // The desktop app writes a file; a browser opens its print dialog.
    if (getNexNoteElectronApi()?.exportPdf) setPendingPdfExport(true);
    setPendingPrint(true);
  }, [printAllParts, printView, xml]);

  const handleExportPdf = useCallback(() => {
    if (!xml) return;
    setPendingPdfExport(true);
    handlePrintScore();
  }, [handlePrintScore, xml]);

  const handleOpenFilePicker = useCallback(() => {
    const electronApi = getNexNoteElectronApi();
    if (electronApi) {
      void electronApi.openFileDialog();
      recordBugReportEvent('workspace', 'open-native-file-dialog');
      return;
    }
    fileInputRef.current?.click();
    recordBugReportEvent('workspace', 'open-file-picker');
  }, []);

  const handleChooseUserTemplate = useCallback((template: UserScoreTemplate) => {
    const key = `${template.sourceLabel ?? ''}:${template.filename}`;
    const content = userTemplateContentRef.current.get(key);
    if (typeof content !== 'string') {
      setUserTemplateStatus({ key: 'newScore.templateUnreadable', values: { name: template.name } });
      return;
    }
    const file = new File([content], template.filename, {
      type: template.format === 'nxn'
        ? 'application/x.nex-note+json'
        : 'application/vnd.recordare.musicxml+xml',
    });
    setNewScoreDialogOpen(false);
    setScoreOpenStatus(t('status.openingLocalTemplate', { name: template.name }));
    void handleSelectedFile(file);
  }, [handleSelectedFile]);

  const handleImportTemplateFile = useCallback((file: File) => {
    setNewScoreDialogOpen(false);
    setScoreOpenStatus(t('status.openingTemplate', { name: file.name }));
    void handleSelectedFile(file);
  }, [handleSelectedFile]);

  /** True when the library has the score, and also the file the user chose for it, if there is one. */
  const saveScore = useCallback(async () => {
    if (!xml) return false;

    const name = filename || 'score.musicxml';
    const id = currentScoreId ?? resolveLibraryScoreId({ name, xml });
    setFilename(name);
    setCurrentScoreId(id);
    scoreAutosave.offer({ id, name, xml });
    const written = await scoreAutosave.flush();
    logForE2E(written ? 'save-written' : 'save-not-written');
    recordBugReportEvent('library', written ? 'save' : 'save-failed', { filename: name, scoreId: id });
    if (!written) return false;
    setImportError('');
    addRecentFile(name, measureXmlBytes(xml), { libraryScoreId: id, importedName: name });
    const file = getLibraryScore(id)?.file;
    const electron = getNexNoteElectronApi();
    if (file && electron?.writeScoreFile) {
      const result = await electron.writeScoreFile(file.id, await buildScoreFile(file.format)).catch(() => ({ ok: false }));
      if (!result.ok) {
        setImportError(t('saveAs.fileFailed', { name: file.name }));
        return false;
      }
      showScoreStatusBriefly(t('saveAs.saved', { name: file.name }));
      return true;
    }
    const directory = nativeProjectCacheEnabled ? nxnProjectDirectoryRef.current : null;
    showScoreStatusBriefly(directory
      ? t('status.savedIn', { name: buildNxnFilename(name), folder: formatNxnProjectDirectoryLabel(directory) })
      : t('status.savedToLibrary', { name }));
    return true;
  }, [buildScoreFile, currentScoreId, filename, nativeProjectCacheEnabled, scoreAutosave, showScoreStatusBriefly, t, xml]);

  const handleSave = useCallback(async () => { await saveScore(); }, [saveScore]);

  const handleSaveAs = useCallback(async () => {
    if (!xml) return;

    const currentBaseName = filename.replace(/\.[^.]+$/, '') || 'score';
    let file: LibraryScoreFile | null = null;
    let trimmedName: string;
    if (getNexNoteElectronApi()?.chooseScoreFile) {
      try {
        file = await saveToChosenFile(currentBaseName, currentScoreId ? getLibraryScore(currentScoreId)?.file : undefined);
      } catch (error) {
        setImportError(error instanceof Error ? error.message : String(error));
        return;
      }
      if (!file) return;
      trimmedName = file.name;
    } else {
      const answer = await ask({
        title: t('app.saveAs'),
        input: { label: t('saveAs.name'), value: currentBaseName },
        actions: [
          { id: 'cancel', label: t('dialog.cancel') },
          { id: 'save', label: t('saveAs.save'), kind: 'primary' },
        ],
      });
      if (!answer?.value) return;
      trimmedName = answer.value;
    }

    const extension = isNxnFilename(filename)
      ? '.musicxml'
      : (filename.match(/\.[^.]+$/)?.[0] ?? '.musicxml');
    const normalizedName = /\.[^.]+$/.test(trimmedName) ? trimmedName : `${trimmedName}${extension}`;
    // The same file again is the same score; anything else is a copy with an entry of its own.
    const sameFile = file && currentScoreId && getLibraryScore(currentScoreId)?.file?.id === file.id;
    const saved = { id: sameFile ? currentScoreId : createRandomId(), name: normalizedName };
    scoreAutosave.offer({ ...saved, xml });
    if (!(await scoreAutosave.flush())) return;
    if (file) await setLibraryScoreFile(saved.id, file);

    startTransition(() => {
      setFilename(saved.name);
      setCurrentScoreId(saved.id);
      setWorkspaceTab('library');
    });
    recordBugReportEvent('library', 'save-as', {
      previousFilename: filename,
      nextFilename: saved.name,
      scoreId: saved.id,
    });
  }, [ask, currentScoreId, filename, saveToChosenFile, scoreAutosave, t, xml]);

  const handleCloseScore = useCallback(async () => {
    if (!xml || !(await mayLeaveScore())) return;

    stop();
    scoreIdentityRef.current = null;
    reset();
    clearSelection();
    setFilename('');
    setCurrentScoreId(null);
    resetTempo();
    setMixerState(readMixer(null));
    openMidiRouting(null);
    setBenchmarkResults([]);
    setBenchmarkLoading(false);
    setSuiteResults([]);
    setSuiteRunning(false);
    setOllamaSuiteRows([]);
    setOllamaSuiteRunning(false);
    setLastOperations([]);
    shownMeasureNumbersRef.current = [];
    setSelectedMeasureNumbers([]);
    setWorkspaceTab('assistant');
    setLeftNotationSidebarCollapsed(true);
    setSidebarCollapsed(true);
    setPrintView(false);
    setNativeProjectCacheEnabled(false);
    setScoreOpenStatus('');
    setImportStatus('');
    setClearMeasureSelectionSignal((value) => value + 1);
    recordBugReportEvent('workspace', 'close-score', {
      filename,
      scoreId: currentScoreId,
    });
  }, [clearSelection, currentScoreId, filename, mayLeaveScore, reset, stop, xml]);

  const handleSaveProject = useCallback(() => {
    if (!coreDocument) return;

    const project = createNxnFile({
      document: coreDocument,
      session,
      sourceMusicXml: sourceMusicXml || xml,
    });
    const name = filename || 'score.nxn';
    void downloadNxnFile(project, name).then(
      (delivered) => recordBugReportEvent('workspace', `download-nxn:${delivered ? 'success' : 'cancelled'}`, { filename: name, revision: coreDocument.revision }),
      (error) => setImportError(t('export.failed', { name, error: error instanceof Error ? error.message : String(error) })),
    );
  }, [coreDocument, filename, session, sourceMusicXml, t, xml]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (getNexNoteElectronApi()) return;
      const metaKey = event.metaKey || event.ctrlKey;
      if (!metaKey) return;

      const normalizedKey = event.key.toLowerCase();
      // Closing the score or opening a new one never comes from a field the user types in (the
      // chat, an inspector field; macOS text fields move the caret with Ctrl+N).
      if ((normalizedKey === 'w' || normalizedKey === 'n') && isTypingTarget(event.target)) return;
      if (normalizedKey === 's') {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) {
          void handleSaveAs();
        } else {
          logForE2E('save-key');
          void handleSave();
        }
        return;
      }
      if (normalizedKey === 'p' && !event.shiftKey && !event.altKey && xml) {
        // The browser would print the window with its tools instead of the pages.
        event.preventDefault();
        event.stopPropagation();
        handlePrintScore();
        return;
      }
      if (normalizedKey === 'o') {
        event.preventDefault();
        event.stopPropagation();
        handleOpenFilePicker();
        return;
      }
      if (normalizedKey === 'w') {
        event.preventDefault();
        event.stopPropagation();
        handleCloseScore();
        return;
      }
      if (normalizedKey === 'n') {
        event.preventDefault();
        event.stopPropagation();
        handleOpenNewScoreDialog();
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [handleCloseScore, handleOpenFilePicker, handleOpenNewScoreDialog, handlePrintScore, handleSave, handleSaveAs, xml]);

  // Escape leaves the print view, unless a menu or a dialog takes it.
  useEffect(() => {
    if (!printView) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const open = [...document.querySelectorAll('[role="dialog"], [role="menu"]')].some((element) => element.getClientRects().length > 0);
      if (event.key !== 'Escape' || open || isTypingTarget(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      handlePrintViewToggle();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [handlePrintViewToggle, printView]);

  // Edits are offered by `onDocumentChange`; this covers a new name and the first save of a score.
  // Embedded scores have no id and are not in the library.
  useEffect(() => {
    if (!xml || !filename || !currentScoreId) return;
    scoreAutosave.offer({ id: currentScoreId, name: filename, xml });
  }, [currentScoreId, filename, scoreAutosave, xml]);

  const scoreStats = useMemo(() => ({
    measures: (xml.match(/<measure\b/g) ?? []).length,
    parts: (xml.match(/<score-part\b/g) ?? []).length || (xml.match(/<part\b/g) ?? []).length,
    notes: (xml.match(/<note\b/g) ?? []).length,
    hasSelection: Boolean(selectedNote),
  }), [xml, selectedNote]);
  const chatScoreKey = useMemo(
    () => (xml ? buildChatScoreKey(filename, xml, currentScoreId) : undefined),
    [currentScoreId, filename, xml],
  );
  const scoreRevision = coreDocument?.revision ?? 0;
  const deferredXml = useDeferredValue(xml);
  const deferredCoreDocument = useDeferredValue(coreDocument);
  // An edit goes to the page at once and to the panels after it. A typed note is the other way round: its
  // pending note is on the page before the score is drawn, and the next key must not wait for the drawing.
  const pageXml = noteInputMode ? deferredXml : xml;
  const pageDocument = noteInputMode ? deferredCoreDocument : coreDocument;
  // Bars collected into one rest cannot be written into: note input shows them one by one.
  const partView = useMemo(() => (viewedPartId && pageDocument
    ? partViewOf(pageDocument, pageXml, viewedPartId, { collectRests: !noteInputMode || printView, forPlayer: printView })
    : null), [pageDocument, pageXml, noteInputMode, printView, viewedPartId]);
  const shownXml = partView?.xml ?? pageXml;
  const shownDocument = partView?.document ?? pageDocument;
  const partChoices = useMemo(() => [
    { id: '', name: t('partView.score') },
    ...(coreDocument?.score.parts ?? []).map((part) => ({ id: part.sourcePartId, name: part.name || part.sourcePartId })),
  ], [coreDocument, t]);
  const allPartViews = useMemo(() => (printView && printAllParts && pageDocument
    ? pageDocument.score.parts.flatMap((part) => {
      const view = partViewOf(pageDocument, pageXml, part.sourcePartId, { collectRests: true, forPlayer: true });
      return view ? [{ id: part.sourcePartId, xml: view.xml }] : [];
    })
    : []), [pageDocument, pageXml, printAllParts, printView]);
  const printedXml = allPartViews.length > 0 ? allPartViews.map((view) => view.xml).join('') : shownXml;
  const printedPartsRef = useRef(new Map<string, string>());
  const handlePartPrinted = useCallback((id: string, drawn: string) => {
    printedPartsRef.current.set(id, drawn);
    if (allPartViews.every((view) => printedPartsRef.current.get(view.id) === view.xml)) setPrintReadyXml(allPartViews.map((view) => view.xml).join(''));
  }, [allPartViews]);
  const handlePartChoice = useCallback((id: string) => {
    clearSelection();
    setViewedPartId(id);
  }, [clearSelection]);
  useEffect(() => {
    if (viewedPartId && coreDocument && !coreDocument.score.parts.some((part) => part.sourcePartId === viewedPartId)) setViewedPartId('');
  }, [coreDocument, viewedPartId]);
  useEffect(() => { setViewedPartId(''); }, [currentScoreId]);
  useEffect(() => {
    if (!pendingPrint || !printView || pageXml !== xml || printReadyXml !== printedXml) return;
    const frame = window.requestAnimationFrame(() => {
      const electronApi = getNexNoteElectronApi();
      if (pendingPdfExport && electronApi?.exportPdf) {
        const part = printAllParts ? t('partView.printAll') : coreDocument?.score.parts.find((entry) => entry.sourcePartId === viewedPartId)?.name;
        void electronApi.exportPdf(`${(filename || 'score').replace(/\.[^.]+$/, '')}${part ? ` - ${part}` : ''}.pdf`);
      } else {
        void printPage((filename || 'score').replace(/\.[^.]+$/, '')).catch((error) => setImportError(error instanceof Error ? error.message : String(error)));
      }
      setPendingPrint(false);
      setPendingPdfExport(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [coreDocument, filename, pageXml, pendingPdfExport, pendingPrint, printAllParts, printReadyXml, printView, printedXml, t, viewedPartId, xml]);
  const saveError = saveState === 'failed' ? t('save.failedDetail') : '';
  const activeStatus = saveError || importError || importStatus || embedStartup.message || scoreOpenStatus;
  const activeStatusIsError = Boolean(saveError || importError) || (!importStatus && embedStartup.phase === 'error');
  const activeStatusIsLoading = !activeStatusIsError;
  useLayoutEffect(() => { logForE2E('status', activeStatus); }, [activeStatus]);
  // An error may stay for long; "Saved …" must not turn up when it goes.
  statusIsCoveredRef.current = !activeStatusIsError && activeStatus !== scoreOpenStatus;
  const scoreSessionReady = Boolean(chatScoreKey && xml && scoreSessionXml === xml);
  const doctorAutoReportSignatureRef = useRef('');

  const handleScoreRenderStart = useCallback(() => {
    openingRef.current.drawingStarted();
    // Drawing blocks the page; hand over what is not written yet first.
    void scoreAutosave.flush();
    if (!embedConfig.enabled) return;
    setEmbedStartup((current) => (
      current.phase === 'ready' || current.phase === 'error'
        ? current
        : { phase: 'rendering', message: '' }
    ));
  }, [scoreAutosave, embedConfig.enabled]);

  const handleScoreRenderError = useCallback((message: string) => {
    openingRef.current.fail();
    setScoreOpenStatus('');
    if (embedConfig.enabled) {
      setEmbedStartup({ phase: 'error', message });
    }
  }, [embedConfig.enabled]);

  useEffect(() => {
    registerDoctorRunner((domain?: DoctorDomain) => {
      const settings = readDoctorSettings();
      return buildDocumentDoctorReport({
        trigger: 'manual',
        settings: {
          ...settings,
          enabled: true,
          mode: settings.mode === 'off' ? 'manual' : settings.mode,
          domains: domain ? [domain] : settings.domains,
        },
        hasDocument: Boolean(xml.trim() || coreDocument),
        coreDocument,
        diagnostics,
        commands: lastCommands,
        previousRevision: historyMeta.lastTransaction?.beforeRevision ?? null,
        revision: scoreRevision,
      });
    });

    const settings = readDoctorSettings();
    if (!settings.enabled) return;
    if (importLifecycle.deferred && !coreDocument) return;
    const report = buildDocumentDoctorReport({
      trigger: 'manual',
      settings,
      hasDocument: Boolean(xml.trim() || coreDocument),
      coreDocument,
      diagnostics,
      commands: lastCommands,
      previousRevision: historyMeta.lastTransaction?.beforeRevision ?? null,
      revision: scoreRevision,
    });
    const signature = JSON.stringify({
      revision: report.revision,
      previousRevision: report.previousRevision,
      issueCount: report.issueCount,
      commandTypes: report.commandTypes,
      diagnostics: report.diagnostics.map((diagnostic) => `${diagnostic.level}:${diagnostic.code}:${diagnostic.message}`),
    });
    if (doctorAutoReportSignatureRef.current === signature) return;
    doctorAutoReportSignatureRef.current = signature;
    publishDoctorReport(report);
  }, [coreDocument, diagnostics, historyMeta.lastTransaction?.beforeRevision, importLifecycle.deferred, lastCommands, scoreRevision]);

  // True when the current selection (note OR rest) sits on a TAB staff, so the
  // collapsed-sidebar TAB chip is reachable before the first fret exists.
  const selectionOnTabStaff = useMemo(() => {
    if (!selectedNote || !coreDocument) return false;
    const part = coreDocument.score.parts.find((candidate) => (
      (selectedNote.corePartId && candidate.id === selectedNote.corePartId)
      || candidate.staves.some((staff) => staff.measures.some((measure) => measure.id === selectedNote.coreMeasureId))
    )) ?? coreDocument.score.parts[0] ?? null;
    return Boolean(part?.staves
      .find((staff) => staff.staffIndex === selectedNote.staffIndex)
      ?.measures.some((measure) => measure.attributes.some((attribute) => (
        attribute.clefs.some((clef) => clef.staffIndex === selectedNote.staffIndex && clef.sign?.toUpperCase() === 'TAB')
      ))));
  }, [coreDocument, selectedNote]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const target = window as typeof window & {
      __NEX_NOTE_SELECTION_CONFIDENCE__?: unknown;
      __NEX_NOTE_E2E_STATE__?: {
        saveState: SaveState;
        xml: string;
        filename: string;
        noteInputMode: boolean;
        chordInputMode: boolean;
        selectedDuration: string;
        selectedAccidental: typeof selectedAccidental;
        selectedVoice: number;
        selectionCount: number;
        canUndo: boolean;
        canRedo: boolean;
        historyDepth: number;
        playbackState: string;
        currentMeasure: number | null;
        currentBeat: number | null;
        totalBeats: number | null;
        playbackError: string | null;
        lastCommandTypes: string[];
        importLifecycle: ImportLifecycleState;
        scoreStats: typeof scoreStats;
        selectedNote: (ScoreDocumentSelectionAnchor['anchorLocator'] & {
          coreEntityId?: string | null;
          coreMeasureId?: string | null;
          corePartId?: string | null;
          coreVoiceId?: string | null;
          partName?: string | null;
          step?: string;
          octave?: number;
          alter?: number;
          isRest?: boolean;
          pitchLabel?: string;
          guitar?: { string: number; fret: number; tuning?: string } | null;
        }) | null;
        noteInputAnchor: (ScoreDocumentSelectionAnchor['anchorLocator'] & {
          coreEntityId?: string | null;
          coreMeasureId?: string | null;
          corePartId?: string | null;
          coreVoiceId?: string | null;
          partName?: string | null;
          step?: string;
          octave?: number;
          alter?: number;
          isRest?: boolean;
          pitchLabel?: string;
          guitar?: { string: number; fret: number; tuning?: string } | null;
        }) | null;
        selectionConfidence?: unknown;
        selectedTarget?: unknown;
        editTarget?: unknown;
        candidateList?: unknown[];
        commandPayload?: ScoreCommand[];
        undoRedoState?: {
          canUndo: boolean;
          canRedo: boolean;
          historyDepth: number;
          lastAction?: string;
          lastTransaction?: unknown;
        };
        confidenceReason?: string | null;
      };
    };
    const selectedPart = selectedNote
      ? coreDocument?.score.parts.find((part) => (
          (selectedNote.corePartId && part.id === selectedNote.corePartId)
          || part.staves.some((staff) => staff.measures.some((measure) => measure.id === selectedNote.coreMeasureId))
        )) ?? null
      : null;
    const anchorPart = noteInputAnchor
      ? coreDocument?.score.parts.find((part) => (
          (noteInputAnchor.corePartId && part.id === noteInputAnchor.corePartId)
          || part.staves.some((staff) => staff.measures.some((measure) => measure.id === noteInputAnchor.coreMeasureId))
        )) ?? null
      : null;
    const pitchForTests = (note: typeof selectedNote) => {
      if (!note) return null;
      if (note.isRest) return 'Rest';
      const accidental = note.alter === 1 ? '#' : note.alter === -1 ? 'b' : note.alter === 2 ? '##' : note.alter === -2 ? 'bb' : '';
      return `${note.step}${accidental}${note.octave}`;
    };
    const previousE2EState = target.__NEX_NOTE_E2E_STATE__;
    const selectionConfidence = target.__NEX_NOTE_SELECTION_CONFIDENCE__ ?? previousE2EState?.selectionConfidence ?? null;
    const confidenceRecord = selectionConfidence && typeof selectionConfidence === 'object'
      ? selectionConfidence as Record<string, unknown>
      : null;
    const candidateList = Array.isArray(confidenceRecord?.candidates) ? confidenceRecord.candidates : [];
    const selectedTarget = confidenceRecord?.selectedTarget ?? (
      selectedNote ? {
        coreEntityId: selectedNote.coreEntityId ?? null,
        coreVoiceId: selectedNote.coreVoiceId ?? null,
        coreMeasureId: selectedNote.coreMeasureId ?? null,
        corePartId: selectedNote.corePartId ?? null,
        measureNumber: selectedNote.measureNumber,
        staffIndex: selectedNote.staffIndex,
        voiceId: selectedNote.voiceId,
        timestampNum: selectedNote.timestampNum,
        timestampDen: selectedNote.timestampDen,
        step: selectedNote.step,
        octave: selectedNote.octave,
        alter: selectedNote.alter,
        isRest: selectedNote.isRest,
        guitar: selectedNote.guitar ?? null,
      } : null
    );
    const editTarget = lastCommands[0] && 'measureNumber' in lastCommands[0]
      ? lastCommands[0]
      : selectedTarget;
    const confidenceReason = typeof confidenceRecord?.winnerReason === 'string'
      ? confidenceRecord.winnerReason
      : typeof confidenceRecord?.fallbackReason === 'string'
        ? confidenceRecord.fallbackReason
        : null;
    target.__NEX_NOTE_E2E_STATE__ = {
      xml,
      filename,
      saveState,
      noteInputMode,
      chordInputMode,
      selectedDuration,
      selectedAccidental,
      selectedVoice,
      selectionCount: selection.selectionCount,
      canUndo,
      canRedo,
      historyDepth: historyMeta.depth,
      playbackState,
      currentMeasure,
      currentBeat,
      totalBeats,
      playbackError,
      lastCommandTypes: lastCommands.map((command) => command.type),
      importLifecycle,
      commandPayload: lastCommands,
      undoRedoState: {
        canUndo,
        canRedo,
        historyDepth: historyMeta.depth,
        lastAction: historyMeta.lastAction,
        lastTransaction: historyMeta.lastTransaction ?? null,
      },
      scoreStats,
      selectedNote: selectedNote ? {
        coreEntityId: selectedNote.coreEntityId ?? null,
        coreVoiceId: selectedNote.coreVoiceId ?? null,
        coreMeasureId: selectedNote.coreMeasureId ?? null,
        corePartId: selectedNote.corePartId ?? null,
        partName: selectedPart?.name ?? null,
        measureNumber: selectedNote.measureNumber,
        staffIndex: selectedNote.staffIndex,
        voiceId: selectedNote.voiceId,
        timestampNum: selectedNote.timestampNum,
        timestampDen: selectedNote.timestampDen,
        step: selectedNote.step,
        octave: selectedNote.octave,
        alter: selectedNote.alter,
        isRest: selectedNote.isRest,
        pitchLabel: pitchForTests(selectedNote) ?? undefined,
        guitar: selectedNote.guitar ?? null,
      } : null,
      noteInputAnchor: noteInputAnchor ? {
        coreEntityId: noteInputAnchor.coreEntityId ?? null,
        coreVoiceId: noteInputAnchor.coreVoiceId ?? null,
        coreMeasureId: noteInputAnchor.coreMeasureId ?? null,
        corePartId: noteInputAnchor.corePartId ?? null,
        partName: anchorPart?.name ?? null,
        measureNumber: noteInputAnchor.measureNumber,
        staffIndex: noteInputAnchor.staffIndex,
        voiceId: noteInputAnchor.voiceId,
        timestampNum: noteInputAnchor.timestampNum,
        timestampDen: noteInputAnchor.timestampDen,
        step: noteInputAnchor.step,
        octave: noteInputAnchor.octave,
        alter: noteInputAnchor.alter,
        isRest: noteInputAnchor.isRest,
        pitchLabel: pitchForTests(noteInputAnchor) ?? undefined,
        guitar: noteInputAnchor.guitar ?? null,
      } : null,
      selectionConfidence,
      selectedTarget,
      editTarget,
      candidateList,
      confidenceReason,
    };
  }, [canRedo, canUndo, chordInputMode, coreDocument, currentBeat, currentMeasure, filename, historyMeta.depth, importLifecycle, lastCommands, noteInputAnchor, noteInputMode, playbackError, playbackState, scoreStats, selectedAccidental, selectedDuration, selectedNote, selectedVoice, selection.selectionCount, totalBeats, xml]);

  useEffect(() => {
    const doctorState = getDoctorRuntimeState();
    setBugReportContext({
      filename,
      currentScoreId,
      scoreKey: chatScoreKey,
      scoreRevision,
      provider,
      ollamaModel,
      workspaceTab,
      sidebarCollapsed,
      printView,
      selectionCount: selection.selectionCount,
      selectedMeasureNumbers,
      noteInputMode,
      chordInputMode,
      selectedDuration,
      selectedVoice,
      clipboardCount,
      canUndo,
      canRedo,
      historyDepth: historyMeta.depth,
      historyMeta,
      lastCommands,
      lastOperations,
      scoreStats,
      selectedNote: selectedNote ? {
        measureNumber: selectedNote.measureNumber,
        staffIndex: selectedNote.staffIndex,
        voiceId: selectedNote.voiceId,
        timestampNum: selectedNote.timestampNum,
        timestampDen: selectedNote.timestampDen,
        step: selectedNote.step,
        octave: selectedNote.octave,
        alter: selectedNote.alter,
        isRest: selectedNote.isRest,
      } : null,
      playback: {
        state: playbackState,
        currentMeasure,
        currentBeat,
        totalBeats,
        midiLoading,
        hasMidi,
        error: playbackError,
        tempoOverride,
        metronomeEnabled,
      },
      benchmark: {
        loading: benchmarkLoading,
        suiteRunning,
        ollamaSuiteRunning,
        benchmarkResultCount: benchmarkResults.length,
        suiteResultCount: suiteResults.length,
        ollamaSuiteRowCount: ollamaSuiteRows.length,
      },
      doctor: {
        enabled: doctorState?.settings.enabled ?? false,
        mode: doctorState?.settings.mode ?? 'off',
        lastIssueCount: doctorState?.lastReport?.issueCount ?? null,
        lastErrorCount: doctorState?.lastReport?.errorCount ?? null,
        historyCount: doctorState?.history.length ?? 0,
      },
    });
  }, [saveState, benchmarkLoading, benchmarkResults.length, canRedo, canUndo, chatScoreKey, chordInputMode, clipboardCount, currentBeat, currentMeasure, currentScoreId, filename, hasMidi, historyMeta, lastCommands, lastOperations, metronomeEnabled, midiLoading, noteInputMode, ollamaModel, ollamaSuiteRows.length, ollamaSuiteRunning, playbackError, playbackState, printView, provider, scoreRevision, scoreStats, selectedDuration, selectedMeasureNumbers, selectedNote, selectedVoice, selection.selectionCount, sidebarCollapsed, suiteResults.length, suiteRunning, tempoOverride, totalBeats, workspaceTab]);

  useEffect(() => {
    setScoreSessionXml(null);
  }, [chatScoreKey]);

  useEffect(() => {
    if (!chatScoreKey || !xml) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetch('/api/score-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scoreKey: chatScoreKey,
          revision: scoreRevision,
          xml,
          selection: serializeEditorSelection(selection),
          windowId: liveWindowId,
          name: filename,
        }),
      })
        .then((res) => res.ok ? res.json() : null)
        .then((data) => {
          if (cancelled || !data?.session) return;
          setLiveAgent(data.liveAgent === true);
          setScoreSessionXml(xml);
        })
        .catch(() => {});
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [chatScoreKey, filename, liveReconnects, liveWindowId, scoreRevision, selection, xml]);

  useEffect(() => {
    if (!supportsBugReportDirectoryExport()) return;
    let cancelled = false;
    void getSavedBugReportDirectoryHandle()
      .then((handle) => {
        if (cancelled) return;
        setBugReportDirectoryLabel(formatBugReportDirectoryLabel(handle));
      })
      .catch(() => {
        if (cancelled) return;
        setBugReportDirectoryLabel('Browser download fallback');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const buildScoreRequestPayload = useCallback(() => ({
    xml: scoreSessionReady ? undefined : xml,
    scoreKey: chatScoreKey,
    scoreRevision,
  }), [chatScoreKey, scoreRevision, scoreSessionReady, xml]);

  const handleXmlUpdate = useCallback((nextXml: string, meta?: { label?: string; commands?: ScoreCommand[]; selectionAnchor?: ScoreDocumentSelectionAnchor | null }) => {
    replaceXml(nextXml, meta);
    recordBugReportEvent('document', 'replace-xml', {
      label: meta?.label ?? null,
      commandTypes: meta?.commands?.map((command) => command.type) ?? [],
      commandCount: meta?.commands?.length ?? 0,
      nextMeasures: (nextXml.match(/<measure\b/g) ?? []).length,
    });
  }, [replaceXml]);

  const handleBenchmark = useCallback(async (message: string) => {
    recordBugReportEvent('benchmark', 'run-benchmark', {
      message,
      ollamaModel,
    });
    setBenchmarkPrompt(message);
    setBenchmarkLoading(true);
    setBenchmarkResults([]);
    setSuiteResults([]);
    try {
      const res = await fetch('/api/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, ollamaModel, aiSettings: aiProviderRequestSettings, ...buildScoreRequestPayload() }),
      });
      const data = await res.json();
      setBenchmarkResults(data.results ?? []);
    } finally {
      setBenchmarkLoading(false);
    }
  }, [aiProviderRequestSettings, buildScoreRequestPayload, ollamaModel]);

  const handleRunOllamaSuite = useCallback(async (modelsOverride?: OllamaModelOption[], mode: 'smart' | 'all' = 'all') => {
    if (!xml) return;
    const modelsToTest = modelsOverride?.length ? modelsOverride : ollamaModels;
    recordBugReportEvent('benchmark', 'run-ollama-suite', {
      totalTests: OLLAMA_MODEL_SUITE.length,
      mode,
      modelIds: modelsToTest.map((model) => model.id),
    });
    setOllamaSuiteMode(mode);
    setOllamaSuiteRunning(true);
    setOllamaSuiteRows([]);
    setBenchmarkResults([]);
    setSuiteResults([]);

    const accumulated: OllamaSuiteRow[] = [];

    for (let i = 0; i < OLLAMA_MODEL_SUITE.length; i++) {
      const testCase = OLLAMA_MODEL_SUITE[i];
      setOllamaSuiteProgress({ current: i + 1, total: OLLAMA_MODEL_SUITE.length, currentLabel: testCase.label });

      try {
        const res = await fetch('/api/benchmark-ollama', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: testCase.instruction,
            testCase,
            models: modelsToTest,
            aiSettings: aiProviderRequestSettings,
            ...buildScoreRequestPayload(),
          }),
        });
        const data = await res.json();
        accumulated.push({ testCase, modelResults: data.results ?? [] });
      } catch {
        accumulated.push({ testCase, modelResults: [] });
      }

      setOllamaSuiteRows([...accumulated]);
    }

    setOllamaSuiteRunning(false);
  }, [aiProviderRequestSettings, buildScoreRequestPayload, ollamaModels, xml]);

  const handleRunSmartOllamaSuite = useCallback(() => {
    void handleRunOllamaSuite(smartOllamaModels, 'smart');
  }, [handleRunOllamaSuite, smartOllamaModels]);

  const handleRunAllOllamaSuite = useCallback(() => {
    void handleRunOllamaSuite(ollamaModels, 'all');
  }, [handleRunOllamaSuite, ollamaModels]);

  const handleRunSuite = useCallback(async (providers?: ProviderName[]) => {
    if (!xml) return;
    recordBugReportEvent('benchmark', 'run-provider-suite', {
      totalTests: BENCHMARK_SUITE.length,
      ollamaModel,
      providers: providers ?? ['ollama', 'claude', 'gemini'],
    });
    setSuiteRunning(true);
    setSuiteResults([]);
    setBenchmarkResults([]);

    const accumulated: SuiteResult[] = [];

    for (let i = 0; i < BENCHMARK_SUITE.length; i++) {
      const testCase = BENCHMARK_SUITE[i];
      setSuiteProgress({ current: i + 1, total: BENCHMARK_SUITE.length, currentLabel: testCase.label });

      try {
        const res = await fetch('/api/benchmark', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: testCase.instruction, ollamaModel, providers, aiSettings: aiProviderRequestSettings, ...buildScoreRequestPayload() }),
        });
        const data = await res.json();
        accumulated.push({ testCase, providerResults: data.results ?? [] });
      } catch {
        accumulated.push({ testCase, providerResults: [] });
      }

      setSuiteResults([...accumulated]);
    }

    setSuiteRunning(false);
  }, [aiProviderRequestSettings, buildScoreRequestPayload, ollamaModel, xml]);

  const handleRunOllamaProviderSuite = useCallback(() => {
    void handleRunSuite(['ollama']);
  }, [handleRunSuite]);

  /** Builds a file and hands it over. What goes wrong is said, never swallowed. */
  async function exportFile(build: () => Promise<Blob>, name: string, event: string) {
    setImportError('');
    try {
      const delivered = await deliverFile(await build(), name);
      recordBugReportEvent('workspace', `${event}:${delivered ? 'success' : 'cancelled'}`, { filename: name });
    } catch (error) {
      recordBugReportEvent('workspace', `${event}:failed`, { filename: name });
      setImportError(t('export.failed', { name, error: error instanceof Error ? error.message : String(error) }));
    }
  }

  async function handleDownload() {
    const downloadName = getMxlFilename(filename);
    recordBugReportEvent('workspace', 'download-mxl:start', { filename: downloadName });
    await exportFile(async () => new Blob([await packMxl(withBarNumbersOfFile(xml))], { type: 'application/vnd.recordare.musicxml+zip' }), downloadName, 'download-mxl');
  }

  /** The part on the page as a file of its own, with its layout. */
  async function handleDownloadPart() {
    if (!viewedPartId) return;
    const name = getMxlFilename(buildExtractedPartFilename(filename || 'score.musicxml', viewedPartName));
    await exportFile(async () => new Blob([await packMxl(withBarNumbersOfFile(extractPartMusicXml(xml, viewedPartId)))], { type: 'application/vnd.recordare.musicxml+zip' }), name, 'download-part-mxl');
  }

  async function handleDownloadAbc() {
    recordBugReportEvent('workspace', 'download-abc:start', { filename });
    await exportFile(async () => {
      const res = await askServer('/api/export-abc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xml, filename }),
      });
      if (!res) {
        const { musicXmlToAbc } = await import('@/lib/abc-export');
        return new Blob([musicXmlToAbc(xml, filename)], { type: 'text/plain;charset=utf-8' });
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? res.statusText);
      }
      return res.blob();
    }, `${filename.replace(/\.[^.]+$/, '') || 'score'}.abc`, 'download-abc');
  }

  /** The sound of the whole score, repeats played out, as playback has it. */
  async function handleDownloadMidi() {
    recordBugReportEvent('workspace', 'download-midi:start', { filename });
    await exportFile(async () => {
      return new Blob([await swingMidiFile((await loadPlaybackMidiBuffer(xml)).buffer, coreDocument)], { type: 'audio/midi' });
    }, `${filename.replace(/\.[^.]+$/, '') || 'score'}.mid`, 'download-midi');
  }

  /** The part on the page alone, with the tempo and the repeats of the score. */
  async function handleDownloadPartMidi() {
    if (!viewedPartId) return;
    recordBugReportEvent('workspace', 'download-part-midi:start', { filename });
    const name = `${buildExtractedPartFilename(filename || 'score.musicxml', viewedPartName).replace(/\.[^.]+$/, '')}.mid`;
    await exportFile(async () => {
      const part = extractPartMusicXml(xml, viewedPartId);
      return new Blob([await swingMidiFile((await loadPlaybackMidiBuffer(part)).buffer, coreDocument)], { type: 'audio/midi' });
    }, name, 'download-part-midi');
  }

  /** The score as playback sounds, mixer included, as a WAV file. */
  async function handleDownloadAudio() {
    recordBugReportEvent('workspace', 'download-audio:start', { filename });
    setScoreOpenStatus(t('export.audioRunning'));
    await exportFile(() => renderAudioFile(xml), `${filename.replace(/\.[^.]+$/, '') || 'score'}.wav`, 'download-audio');
    setScoreOpenStatus('');
  }

  async function handleDownloadParts() {
    if (!xml) return;
    await exportFile(async () => {
      const { buildPartsArchive } = await import('@/lib/parts-archive');
      const { bytes } = await buildPartsArchive(xml, filename);
      return new Blob([bytes as BlobPart], { type: 'application/zip' });
    }, `${filename.replace(/\.[^.]+$/, '') || 'score'}-parts.zip`, 'download-parts');
  }

  async function handleDownloadPracticePack() {
    recordBugReportEvent('workspace', 'download-practice-pack:start', { filename });
    await exportFile(async () => {
      const { buildPracticePack } = await import('@/lib/practice-pack');
      return new Blob([JSON.stringify(buildPracticePack({ xml, filename, instrument: null }), null, 2)], { type: 'application/json' });
    }, `${filename.replace(/\.[^.]+$/, '') || 'score'}.practice-pack.json`, 'download-practice-pack');
  }

  useEffect(() => {
    const electronApi = getNexNoteElectronApi();
    if (!electronApi) return;
    electronApi.updateMenuState({
      hasScore: Boolean(xml),
      hasCoreDocument: Boolean(coreDocument),
      canUndo,
      canRedo,
      hasSelection: Boolean(selectedNote || selectedNotes.length > 0 || selection.selectionCount > 0 || selectedMeasureNumbers.length > 0 || canDeleteMark),
      activeViewMode: session.viewMode ?? 'continuous-vertical',
      printView,
      locale,
    });
  }, [
    canDeleteMark,
    canRedo,
    canUndo,
    coreDocument,
    locale,
    printView,
    selectedMeasureNumbers.length,
    selectedNote,
    selectedNotes.length,
    selection.selectionCount,
    session.viewMode,
    xml,
  ]);

  function handleCloseBenchmark() {
    setBenchmarkResults([]);
    setBenchmarkLoading(false);
    setSuiteResults([]);
    setSuiteRunning(false);
    setOllamaSuiteRows([]);
    setOllamaSuiteRunning(false);
    setProvider('ollama');
  }

  const showBenchmark = provider === 'benchmark' || benchmarkLoading || benchmarkResults.length > 0
    || suiteRunning || suiteResults.length > 0
    || ollamaSuiteRunning || ollamaSuiteRows.length > 0;

  const getMxlFilename = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return 'score.mxl';
    if (/\.(musicxml|mxl|xml|pdf|nxn)$/i.test(trimmed)) {
      return trimmed.replace(/\.(musicxml|mxl|xml|pdf|nxn)$/i, '.mxl');
    }
    return `${trimmed}.mxl`;
  }, []);

  const handleApplyCommands = useCallback((commands: ScoreCommand[], label?: string) => {
    const targeted = viewedPartId ? breaksForPart(commands, viewedPartId, coreDocument?.partLayouts?.[viewedPartId]) : commands;
    const result = applyCommands(targeted, {
      label,
      selectionAnchor: currentSelectionAnchor,
    });
    if (!result || result.applied) {
      setLastOperations(commands);
    }
    recordBugReportEvent('commands', 'apply', {
      label: label ?? null,
      commandTypes: commands.map((command) => command.type),
      commandCount: commands.length,
      result: result ?? null,
    });
    return result;
  }, [applyCommands, coreDocument, currentSelectionAnchor, viewedPartId]);
  // What the user marks or switches off counts more than the bars an agent repeats.
  useEffect(() => { setAgentLoopBars(null); }, [selectedMeasureNumbers, rangeMeasureNumbers, currentScoreId]);
  useEffect(() => { if (!loopEnabled) setAgentLoopBars(null); }, [loopEnabled]);
  const { onAction: handleAgentAction, noteAgentEdit, pages: agentPages } = useAgentActions({
    xml,
    currentXml: () => currentXmlRef.current,
    coreDocument,
    scoreKey: chatScoreKey,
    scoreId: currentScoreId,
    filename,
    sessionXml: scoreSessionXml,
    openedCount,
    canUndo,
    locale,
    playbackState,
    playbackError,
    loopBars: agentLoopBars,
    printView,
    viewedPartId,
    flush: () => scoreAutosave.flush(),
    openScore: openLibraryScore,
    createScore: handleCreateNewScore,
    loadCopy: handleXmlFileLoaded,
    saveWithFile: saveScore,
    undo: () => handleUndo(),
    playFrom: async (measureNumber) => {
      if (!await prepareToPlay(xml)) return;
      markMidiReady(xml);
      if (measureNumber === null) await play();
      else await startFromNote({ measureNumber, timestampNum: 0, timestampDen: 1 } as SelectedNote);
    },
    pause,
    stop,
    setTempo,
    setLoopBars: setAgentLoopBars,
    setLoop,
    renderAudio: renderAudioFile,
    renderMidi: async (music, document) => swingMidiFile((await loadPlaybackMidiBuffer(music)).buffer, document),
    selectNotes,
    choosePart: handlePartChoice,
    leavePrintView: handlePrintViewToggle,
    setViewMode: (mode) => dispatchScoreViewCommand('set-view-mode', mode),
    setZoom: (zoomPercent) => { window.dispatchEvent(new CustomEvent('nex-note:score-view-command', { detail: { action: 'set-zoom', zoomPercent } })); },
    scrollToMeasure: (measureNumber) => {
      const detail = { action: 'go-to-measure', measureNumber, done: false };
      window.dispatchEvent(new CustomEvent('nex-note:score-view-command', { detail }));
      return detail.done;
    },
    tellExported: (name) => showScoreStatusBriefly(t('status.agentExported', { name })),
  });
  const handleLiveEdit = useCallback((edit: LiveEdit): LiveEditAnswer => {
    if (scoreFingerprint(currentXmlRef.current) !== edit.baseFingerprint) return { status: 'stale' };
    const what = edit.explanation.trim().slice(0, 120).replace(/[.!。…\s]+$/, '');
    // Not by `handleApplyCommands`: an agent works on the score, whatever part is on the page.
    const before = currentXmlRef.current;
    const result = applyCommands(edit.commands, { label: what, selectionAnchor: currentSelectionAnchor });
    recordBugReportEvent('commands', 'apply-agent', {
      commandTypes: edit.commands.map((command) => command.type),
      commandCount: edit.commands.length,
      result,
    });
    if (!result.applied) return { status: 'rejected', reason: result.reason };
    setLastOperations(edit.commands);
    showScoreStatusBriefly(t('status.agentEdited', { what }));
    const nextXml = currentXmlRef.current;
    noteAgentEdit(before, nextXml);
    return {
      status: 'applied',
      scoreKey: buildChatScoreKey(filename, nextXml, currentScoreId),
      revision: 'afterRevision' in result ? result.afterRevision ?? 0 : 0,
      xml: nextXml,
    };
  }, [applyCommands, currentScoreId, currentSelectionAnchor, filename, noteAgentEdit, showScoreStatusBriefly, t]);
  useLiveAgent({
    enabled: liveAgent,
    windowId: liveWindowId,
    hasScore: Boolean(xml),
    onEdit: handleLiveEdit,
    onAction: handleAgentAction,
    onReconnect: useCallback(() => setLiveReconnects((count) => count + 1), []),
  });
  // MuseScore's keys: Enter begins a new system after the selected bar, Cmd/Ctrl+Enter a new page, and again
  // the same key takes the break away.
  useEffect(() => {
    const onEnter = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.altKey || event.shiftKey || event.defaultPrevented) return;
      if (!coreDocument || !selectedNote || noteInputMode || printView) return;
      const target = event.target as Element | null;
      if (target?.closest?.('a, button, input, select, textarea, summary, [contenteditable="true"], [role="dialog"], [role="menu"], [role="option"], [data-testid="inline-entry-popover"]')) return;
      const page = event.metaKey || event.ctrlKey;
      const after = Math.max(selectedNote.measureNumber, ...selectedNotes.map((note) => note.measureNumber)) + 1;
      const bar = coreDocument.score.parts[0]?.staves[0]?.measures.find((measure) => measure.measureNumber === after);
      if (!bar) return;
      event.preventDefault();
      const layout = viewedPartId ? coreDocument.partLayouts?.[viewedPartId] : undefined;
      const there = viewedPartId
        ? Boolean((page ? layout?.pageBreaks : layout?.systemBreaks)?.includes(after))
        : Boolean(page ? bar.print?.newPage : bar.print?.newSystem);
      handleApplyCommands([{ type: page ? 'setPageBreak' : 'setSystemBreak', measureNumber: after, value: !there }], t(page ? 'command.structure.pageBreak.title' : 'command.structure.systemBreak.title'));
    };
    window.addEventListener('keydown', onEnter);
    return () => window.removeEventListener('keydown', onEnter);
  }, [coreDocument, handleApplyCommands, noteInputMode, printView, selectedNote, selectedNotes, t, viewedPartId]);

  const transposes = Boolean(coreDocument?.score.parts.some((part) => part.chromaticTranspose || part.playerPart));
  const toggleConcertPitch = useCallback(() => {
    const enabled = !coreDocument?.concertPitch;
    handleApplyCommands([{ type: 'setConcertPitch', enabled }], t(enabled ? 'concertPitch.on' : 'concertPitch.off'));
  }, [coreDocument, handleApplyCommands, t]);

  /** The bars of the selection: spread the first staff over those below, or write all its staves on the first. */
  const rearrangeStaves = useCallback((how: 'spread' | 'voices' | 'chords') => {
    if (!coreDocument) return;
    const notes = selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : [];
    const staves = stavesInOrder(coreDocument).filter(({ part, staff }) => notes.some((note) => note.staffIndex === staff.staffIndex && (!note.corePartId || note.corePartId === part.id)))
      .map(({ part, staff }) => ({ partId: part.id, staffIndex: staff.staffIndex }));
    const bars = notes.map((note) => note.measureNumber);
    const span = { startMeasureNumber: Math.min(...bars), stopMeasureNumber: Math.max(...bars) };
    if (!staves[0] || (how !== 'spread' && staves.length < 2)) {
      setEditorError(t('staves.select'));
      return;
    }
    const command: ScoreCommand = how === 'spread' ? { type: 'spreadStaff', ...staves[0], ...span } : { type: 'joinStaves', staves, ...span, as: how };
    const refused = prepareDocumentCommands({ xml, coreDocument }, [command]).result.diagnostics.find((entry) => entry.code.endsWith('_rejected'))?.message;
    if (!refused) {
      handleApplyCommands([command], t(`staves.${how}.title`));
      return;
    }
    const [first, second] = refused.match(/\d+/g) ?? [];
    setEditorError(second ? t('staves.needs', { count: first!, missing: second }) : first ? t('staves.full', { bar: shownBar(coreDocument, Number(first)) }) : t(how === 'spread' ? 'staves.nothing' : 'staves.select'));
  }, [coreDocument, handleApplyCommands, selectedNote, selectedNotes, setEditorError, t, xml]);

  const selectMoreReference = useMemo(() => (
    selectMoreOpen && coreDocument && selectedNote
      ? buildSemanticSelectionEntries(coreDocument).find((note) => note.coreEntityId === selectedNote.coreEntityId) ?? null
      : null
  ), [coreDocument, selectMoreOpen, selectedNote]);

  const selectionHidden = useMemo(() => {
    const notes = selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : [];
    return Boolean(coreDocument) && notes.length > 0 && notes.every((note) => findEventReference(coreDocument!, note)?.event.hidden);
  }, [coreDocument, selectedNote, selectedNotes]);

  // Bars selected with the mouse hold their notes as the selection.
  const transposeTargets = !transposeOpen ? [] : (selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : []).flatMap((note) => (note.isRest || !note.coreEntityId ? [] : [note.coreEntityId]));
  const barsForInsertion = selectedMeasureNumbers.length ? selectedMeasureNumbers : selectedNotes.length ? selectedNotes.map((note) => note.measureNumber) : [selectedBarlineMeasureNumber ?? selectedNote?.measureNumber ?? Math.max(currentMeasure, 1)];

  /** A new chat in Claude Desktop that begins with the selected bars. Claude reads the notes itself. */
  const askClaude = useCallback(async () => {
    const bars = selectedMeasureNumbers.length ? selectedMeasureNumbers
      : (selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : []).map((note) => note.measureNumber);
    recordBugReportEvent('workspace', 'ask-claude', { bars: bars.length });
    const opened = await window.nexNoteAgentAccess?.ask(askClaudeText(t, bars, coreDocument));
    if (!opened?.ok) showScoreStatusBriefly(t('status.askClaudeFailed'));
  }, [coreDocument, selectedMeasureNumbers, selectedNote, selectedNotes, showScoreStatusBriefly, t]);

  /** Splits the bar before the selected note, or joins the bar with the one after it. */
  const reshapeBars = useCallback((how: 'split' | 'join') => {
    const first = [...(selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : [])]
      .sort((left, right) => left.measureNumber - right.measureNumber || left.timestampNum / Math.max(left.timestampDen, 1) - right.timestampNum / Math.max(right.timestampDen, 1))[0];
    if (!first || !coreDocument) return;
    const command: ScoreCommand = how === 'split'
      ? { type: 'splitMeasure', measureNumber: first.measureNumber, timestampNum: first.timestampNum, timestampDen: first.timestampDen }
      : { type: 'joinMeasures', measureNumber: first.measureNumber };
    const refused = prepareDocumentCommands({ xml, coreDocument }, [command]).result.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
    if (refused) setEditorError(refused.message);
    else handleApplyCommands([command], t(`bars.${how}.title`));
  }, [coreDocument, handleApplyCommands, selectedNote, selectedNotes, setEditorError, t, xml]);

  const choosePartSound = useCallback((part: { sourcePartId: string }, soundId: string) => {
    handleApplyCommands([{ type: 'setPartSound', partId: part.sourcePartId, soundId }], t('mixer.sound'));
  }, [handleApplyCommands, t]);

  /** Puts the selected bars under the sign that repeats the bars before them, or takes it away where all have it. */
  const repeatBarsBefore = useCallback((repeatCount: number) => {
    if (!coreDocument) return;
    const notes = selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : [];
    const bars = notes.map((note) => note.measureNumber);
    const measureNumber = Math.min(...bars);
    const endMeasureNumber = Math.max(...bars);
    const staves = stavesInOrder(coreDocument).filter(({ part, staff }) => notes.some((note) => note.staffIndex === staff.staffIndex && (!note.corePartId || note.corePartId === part.id)));
    const hasSign = staves.every(({ staff }) => staff.measures.every((measure) => measure.measureNumber < measureNumber || measure.measureNumber > endMeasureNumber || measure.measureRepeat === repeatCount));
    const commands = staves.map(({ part, staff }): ScoreCommand => ({ type: 'setMeasureRepeat', corePartId: part.id, staffIndex: staff.staffIndex, measureNumber, endMeasureNumber, repeatCount: hasSign ? 0 : repeatCount }));
    const refused = prepareDocumentCommands({ xml, coreDocument }, commands).result.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
    if (refused) setEditorError(t('barRepeat.refused', { count: String(repeatCount) }));
    else if (commands.length) handleApplyCommands(commands, t(`barRepeat.${repeatCount as 1 | 2 | 4}`));
  }, [coreDocument, handleApplyCommands, selectedNote, selectedNotes, setEditorError, t, xml]);

  /** Two voices change places in the bars and on the staves of the selection. */
  const exchangeSelectedVoices = useCallback((voices: [number, number]) => {
    if (!coreDocument) return;
    const notes = selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : [];
    const bars = notes.map((note) => note.measureNumber);
    const commands = stavesInOrder(coreDocument).filter(({ part, staff }) => notes.some((note) => note.staffIndex === staff.staffIndex && (!note.corePartId || note.corePartId === part.id)))
      .map(({ part, staff }): ScoreCommand => ({ type: 'exchangeVoices', partId: part.id, staffIndex: staff.staffIndex, voices, startMeasureNumber: Math.min(...bars), stopMeasureNumber: Math.max(...bars) }))
      .filter((command) => !prepareDocumentCommands({ xml, coreDocument }, [command]).result.diagnostics.some((entry) => entry.code.endsWith('_rejected')));
    if (commands.length) handleApplyCommands(commands, t('voices.exchange.title', { first: String(voices[0]), second: String(voices[1]) }));
    else setEditorError(t('voices.exchange.none'));
  }, [coreDocument, handleApplyCommands, selectedNote, selectedNotes, setEditorError, t, xml]);

  const currentDocumentRef = useRef(coreDocument);
  currentDocumentRef.current = coreDocument;

  const handleLayoutCleanup = useCallback(async () => {
    if (!xml || layoutCleanupLoading) return;
    const requestedDocument = coreDocument;

    setLayoutCleanupLoading(true);
    try {
      const request = {
        message: '/layout-cleanup tidy up the score layout',
        xml,
        provider: provider === 'benchmark' ? 'ollama' as const : provider,
      };
      const res = await askAssistant({
        ...buildScoreRequestPayload(),
        ...request,
        ollamaModel,
        aiSettings: aiProviderRequestSettings,
        appLocale: locale,
      }, { ...request, sessionContext: { appLocale: locale } });
      const data = res.data;

      // Cleanup commands describe the requested document. Even confirmed
      // commands must never be applied to an edited or newly opened score.
      if (currentDocumentRef.current !== requestedDocument) {
        window.alert(t('toolbar.layoutStale'));
        return;
      }

      if (!res.ok) {
        window.alert(t('layoutCleanup.failed', { reason: data.error ?? t('common.unknownError') }));
        return;
      }

      const commands = (data.commands ?? data.operations) as ScoreCommand[] | undefined;
      if (!commands || commands.length === 0) {
        if (typeof data.explanation === 'string' && data.explanation.trim()) {
          window.alert(data.explanation);
        }
        return;
      }

      if (data.requiresConfirmation) {
        const details = [
          typeof data.explanation === 'string' ? data.explanation : t('chat.previewPrepared'),
          Array.isArray(data.affectedMeasures) && data.affectedMeasures.length
            ? t('layoutCleanup.measures', { list: data.affectedMeasures.map((bar: number) => shownBar(coreDocument, bar)).join(', ') })
            : '',
          Array.isArray(data.plan) && data.plan.length
            ? t('layoutCleanup.plan', { list: data.plan.join(' -> ') })
            : '',
          `${t('toolbar.layout')}?`,
        ].filter(Boolean).join('\n\n');

        if (!window.confirm(details)) return;
        handleApplyCommands(commands, 'Layout cleanup');
        return;
      }

      handleXmlUpdate(data.xml, {
        label: 'Layout cleanup',
        commands,
      });
      setLastOperations(commands);
      recordBugReportEvent('commands', 'layout-cleanup:replace-xml', {
        commandTypes: commands.map((command) => command.type),
        commandCount: commands.length,
      });
    } catch (error) {
      window.alert(t('layoutCleanup.failed', { reason: String(error) }));
    } finally {
      setLayoutCleanupLoading(false);
    }
  }, [aiProviderRequestSettings, buildScoreRequestPayload, coreDocument, handleApplyCommands, handleXmlUpdate, layoutCleanupLoading, locale, ollamaModel, provider, t, xml]);

  const handlePlay = useCallback(async () => {
    if (!xml) return;
    probeMark('press');
    recordBugReportEvent('playback', 'play-request', {
      fromState: playbackState,
      selectedNote: activePlaybackNote ? {
        measureNumber: activePlaybackNote.measureNumber,
        staffIndex: activePlaybackNote.staffIndex,
        voiceId: activePlaybackNote.voiceId,
        timestampNum: activePlaybackNote.timestampNum,
        timestampDen: activePlaybackNote.timestampDen,
      } : null,
    });
    probeMark('play-handler');
    const ready = await prepareToPlay(xml);
    probeMark('play-ready');
    if (!ready) return;
    markMidiReady(xml);
    playbackStartNoteKeyRef.current = activePlaybackNote ? playbackNoteKey(activePlaybackNote) : null;
    if (activePlaybackNote) {
      await startFromNote(activePlaybackNote);
      return;
    }
    await play();
  }, [activePlaybackNote, markMidiReady, play, playbackState, prepareToPlay, startFromNote, xml]);

  const chordClickRef = useRef<string | null>(null);
  useEffect(() => {
    // With another selection, or none, the next click is a first one again. A second click that comes
    // before the first is drawn still counts as the second.
    const clicked = chordClickRef.current?.split('|');
    if (clicked && !(selectedNotes.length > 0 && selectedNotes.every((entry) => clicked.includes(entry.coreEntityId ?? '')))) chordClickRef.current = null;
  }, [selectedNotes]);
  const handleScoreNoteClick = useCallback((note: SelectedNote | null, options?: {
    additive?: boolean;
    range?: boolean;
    selectionNotes?: SelectedNote[];
    bars?: boolean;
    singleSelectionOnly?: boolean;
    visualOnly?: boolean;
    visualText?: string | null;
    visualMeasureNumber?: number | null;
    visualStaffIndex?: number | null;
    visualPartId?: string | null;
    visualMark?: ScoreMark | null;
  }) => {
    // The first click takes everything that starts there on the staff, another click only the note
    // under the pointer (FB12). Note input always means the one note.
    const together = !options?.additive && !options?.range && !options?.singleSelectionOnly && !options?.visualOnly
      ? (options?.selectionNotes && options.selectionNotes.length > 0
        ? options.selectionNotes
        : resolveSimultaneousNoteSelection(coreDocument, note))
      : [];
    const chordKey = together.length > 1 ? together.map((entry) => entry.coreEntityId ?? '').join('|') : null;
    const again = !options?.bars && chordKey != null && chordClickRef.current === chordKey;
    chordClickRef.current = chordKey;
    const simultaneousNotes = again ? [] : together;
    const clickOptions = simultaneousNotes.length > 1
      ? { ...options, selectionNotes: simultaneousNotes }
      : options;
    handleNoteClick(note, clickOptions);
    recordBugReportEvent('score', 'note-click', {
      note: note ? {
        measureNumber: note.measureNumber,
        staffIndex: note.staffIndex,
        voiceId: note.voiceId,
        timestampNum: note.timestampNum,
        timestampDen: note.timestampDen,
        step: note.step,
        octave: note.octave,
        alter: note.alter,
        isRest: note.isRest,
      } : null,
      simultaneousNoteCount: simultaneousNotes.length,
      options: options ?? null,
    });
    if (options?.additive || options?.range || options?.visualOnly || !note) return;
    if (playbackState === 'playing') {
      void startFromNote(note);
      return;
    }

    // Whole bars are not auditioned: their notes would all sound at once.
    if (options?.bars) return;

    void (async () => {
      const notesToPreview = simultaneousNotes.length > 0 ? simultaneousNotes : [note];
      // Sound first: the audition must not wait for the MIDI export. The seek runs alongside it;
      // a later audition or Stop still cancels this one by generation.
      const audition = previewNotes(notesToPreview);
      if (playbackSampleBank) {
        await audition;
        return;
      }
      if (xml && await ensureMidiLoaded(xml)) {
        if (currentDocumentRef.current === coreDocument) {
          markMidiReady(xml);
          await seekToCursorTarget({
            measureNumber: note.measureNumber,
            timestampNum: note.timestampNum,
            timestampDen: note.timestampDen,
          });
        }
      }
      await audition;
    })();
  }, [coreDocument, ensureMidiLoaded, handleNoteClick, markMidiReady, playbackSampleBank, playbackState, previewNotes, seekToCursorTarget, selectedNotes, startFromNote, xml]);

  useEffect(() => {
    const target = window as typeof window & {
      __NEX_NOTE_E2E_SELECT_NOTE__?: (locator: {
        measureNumber: number;
        staffIndex: number;
        voiceId?: number;
        timestampNum: number;
        timestampDen: number;
        step?: string;
        octave?: number;
      }) => boolean;
    };
    target.__NEX_NOTE_E2E_SELECT_NOTE__ = (locator) => {
      if (!coreDocument) return false;
      const entry = buildSemanticSelectionEntries(coreDocument).find((candidate) => (
        candidate.measureNumber === locator.measureNumber
        && candidate.staffIndex === locator.staffIndex
        && candidate.voiceId === (locator.voiceId ?? candidate.voiceId)
        && candidate.timestampNum * locator.timestampDen === locator.timestampNum * candidate.timestampDen
        && (locator.step == null || candidate.step === locator.step)
        && (locator.octave == null || candidate.octave === locator.octave)
      ));
      if (!entry) return false;
      handleScoreNoteClick({
        coreEntityId: entry.coreEntityId,
        coreVoiceId: entry.coreVoiceId,
        coreMeasureId: entry.coreMeasureId,
        corePartId: entry.corePartId,
        measureNumber: entry.measureNumber,
        staffIndex: entry.staffIndex,
        voiceId: entry.voiceId,
        timestampNum: entry.timestampNum,
        timestampDen: entry.timestampDen,
        step: entry.step,
        octave: entry.octave,
        alter: entry.alter,
        isRest: entry.isRest,
        durationType: entry.durationType,
        isDotted: entry.isDotted,
        graphicalNote: null,
      });
      return true;
    };
    return () => {
      delete target.__NEX_NOTE_E2E_SELECT_NOTE__;
    };
  }, [coreDocument, handleScoreNoteClick]);

  const handleUndo = useCallback(() => {
    undo();
    recordBugReportEvent('commands', 'undo');
  }, [undo]);

  const handleRedo = useCallback(() => {
    redo();
    recordBugReportEvent('commands', 'redo');
  }, [redo]);

  useEffect(() => {
    const electronApi = getNexNoteElectronApi();
    if (!electronApi) return;

    return electronApi.onMenuCommand((commandId) => {
      const runNativeClipboardCommand = (command: NativeEditCommand) => {
        if (!shouldUseNativeMenuClipboardCommand()) return false;
        void electronApi.performNativeEditCommand(command);
        return true;
      };

      switch (commandId) {
        case 'file:new':
          handleOpenNewScoreDialog();
          break;
        case 'file:open':
          handleOpenFilePicker();
          break;
        case 'file:save':
          void handleSave();
          break;
        case 'file:saveAs':
          handleSaveAs();
          break;
        case 'file:saveProject':
          handleSaveProject();
          break;
        case 'file:exportMxl':
          void handleDownload();
          break;
        case 'file:exportAbc':
          void handleDownloadAbc();
          break;
        case 'file:exportParts':
          void handleDownloadParts();
          break;
        case 'file:exportPdf':
          handleExportPdf();
          break;
        case 'file:exportPracticePack':
          void handleDownloadPracticePack();
          break;
        case 'file:projectFolder':
          void handleProjectFolder();
          break;
        case 'file:closeScore':
          handleCloseScore();
          break;
        case 'edit:undo':
          if (shouldUseNativeMenuHistoryCommand()) {
            void electronApi.performNativeEditCommand('undo');
            break;
          }
          handleUndo();
          break;
        case 'edit:redo':
          if (shouldUseNativeMenuHistoryCommand()) {
            void electronApi.performNativeEditCommand('redo');
            break;
          }
          handleRedo();
          break;
        case 'edit:cut':
          if (runNativeClipboardCommand('cut')) break;
          cutSelection();
          break;
        case 'edit:copy':
          if (runNativeClipboardCommand('copy')) break;
          copySelection();
          break;
        case 'edit:paste':
          if (!xml) { void electronApi.performNativeEditCommand('paste'); break; }
          if (runNativeClipboardCommand('paste')) break;
          pasteClipboard();
          break;
        case 'edit:duplicateSelection':
          duplicateSelection();
          break;
        case 'edit:deleteSelectedNote':
          handleDeleteSelection();
          break;
        case 'file:printAllParts':
          handlePrintAllParts();
          break;
        case 'file:pageSetup':
          setPageSetupOpen(true);
          break;
        case 'edit:instruments':
          setInstrumentsOpen(true);
          break;
        case 'edit:find':
          dispatchScoreViewCommand('focus-find');
          break;
        case 'view:toggleNavigator':
          dispatchScoreViewCommand('toggle-navigator');
          break;
        case 'view:toggleInspector':
          setSidebarCollapsed(false);
          setWorkspaceTab('inspector');
          break;
        case 'view:toggleAssistant':
          setSidebarCollapsed(false);
          setWorkspaceTab('assistant');
          break;
        case 'view:zoomIn':
          dispatchScoreViewCommand('zoom-in');
          break;
        case 'view:zoomOut':
          dispatchScoreViewCommand('zoom-out');
          break;
        case 'view:resetZoom':
          dispatchScoreViewCommand('zoom-reset');
          break;
        case 'view:page':
          dispatchScoreViewCommand('set-view-mode', 'page');
          break;
        case 'view:continuousVertical':
          dispatchScoreViewCommand('set-view-mode', 'continuous-vertical');
          break;
        case 'view:continuousHorizontal':
          dispatchScoreViewCommand('set-view-mode', 'continuous-horizontal');
          break;
        case 'view:stage':
          handleStageOpen();
          break;
        case 'view:togglePrintView':
          handlePrintViewToggle();
          break;
        case 'help:commandCenter':
          if (xml && selectedNote) {
            window.dispatchEvent(new CustomEvent('nex-note:focus-inline-chord-symbol'));
            recordBugReportEvent('workspace', 'focus-inline-chord-symbol', {
              source: 'electron-menu',
            });
          } else {
            setCommandCenterOpen(true);
          }
          break;
        case 'help:askClaude':
          void askClaude();
          break;
        default:
          break;
      }
    });
  }, [
    askClaude,
    copySelection,
    cutSelection,
    dispatchScoreViewCommand,
    duplicateSelection,
    filename,
    handleCloseScore,
    handleDeleteSelection,
    handleExportPdf,
    handleOpenFilePicker,
    handleOpenNewScoreDialog,
    handlePrintViewToggle,
    handleRedo,
    handleSave,
    handleSaveAs,
    handleSaveProject,
    handleUndo,
    pasteClipboard,
    selectedNote,
    xml,
  ]);

  const handleExportBugReport = useCallback(async (form: {
    title: string;
    whatHappened: string;
    expected: string;
    stepsTried: string;
    includeXml: boolean;
    includeChatTranscript: boolean;
    includeStorageSnapshot: boolean;
  }) => {
    const { buildBugReportBundle, exportBugReportBundle } = await import('@/lib/bug-report-export');
    const report = buildBugReportBundle({
      form,
      filename,
      xml,
      chatTranscript,
    });
    const result = await exportBugReportBundle(report);
    recordBugReportEvent('bug-report', 'export', {
      title: form.title || 'Bug report',
      includeXml: form.includeXml,
      includeChatTranscript: form.includeChatTranscript,
      includeStorageSnapshot: form.includeStorageSnapshot,
      target: result.target,
      locationLabel: result.locationLabel,
      archiveName: result.archiveName,
    });
    setBugReportDirectoryLabel(result.locationLabel);
    setBugReportDialogOpen(false);
    window.alert(
      result.target === 'directory'
        ? t('bug.savedTo', { place: `${result.locationLabel}/${result.archiveName}` })
        : t('bug.downloadedAs', { name: result.archiveName }),
    );
  }, [chatTranscript, filename, xml]);

  const handleChooseBugReportDirectory = useCallback(async () => {
    const handle = await chooseBugReportDirectoryHandle();
    setBugReportDirectoryLabel(formatBugReportDirectoryLabel(handle));
    recordBugReportEvent('bug-report', 'choose-directory', {
      locationLabel: formatBugReportDirectoryLabel(handle),
    });
  }, []);

  const handleCommandCenterQuerySubmit = useCallback((query: string) => {
    const chord = query.trim();
    if (!looksLikeCommandChordSymbol(chord)) return false;
    const applied = setHarmonyAtSelection(chord);
    if (!applied) {
      recordBugReportEvent('workspace', 'set-chord-symbol-from-command-search-rejected', {
        value: chord,
        reason: selectedNote ? 'no-op' : 'no-selected-note',
      });
      return false;
    }
    recordBugReportEvent('workspace', 'set-chord-symbol-from-command-search', {
      value: chord,
      measureNumber: selectedNote?.measureNumber ?? null,
      staffIndex: selectedNote?.staffIndex ?? null,
      voiceId: selectedNote?.voiceId ?? null,
    });
    return true;
  }, [selectedNote, setHarmonyAtSelection]);

  const writtenBreaks = useMemo(() => writtenBreaksOf(coreDocument, viewedPartId), [coreDocument, viewedPartId]);
  const handleRemoveBreaks = useCallback(() => {
    handleApplyCommands(removeBreaks(writtenBreaks), t('layout.removeBreaks'));
  }, [handleApplyCommands, t, writtenBreaks]);

  const builtInCommands = useMemo<CommandCenterAction[]>(() => {
    const hasScore = Boolean(xml);
    const activeViewMode = session.viewMode ?? 'continuous-vertical';
    const playbackLabel = playbackState === 'playing' ? t('command.pause') : t('command.play');
    const scoreRequired = t('command.disabled.scoreRequired');
    const coreScoreRequired = t('command.disabled.coreScoreRequired');
    const noteRequired = t('command.disabled.noteRequired');
    const selectionRequired = t('command.disabled.selectionRequired');
    const selectedEvent = selectedNote && coreDocument ? findEventReference(coreDocument, selectedNote)?.event : null;
    const onFrettedNote = selectedEvent?.kind === 'note' && Boolean(selectedEvent.guitar);
    const pitchedNoteRequired = t('command.disabled.pitchedNoteRequired');
    const activeViewReason = t('command.disabled.alreadyActive');
    const hasNoteSelection = Boolean(selectedNote || selectedNotes.length > 0);
    const selectedItemCount = selection.selectionCount || selectedNotes.length || (selectedNote ? 1 : 0);
    const selectedItemDescription = t('insp.items', { count: selectedItemCount });
    const noteSelectionDisabledReason = !hasScore
      ? scoreRequired
      : !hasNoteSelection
        ? noteRequired
        : undefined;
    const pitchedSelectionDisabledReason = !hasScore
      ? scoreRequired
      : !hasNoteSelection
        ? noteRequired
        // During entry the marks go to the note just written, and the cursor behind it is on a rest.
        : selectedNote?.isRest && selectedNotes.every((note) => note.isRest) && (!noteInputMode || !noteInputAnchor || noteInputAnchor.isRest)
          ? pitchedNoteRequired
          : undefined;
    const targetMeasure = selectedBarlineMeasureNumber ?? selectedNote?.measureNumber ?? Math.max(currentMeasure, 1);
    const measureSelectionDisabledReason = !hasScore
      ? scoreRequired
      : !selectedNote && !selectedBarlineMeasureNumber
        ? noteRequired
          : undefined;
    const viewGroup = t('command.group.view');
    const inspectorGroup = t('command.group.inspectorSections');
    const paletteGroup = t('command.group.palette');
    const textInputGroup = t('command.group.textInput');
    const textInputKeywords = ['text input', 'inspector text', 'notation text'];

    return [
      {
        id: 'new-score',
        title: t('command.newScore.title'),
        description: t('command.newScore.description'),
        group: t('command.group.file'),
        shortcut: 'Cmd N',
        onRun: handleOpenNewScoreDialog,
      },
      {
        id: 'start-blank-score',
        title: t('command.blank.title'),
        description: t('command.blank.description'),
        group: t('command.group.file'),
        onRun: handleStartBlankScore,
      },
      {
        id: 'open-file',
        title: t('command.open.title'),
        description: t('command.open.description'),
        shortcut: 'Cmd O',
        group: t('command.group.file'),
        onRun: handleOpenFilePicker,
      },
      {
        id: 'open-abc-text',
        title: t('abcText.title'),
        description: t('abcText.description'),
        group: t('command.group.file'),
        keywords: ['abc notation paste clipboard text chat einfuegen zwischenablage'],
        onRun: () => setAbcTextOpen(true),
      },
      {
        id: 'write-down-recording',
        title: t('recording.title'),
        description: t('recording.description'),
        group: t('command.group.file'),
        keywords: ['recording audio wav ampbench transcribe melody guitar aufnahme transkribieren'],
        onRun: () => setRecordingOpen(true),
      },
      {
        id: 'save',
        title: t('menu.save'),
        description: t('command.save.description'),
        group: t('command.group.file'),
        shortcut: 'Cmd S',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleSave(); },
      },
      {
        id: 'save-as',
        title: t('command.saveAs.title'),
        description: t('command.saveAs.description'),
        group: t('command.group.file'),
        shortcut: 'Shift Cmd S',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handleSaveAs,
      },
      {
        id: 'save-project',
        title: t('command.saveProject.title'),
        description: t('command.saveProject.description'),
        group: t('command.group.file'),
        disabled: !coreDocument,
        disabledReason: !coreDocument ? coreScoreRequired : undefined,
        onRun: handleSaveProject,
      },
      {
        id: 'project-folder',
        title: t('projectFolder.menu'),
        description: t('projectFolder.none'),
        group: t('command.group.file'),
        onRun: () => { void handleProjectFolder(); },
      },
      {
        id: 'close-score',
        title: t('menu.closeScore'),
        description: t('command.closeScore.description'),
        group: t('command.group.file'),
        shortcut: 'Cmd W',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handleCloseScore,
      },
      ...(viewedPartId ? [{
        id: 'export-part-mxl',
        title: t('command.exportPartMxl.title', { part: viewedPartName }),
        description: t('command.exportPartMxl.description'),
        group: t('command.group.export'),
        onRun: () => { void handleDownloadPart(); },
      }, {
        id: 'export-part-midi',
        title: t('command.exportPartMidi.title', { part: viewedPartName }),
        description: t('command.exportPartMidi.description'),
        group: t('command.group.export'),
        keywords: ['midi', 'mid', 'sequencer', 'daw'],
        onRun: () => { void handleDownloadPartMidi(); },
      }] : []),
      {
        id: 'export-mxl',
        title: t('command.exportMxl.title'),
        description: t('command.exportMxl.description'),
        group: t('command.group.export'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownload(); },
      },
      {
        id: 'export-midi',
        title: t('command.exportMidi.title'),
        description: t('command.exportMidi.description'),
        group: t('command.group.export'),
        keywords: ['midi', 'mid', 'sequencer', 'daw'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadMidi(); },
      },
      {
        id: 'export-audio',
        title: t('command.exportAudio.title'),
        description: t('command.exportAudio.description'),
        group: t('command.group.export'),
        keywords: ['wav sound recording audio klang aufnahme'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadAudio(); },
      },
      {
        id: 'export-abc',
        title: t('command.exportAbc.title'),
        description: t('command.exportAbc.description'),
        group: t('command.group.export'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadAbc(); },
      },
      {
        id: 'export-practice-pack',
        title: t('command.exportPractice.title'),
        description: t('command.exportPractice.description'),
        group: t('command.group.export'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadPracticePack(); },
      },
      {
        id: 'stage-view',
        title: t('stage.open'),
        description: t('stage.description'),
        group: t('command.group.layout'),
        keywords: ['performance', 'stage', 'full screen', 'practice', 'Auftritt', 'Vollbild', 'üben'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handleStageOpen,
      },
      {
        id: 'print-view',
        title: printView ? t('command.printView.return') : t('command.printView.open'),
        description: t('command.printView.description'),
        group: t('command.group.layout'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handlePrintViewToggle,
      },
      {
        id: 'print-score',
        title: t('command.print.title'),
        description: t('command.print.description'),
        group: t('command.group.layout'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handlePrintScore,
      },
      {
        id: 'layout-cleanup',
        title: t('command.layout.title'),
        description: t('command.layout.description'),
        group: t('command.group.layout'),
        disabled: !hasScore || layoutCleanupLoading,
        disabledReason: !hasScore
          ? scoreRequired
          : layoutCleanupLoading
            ? t('command.disabled.layoutLoading')
            : undefined,
        onRun: () => { void handleLayoutCleanup(); },
      },
      {
        id: 'toggle-navigator',
        title: t('command.navigator.title'),
        description: t('command.navigator.description'),
        group: viewGroup,
        keywords: ['minimap', 'overview', 'score map'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('toggle-navigator'),
      },
      {
        id: 'toggle-piano',
        title: t('command.piano.title'),
        description: t('command.piano.description'),
        group: viewGroup,
        keywords: ['piano', 'keyboard', 'keys', 'virtual'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: togglePiano,
      },
      {
        id: 'focus-find',
        title: t('command.find.title'),
        description: t('command.find.description'),
        group: viewGroup,
        keywords: ['goto', 'go to', 'measure search', 'page search', 'rehearsal'],
        shortcut: 'Cmd F',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('focus-find'),
      },
      {
        id: 'remove-breaks',
        title: t('layout.removeBreaks'),
        description: t('layout.removeBreaks.description'),
        group: viewGroup,
        keywords: ['line breaks', 'system breaks', 'page breaks', 'layout', 'reflow', 'one bar per line'],
        disabled: !hasScore || writtenBreaks.length === 0,
        disabledReason: !hasScore ? scoreRequired : t('layout.removeBreaks.none'),
        onRun: handleRemoveBreaks,
      },
      {
        id: 'zoom-in',
        title: t('command.zoomIn.title'),
        description: t('command.zoom.description'),
        group: viewGroup,
        shortcut: 'Cmd +',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('zoom-in'),
      },
      {
        id: 'zoom-out',
        title: t('command.zoomOut.title'),
        description: t('command.zoom.description'),
        group: viewGroup,
        shortcut: 'Cmd -',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('zoom-out'),
      },
      {
        id: 'zoom-reset',
        title: t('command.zoomReset.title'),
        description: t('command.zoom.description'),
        group: viewGroup,
        shortcut: 'Cmd 0',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('zoom-reset'),
      },
      {
        id: 'show-shortcuts',
        title: t('command.shortcuts.title'),
        description: t('command.shortcuts.description'),
        group: viewGroup,
        keywords: ['keyboard', 'shortcuts', 'cheat sheet', 'help', 'keys', 'hotkeys'],
        shortcut: '?',
        onRun: () => window.setTimeout(() => {
          setShortcutsOnlyMode(true);
          setCommandCenterOpen(true);
        }, 0),
      },
      {
        id: 'toggle-inspector',
        title: t('command.view.toggleInspector.title'),
        description: t('command.view.toggleInspector.description'),
        group: viewGroup,
        keywords: ['properties', 'sidebar', 'panel'],
        shortcut: 'F8',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: toggleInspectorPanel,
      },
      {
        id: 'toggle-palette',
        title: t('command.view.togglePalette.title'),
        description: t('command.view.togglePalette.description'),
        group: viewGroup,
        keywords: ['tools', 'sidebar', 'panel', 'edit palette'],
        shortcut: 'F9',
        disabled: !hasScore || printView,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => setLeftNotationSidebarCollapsed((collapsed) => !collapsed),
      },
      {
        id: 'view-page',
        title: t('command.view.page.title'),
        description: t('command.view.page.description'),
        group: viewGroup,
        keywords: ['page preview', 'paper'],
        disabled: !hasScore || activeViewMode === 'page',
        disabledReason: !hasScore
          ? scoreRequired
          : activeViewMode === 'page'
            ? activeViewReason
            : undefined,
        onRun: () => dispatchScoreViewCommand('set-view-mode', 'page'),
      },
      {
        id: 'view-continuous-vertical',
        title: t('command.view.continuousVertical.title'),
        description: t('command.view.continuousVertical.description'),
        group: viewGroup,
        keywords: ['vertical scroll', 'continuous'],
        disabled: !hasScore || activeViewMode === 'continuous-vertical',
        disabledReason: !hasScore
          ? scoreRequired
          : activeViewMode === 'continuous-vertical'
            ? activeViewReason
            : undefined,
        onRun: () => dispatchScoreViewCommand('set-view-mode', 'continuous-vertical'),
      },
      {
        id: 'view-continuous-horizontal',
        title: t('command.view.continuousHorizontal.title'),
        description: t('command.view.continuousHorizontal.description'),
        group: viewGroup,
        keywords: ['horizontal scroll', 'filmstrip'],
        disabled: !hasScore || activeViewMode === 'continuous-horizontal',
        disabledReason: !hasScore
          ? scoreRequired
          : activeViewMode === 'continuous-horizontal'
            ? activeViewReason
            : undefined,
        onRun: () => dispatchScoreViewCommand('set-view-mode', 'continuous-horizontal'),
      },
      {
        id: 'playback-toggle',
        title: playbackLabel,
        description: t('command.play.description'),
        group: t('command.group.playback'),
        shortcut: 'Space',
        disabled: !hasScore || midiLoading,
        disabledReason: !hasScore
          ? scoreRequired
          : midiLoading
            ? t('command.disabled.midiLoading')
            : undefined,
        onRun: () => {
          if (playbackState === 'playing') {
            pause();
            return;
          }
          void handlePlay();
        },
      },
      {
        id: 'stop-playback',
        title: t('command.stop.title'),
        description: t('command.stop.description'),
        group: t('command.group.playback'),
        disabled: !hasScore || playbackState === 'stopped',
        disabledReason: !hasScore
          ? scoreRequired
          : playbackState === 'stopped'
            ? t('command.disabled.alreadyStopped')
            : undefined,
        onRun: stop,
      },
      {
        id: 'toggle-metronome',
        title: metronomeEnabled ? t('command.metronome.off') : t('command.metronome.on'),
        description: t('command.metronome.description'),
        group: t('command.group.playback'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => setMetronomeEnabled((value) => !value),
      },
      {
        id: 'toggle-note-input',
        title: noteInputMode ? t('command.noteInput.exit') : t('command.noteInput.enter'),
        description: t('command.noteInput.description'),
        group: t('command.group.noteInput'),
        shortcut: 'N',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: toggleNoteInput,
      },
      {
        id: 'toggle-handwriting',
        title: handwriting ? t('command.handwriting.off') : t('command.handwriting.on'),
        description: t('command.handwriting.description'),
        group: t('command.group.noteInput'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: toggleHandwriting,
      },
      {
        id: 'toggle-chord-input',
        title: chordInputMode ? t('command.chord.off') : t('command.chord.on'),
        description: t('command.chord.description'),
        group: t('command.group.noteInput'),
        shortcut: 'Shift Cmd H',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: toggleChordInputMode,
      },
      {
        id: 'focus-chord-symbol',
        title: t('command.chordSymbol.title'),
        description: t('command.chordSymbol.description'),
        group: textInputGroup,
        keywords: [...textInputKeywords, 'chord symbol', 'harmony'],
        shortcut: 'Cmd K',
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => window.dispatchEvent(new CustomEvent('nex-note:focus-inline-chord-symbol')),
      },
      // The inline-entry popover for every kind of marking (K4 to K6 in docs/note-entry-mastery-ledger.md).
      ...(Object.keys(INLINE_ENTRY_SHORTCUT_LABELS) as Array<keyof typeof INLINE_ENTRY_SHORTCUT_LABELS>).map((kind) => ({
        id: `inline-entry-${kind}`,
        title: t('command.inlineEntry.title', { what: t(`entry.label.${kind}`) }),
        description: t(`entry.hint.${kind}`),
        group: textInputGroup,
        keywords: [...textInputKeywords, kind, 'type at the cursor', 'popover'],
        shortcut: INLINE_ENTRY_SHORTCUT_LABELS[kind],
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => window.dispatchEvent(new CustomEvent('nex-note:open-inline-entry', { detail: { kind } })),
      })),
      ...(['crescendo', 'diminuendo'] as const).map((kind) => ({
        id: `hairpin-${kind}`,
        title: t(`command.hairpin.${kind}`),
        description: t('command.hairpin.description'),
        group: textInputGroup,
        keywords: [...textInputKeywords, 'hairpin', kind, 'wedge'],
        shortcut: kind === 'crescendo' ? '<' : '>',
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => addHairpin(kind),
      })),
      {
        id: 'focus-staff-text',
        title: t('command.staffText.title'),
        description: t('command.staffText.description'),
        group: textInputGroup,
        keywords: [...textInputKeywords, 'staff text', 'expression'],
        shortcut: 'Cmd T',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('staff-text'),
      },
      {
        id: 'focus-rehearsal-mark',
        title: t('command.rehearsalMark.title'),
        description: t('command.rehearsalMark.description'),
        group: textInputGroup,
        keywords: [...textInputKeywords, 'rehearsal mark'],
        shortcut: 'Cmd M',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('rehearsal-mark'),
      },
      {
        id: 'focus-lyric-line',
        title: t('command.lyricLine.title'),
        description: t('command.lyricLine.description'),
        group: textInputGroup,
        keywords: [...textInputKeywords, 'lyrics', 'lyric line'],
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => focusInspectorTarget('lyric'),
      },
      {
        id: 'focus-dynamic-marking',
        title: t('command.dynamicInput.title'),
        description: t('command.dynamicInput.description'),
        group: textInputGroup,
        keywords: [...textInputKeywords, 'dynamic marking', 'dynamics'],
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => focusInspectorTarget('dynamic'),
      },
      {
        id: 'open-palette-selection',
        title: t('command.palette.selection.title'),
        description: t('command.palette.selection.description'),
        group: paletteGroup,
        keywords: ['edit palette section palette selection tools palette clipboard'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusEditPaletteSection('selection'),
      },
      {
        id: 'open-palette-transpose',
        title: t('command.palette.transpose.title'),
        description: t('command.palette.transpose.description'),
        group: paletteGroup,
        keywords: ['edit palette transpose semitone octave pitch'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusEditPaletteSection('transpose'),
      },
      {
        id: 'open-palette-articulations',
        title: t('command.palette.articulations.title'),
        description: t('command.palette.articulations.description'),
        group: paletteGroup,
        keywords: ['edit palette articulations staccato accent tenuto fermata'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusEditPaletteSection('articulations'),
      },
      {
        id: 'open-palette-dynamics',
        title: t('command.palette.dynamics.title'),
        description: t('command.palette.dynamics.description'),
        group: paletteGroup,
        keywords: ['edit palette dynamics pp mf ff sfz'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusEditPaletteSection('dynamics'),
      },
      {
        id: 'open-palette-ties',
        title: t('command.palette.ties.title'),
        description: t('command.palette.ties.description'),
        group: paletteGroup,
        keywords: ['edit palette ties slurs tie slur phrasing'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusEditPaletteSection('ties'),
      },
      {
        id: 'open-palette-barlines',
        title: t('command.palette.barlines.title'),
        description: t('command.palette.barlines.description'),
        group: paletteGroup,
        keywords: ['edit palette barlines repeat final double measure ending'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusEditPaletteSection('barlines'),
      },
      {
        id: 'open-inspector-selection',
        title: t('command.inspector.selection.title'),
        description: t('command.inspector.selection.description'),
        group: inspectorGroup,
        keywords: ['selection inspector', 'range tools', 'batch edit'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('selection'),
      },
      {
        id: 'print-all-parts',
        title: t('partView.printAll'),
        description: t('partView.printAllDescription'),
        group: t('command.group.layout'),
        disabled: !hasScore || partChoices.length < 3,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handlePrintAllParts,
      },
      ...(partChoices.length > 2 ? partChoices : []).map((choice) => ({
        id: `view-part-${choice.id || 'score'}`,
        title: choice.id ? t('partView.show', { name: choice.name }) : t('partView.score'),
        description: t('partView.label'),
        group: t('command.group.layout'),
        disabled: choice.id === viewedPartId,
        onRun: () => handlePartChoice(choice.id),
      })),
      {
        id: 'view-part-toggle',
        title: t('command.partToggle.title'),
        description: t('partView.label'),
        group: t('command.group.layout'),
        disabled: partChoices.length < 3 || (!viewedPartId && !selectedNote),
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => handlePartChoice(viewedPartId ? '' : coreDocument?.score.parts.find((part) => part.id === selectedNote?.corePartId)?.sourcePartId ?? ''),
      },
      {
        id: 'view-page-toggle',
        title: t('command.viewToggle.title'),
        group: viewGroup,
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('set-view-mode', session.viewMode === 'continuous-horizontal' ? 'page' : 'continuous-horizontal'),
      },
      {
        id: 'concert-pitch',
        title: t('concertPitch.label'),
        description: t('concertPitch.description'),
        group: t('command.group.layout'),
        keywords: ['concert pitch transposed score sounding written transposing instruments klingend transponierend partitur'],
        disabled: !transposes,
        disabledReason: !hasScore ? scoreRequired : t('concertPitch.none'),
        onRun: toggleConcertPitch,
      },
      {
        id: 'page-setup',
        title: t('pageSetup.menu'),
        description: t('pageSetup.changed'),
        group: t('command.group.layout'),
        keywords: ['page setup paper size orientation landscape portrait margins staff size a4 letter'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => setPageSetupOpen(true),
      },
      {
        id: 'open-midi-panel',
        title: t('adv.keyboard'),
        group: viewGroup,
        keywords: ['midi keyboard device record input'],
        disabled: !coreDocument,
        disabledReason: !coreDocument ? scoreRequired : undefined,
        onRun: () => setNotePanel('record'),
      },
      {
        id: 'toggle-mixer',
        title: t('mixer.title'),
        group: viewGroup,
        keywords: ['mixer volume pan mute solo sound'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => {
          setMixerOpen((open) => workspaceMode !== 'playback' || !open);
          handleWorkspaceMode('playback');
        },
      },
      ...(midiOutput.status === 'unsupported' ? [] : [{
        id: 'midi-output',
        title: t('midiOut.title'),
        group: viewGroup,
        keywords: ['midi output daw virtual instrument synthesizer channel port'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => {
          setMixerOpen(true);
          handleWorkspaceMode('playback');
          void connectMidiOutput();
        },
      }, {
        id: 'expression-maps',
        title: t('expr.title'),
        group: viewGroup,
        keywords: ['expression maps articulation map sound variation keyswitch library spitfire cinematic studio cubase dorico'],
        onRun: () => setExpressionMapsOpen(true),
      }]),
      ...(['up', 'down'] as const).map((direction) => ({
        id: `select-staff-${direction}`,
        title: t(`command.selectStaff.${direction}`),
        group: t('command.group.selectionEdits'),
        keywords: ['extend range selection staff staves'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => extendSelection(direction),
      })),
      {
        id: 'instruments',
        title: t('instruments.menu'),
        description: t('instruments.changed'),
        group: inspectorGroup,
        keywords: ['instruments add remove reorder replace part staff bracket brace'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => setInstrumentsOpen(true),
      },
      ...(['spread', 'voices', 'chords'] as const).map((how) => ({
        id: `staves-${how}`,
        title: t(`staves.${how}.title`),
        description: t(`staves.${how}.description`),
        group: t('command.group.structure'),
        keywords: how === 'spread' ? ['explode split divide voices chords staves'] : ['implode reduce condense merge staves'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => rearrangeStaves(how),
      })),
      ...([[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]] as const).map(([first, second]) => ({
        id: `voices-exchange-${first}-${second}`,
        title: t('voices.exchange.title', { first: String(first), second: String(second) }),
        description: t('voices.exchange.description'),
        group: t('command.group.structure'),
        keywords: ['exchange swap voices voice'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => exchangeSelectedVoices([first, second]),
      })),
      ...(['up', 'down'] as const).map((direction) => ({
        id: `other-staff-${direction}`,
        title: t(`otherStaff.${direction}`),
        description: t('otherStaff.description'),
        group: t('command.group.structure'),
        keywords: ['cross staff cross-staff beam hand piano move notes'],
        shortcut: direction === 'up' ? 'Cmd/Ctrl+Shift+ArrowUp' : 'Cmd/Ctrl+Shift+ArrowDown',
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => moveSelectedNoteToAdjacentStaff(direction),
      })),
      {
        id: 'insert-bars',
        title: t('insertBars.menu'),
        description: t('insertBars.description'),
        group: t('command.group.structure'),
        keywords: ['insert add append bars measures several many takte'],
        disabled: !coreDocument,
        disabledReason: !coreDocument ? scoreRequired : undefined,
        onRun: () => setInsertBarsOpen(true),
      },
      ...(['split', 'join'] as const).map((how) => ({
        id: `bars-${how}`,
        title: t(`bars.${how}.title`),
        description: t(`bars.${how}.description`),
        group: t('command.group.structure'),
        keywords: [how === 'split' ? 'split divide bar measure' : 'join merge bars measures'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => reshapeBars(how),
      })),
      ...([1, 2, 4] as const).map((count) => ({
        id: `bar-repeat-${count}`,
        title: t(`barRepeat.${count}`),
        description: t('barRepeat.description'),
        group: t('command.group.structure'),
        keywords: ['simile percent % repeat bar measure sign faulenzer'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => repeatBarsBefore(count),
      })),
      {
        id: 'transpose',
        title: t('transpose.menu'),
        description: t('transpose.description'),
        group: t('command.group.structure'),
        keywords: ['transpose key interval diatonic chromatic transponieren tonart'],
        disabled: !coreDocument,
        disabledReason: !coreDocument ? scoreRequired : undefined,
        onRun: () => setTransposeOpen(true),
      },
      {
        id: 'select-up-to',
        title: t('selectUpTo.title'),
        description: t('selectUpTo.description'),
        group: t('command.group.structure'),
        keywords: ['select range from to until bars shift click touch auswählen bis'],
        disabled: Boolean(noteSelectionDisabledReason) || noteInputMode,
        disabledReason: noteSelectionDisabledReason,
        onRun: () => setSelectUpTo(true),
      },
      {
        id: 'select-more',
        title: `${t('selectMore.title')}…`,
        description: t('selectMore.description'),
        group: t('command.group.structure'),
        keywords: ['select similar same filter top note bottom melody pitch value beat'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => setSelectMoreOpen(true),
      },
      {
        id: 'open-inspector-score-setup',
        title: t('command.inspector.scoreSetup.title'),
        description: t('command.inspector.scoreSetup.description'),
        group: inspectorGroup,
        keywords: ['metadata', 'title composer arranger subtitle'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('score-setup'),
      },
      {
        id: 'open-inspector-key',
        title: t('command.inspector.key.title'),
        description: t('command.inspector.key.description'),
        group: inspectorGroup,
        keywords: ['key signature tonality accidentals'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('key'),
      },
      {
        id: 'open-inspector-time-clef',
        title: t('command.inspector.timeClef.title'),
        description: t('command.inspector.timeClef.description'),
        group: inspectorGroup,
        keywords: ['time signature clef meter'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('time-clef'),
      },
      {
        id: 'open-inspector-text-rehearsal',
        title: t('command.inspector.textRehearsal.title'),
        description: t('command.inspector.textRehearsal.description'),
        group: inspectorGroup,
        keywords: ['staff text rehearsal expression words'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('text-rehearsal'),
      },
      {
        id: 'open-inspector-lyrics',
        title: t('command.inspector.lyrics.title'),
        description: t('command.inspector.lyrics.description'),
        group: inspectorGroup,
        keywords: ['lyrics verse syllable'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('lyrics'),
      },
      {
        id: 'open-inspector-parts',
        title: t('command.inspector.parts.title'),
        description: t('command.inspector.parts.description'),
        group: inspectorGroup,
        keywords: ['parts instruments transposition extraction layout presets'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('parts'),
      },
      {
        id: 'fill-slash-measure',
        title: t('command.slashes.title'),
        description: t('command.slashes.description'),
        group: t('command.group.noteInput'),
        shortcut: 'Cmd /',
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: fillSlashMeasure,
      },
      {
        id: 'insert-rest',
        title: t('command.rest.title'),
        description: t('command.rest.description'),
        group: t('command.group.noteInput'),
        shortcut: 'R',
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: insertRest,
      },
      ...COMMAND_CENTER_VOICE_ACTIONS.map((action) => ({
        id: action.id,
        title: t('command.voice.title', { voice: action.voice }),
        description: selectedVoice === action.voice
          ? t('command.voice.activeDescription', { voice: action.voice })
          : t('command.voice.description', { voice: action.voice }),
        group: t('command.group.noteInput'),
        shortcut: action.shortcut,
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => setVoice(action.voice),
      })),
      ...COMMAND_CENTER_TRANSPOSE_ACTIONS.map((action) => ({
        id: action.id,
        title: t(action.titleKey),
        description: t('command.transpose.description'),
        group: t('command.group.selectionEdits'),
        shortcut: 'shortcut' in action ? action.shortcut : undefined,
        disabled: Boolean(pitchedSelectionDisabledReason),
        disabledReason: pitchedSelectionDisabledReason,
        onRun: () => transposeSemitones(action.semitones),
      })),
      {
        id: 'toggle-tie',
        title: t('command.tie.title'),
        description: t('command.tie.description'),
        group: t('command.group.selectionEdits'),
        shortcut: 'T',
        disabled: Boolean(pitchedSelectionDisabledReason),
        disabledReason: pitchedSelectionDisabledReason,
        onRun: toggleTie,
      },
      {
        id: 'toggle-slur',
        title: t('command.slur.title'),
        description: t('command.slur.description'),
        group: t('command.group.selectionEdits'),
        shortcut: 'S',
        disabled: Boolean(pitchedSelectionDisabledReason),
        disabledReason: pitchedSelectionDisabledReason,
        onRun: toggleSlur,
      },
      ...COMMAND_CENTER_ARTICULATION_ACTIONS.map((action) => ({
        id: action.id,
        title: t(action.titleKey),
        description: t('command.articulation.description'),
        group: t('command.group.articulations'),
        shortcut: action.shortcut,
        // A fermata stands over a rest too.
        disabled: Boolean(action.articulation === 'fermata' ? noteSelectionDisabledReason : pitchedSelectionDisabledReason),
        disabledReason: action.articulation === 'fermata' ? noteSelectionDisabledReason : pitchedSelectionDisabledReason,
        onRun: () => toggleArticulation(action.articulation),
      })),
      {
        id: 'articulation-none',
        title: t('palette.clearArticulations'),
        group: t('command.group.articulations'),
        disabled: Boolean(pitchedSelectionDisabledReason),
        disabledReason: pitchedSelectionDisabledReason,
        onRun: clearArticulations,
      },
      ...[...NOTE_MARKS, ...PLAYING_MARKS].map((mark, index) => ({
        id: `note-mark-${mark}`,
        title: t(noteMarkTitleKey(mark)),
        description: t('command.noteMark.description'),
        group: t(index < NOTE_MARKS.length ? 'palette.ornaments' : 'palette.playing'),
        keywords: [index < NOTE_MARKS.length ? 'ornament' : 'articulation', mark.replace(/-/g, ' ')],
        disabled: Boolean(pitchedSelectionDisabledReason),
        disabledReason: pitchedSelectionDisabledReason,
        onRun: () => toggleNoteMark(mark),
      })),
      ...KEY_COMMANDS.map(({ id, title, shortcut, event }) => ({
        id,
        // "Quarter note (5)" in a tooltip is "Quarter note" in a list that shows the key beside it.
        title: t(title as 'note.flat').replace(/\s*[(（][^()（）]*[)）]$/, ''),
        group: t('command.group.noteInput'),
        shortcut,
        disabled: !hasScore,
        disabledReason: hasScore ? undefined : scoreRequired,
        onRun: () => pressKey(event),
      })),
      ...([1, 2, 3, 4] as const).map((semitones) => ({
        id: `guitar-bend-${semitones}`,
        title: t('command.bend.title', { value: t(`command.bend.${semitones}`) }),
        group: t('palette.playing'),
        keywords: ['guitar bend tab'],
        disabled: !onFrettedNote,
        disabledReason: onFrettedNote ? undefined : t('command.guitar.tabRequired'),
        onRun: () => toggleBend(semitones),
      })),
      ...GUITAR_TECHNIQUES.filter(({ kind }) => kind !== 'bend').map(({ kind, titleKey }) => ({
        id: `guitar-${kind}`,
        title: t(titleKey),
        group: t('palette.playing'),
        keywords: ['guitar technique tab'],
        disabled: !onFrettedNote,
        disabledReason: onFrettedNote ? undefined : t('command.guitar.tabRequired'),
        onRun: () => toggleGuitarTechnique(kind),
      })),
      ...([['doubleDot', toggleDoubleDot], ['cue', toggleCueNotes]] as const).map(([name, run]) => ({
        id: `note-${name}`,
        title: t(`command.${name}.title`),
        description: t(`command.${name}.description`),
        group: t('palette.playing'),
        keywords: name === 'cue' ? ['cue', 'small notes', 'stichnoten'] : ['double dot', 'dotted', 'augmentation'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: run,
      })),
      {
        id: 'note-duration-128',
        title: t('note.duration.128'),
        description: t('command.duration128.description'),
        group: t('palette.playing'),
        keywords: ['128 value length hundred twenty-eighth hundertachtundzwanzigstel notenwert'],
        disabled: !coreDocument,
        disabledReason: !coreDocument ? scoreRequired : undefined,
        onRun: () => setDuration('128'),
      },
      {
        id: 'note-appoggiatura',
        title: t('command.appoggiatura.title'),
        description: t('command.appoggiatura.description'),
        group: t('palette.playing'),
        keywords: ['grace', 'appoggiatura', 'vorschlag'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: addAppoggiatura,
      },
      {
        id: 'note-hidden',
        title: t(selectionHidden ? 'command.show.title' : 'command.hide.title'),
        description: t('command.hide.description'),
        group: t('palette.playing'),
        shortcut: 'V',
        keywords: ['hide', 'show', 'invisible', 'visible', 'visibility', 'rest'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: toggleHidden,
      },
      ...NOTE_COLORS.map(({ key, color }) => ({
        id: key.replace('.', '-'),
        title: t('command.color', { color: t(key) }),
        description: t('command.color.description'),
        group: t('palette.playing'),
        keywords: ['colour color note farbe'],
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => {
          const eventIds = (selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : []).flatMap((note) => note.coreEntityId ?? []);
          if (eventIds.length) handleApplyCommands([{ type: 'setNoteColor', eventIds, color }], t('inspector.color'));
        },
      })),
      ...([['triplet', 0.667], ['light', 0.6], ['hard', 0.75], ['straight', 0.5]] as const).map(([name, ratio]) => ({
        id: `swing-${name}`,
        title: t(`command.swing.${name}`),
        description: t('command.swing.description'),
        group: t('command.group.playback'),
        keywords: ['swing', 'shuffle', 'jazz', name],
        disabled: !hasScore,
        disabledReason: hasScore ? undefined : scoreRequired,
        onRun: () => handleApplyCommands([{ type: 'setSwing', ratio }]),
      })),
      ...BEAM_MODES.map((mode) => ({
        id: `beam-${mode}`,
        title: `${t('palette.beams')}: ${t(`beam.${mode}`)}`,
        description: t('command.beam.description'),
        group: t('palette.beams'),
        keywords: ['beam', mode],
        disabled: Boolean(pitchedSelectionDisabledReason),
        disabledReason: pitchedSelectionDisabledReason,
        onRun: () => setBeam(mode),
      })),
      ...COMMAND_CENTER_DYNAMIC_ACTIONS.map((action) => ({
        id: action.id,
        title: t(action.titleKey),
        description: t('command.dynamic.description'),
        group: t('command.group.dynamics'),
        disabled: Boolean(noteSelectionDisabledReason),
        disabledReason: noteSelectionDisabledReason,
        onRun: () => addDynamic(action.dynamic),
      })),
      ...COMMAND_CENTER_BARLINE_ACTIONS.map((action) => ({
        id: action.id,
        title: t(action.titleKey),
        description: t('command.barline.description'),
        group: t('command.group.barlines'),
        disabled: Boolean(measureSelectionDisabledReason),
        disabledReason: measureSelectionDisabledReason,
        onRun: () => setBarlineAtSelection(action.barline),
      })),
      ...COMMAND_CENTER_STRUCTURE_ACTIONS.map((action) => ({
        id: action.id,
        title: t(action.titleKey),
        description: t(action.descriptionKey, { measure: shownBar(coreDocument, targetMeasure) }),
        group: t('command.group.structure'),
        keywords: ['measure structure', 'repeat ending', 'inspector measure', ...action.keywords],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => {
          const bars = [targetMeasure, ...(selectedNote ? selectedNotes.map((note) => note.measureNumber) : [])];
          // A bracket lies over all selected bars; everything else goes to the bar of the selection.
          handleApplyCommands(action.id.startsWith('structure-set-ending') ? action.buildCommands(Math.min(...bars), Math.max(...bars)) : action.buildCommands(targetMeasure, targetMeasure), action.label);
        },
      })),
      {
        id: 'open-inspector-repeats-endings',
        title: t('command.inspector.repeatsEndings.title'),
        description: t('command.inspector.repeatsEndings.description'),
        group: t('command.group.structure'),
        keywords: ['structure inspector repeat ending volta measure workflow'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('repeats-endings'),
      },
      {
        id: 'open-inspector-measure',
        title: t('command.inspector.measure.title'),
        description: t('command.inspector.measure.description'),
        group: t('command.group.structure'),
        keywords: ['structure inspector measure tools insert delete system break page break spacing'],
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => focusInspectorTarget('measure'),
      },
      {
        id: 'duplicate-selection',
        title: t('command.duplicate.title'),
        description: selectedItemDescription,
        group: t('command.group.selectionEdits'),
        shortcut: 'Cmd D',
        disabled: !selectedNote && selectedNotes.length === 0,
        disabledReason: !hasScore
          ? scoreRequired
          : !selectedNote && selectedNotes.length === 0
            ? selectionRequired
            : undefined,
        onRun: duplicateSelection,
      },
      {
        id: 'delete-selection',
        title: deleteTitle,
        description: selectedMeasureNumbers.length
          ? t(selectedMeasureNumbers.length === 1 ? 'command.delete.count1' : 'command.delete.count', { count: selectedMeasureNumbers.length })
          : t('command.delete.description'),
        group: t('command.group.notation'),
        shortcut: 'Del',
        disabled: !canDelete,
        disabledReason: !hasScore
          ? scoreRequired
          : !canDelete
            ? selectionRequired
            : undefined,
        onRun: handleDeleteSelection,
      },
      {
        id: 'clear-selection',
        title: t('command.clear.title'),
        description: selectedItemDescription,
        group: t('command.group.notation'),
        disabled: selection.selectionCount === 0,
        disabledReason: !hasScore
          ? scoreRequired
          : selection.selectionCount === 0
            ? selectionRequired
            : undefined,
        onRun: clearSelection,
      },
      {
        id: 'copy-selection',
        title: t('command.copy.title'),
        description: selectedItemDescription,
        group: t('command.group.clipboard'),
        shortcut: 'Cmd C',
        disabled: !selectedNote && selection.selectionCount === 0,
        disabledReason: !hasScore
          ? scoreRequired
          : !selectedNote && selection.selectionCount === 0
            ? selectionRequired
            : undefined,
        onRun: copySelection,
      },
      {
        id: 'cut-selection',
        title: t('command.cut.title'),
        description: selectedItemDescription,
        group: t('command.group.clipboard'),
        shortcut: 'Cmd X',
        disabled: !selectedNote && selection.selectionCount === 0,
        disabledReason: !hasScore
          ? scoreRequired
          : !selectedNote && selection.selectionCount === 0
            ? selectionRequired
            : undefined,
        onRun: cutSelection,
      },
      {
        id: 'paste-selection',
        title: t('command.paste.title'),
        description: t('command.paste.count', { count: clipboardCount }),
        group: t('command.group.clipboard'),
        shortcut: 'Cmd V',
        disabled: !selectedNote || clipboardCount === 0,
        disabledReason: !hasScore
          ? scoreRequired
          : !selectedNote
          ? noteRequired
          : clipboardCount === 0
            ? t('command.disabled.clipboardEmpty')
            : undefined,
        onRun: pasteClipboard,
      },
      {
        id: 'undo',
        title: t('command.undo.title'),
        description: t('command.undo.description'),
        group: t('command.group.history'),
        shortcut: 'Cmd Z',
        disabled: !hasScore || !canUndo,
        disabledReason: !hasScore
          ? scoreRequired
          : !canUndo
            ? t('command.disabled.undoEmpty')
            : undefined,
        onRun: handleUndo,
      },
      {
        id: 'redo',
        title: t('command.redo.title'),
        description: t('command.redo.description'),
        group: t('command.group.history'),
        shortcut: 'Shift Cmd Z',
        disabled: !hasScore || !canRedo,
        disabledReason: !hasScore
          ? scoreRequired
          : !canRedo
            ? t('command.disabled.redoEmpty')
            : undefined,
        onRun: handleRedo,
      },
      {
        id: 'assistant-panel',
        title: t('command.assistant.title'),
        description: t('command.assistant.description'),
        group: t('command.group.workspace'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => {
          setSidebarCollapsed(false);
          setWorkspaceTab('assistant');
        },
      },
      ...(liveAgent && window.nexNoteAgentAccess ? [{
        id: 'ask-claude',
        title: t('command.askClaude.title'),
        description: t('command.askClaude.description'),
        group: t('command.group.workspace'),
        shortcut: ASK_CLAUDE_SHORTCUT,
        onRun: () => { void askClaude(); },
      }] : []),
      {
        id: 'library-panel',
        title: t('command.library.title'),
        description: t('command.library.description'),
        group: t('command.group.workspace'),
        onRun: () => {
          setSidebarCollapsed(false);
          setWorkspaceTab('library');
        },
      },
      {
        id: 'inspector-panel',
        title: t('command.inspector.title'),
        description: t('command.inspector.description'),
        group: t('command.group.workspace'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => {
          setSidebarCollapsed(false);
          setWorkspaceTab('inspector');
        },
      },
    ];
  }, [
    printView,
    toggleInspectorPanel,
    handleRemoveBreaks,
    writtenBreaks,
    canRedo,
    canUndo,
    activePlaybackNote,
    chordInputMode,
    clearSelection,
    coreDocument,
    clipboardCount,
    copySelection,
    addDynamic,
    dispatchScoreViewCommand,
    duplicateSelection,
    handleDownload,
    handleDownloadAbc,
    handleDownloadPracticePack,
    handleDeleteSelection,
    handleLayoutCleanup,
    handleCloseScore,
    handleApplyCommands,
    handleOpenFilePicker,
    handleOpenNewScoreDialog,
    handlePlay,
    handlePrintScore,
    handlePrintViewToggle,
    handleRedo,
    handleSave,
    handleSaveAs,
    handleSaveProject,
    handleStartBlankScore,
    handleUndo,
    insertRest,
    fillSlashMeasure,
    focusEditPaletteSection,
    focusInspectorTarget,
    layoutCleanupLoading,
    metronomeEnabled,
    midiLoading,
    noteInputMode,
    pause,
    pasteClipboard,
    playbackState,
    printView,
    currentMeasure,
    selectedBarlineMeasureNumber,
    selectedMeasureNumbers,
    selectedNote,
    selectedNotes,
    selection.selectionCount,
    session.viewMode,
    setBarlineAtSelection,
    setVoice,
    stop,
    t,
    clearArticulations,
    noteInputAnchor,
    handlePartChoice,
    partChoices,
    viewedPartId,
    toggleArticulation,
    toggleNoteMark,
    toggleDoubleDot,
    toggleCueNotes,
    toggleHidden,
    selectionHidden,
    askClaude,
    liveAgent,
    addAppoggiatura,
    toggleBend,
    toggleGuitarTechnique,
    coreDocument,
    setBeam,
    toggleChordInputMode,
    toggleSlur,
    toggleTie,
    rearrangeStaves,
    exchangeSelectedVoices,
    moveSelectedNoteToAdjacentStaff,
    extendSelection,
    handleWorkspaceMode, midiOutput.status, connectMidiOutput,
    workspaceMode,
    reshapeBars,
    repeatBarsBefore,
    handwriting,
    toggleHandwriting,
    toggleNoteInput,
    transposeSemitones,
    xml,
  ]);

  // Asked again when a key changes: `shownPreset` counts those.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const commandCenterActions = useMemo(() => withOwnKeys(builtInCommands, getOwnKeys()), [builtInCommands, shownPreset]);
  commandCenterActionsRef.current = commandCenterActions;

  // Right click: the press has selected what is under the pointer, or left a larger selection around it alone.
  const handleScoreContextMenu = useCallback((event: ReactMouseEvent) => {
    if ((event.target as Element | null)?.closest('input, select, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    setContextMenuAt({ x: event.clientX, y: event.clientY });
  }, []);
  const contextMenuGroups = useMemo<ContextMenuItem[][]>(() => {
    if (!contextMenuAt) return [];
    const byId = new Map(commandCenterActions.map((action) => [action.id, action]));
    const hasNote = Boolean(selectedNote && !selectedNote.isRest);
    return [
      ['cut-selection', 'copy-selection', 'paste-selection', 'duplicate-selection', 'delete-selection', 'note-hidden', 'select-up-to', 'select-more'],
      hasNote ? ['articulation-staccato', 'articulation-accent', 'articulation-tenuto', 'note-mark-trill-mark', 'toggle-tie', 'toggle-slur'] : [],
      hasNote && ['eighth', '16th', '32nd', '64th', '128th'].includes(selectedNote?.durationType ?? '') ? ['beam-join', 'beam-break'] : [],
      selectedNote ? ['focus-chord-symbol', ...(['lyrics', 'dynamic', 'staffText', 'tempo', 'rehearsal'] as const).map((kind) => `inline-entry-${kind}`)] : [],
      ['structure-insert-measure-after', 'structure-delete-measure', 'structure-system-break'],
    ].map((ids) => ids.flatMap((id) => {
      const action = byId.get(id);
      return action ? [{ id, label: id.startsWith('inline-entry-') ? `${t(`entry.label.${id.slice(13) as 'chord'}`)}…` : action.title, shortcut: action.shortcut, literalKey: action.literalKey, disabled: action.disabled, onRun: () => { void action.onRun(); } }] : [];
    }));
  }, [commandCenterActions, contextMenuAt, selectedNote, t]);

  const fileMenuItems = useMemo<FileMenuItem[]>(() => {
    const hasScore = Boolean(xml);
    const scoreRequired = t('command.disabled.scoreRequired');
    const coreScoreRequired = t('command.disabled.coreScoreRequired');
    return [
      {
        id: 'new',
        label: t('app.newFile'),
        shortcut: 'Cmd N',
        onRun: handleOpenNewScoreDialog,
      },
      {
        id: 'open',
        label: t('app.openFile'),
        shortcut: 'Cmd O',
        onRun: handleOpenFilePicker,
      },
      {
        id: 'open-abc-text',
        label: t('abcText.title'),
        onRun: () => setAbcTextOpen(true),
      },
      {
        id: 'save',
        label: t('menu.save'),
        shortcut: 'Cmd S',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        separatorBefore: true,
        onRun: handleSave,
      },
      {
        id: 'save-as',
        label: t('app.saveAs'),
        shortcut: 'Shift Cmd S',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handleSaveAs,
      },
      {
        id: 'save-project',
        label: t('app.saveProject'),
        disabled: !coreDocument,
        disabledReason: !coreDocument ? coreScoreRequired : undefined,
        onRun: handleSaveProject,
      },
      {
        id: 'project-folder',
        label: t('projectFolder.menu'),
        onRun: handleProjectFolder,
      },
      ...(viewedPartId ? [{
        id: 'export-part-mxl',
        label: t('command.exportPartMxl.title', { part: viewedPartName }),
        separatorBefore: true,
        onRun: () => { void handleDownloadPart(); },
      }, {
        id: 'export-part-midi',
        label: t('command.exportPartMidi.title', { part: viewedPartName }),
        onRun: () => { void handleDownloadPartMidi(); },
      }] : []),
      {
        id: 'export-mxl',
        label: viewedPartId ? t('app.downloadMxlScore') : t('app.downloadMxl'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        separatorBefore: true,
        onRun: () => { void handleDownload(); },
      },
      {
        id: 'export-midi',
        label: t('command.exportMidi.title'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadMidi(); },
      },
      {
        id: 'export-audio',
        label: t('command.exportAudio.title'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadAudio(); },
      },
      {
        id: 'export-abc',
        label: t('app.exportAbc'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadAbc(); },
      },
      {
        id: 'export-practice',
        label: t('app.exportPracticePack'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => { void handleDownloadPracticePack(); },
      },
      {
        id: 'page-setup',
        label: t('pageSetup.menu'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        separatorBefore: true,
        onRun: () => setPageSetupOpen(true),
      },
      {
        id: 'print',
        label: t('app.printScore'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handlePrintScore,
      },
      {
        id: 'print-all-parts',
        label: t('partView.printAll'),
        disabled: !hasScore || partChoices.length < 3,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handlePrintAllParts,
      },
      {
        id: 'close',
        label: t('menu.closeScore'),
        shortcut: 'Cmd W',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        danger: true,
        separatorBefore: true,
        onRun: handleCloseScore,
      },
    ];
  }, [
    coreDocument,
    handleCloseScore,
    handleDownload,
    handleDownloadAbc,
    handleDownloadPracticePack,
    handleOpenFilePicker,
    handleOpenNewScoreDialog,
    handlePrintScore,
    handleProjectFolder,
    handleSave,
    handleSaveAs,
    handleSaveProject,
    t,
    xml,
  ]);

  /** The Export button of the header: every way out of the app, also for the shells without a menu bar. */
  const exportMenuItems = useMemo<FileMenuItem[]>(() => {
    const entry = (id: string, change: Partial<FileMenuItem>): FileMenuItem[] => fileMenuItems.filter((item) => item.id === id).map((item) => ({ ...item, separatorBefore: Boolean(change.heading), ...change }));
    // A browser and the iPad write a PDF from their print dialog; the desktop app writes the file itself.
    const writesPdf = Boolean(getNexNoteElectronApi()?.exportPdf);
    const print = entry('print', { icon: 'print', label: t(writesPdf ? 'export.print' : 'export.printOrPdf'), shortcut: 'Cmd P', heading: t('export.paper'), separatorBefore: false });
    return [
      ...(writesPdf ? print.map((item): FileMenuItem => ({ ...item, id: 'export-pdf', icon: 'file', label: t('export.pdf'), shortcut: 'Shift Cmd E', onRun: handleExportPdf })) : []),
      ...print.map((item) => ({ ...item, heading: writesPdf ? undefined : item.heading })),
      ...entry('export-part-mxl', { icon: 'code', hint: '.mxl', heading: t('export.exchange') }),
      ...entry('export-mxl', { icon: 'code', label: viewedPartId ? t('app.downloadMxlScore') : 'MusicXML', hint: '.mxl', heading: viewedPartId ? undefined : t('export.exchange') }),
      ...entry('export-part-midi', { icon: 'note', hint: '.mid' }),
      ...entry('export-midi', { icon: 'note', label: viewedPartId ? t('app.downloadMidiScore') : 'MIDI', hint: '.mid' }),
      ...entry('export-audio', { icon: 'note', label: t('export.audio'), hint: '.wav' }),
      ...entry('export-abc', { icon: 'abc', label: t('export.abc'), hint: '.abc' }),
      ...entry('export-practice', { icon: 'box', label: t('export.practicePack'), heading: t('export.practice') }),
      ...entry('save-as', { icon: 'save', heading: t('export.save') }),
      ...entry('save-project', { icon: 'folder', label: t('export.project'), hint: '.nxn' }),
    ];
  }, [fileMenuItems, handleExportPdf, t, viewedPartId]);

  /** Behind the name of the score: what is done with the file as a whole. The Mac app has no other menu in the window. */
  const scoreMenuItems = useMemo<FileMenuItem[]>(
    () => ['new', 'open', 'save', 'save-as', 'save-project', 'project-folder', 'page-setup', 'close'].flatMap((id) => fileMenuItems.filter((item) => item.id === id)),
    [fileMenuItems],
  );
  const handleToolbarPanel = useCallback((next: ToolbarPanel) => {
    if (next === 'mixer') setMixerOpen((open) => !open);
    else setNotePanel((current) => (current === next ? null : next));
  }, []);

  const editMenuItems = useMemo<FileMenuItem[]>(() => {
    const hasScore = Boolean(xml);
    const scoreRequired = t('command.disabled.scoreRequired');
    const noteRequired = t('command.disabled.noteRequired');
    const selectionRequired = t('command.disabled.selectionRequired');
    const hasSelection = Boolean(selectedNote || selectedNotes.length > 0 || selection.selectionCount > 0);

    return [
      {
        id: 'undo',
        label: t('command.undo.title'),
        shortcut: 'Cmd Z',
        disabled: !hasScore || !canUndo,
        disabledReason: !hasScore
          ? scoreRequired
          : !canUndo
            ? t('command.disabled.undoEmpty')
            : undefined,
        onRun: handleUndo,
      },
      {
        id: 'redo',
        label: t('command.redo.title'),
        shortcut: 'Shift Cmd Z',
        disabled: !hasScore || !canRedo,
        disabledReason: !hasScore
          ? scoreRequired
          : !canRedo
            ? t('command.disabled.redoEmpty')
            : undefined,
        onRun: handleRedo,
      },
      {
        id: 'copy',
        label: t('command.copy.title'),
        shortcut: 'Cmd C',
        disabled: !hasSelection,
        disabledReason: !hasScore
          ? scoreRequired
          : !hasSelection
            ? selectionRequired
            : undefined,
        separatorBefore: true,
        onRun: copySelection,
      },
      {
        id: 'cut',
        label: t('command.cut.title'),
        shortcut: 'Cmd X',
        disabled: !hasSelection,
        disabledReason: !hasScore
          ? scoreRequired
          : !hasSelection
            ? selectionRequired
            : undefined,
        onRun: cutSelection,
      },
      {
        id: 'paste',
        label: t('command.paste.title'),
        shortcut: 'Cmd V',
        disabled: !selectedNote || clipboardCount === 0,
        disabledReason: !hasScore
          ? scoreRequired
          : !selectedNote
            ? noteRequired
            : clipboardCount === 0
              ? t('command.disabled.clipboardEmpty')
              : undefined,
        onRun: pasteClipboard,
      },
      {
        id: 'duplicate',
        label: t('command.duplicate.title'),
        shortcut: 'Cmd D',
        disabled: !hasSelection,
        disabledReason: !hasScore
          ? scoreRequired
          : !hasSelection
            ? selectionRequired
            : undefined,
        onRun: duplicateSelection,
      },
      {
        id: 'delete',
        label: deleteTitle,
        shortcut: 'Del',
        disabled: !canDelete,
        disabledReason: !hasScore
          ? scoreRequired
          : !canDelete
            ? selectionRequired
            : undefined,
        onRun: handleDeleteSelection,
      },
      {
        id: 'clear-selection',
        label: t('command.clear.title'),
        disabled: !hasSelection,
        disabledReason: !hasScore
          ? scoreRequired
          : !hasSelection
            ? selectionRequired
            : undefined,
        onRun: clearSelection,
      },
      {
        id: 'insert-bars',
        label: t('insertBars.menu'),
        disabled: !coreDocument,
        disabledReason: !coreDocument ? scoreRequired : undefined,
        onRun: () => setInsertBarsOpen(true),
      },
      {
        id: 'transpose',
        label: t('transpose.menu'),
        disabled: !coreDocument,
        disabledReason: !coreDocument ? scoreRequired : undefined,
        onRun: () => setTransposeOpen(true),
      },
      {
        id: 'select-up-to',
        label: t('selectUpTo.title'),
        disabled: !selectedNote || noteInputMode,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => setSelectUpTo(true),
      },
      {
        id: 'select-more',
        label: `${t('selectMore.title')}…`,
        disabled: !selectedNote,
        disabledReason: !hasScore ? scoreRequired : !selectedNote ? noteRequired : undefined,
        onRun: () => setSelectMoreOpen(true),
      },
      {
        id: 'instruments',
        label: t('instruments.menu'),
        separatorBefore: true,
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => setInstrumentsOpen(true),
      },
    ];
  }, [
    canRedo,
    canUndo,
    clearSelection,
    clipboardCount,
    copySelection,
    cutSelection,
    duplicateSelection,
    handleDeleteSelection,
    handleRedo,
    handleUndo,
    noteInputMode,
    pasteClipboard,
    selectedMeasureNumbers.length,
    selectedNote,
    selectedNotes.length,
    t,
    xml,
  ]);

  const viewMenuItems = useMemo<FileMenuItem[]>(() => {
    const hasScore = Boolean(xml);
    const activeViewMode = session.viewMode ?? 'continuous-vertical';
    const scoreRequired = t('command.disabled.scoreRequired');
    const activeViewReason = t('command.disabled.alreadyActive');

    return [
      {
        id: 'focus-find',
        label: t('command.find.title'),
        shortcut: 'Cmd F',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('focus-find'),
      },
      {
        id: 'toggle-navigator',
        label: t('command.navigator.title'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('toggle-navigator'),
      },
      {
        id: 'toggle-piano',
        label: t('command.piano.title'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: togglePiano,
      },
      {
        id: 'zoom-in',
        label: t('command.zoomIn.title'),
        shortcut: 'Cmd +',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        separatorBefore: true,
        onRun: () => dispatchScoreViewCommand('zoom-in'),
      },
      {
        id: 'zoom-out',
        label: t('command.zoomOut.title'),
        shortcut: 'Cmd -',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('zoom-out'),
      },
      {
        id: 'zoom-reset',
        label: t('command.zoomReset.title'),
        shortcut: 'Cmd 0',
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: () => dispatchScoreViewCommand('zoom-reset'),
      },
      {
        id: 'view-page',
        label: t('command.view.page.title'),
        disabled: !hasScore || activeViewMode === 'page',
        disabledReason: !hasScore
          ? scoreRequired
          : activeViewMode === 'page'
            ? activeViewReason
            : undefined,
        separatorBefore: true,
        onRun: () => dispatchScoreViewCommand('set-view-mode', 'page'),
      },
      {
        id: 'view-continuous-vertical',
        label: t('command.view.continuousVertical.title'),
        disabled: !hasScore || activeViewMode === 'continuous-vertical',
        disabledReason: !hasScore
          ? scoreRequired
          : activeViewMode === 'continuous-vertical'
            ? activeViewReason
            : undefined,
        onRun: () => dispatchScoreViewCommand('set-view-mode', 'continuous-vertical'),
      },
      {
        id: 'view-continuous-horizontal',
        label: t('command.view.continuousHorizontal.title'),
        disabled: !hasScore || activeViewMode === 'continuous-horizontal',
        disabledReason: !hasScore
          ? scoreRequired
          : activeViewMode === 'continuous-horizontal'
            ? activeViewReason
            : undefined,
        onRun: () => dispatchScoreViewCommand('set-view-mode', 'continuous-horizontal'),
      },
      {
        id: 'stage-view',
        label: t('stage.open'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        separatorBefore: true,
        onRun: handleStageOpen,
      },
      {
        id: 'print-view',
        label: printView ? t('app.editView') : t('app.printView'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        separatorBefore: true,
        onRun: handlePrintViewToggle,
      },
      {
        id: 'print-score',
        label: t('app.printScore'),
        disabled: !hasScore,
        disabledReason: !hasScore ? scoreRequired : undefined,
        onRun: handlePrintScore,
      },
    ];
  }, [
    dispatchScoreViewCommand,
    handlePrintScore,
    handlePrintViewToggle,
    printView,
    session.viewMode,
    t,
    xml,
  ]);

  const scoreOnlyEmbed = embedConfig.enabled && embedConfig.scoreOnly;
  const renderScoreEditor = (viewOnly = false, stage = false) => (
    <ScoreEditor
      statusSlotRef={viewOnly ? undefined : setStatusSlot}
      pianoToggle={viewOnly || workspaceMode !== 'write' || fingerEntry || onDrumStaff ? undefined : { open: pianoOpen, onToggle: togglePiano }}
      xml={shownXml}
      pageKey={`${openedCount}:${viewedPartId}`}
      coreDocument={shownDocument}
      partChoices={viewOnly ? undefined : partChoices}
      partChoiceLabel={t('partView.label')}
      drawnRestLineRef={viewOnly ? undefined : drawnRestLineRef}
      colorOutOfRange={colorOutOfRange}
      onPartChoice={handlePartChoice}
      concertPitch={viewOnly || !transposes ? undefined : { on: Boolean(coreDocument?.concertPitch), label: t('concertPitch.label'), title: t('concertPitch.description'), onToggle: toggleConcertPitch }}
      diagnostics={diagnostics}
      editorError={editorError}
      noteInputAnchor={viewOnly ? null : noteInputAnchor}
      selectedNote={viewOnly ? null : selectedNote}
      selectedNotes={viewOnly ? [] : selectedNotes}
      selectedMark={viewOnly ? null : selectedMark}
      onMoveSpanEnd={viewOnly ? undefined : moveSpanEnd}
      noteInputMode={viewOnly ? false : noteInputMode}
      inputByDurationMode={viewOnly ? false : inputByDurationMode}
      preparedDurationActivePitch={viewOnly ? null : preparedDurationActivePitch}
      selectedDuration={selectedDuration}
      selectedAccidental={selectedAccidental}
      isDotted={isDotted}
      selectedVoice={selectedVoice}
      entryMode={entryMode}
      chordInputMode={viewOnly ? false : chordInputMode}
      currentMeasure={currentMeasure}
      playbackState={playbackState}
      playbackActive={viewOnly && !stage ? false : playbackState === 'playing'}
      playbackCursorTarget={viewOnly && !stage ? null : playbackCursorTarget}
      playbackPlayhead={viewOnly && !stage ? null : playhead}
      playbackTransport={viewOnly && !stage ? null : playbackTransport}
      followPlayback={(stage || !viewOnly) && followPlayback}
      bottomBarSlot={viewOnly ? undefined : bottomBarSlot}
      navigatorSlot={viewOnly ? undefined : navigatorSlot}
      layoutMode={!viewOnly && workspaceMode === 'layout'}
      showMargins={showMargins}
      showBreaks={showBreaks}
      pagesSideBySide={pagesSideBySide}
      onNoteClick={viewOnly ? () => undefined : handleScoreNoteClick}
      pencilOnlyInput={pencilInUse && noteInputMode && !printView}
      handwriting={!viewOnly && handwriting && handwritingOnPage}
      onEndHandwriting={endHandwriting}
      fingerEntry={!viewOnly && fingerEntry}
      extendNextClick={!viewOnly && selectUpTo}
      onExtendedClick={endSelectUpTo}
      onPlaceNoteAt={viewOnly ? () => undefined : placeNoteAt}
      latestDocumentRevision={scoreRevision}
      onSetChordSymbol={viewOnly ? undefined : setHarmonyAtSelection}
      onApplyInlineEntry={viewOnly ? undefined : applyInlineEntryCommands}
      onSetGuitarFret={viewOnly ? undefined : setGuitarFretAtNote}
      onPlaybackSeekRequest={viewOnly ? undefined : (target) => { void seekToCursorTarget(target); }}
      onInputValueClick={viewOnly ? undefined : setNoteToInputValue}
      onDragTransposeCommit={viewOnly ? undefined : ({ note, step, alter, octave }) => commitDraggedPitch({ note, step, alter, octave })}
      onDragPitchPreview={viewOnly ? undefined : previewNote}
      onDirectEntryPitchPreview={viewOnly || !inputAuditionEnabled ? undefined : previewNote}
      onDragStringCommit={viewOnly ? undefined : ({ note, string, fret }) => commitDraggedGuitarString({ note, string, fret })}
      onMeasureSelectionChange={viewOnly ? undefined : handleMeasureSelectionChange}
      clearMeasureSelectionSignal={clearMeasureSelectionSignal}
      sessionViewMode={stage ? 'continuous-vertical' : session.viewMode}
      sessionZoomPercent={stage ? stageZoom : session.zoomPercent}
      onSessionViewModeChange={stage ? undefined : (viewMode) => updateSession({ viewMode })}
      onSessionZoomPercentChange={stage ? handleStageZoom : (zoomPercent) => updateSession({ zoomPercent })}
      onRenderStart={handleScoreRenderStart}
      onRenderError={handleScoreRenderError}
      semanticGridReady={!importLifecycle.deferred || ['debugGridReady', 'midiReady'].includes(importLifecycle.phase)}
      onOsmdReady={handleOsmdReady}
    />
  );

  if (embedConfig.enabled && embedStartup.phase === 'error') {
    return (
      <EmbedStartupScreen phase="error" message={embedStartup.message} />
    );
  }

  if (embedConfig.enabled && embedStartup.phase !== 'ready') {
    return (
      <EmbedStartupScreen phase={embedStartup.phase} message={embedStartup.message}>
        {xml ? (
          <div className="h-full w-full overflow-hidden bg-nex-score-bg">
            {renderScoreEditor(scoreOnlyEmbed)}
          </div>
        ) : null}
      </EmbedStartupScreen>
    );
  }

  if (scoreOnlyEmbed) {
    return (
      <div className="nex-score-only-embed h-screen w-screen overflow-hidden bg-nex-score-bg" data-testid="score-only-embed">
        {renderScoreEditor(true)}
      </div>
    );
  }

  if (stageOpen && xml) {
    return (
      <>
        {agentPages}
        <StageView
          keysRef={stageKeysRef}
          playing={playbackState === 'playing'}
          onPlayPause={() => { if (playbackState === 'playing') pause(); else void handlePlay(); }}
          onZoom={dispatchScoreViewCommand}
          onLeave={handleStageLeave}
          texts={{ label: t('stage.label'), play: t('stage.play'), pause: t('stage.pause'), bigger: t('command.zoomIn.title'), smaller: t('command.zoomOut.title'), leave: t('stage.leave') }}
        >
          {renderScoreEditor(true, true)}
        </StageView>
      </>
    );
  }

  const assistantSettings = (
    <>
      <ClaudeDesktopSettings onChange={() => setLiveReconnects((count) => count + 1)} />
      {/* Provider selector */}
      {providerOptions.length > 0 && (
        <div data-testid="provider-selector" className="mb-7 flex items-center justify-between gap-6 text-sm text-nex-ink">
          <span>{t('settings.provider')}</span>
          <ProviderSelector
            provider={provider}
            ollamaModel={ollamaModel}
            onProviderChange={setProvider}
            onModelChange={handleOllamaModelChange}
            providerOptions={providerOptions}
            ollamaModels={aiModelSettings.providers.ollama.models}
            onOllamaModelsChange={handleOllamaModelsChange}
            compact
          />
        </div>
      )}
      <AiModelSettingsPanel
        settings={aiModelSettings}
        onSettingsChange={handleAiModelSettingsChange}
        onProviderChange={setProvider}
        onOllamaModelChange={handleOllamaModelChange}
        liveOllamaModels={ollamaModels}
        browserPreview={aiKeys.browserPreview}
        secureKeysAvailable={aiKeys.secureKeysAvailable}
        savedKeyProviders={aiKeys.savedKeyProviders}
        onSaveKey={aiKeys.saveKey}
        onDeleteSavedKey={aiKeys.deleteSavedKey}
      />
    </>
  );

  const layoutTools = (
    <>
      <label className="mr-3 flex shrink-0 cursor-pointer items-center gap-2.5 px-2 text-sm text-nex-ink">
        <input type="checkbox" className="nex-checkbox" checked={pagesSideBySide} onChange={(event) => {
          setPagesSideBySide(event.target.checked);
          localStorage.setItem(SPREAD_STORAGE_KEY, event.target.checked ? 'on' : 'off');
        }} />{t('layout.spread')}
      </label>
      <label className="flex shrink-0 cursor-pointer items-center gap-2.5 px-2 text-sm text-nex-ink">
        <input type="checkbox" className="nex-checkbox" checked={showMargins} onChange={(event) => setShowMargins(event.target.checked)} />{t('layout.showMargins')}
      </label>
      <label className="ml-3 flex shrink-0 cursor-pointer items-center gap-2.5 px-2 text-sm text-nex-ink">
        <input type="checkbox" className="nex-checkbox" checked={showBreaks} onChange={(event) => setShowBreaks(event.target.checked)} />{t('layout.showBreaks')}
      </label>
      <button type="button" className="nex-toolbar-field ml-3" title={t('layout.removeBreaks.description')} disabled={writtenBreaks.length === 0} onClick={handleRemoveBreaks}>
        {t('layout.removeBreaks')}
      </button>
    </>
  );
  const printButton = (
    <button type="button" className="nex-toolbar-field" title={formatShortcutHint(`${t('app.printScore')} (Cmd/Ctrl+P)`)} onClick={handlePrintScore}>
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 8V4h10v4M7 17H4V9h16v8h-3M7 14h10v6H7z" /></svg>
      {t('pageSetup.print')}
    </button>
  );
  const pencilFocusActive = pencilFocus && noteInputMode && !printView;
  const handlePageSetup = (setup: PageSetup) => {
    handleApplyCommands([viewedPartId
      ? { type: 'setPartLayout', partId: viewedPartId, layout: { ...coreDocument?.partLayouts?.[viewedPartId], pageSetup: setup } }
      : { type: 'setPageSetup', setup }], t('pageSetup.changed'));
  };

  return (
    <div data-pencil-focus={pencilFocusActive ? "true" : "false"} className={`nex-app-shell h-screen bg-nex-surface flex flex-col overflow-hidden ${printView ? 'nex-print-view' : ''}`}>
      {agentPages}
      {settingsOpen && (
        <SettingsDialog
          onClose={() => setSettingsOpen(false)}
          input={[
            { label: 'settings.audition', on: inputAuditionEnabled, toggle: () => setInputAuditionEnabled((on) => !on) },
            { label: 'settings.midi', on: midiInputEnabled, toggle: handleToggleMidiInput },
            { label: 'settings.rangeColors', on: colorOutOfRange, toggle: () => { localStorage.setItem(RANGE_COLORS_STORAGE_KEY, colorOutOfRange ? 'off' : 'on'); setColorOutOfRange(!colorOutOfRange); } },
            { label: 'settings.microphone', on: microphoneInputEnabled, toggle: handleToggleMicrophoneInput },
          ]}
          playback={[
            { label: 'mixer.style.interpreted', on: playingStyle === 'interpreted', toggle: () => choosePlayingStyle(playingStyle === 'interpreted' ? 'written' : 'interpreted') },
            { label: 'toolbar.follow', on: followPlayback, toggle: () => setFollowPlayback((on) => !on) },
            { label: 'settings.metronome', on: metronomeEnabled, toggle: () => setMetronomeEnabled((on) => !on) },
            { label: 'settings.loop', on: loopEnabled, toggle: () => setLoop(!loopEnabled) },
          ]}
          masterVolume={masterVolume}
          onMasterVolumeChange={setMasterVolumeState}
          onShowShortcuts={() => { setSettingsOpen(false); setShortcutsOnlyMode(true); setCommandCenterOpen(true); }}
          aiStatus={{ aiModelSettings, aiSettingsHydrated: aiModelSettingsHydrated, aiProvider: provider, ollamaModel, ollamaConnectionState, browserPreview: aiKeys.browserPreview }}
          assistant={assistantSettings}
        />
      )}
      <CommandCenter
        open={commandCenterOpen}
        actions={commandCenterActions}
        shortcutsOnly={shortcutsOnlyMode}
        onClose={() => { setCommandCenterOpen(false); setShortcutsOnlyMode(false); }}
        onSubmitQuery={handleCommandCenterQuerySubmit}
      />
      {xml && !printView && <KeySheetPanel actions={commandCenterActions} />}
      {appDialog}
      {contextMenuAt && (
        <ContextMenu groups={contextMenuGroups} x={contextMenuAt.x} y={contextMenuAt.y} label={t('contextMenu.label')} onClose={() => setContextMenuAt(null)} />
      )}
      {pageSetupOpen && coreDocument && (
        <PageSetupDialog
          setup={viewedPartId ? pageSetupOfPart(coreDocument, viewedPartId) : coreDocument.pageSetup}
          onClose={() => setPageSetupOpen(false)}
          onApply={(setup) => {
            handlePageSetup(setup);
            setPageSetupOpen(false);
          }}
        />
      )}
      {recordingOpen && (
        <RecordingDialog
          onClose={() => setRecordingOpen(false)}
          onOpen={(notation, title) => {
            setRecordingOpen(false);
            handleXmlFileLoaded(notation.xml, buildNewScoreFilename(title));
            if (notation.doubtfulBars.length) void ask({ title: t('recording.title'), body: t('recording.check', { bars: notation.doubtfulBars.join(', ') }), actions: [{ id: 'ok', label: t('abcText.ok'), kind: 'primary' }] });
          }}
        />
      )}
      {abcTextOpen && (
        <AbcTextDialog
          onClose={() => setAbcTextOpen(false)}
          onOpen={(text) => {
            setAbcTextOpen(false);
            openAbcText(text);
          }}
        />
      )}
      {insertBarsOpen && coreDocument && (
        <InsertBarsDialog
          first={Math.min(...barsForInsertion)}
          last={Math.max(...barsForInsertion)}
          barCount={coreDocument.score.parts[0]?.staves[0]?.measures.length ?? 1}
          nameOf={(bar) => shownBar(coreDocument, bar)}
          onClose={() => setInsertBarsOpen(false)}
          onInsert={(commands) => {
            handleApplyCommands(commands, t('insertBars.title'));
            setInsertBarsOpen(false);
          }}
        />
      )}
      {expressionMapsOpen && <ExpressionMapDialog midi={midiOutput} onClose={() => setExpressionMapsOpen(false)} />}
      {transposeOpen && coreDocument && (
        <TransposeDialog
          fifths={documentConcertKey(coreDocument)}
          eventIds={transposeTargets}
          onClose={() => setTransposeOpen(false)}
          onTranspose={(command) => {
            const refused = prepareDocumentCommands({ xml, coreDocument }, [command]).result.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
            if (refused) return say(refused.message);
            handleApplyCommands([command], t('transpose.title'));
            setTransposeOpen(false);
            return null;
          }}
        />
      )}
      {selectMoreOpen && selectMoreReference && coreDocument && (
        <SelectMoreDialog
          document={coreDocument}
          reference={selectMoreReference}
          selection={new Set(selectedNotes.map((note) => note.coreEntityId ?? ''))}
          onClose={() => setSelectMoreOpen(false)}
          onSelect={(notes) => {
            selectNotes(notes);
            setSelectMoreOpen(false);
          }}
        />
      )}
      {instrumentsOpen && coreDocument && (
        <InstrumentsDialog
          document={coreDocument}
          onClose={() => setInstrumentsOpen(false)}
          onApply={(command) => {
            const refused = prepareDocumentCommands({ xml, coreDocument }, [command]).result.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
            if (refused) return say(refused.message);
            handleApplyCommands([command], t('instruments.changed'));
            return null;
          }}
        />
      )}
      <NewScoreDialog
        open={newScoreDialogOpen}
        initialTab={newScoreInitialTab}
        onClose={() => setNewScoreDialogOpen(false)}
        onCreate={handleCreateNewScore}
        userTemplates={userTemplates}
        userTemplateStatus={userTemplateStatus ? t(userTemplateStatus.key, userTemplateStatus.values) : ''}
        onChooseUserTemplate={handleChooseUserTemplate}
        onImportTemplateFile={handleImportTemplateFile}
      />
      <BugReportDialog
        open={bugReportDialogOpen}
        filename={filename}
        directorySupported={supportsBugReportDirectoryExport()}
        directoryLabel={say(bugReportDirectoryLabel)}
        onChooseDirectory={handleChooseBugReportDirectory}
        onClose={() => setBugReportDialogOpen(false)}
        onExport={handleExportBugReport}
      />
      {fileOverWindow && <div className="start-drop" role="status">{t('start.drop')}</div>}
      {activeStatus && (
        <div
          className={`nex-workspace-status pointer-events-none fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-lg border px-4 py-3 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.85)] backdrop-blur ${
            activeStatusIsError
              ? 'border-red-200 bg-red-50/95'
              : 'border-slate-200 bg-white/95'
          }`}
          role={activeStatusIsError ? 'alert' : 'status'}
          data-testid={activeStatusIsError ? 'embed-error' : 'embed-status'}
        >
          <div className="flex items-center gap-3">
            {activeStatusIsLoading && (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-slate-700" />
            )}
            <div>
              <p className={`text-sm font-medium ${activeStatusIsError ? 'text-red-700' : 'text-slate-700'}`}>{activeStatus}</p>
              {importStatus.startsWith(t('start.reconstruct')) && (
                <p className="mt-0.5 text-xs text-slate-500">{t('start.midiSlow')}</p>
              )}
              {importStatus && !activeStatusIsError && openingProgress.state && <OpeningProgress key={openingProgress.state.startedAt} progress={openingProgress.state} />}
            </div>
          </div>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept={IMPORT_FILE_ACCEPT}
        multiple
        className="hidden"
        style={{ caretColor: 'transparent' }}
        suppressHydrationWarning
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length === 0) return;

          await handleSelectedFiles(files);
        }}
      />
      {xml && (
      <header className="nex-brand-toolbar relative border-b nex-header-zones px-5 h-[72px] whitespace-nowrap shrink-0" data-testid="app-header">
        <div className="flex min-w-0 items-center gap-2">
        {/* Logo + name */}
        <NexNoteBrand compact className="shrink-0" />

        {/* Filename */}
        {xml && filename && (
          <>
            <div className="mx-1 h-6 w-px shrink-0 bg-nex-border" />
            <FileMenu menuId="score" trigger="name" label={filename.replace(/\.(musicxml|mxl|xml|abc|mid|midi|mscz|mscx|nxn)$/i, '')} title={filename} items={scoreMenuItems} />
            {currentScoreId && saveState !== 'idle' && (
              <span
                role="img"
                aria-label={t(`save.${saveState}`)}
                data-testid="save-state"
                data-save-state={saveState}
                title={t(`save.${saveState}`)}
                className={`h-2 w-2 shrink-0 rounded-full ${
                  saveState === 'failed' ? 'bg-red-600' : saveState === 'saved' ? 'bg-emerald-500' : 'bg-nex-accent'
                }`}
              />
            )}
          </>
        )}

        <div role="menubar" aria-label={t('menu.score')} className="nex-electron-hidden flex shrink-0 items-center gap-1.5">
          <FileMenu menuId="file" label={t('command.group.file')} items={fileMenuItems} />
          <FileMenu menuId="edit" label={t('app.editMenu')} items={editMenuItems} />
          <FileMenu menuId="view" label={t('app.viewMenu')} items={viewMenuItems} />
        </div>

        </div>

        <WorkspaceModeSwitch mode={workspaceMode} onChange={handleWorkspaceMode} />

        <div className="flex items-center justify-end gap-2">

        {debugMode && (
          <>
            <div className="w-px h-5 bg-nex-border shrink-0" />
            <button
              onClick={() => {
                setBugReportDialogOpen(true);
                recordBugReportEvent('bug-report', 'open-dialog', {
                  filename,
                });
              }}
              title={t('app.reportBug')}
              className="h-8 rounded-md bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 hover:text-rose-900 whitespace-nowrap"
            >
              {t('app.reportBug')}
            </button>
          </>
        )}

        <button
          onClick={() => {
            setCommandCenterOpen(true);
            recordBugReportEvent('workspace', 'open-command-center', {
              source: 'header',
            });
          }}
          title={formatShortcutHint(`${t('app.searchCommands')} (Cmd/Ctrl+K)`)}
          aria-label={t('app.searchCommands')}
          className="nex-header-command-center nex-chip-button hidden h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-nex-border bg-nex-surface px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-nex-ink sm:flex"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z" />
          </svg>
          <kbd className="rounded border border-nex-border bg-white px-1 py-0.5 text-[11px] leading-none text-slate-500">{shortcutLabel('Cmd+K')}</kbd>
        </button>
        <button
          onClick={handleOpenFilePicker}
          title={t('app.openFile')}
          className="nex-header-native-only nex-brand-button h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
            </svg>
            <span className="nex-header-action-label hidden sm:inline">{t('app.openFile')}</span>
          </span>
        </button>
        <button
          onClick={() => { setWorkspaceTab('library'); setSidebarCollapsed(false); setPencilFocus(false); }}
          title={t('app.library')}
          className={`h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors ${
            workspaceTab === 'library' && !sidebarCollapsed && !notePanel && workspaceMode === 'write'
              ? 'nex-brand-active'
              : 'nex-brand-button'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
            <span className="sr-only">{t('app.library')}</span>
          </span>
        </button>
        <button
          onClick={handlePrintViewToggle}
          title={printView ? t('app.editView') : t('app.printView')}
          className={`nex-header-native-only w-8 h-8 shrink-0 flex items-center justify-center rounded-md transition-colors ${
            printView
              ? 'nex-brand-active'
              : 'nex-brand-button'
          }`}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 8V5a2 2 0 012-2h6a2 2 0 012 2v3M7 16H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 12h10v9H7v-9z" />
          </svg>
        </button>
        <button onClick={() => handleOpenNewScoreDialog()} title={t('app.newFile')} className="nex-header-native-only nex-brand-button w-8 h-8 shrink-0 flex items-center justify-center rounded-md transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </button>

        <FileMenu menuId="export" standalone label={t('app.export')} items={exportMenuItems} />

        <button type="button" data-testid="header-overflow-trigger" aria-haspopup="dialog" aria-label={t('app.settings')} title={t('app.settings')} onClick={() => setSettingsOpen(true)}
          className="nex-brand-button flex h-9 w-9 shrink-0 items-center justify-center rounded-md">
          <MenuIcon name="gear" />
        </button>
        </div>
      </header>
      )}

      <div className="flex-1 flex flex-col overflow-hidden">
        {!xml ? (
          <WelcomeScreen
            onCreateBlankScore={handleStartBlankScore}
            onChooseTemplate={handleOpenTemplateDialog}
            onOpenFile={handleOpenFilePicker}
            onFileSelected={handleSelectedFile}
            onFilesSelected={handleSelectedFiles}
            onOpenLibraryScore={handleLibraryOpen}
            sync={scoreSync}
            importStatus={importStatus}
            onSettings={() => setSettingsOpen(true)}
            onCreateScore={handleCreateNewScore}
            fileMenuItems={fileMenuItems.filter((item) => !item.disabled)}
            onCommands={(shortcuts) => { setShortcutsOnlyMode(shortcuts); setCommandCenterOpen(true); }}
            onReportBug={debugMode ? () => setBugReportDialogOpen(true) : undefined}
          />
        ) : (
          <div className="nex-editor-workspace flex-1 flex overflow-hidden">
            {/* Left panel: Score or Benchmark */}
            {showBenchmark ? (
              <BenchmarkPanel
                results={benchmarkResults}
                loading={benchmarkLoading}
                prompt={benchmarkPrompt}
                onApply={(newXml) => { handleXmlUpdate(newXml, { label: 'Benchmark apply' }); setBenchmarkResults([]); setProvider('ollama'); }}
                onClose={handleCloseBenchmark}
                onRunSuite={() => handleRunSuite()}
                onRunOllamaProviderSuite={handleRunOllamaProviderSuite}
                suiteRunning={suiteRunning}
                suiteProgress={suiteProgress}
                suiteResults={suiteResults}
                suiteTotalTests={BENCHMARK_SUITE.length}
                allTestCases={BENCHMARK_SUITE}
                onRunOllamaSuite={handleRunAllOllamaSuite}
                onRunSmartOllamaSuite={handleRunSmartOllamaSuite}
                ollamaSuiteRunning={ollamaSuiteRunning}
                ollamaSuiteProgress={ollamaSuiteProgress}
                ollamaSuiteRows={ollamaSuiteRows}
                ollamaSuiteMode={ollamaSuiteMode}
                ollamaSuiteTotalTests={OLLAMA_MODEL_SUITE.length}
                ollamaModelSuiteTestCases={OLLAMA_MODEL_SUITE}
                ollamaModels={ollamaModels}
                smartOllamaModelCount={smartOllamaModels.length}
              />
            ) : (
              <div className="nex-score-column flex-1 bg-nex-score-bg border-r border-nex-border flex flex-col overflow-hidden">
                {!printView && (touchDevice || handwriting) && (
                  <TouchModeBar
                    writing={noteInputMode}
                    handwriting={handwriting}
                    onPage={handwritingOnPage}
                    onHandwriting={toggleHandwriting}
                    onStage={touchDevice ? handleStageOpen : undefined}
                    pencilInUse={pencilInUse}
                    onWrite={() => {
                      endHandwriting();
                      setPencilFocus(pencilInUse);
                      if (!noteInputMode) toggleNoteInput();
                    }}
                    onMark={() => {
                      endHandwriting();
                      setPencilFocus(false);
                      if (noteInputMode) toggleNoteInput();
                      setLeftNotationSidebarCollapsed(false);
                    }}
                    onWriteWithFingers={() => {
                      setPencilFocus(false);
                      setLeftNotationSidebarCollapsed(true);
                      writeWithFingers();
                    }}
                  />
                )}
                {!printView && (
                  <NotationToolbar
                    selectedText={selectedText}
                    statusSlot={statusSlot}
                    mode={workspaceMode}
                    panel={workspaceMode === 'playback' ? (mixerOpen ? 'mixer' : null) : notePanel}
                    onTogglePanel={handleToolbarPanel}
                    recordSlot={recordSlot}
                    tupletLabel={(() => {
                      const id = selectedNote?.coreEntityId;
                      const tuplet = id ? coreDocument?.tuplets.find((entry) => entry.eventIds.includes(id)) : null;
                      return tuplet ? `${tuplet.actualNotes ?? 3}:${tuplet.normalNotes ?? 2}` : null;
                    })()}
                    layoutTools={layoutTools}
                    printButton={printButton}
                    loopEnabled={loopEnabled}
                    onToggleLoop={() => setLoop(!loopEnabled)}
                    followPlayback={followPlayback}
                    onToggleFollowPlayback={() => setFollowPlayback((on) => !on)}
                    playbackState={playbackState}
                    currentMeasure={currentMeasure}
                    totalBeats={totalBeats}
                    currentBeat={currentBeat}
                    playbackOnset={playbackCursorTarget ? playbackCursorTarget.timestampNum / playbackCursorTarget.timestampDen : 0}
                    secondsAtBeat={secondsAtBeat}
                    playbackTransport={playbackTransport}
                    coreDocument={deferredCoreDocument}
                    midiLoading={midiLoading}
                    hasMidi={hasMidi}
                    playbackError={playbackError}
                    tempoOverride={tempoOverride}
                    metronomeEnabled={metronomeEnabled}
                    onPlay={handlePlay}
                    onPause={pause}
                    onStop={stop}
                    onTempoChange={setTempo}
                    onSeek={seek}
                    onToggleMetronome={() => setMetronomeEnabled(v => !v)}
                    mixerState={mixerState}
                    onMixerChange={setMixerState}
                    noteInputMode={noteInputMode}
                    chordInputMode={chordInputMode}
                    stepInputKeyboardMode={stepInputKeyboardMode}
                    inputByDurationMode={inputByDurationMode}
                    preparedDurationPitchLabel={preparedDurationPitchLabel}
                    midiInputEnabled={midiInputEnabled}
                    midiInputStatus={midiInputStatus}
                    midiInputDevices={midiInputDevices}
                    inputAuditionEnabled={inputAuditionEnabled}
                    microphoneInputEnabled={microphoneInputEnabled}
                    microphoneInputStatus={microphoneInputStatus}
                    microphoneDetectedPitchLabel={microphoneDetectedPitchLabel}
                    microphoneDetectedSoundingPitchLabel={microphoneDetectedSoundingPitchLabel}
                    microphoneSignalLevelDb={microphoneSignalLevelDb}
                    microphoneSignalQuality={microphoneSignalQuality}
                    microphoneInputDevices={microphoneInputDevices}
                    microphoneSelectedDeviceId={microphoneSelectedDeviceId}
                    microphoneDetectionMode={microphoneDetectionMode}
                    microphoneInstrumentMode={microphoneInstrumentMode}
                    microphoneInputProfile={microphoneInputProfile}
                    microphoneAmpInputChoice={microphoneAmpInputChoice}
                    leadsheetMode={leadsheetMode}
                    guitarInputMode={guitarInputMode}
                    selectedGuitarString={selectedGuitarString}
                    selectedGuitarFret={selectedGuitarFret}
                    selectedGuitarTuning={selectedGuitarTuning}
                    guitarTuning={guitarTuning}
                    guitarFretBuffer={guitarFretBuffer}
                    selectedDuration={selectedDuration}
                    selectedAccidental={selectedAccidental}
                    isDotted={isDotted}
                    selectedVoice={selectedVoice}
                    entryMode={entryMode}
                    selectedBarlineMeasureNumber={selectedBarlineMeasureNumber}
                    selectedNote={selectedNote}
                    onChangeActivePitch={(step, addToChord) => inputByDurationMode ? prepareInputByDurationPitch(step, Boolean(addToChord)) : changePitchToLetter(step)}
                    onChangeActiveOctave={inputByDurationMode ? changeInputByDurationOctave : changeOctave}
                    onToggleNoteInput={toggleNoteInput}
                    onToggleEntryMode={toggleEntryMode}
                    onToggleChordInputMode={toggleChordInputMode}
                    onToggleStepInputKeyboardMode={toggleStepInputKeyboardMode}
                    onToggleInputByDurationMode={toggleInputByDurationMode}
                    onToggleMidiInput={handleToggleMidiInput}
                    onToggleInputAudition={() => setInputAuditionEnabled((enabled) => !enabled)}
                    onToggleMicrophoneInput={handleToggleMicrophoneInput}
                    onSelectMicrophoneInput={(deviceId) => { void selectMicrophoneInput(deviceId); }}
                    onSelectMicrophoneDetectionMode={selectMicrophoneDetectionMode}
                    onSelectMicrophoneInstrumentMode={selectMicrophoneInstrumentMode}
                    onSelectMicrophoneInputProfile={(profile) => { void selectMicrophoneInputProfile(profile); }}
                    onToggleLeadsheetMode={toggleLeadsheetMode}
                    onToggleGuitarInputMode={toggleGuitarInputMode}
                    onInsertGuitarFret={insertGuitarFret}
                    onGuitarTuningChange={setGuitarTuning}
                    onToggleGuitarTechnique={toggleGuitarTechnique}
                    onDurationChange={setDuration}
                    onAccidentalChange={setAccidental}
                    onToggleDotted={toggleDotted}
                    onVoiceChange={v => setVoice(v as 1 | 2 | 3 | 4)}
                    onInsertRest={inputByDurationMode ? prepareInputByDurationRest : insertRest}
                    onInsertSlash={insertSlash}
                    onFillSlashMeasure={fillSlashMeasure}
                    onInsertStepInputPitch={(step, octave, alter) => (
                      noteInputMode
                        ? insertNote(step, octave, { alter })
                        : replaceSelectedPitchAndAdvance(step, octave, alter)
                    )}
                    onSetChordSymbol={setHarmonyAtSelection}
                    onDeleteNote={handleDeleteSelection}
                    canDelete={canDelete}
                    onCopySelection={copySelection}
                    onCutSelection={cutSelection}
                    onPasteClipboard={pasteClipboard}
                    clipboardCount={clipboardCount}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    onToggleArticulation={toggleArticulation}
                    onAddDynamic={addDynamic}
                    onSetBarline={setBarlineAtSelection}
                    onToggleSlur={toggleSlur}
                    onAddGraceNote={addGraceNoteAtSelection}
                    onAddTuplet={addTupletToSelection}
                    onAddInterval={addIntervalAbove}
                    onLayoutCleanup={handleLayoutCleanup}
                    layoutCleanupLoading={layoutCleanupLoading}
                    showNoteInputTools={false}
                  />
                )}

                {printView ? (
                  <div className="nex-score-stage nex-print-preview-shell flex-1 overflow-auto bg-nex-score-bg p-6">
                    <div className="mx-auto w-full max-w-[980px] rounded-[2rem] border border-nex-border bg-white shadow-[0_24px_80px_-36px_rgba(11,15,20,0.35)]">
                      <div className="flex items-center justify-between gap-4 border-b border-nex-border px-5 py-3 text-xs font-semibold text-slate-500">
                        <span className="uppercase tracking-[0.24em]">{t('app.printViewTitle')}</span>
                        <button type="button" className="nex-panel-button" onClick={handlePrintViewToggle}>{t('app.editView')}</button>
                      </div>
                      <div className="overflow-auto px-6 py-8">
                        {allPartViews.length > 0
                          ? allPartViews.map((view) => (
                            <ScorePreview key={view.id} xml={view.xml} ofPart={view.id} className="nex-print-preview" onRendered={(drawn) => handlePartPrinted(view.id, drawn)} />
                          ))
                          : <ScorePreview xml={shownXml} ofPart={partView ? viewedPartId : undefined} className="nex-print-preview" onRendered={setPrintReadyXml} />}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="nex-score-stage flex-1 flex overflow-hidden">
                    {/* Hidden, not unmounted: its open groups stay as they are. */}
                    <div className={workspaceMode === 'write' ? 'contents' : 'hidden'}>
                    <LeftNotationSidebar
                      collapsed={pencilFocusActive ? false : leftNotationSidebarCollapsed}
                      onToggleCollapsed={() => setLeftNotationSidebarCollapsed((current) => !current)}
                      labels={{
                        show: t('app.leftToolsShow'),
                        hide: t('app.leftToolsHide'),
                        title: t('app.leftToolsTitle'),
                      }}
                      collapsedActions={(selectedNote?.guitar || selectionOnTabStaff) ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (!guitarInputMode) toggleGuitarInputMode();
                            setLeftNotationSidebarCollapsed(false);
                          }}
                          title={t('guitar.tabInput')}
                          aria-label={t('guitar.tabInput')}
                          className={`flex h-7 w-7 items-center justify-center rounded-md text-[9px] font-semibold tracking-normal transition-colors ${
                            guitarInputMode
                              ? 'nex-brand-active'
                              : 'nex-brand-button text-slate-600 hover:text-nex-ink'
                          }`}
                        >
                          TAB
                        </button>
                      ) : null}
                    >
                      <NoteInputToolbar
                        placement="sidebar"
                        editSections={(only, openFirst) => (
                          <EditPalette
                            only={only}
                            openFirst={openFirst}
                            onAddHairpin={addHairpin}
                            onAddLine={addLine}
                        selectedNote={selectedNote}
                        selectedNotes={selectedNotes}
                        noteInputMode={noteInputMode}
                        selectedBarlineMeasureNumber={selectedBarlineMeasureNumber}
                        onToggleArticulation={toggleArticulation}
                        onToggleNoteMark={toggleNoteMark}
                        onSetBeam={setBeam}
                        onSetAccidentalDisplay={setAccidentalDisplay}
                        onClearArticulations={clearArticulations}
                        onAddDynamic={addDynamic}
                        onToggleTie={toggleTie}
                        onToggleSlur={toggleSlur}
                        onTransposeSemitones={transposeSemitones}
                        onSetBarline={setBarlineAtSelection}
                        onCopySelection={copySelection}
                        onCutSelection={cutSelection}
                        onPasteClipboard={pasteClipboard}
                        clipboardCount={clipboardCount}
                        onDuplicateSelection={duplicateSelection}
                        onDeleteSelection={handleDeleteSelection}
                        canDelete={canDelete}
                        onClearSelection={clearSelection}
                          />
                        )}
                        onApplyEntry={applyInlineEntryCommands}
                        selectedMark={selectedMark}
                        pencilFocus={pencilFocusActive}
                        coreDocument={deferredCoreDocument}
                        noteInputMode={noteInputMode}
                        chordInputMode={chordInputMode}
                        stepInputKeyboardMode={stepInputKeyboardMode}
                        inputByDurationMode={inputByDurationMode}
                        preparedDurationPitchLabel={preparedDurationPitchLabel}
                        midiInputEnabled={midiInputEnabled}
                        midiInputStatus={midiInputStatus}
                        midiInputDevices={midiInputDevices}
                        inputAuditionEnabled={inputAuditionEnabled}
                        leadsheetMode={leadsheetMode}
                        guitarInputMode={guitarInputMode}
                        selectedGuitarString={selectedGuitarString}
                        selectedGuitarFret={selectedGuitarFret}
                        selectedGuitarTuning={selectedGuitarTuning}
                        guitarTuning={guitarTuning}
                        guitarFretBuffer={guitarFretBuffer}
                        selectedDuration={selectedDuration}
                        selectedAccidental={selectedAccidental}
                        isDotted={isDotted}
                        selectedVoice={selectedVoice}
                        entryMode={entryMode}
                        selectedNote={selectedNote}
                        selectedBarlineMeasureNumber={selectedBarlineMeasureNumber}
                        onChangeActivePitch={(step, addToChord) => inputByDurationMode ? prepareInputByDurationPitch(step, Boolean(addToChord)) : changePitchToLetter(step)}
                        onChangeActiveOctave={inputByDurationMode ? changeInputByDurationOctave : changeOctave}
                        onToggleEntryMode={toggleEntryMode}
                        onToggleChordInputMode={toggleChordInputMode}
                        onToggleStepInputKeyboardMode={toggleStepInputKeyboardMode}
                        onToggleInputByDurationMode={toggleInputByDurationMode}
                        onToggleMidiInput={handleToggleMidiInput}
                        onToggleInputAudition={() => setInputAuditionEnabled((enabled) => !enabled)}
                        onToggleLeadsheetMode={toggleLeadsheetMode}
                        onToggleGuitarInputMode={toggleGuitarInputMode}
                        onInsertGuitarFret={insertGuitarFret}
                        onGuitarTuningChange={setGuitarTuning}
                        onToggleGuitarTechnique={toggleGuitarTechnique}
                        onDurationChange={(duration) => {
                          if (!noteInputMode && !selectedNote) toggleNoteInput();
                          setDuration(duration);
                        }}
                        onAccidentalChange={setAccidental}
                        onToggleDotted={toggleDotted}
                        onVoiceChange={v => setVoice(v as 1 | 2 | 3 | 4)}
                        onInsertRest={inputByDurationMode ? prepareInputByDurationRest : insertRest}
                        onInsertSlash={insertSlash}
                        onFillSlashMeasure={fillSlashMeasure}
                        onInsertStepInputPitch={(step, octave, alter) => (
                          noteInputMode
                            ? insertNote(step, octave, { alter })
                            : replaceSelectedPitchAndAdvance(step, octave, alter)
                        )}
                        onSetChordSymbol={setHarmonyAtSelection}
                        onDeleteNote={handleDeleteSelection}
                        canDelete={canDelete}
                        onCopySelection={copySelection}
                        onCutSelection={cutSelection}
                        onPasteClipboard={pasteClipboard}
                        clipboardCount={clipboardCount}
                        onToggleArticulation={toggleArticulation}
                        onAddDynamic={addDynamic}
                        onSetBarline={setBarlineAtSelection}
                        onToggleSlur={toggleSlur}
                        onAddGraceNote={addGraceNoteAtSelection}
                        onAddTuplet={addTupletToSelection}
                        onAddInterval={addIntervalAbove}
                      />
                    </LeftNotationSidebar>
                    </div>
                    <div ref={setNavigatorSlot} className="contents" />
                    <div className={`min-w-0 flex-1 overflow-auto bg-nex-score-bg ${workspaceMode === 'layout' ? '' : 'p-6'}`}>
                      {/* `contents`: the wrapper only listens and takes no part in the layout. */}
                      <div className="contents" onContextMenu={handleScoreContextMenu}>
                        {renderScoreEditor()}
                      </div>
                    </div>
                    {!fingerEntry && <IpadSelectionActions
                      selectedNote={selectedNote}
                      selectedMark={selectedMarkText}
                      onDeleteNote={handleDeleteSelection}
                      onSelectUpTo={noteInputMode ? undefined : () => setSelectUpTo(true)}
                    />}
                    {selectUpTo && <SelectUpToHint onCancel={endSelectUpTo} />}
                  </div>
                )}
              </div>
            )}

            {/* Right panel: Workspace */}
            {workspaceMode === 'layout' && coreDocument ? (
              <PageLayoutPanel
                setup={viewedPartId ? pageSetupOfPart(coreDocument, viewedPartId) : coreDocument.pageSetup}
                onApply={handlePageSetup}
                document={coreDocument}
                onApplyCommands={handleApplyCommands}
              />
            ) : workspaceMode === 'playback' && coreDocument ? (
              mixerOpen && <PlaybackMixerPanel parts={coreDocument.score.parts} state={mixerState} onChange={setMixerState} masterVolume={masterVolume} onMasterVolumeChange={setMasterVolumeState} playingStyle={playingStyle} onPlayingStyleChange={choosePlayingStyle} readLevels={readLevels} onSoundChange={choosePartSound} onClose={() => setMixerOpen(false)} midi={midiOutput} onOpenMaps={() => setExpressionMapsOpen(true)} />
            ) : notePanel && coreDocument && !printView ? (
              <AdvancedNoteInput
                view={notePanel}
                onClose={() => setNotePanel(null)}
                microphone={<div ref={setRecordSlot} className="contents" />}
                xml={xml} document={coreDocument} selected={selectedNote} selection={selectedNotes}
                apply={(commands, prepared) => applyCommands(commands, { prepared, selectionAnchor: currentSelectionAnchor }).applied}
                recording={midiRecording}
                midi={{ enabled: midiInputEnabled, status: midiInputStatus, toggle: toggleMidiInput, rescan: rescanMidiInput, devices: midiDevices, selectedDeviceId: midiSelectedDeviceId, selectDevice: selectMidiDevice }}
              />
            ) : (sidebarCollapsed || pencilFocusActive) ? (
              <div className="flex flex-col items-center justify-start pt-2 w-8 bg-white border-l border-nex-border shrink-0" data-testid="workspace-collapsed-rail">
                <button
                  onClick={() => { setPencilFocus(false); setSidebarCollapsed(false); }}
                  title={t('app.panelShow')}
                  className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-nex-ink hover:bg-nex-surface transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              </div>
            ) : (
            <div className="nex-workspace-panel w-[347px] flex shrink-0 flex-col bg-white overflow-hidden border-l border-nex-border" data-testid="workspace-panel">
              <div className="border-b border-nex-border px-4 bg-nex-toolbar-bg">
                <div className="flex items-center gap-0">
                  {([
                    ['inspector', t('workspace.inspector')],
                    ['assistant', t('workspace.ai')],
                    // The library comes from the header; its tab is there while it is open.
                    ...(workspaceTab === 'library' ? [['library', t('workspace.library')] as const] : []),
                  ] as const).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      onClick={() => setWorkspaceTab(tabId)}
                      className={`flex h-12 items-center gap-2 px-4 text-sm font-medium transition-colors border-b-2 -mb-px ${
                        workspaceTab === tabId
                          ? 'border-nex-accent text-nex-accent'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {tabId === 'assistant' && <SparkleIcon />}
                      {label}
                    </button>
                  ))}
                  <div className="flex-1" />
                  <button
                    onClick={() => setSidebarCollapsed(true)}
                    title={t('app.panelHide')}
                    className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-nex-ink hover:bg-nex-surface transition-colors mr-1"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-3 overflow-hidden">
                {workspaceTab === 'assistant' && (
                  <div className="flex h-full min-h-0 flex-col overflow-y-auto [&>*]:shrink-0">
                  {aiModelSettingsHydrated && hasServer && !aiUsable && (aiKeys.browserPreview || !connectAiDismissed) && (
                    <ConnectAiPanel
                      browserPreview={aiKeys.browserPreview}
                      canSaveKeys={aiKeys.secureKeysAvailable}
                      initialProvider={isSessionKeyProvider(activeAiProvider) ? activeAiProvider : undefined}
                      onUseSessionKey={handleUseSessionKey}
                      onSaveKey={aiKeys.browserPreview ? undefined : async (providerId, key) => {
                        const result = await aiKeys.saveKey(providerId, key);
                        if (result.ok) setProvider(providerId);
                        return result;
                      }}
                      onDismiss={aiKeys.browserPreview ? undefined : () => setConnectAiDismissed(true)}
                    />
                  )}
                  <ChatPanel
                    xml={xml}
                    coreDocument={coreDocument}
                    provider={provider === 'benchmark' ? 'ollama' : provider}
                    ollamaModel={ollamaModel}
                    aiSettings={aiProviderRequestSettings}
                    scoreKey={chatScoreKey}
                    scoreRevision={scoreRevision}
                    scoreSessionReady={scoreSessionReady}
                    selection={selection}
                      onXmlUpdate={handleXmlUpdate}
                      onApplyCommands={handleApplyCommands}
                      onUndo={handleUndo}
                      onRedo={handleRedo}
                      onBenchmark={handleBenchmark}
                      isBenchmark={provider === 'benchmark'}
                      onOperationsApplied={setLastOperations}
                      onTranscriptChange={setChatTranscript}
                      onOllamaKeyRejected={() => setOllamaConnectionState('rejected')}
                      providerReachable={hasServer}
                    />
                    <EditLibrary
                      xml={xml}
                      lastOperations={lastOperations.length ? lastOperations : lastCommands}
                      onXmlUpdate={handleXmlUpdate}
                    />
                  </div>
                )}

                {workspaceTab === 'library' && (
                  <div className="h-full overflow-auto">
                    <ScoreLibrary
                      currentScoreId={currentScoreId}
                      dense
                      onOpenScore={handleLibraryOpen}
                      sync={scoreSync}
                    />
                  </div>
                )}

                {workspaceTab === 'inspector' && (
                  <ScoreInspector
                    xml={xml}
                    coreDocument={coreDocument}
                    selection={selection}
                    selectedNote={selectedNote}
                    selectedNotes={selectedNotes}
                    currentMeasure={currentMeasure}
                    onApplyCommands={handleApplyCommands}
                    onMoveRests={moveRests}
                    onOpenExtractedPart={handleOpenExtractedPart}
                    noteEntry={noteInputMode && !printView ? {
                      voice: selectedVoice, duration: selectedDuration, midiStatus: midiInputStatus, pitched: !onDrumStaff,
                      onVoice: (voice) => setVoice(voice as 1 | 2 | 3 | 4), onDuration: setDuration, onStepPitch: transposeSemitones,
                      onToggleSlur: toggleSlur, onToggleArticulation: toggleArticulation, onToggleTrill: () => toggleNoteMark('trill-mark'),
                      onOpenMidi: () => setNotePanel('record'),
                    } : null}
                  />
                )}
              </div>
            </div>
            )}
          </div>
        )}
      </div>
      {pianoOpen && workspaceMode === 'write' && !fingerEntry && !onDrumStaff && !printView && xml && (
        <PianoPanel
          writes={noteInputMode} homeOctave={homeOctave(clefAtInput ?? { sign: 'G', line: 2 })} preferFlats={preferFlatsForMidiInput}
          accidental={noteInputMode ? selectedAccidental : null} chord={chordInputMode} chosen={chosenKeys} onKey={handlePianoKey} onClose={togglePiano}
        />
      )}
      <div ref={setBottomBarSlot} className="shrink-0" />
      {handwriting && !handwritingOnPage && coreDocument && (
        <HandwritingPad
          key={currentScoreId ?? 'score'}
          coreDocument={coreDocument}
          start={selectedNote ?? { corePartId: coreDocument.score.parts.find((part) => part.sourcePartId === viewedPartId)?.id, measureNumber: selectedMeasureNumbers[0] ?? Math.max(1, firstEmptyBar(coreDocument) - 1) }}
          pencilInUse={pencilInUse}
          onApply={applyInlineEntryCommands}
          onTarget={showPadBars}
          onWriteOnPage={() => setHandwritingOnPage(true)}
          onClose={endHandwriting}
        />
      )}
      {fingerEntry && workspaceMode === 'write' && (
        <TouchKeyboard
          duration={selectedDuration} dotted={isDotted} accidental={selectedAccidental} chord={chordInputMode}
          preferFlats={preferFlatsForMidiInput} homeOctave={homeOctave(clefAtInput ?? { sign: 'G', line: 2 })}
          onKey={handleTouchKey} onDuration={setDuration} onDotted={toggleDotted} onAccidental={setAccidental} onChord={toggleChordInputMode}
          onRest={() => { if (inputByDurationMode) prepareInputByDurationRest(); else insertRest(); }}
          onStep={navigateNote} onTakeBack={() => { if (!takeBackLastEntry()) handleDeleteSelection(); }}
          pads={onDrumStaff ? <DrumPads large onDrum={handleDrum} active={activeDrum} chord={chordInputMode} /> : undefined}
        />
      )}
      {onDrumStaff && !fingerEntry && !printView && workspaceMode === 'write' && <DrumPads onDrum={handleDrum} active={activeDrum} chord={chordInputMode} />}
      <UpdateNotice />
    </div>
  );
}
