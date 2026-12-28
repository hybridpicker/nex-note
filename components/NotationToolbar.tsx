'use client';

import { drumName } from '@/components/DrumPads';
import { drumKeyOfNote } from '@/src/score-core/drums';
import { pitchRanges } from '@/lib/pitch-range';
import { openingTempo, tempoBefore } from '@/src/score-core/model/direction-source';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import PlaybackMixer from '@/components/PlaybackMixer';
import type { MixerState } from '@/lib/playback-mixer';
import { formatShortcutHint } from '@/lib/shortcut-hints';
import NoteInputToolbar from '@/components/NoteInputToolbar';
import QuickNoteTools from '@/components/QuickNoteTools';
import type { WorkspaceMode } from '@/components/WorkspaceModeSwitch';
import { useI18n, type PitchText, type TranslationKey } from '@/lib/i18n';
import { describePosition, durationLabelKey } from '@/src/score-input/position-label';
import { inputVoiceOf } from '@/src/score-input/voice-mapping';
import type { PlaybackState, PlaybackTransport } from '@/hooks/usePlayback';
import type { NoteDuration, AccidentalChoice, NoteEntryMode, SelectedNote, ArticulationKind, BarlineKind, DynamicKind, GuitarTechniqueKind, TupletNumber } from '@/hooks/useNoteEditor';
import type { GuitarTuningId, GuitarTuningPreset } from '@/src/score-input/guitar-fretboard';
import { shownBar } from '@/src/score-core/bar-numbers';
import { findEventReference } from '@/src/score-core/query/note-editor';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { MidiInputStatus } from '@/hooks/useMidiInput';
import type {
  MicrophoneDetectionMode,
  MicrophoneInstrumentMode,
  MicrophoneInputDevice,
  MicrophoneInputStatus,
  MicrophoneSignalQuality,
  InstrumentInputProfile,
  AmpInputChoiceReason,
} from '@/hooks/useMicrophonePitchInput';
import type { DiatonicIntervalNumber } from '@/src/score-input/staff-pitch';

export type ToolbarPanel = 'rhythm' | 'record' | 'mixer';

interface Props {
  /** The place in the status bar for bar, beat and voice. */
  statusSlot?: HTMLElement | null;
  /** What the row holds: the tools of writing, of the pages or of listening. Without it (tests, other hosts) everything. */
  mode?: WorkspaceMode;
  /** The panel beside the score that the row can open. */
  panel?: ToolbarPanel | null;
  onTogglePanel?: (panel: ToolbarPanel) => void;
  /** The place in the recording panel for the microphone. */
  recordSlot?: HTMLElement | null;
  /** Ratio of the tuplet the cursor stands in, such as `3:2`. */
  tupletLabel?: string | null;
  /** The tools of the pages, shown in the layout mode. */
  layoutTools?: ReactNode;
  printButton?: ReactNode;
  loopEnabled?: boolean;
  onToggleLoop?: () => void;
  followPlayback?: boolean;
  onToggleFollowPlayback?: () => void;
  // Playback
  playbackState: PlaybackState;
  currentMeasure: number;
  totalBeats: number;
  currentBeat: number;
  /** Where in the bar the playback stands, in whole notes. */
  playbackOnset?: number;
  secondsAtBeat: (beats: number) => number;
  /** Live playback clock: while playing, the progress bar follows it every frame. */
  playbackTransport?: PlaybackTransport | null;
  coreDocument: ScoreDocumentModel | null;
  /** A text of the page that is selected instead of a note. */
  selectedText?: { text: string; measureNumber: number | null } | null;
  midiLoading: boolean;
  hasMidi: boolean;
  playbackError: string | null;
  tempoOverride: number | null;
  metronomeEnabled: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onTempoChange: (bpm: number) => void;
  onSeek: (beat: number) => void;
  onToggleMetronome: () => void;
  mixerState?: MixerState;
  onMixerChange?: (state: MixerState) => void;
  // Note editing
  noteInputMode: boolean;
  chordInputMode: boolean;
  stepInputKeyboardMode: boolean;
  inputByDurationMode: boolean;
  preparedDurationPitchLabel: string;
  midiInputEnabled: boolean;
  midiInputStatus: MidiInputStatus;
  midiInputDevices: string[];
  inputAuditionEnabled: boolean;
  microphoneInputEnabled: boolean;
  microphoneInputStatus: MicrophoneInputStatus;
  microphoneDetectedPitchLabel: string;
  microphoneDetectedSoundingPitchLabel: string;
  microphoneSignalLevelDb: number;
  microphoneSignalQuality: MicrophoneSignalQuality;
  microphoneInputDevices: MicrophoneInputDevice[];
  microphoneSelectedDeviceId: string;
  microphoneDetectionMode: MicrophoneDetectionMode;
  microphoneInstrumentMode: MicrophoneInstrumentMode;
  microphoneInputProfile?: InstrumentInputProfile;
  microphoneAmpInputChoice?: AmpInputChoiceReason | null;
  leadsheetMode: boolean;
  guitarInputMode: boolean;
  selectedGuitarString: 1 | 2 | 3 | 4 | 5 | 6;
  selectedGuitarFret: number;
  selectedGuitarTuning: GuitarTuningId;
  guitarTuning?: GuitarTuningPreset;
  guitarFretBuffer: string;
  selectedDuration: NoteDuration;
  selectedAccidental: AccidentalChoice;
  isDotted: boolean;
  selectedVoice: number;
  entryMode: NoteEntryMode;
  selectedNote: SelectedNote | null;
  selectedBarlineMeasureNumber?: number | null;
  onChangeActivePitch: (step: string, addToChord?: boolean) => void;
  onChangeActiveOctave: (direction: 1 | -1) => void;
  onToggleNoteInput: () => void;
  onToggleEntryMode: () => void;
  onToggleChordInputMode: () => void;
  onToggleStepInputKeyboardMode: () => void;
  onToggleInputByDurationMode: () => void;
  onToggleMidiInput: () => void;
  onToggleInputAudition: () => void;
  onToggleMicrophoneInput: () => void;
  onSelectMicrophoneInput: (deviceId: string) => void;
  onSelectMicrophoneDetectionMode: (mode: MicrophoneDetectionMode) => void;
  onSelectMicrophoneInstrumentMode: (mode: MicrophoneInstrumentMode) => void;
  onSelectMicrophoneInputProfile?: (profile: InstrumentInputProfile) => void;
  onToggleLeadsheetMode: () => void;
  onToggleGuitarInputMode: () => void;
  onInsertGuitarFret: (string: 1 | 2 | 3 | 4 | 5 | 6, fret: number, tuningId?: GuitarTuningId) => void;
  onGuitarTuningChange: (tuning: GuitarTuningId) => void;
  onToggleGuitarTechnique: (technique: GuitarTechniqueKind) => void;
  onDurationChange: (d: NoteDuration) => void;
  onAccidentalChange: (a: AccidentalChoice) => void;
  onToggleDotted: () => void;
  onVoiceChange: (v: number) => void;
  onInsertRest: () => void;
  onInsertSlash: () => void;
  onFillSlashMeasure: () => void;
  onInsertStepInputPitch: (step: string, octave: number, alter: number) => void;
  onSetChordSymbol: (value: string) => void;
  onDeleteNote: () => void;
  canDelete?: boolean;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPasteClipboard: () => void;
  clipboardCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onToggleArticulation: (a: ArticulationKind) => void;
  onAddDynamic: (d: DynamicKind) => void;
  onSetBarline: (b: BarlineKind) => void;
  onToggleSlur: () => void;
  onAddGraceNote: () => void;
  onAddTuplet: (tuplet: TupletNumber) => void;
  onAddInterval: (interval: DiatonicIntervalNumber) => void;
  onLayoutCleanup: () => void;
  layoutCleanupLoading: boolean;
  showNoteInputTools?: boolean;
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function IconUndo() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 10h11a5 5 0 0 1 5 5v2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 6l-4 4 4 4" />
    </svg>
  );
}

function IconRedo() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 10H9a5 5 0 0 0-5 5v2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 6l4 4-4 4" />
    </svg>
  );
}

function IconPlay() {
  return (
    <svg className="h-4 w-4 translate-x-[1px]" fill="currentColor" viewBox="0 0 24 24">
      <path d="M8 5.6a1 1 0 0 1 1.55-.83l9.15 6a1 1 0 0 1 0 1.67l-9.15 6A1 1 0 0 1 8 17.6V5.6z" />
    </svg>
  );
}

function IconPause() {
  return (
    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
      <rect x="6.5" y="5" width="3.6" height="14" rx="1.3" />
      <rect x="13.9" y="5" width="3.6" height="14" rx="1.3" />
    </svg>
  );
}

function IconStop() {
  return (
    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

function IconMetronome() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 3h7l3.5 18H5L8.5 3z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6" />
      <line x1="12" y1="4.5" x2="16.5" y2="14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconSparkles() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M11 3l1.85 4.15L17 9l-4.15 1.85L11 15l-1.85-4.15L5 9l4.15-1.85L11 3z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 14l.9 2.1L21.5 17l-2.1.9L18.5 20l-.9-2.1L15.5 17l2.1-.9L18.5 14z" />
    </svg>
  );
}

function IconSpinner() {
  return (
    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" d="M12 3a9 9 0 1 1-9 9" />
    </svg>
  );
}

// ─── Primitives ───────────────────────────────────────────────────────────────

/** Below this width the row of the toolbar is set closer (WF50). The widest language needs it with note input on. */
const COMPACT_BELOW = 1360;

function Divider() {
  return <div className="nex-brand-divider mx-1 h-5 w-px shrink-0" aria-hidden />;
}

function ToolBtn({
  onClick, disabled, title, active, children, disabledReason, ariaLabel, pressed,
}: {
  onClick?: () => void;
  disabled?: boolean;
  title: string;
  active?: boolean;
  children: React.ReactNode;
  disabledReason?: string;
  ariaLabel?: string;
  pressed?: boolean;
}) {
  const resolvedTitle = disabled && disabledReason ? `${title} - ${disabledReason}` : title;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={resolvedTitle}
      aria-label={ariaLabel ?? resolvedTitle}
      aria-pressed={pressed}
      className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors shrink-0 ${
        disabled
          ? 'cursor-not-allowed text-slate-300'
          : active
            ? 'nex-brand-active'
            : 'nex-brand-button'
      }`}
    >
      {children}
    </button>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-0.5 shrink-0">{children}</div>;
}

function partLabelForSelection(coreDocument: ScoreDocumentModel | null, selectedNote: SelectedNote) {
  const part = coreDocument?.score.parts.find((candidate) => (
    (selectedNote.corePartId && candidate.id === selectedNote.corePartId)
    || candidate.staves.some((staff) => staff.measures.some((measure) => measure.id === selectedNote.coreMeasureId))
  )) ?? null;
  return part?.abbreviation ?? part?.name ?? selectedNote.corePartId ?? null;
}

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

/** Value of the selected event as the document holds it (the rendered note does not always carry it). */
function selectedEventValue(coreDocument: ScoreDocumentModel | null, selectedNote: SelectedNote) {
  if (coreDocument && selectedNote.coreEntityId) {
    for (const part of coreDocument.score.parts) {
      for (const staff of part.staves) {
        const measure = staff.measures.find((entry) => entry.id === selectedNote.coreMeasureId)
          ?? (staff.staffIndex === selectedNote.staffIndex ? staff.measures.find((entry) => entry.measureNumber === selectedNote.measureNumber) : undefined);
        for (const voice of measure?.voices ?? []) {
          const event = voice.events.find((entry) => entry.id === selectedNote.coreEntityId);
          if (event) return { durationType: event.durationType ?? null, isDotted: Boolean(event.isDotted) };
        }
      }
    }
  }
  // A new meter writes the rest of an empty bar anew: what stands at the place now counts, not what stood there.
  const here = findEventReference(coreDocument, { ...selectedNote, coreEntityId: null })?.event ?? selectedNote;
  return { durationType: here.durationType ?? null, isDotted: Boolean(here.isDotted) };
}

/**
 * The selection in a musician's words: bar and beat, pitch, value, then part, staff and voice (O4 in
 * docs/note-entry-mastery-ledger.md; it used to end in a raw onset fraction such as `0/16`).
 */
export function describeSelectionStatus(coreDocument: ScoreDocumentModel | null, selectedNote: SelectedNote | null, t: Translate, pitchText: PitchText) {
  if (!selectedNote) return null;
  const position = describePosition(coreDocument, selectedNote);
  const drum = selectedNote.isRest ? null : drumKeyOfNote(coreDocument, selectedNote);
  const pitch = selectedNote.isRest
    ? t('status.rest')
    : drum != null ? drumName(drum, t) : pitchText(selectedNote);
  const fault = coreDocument && selectedNote.corePartId && !selectedNote.isRest && drum == null
    ? pitchRanges(coreDocument)(selectedNote.corePartId, selectedNote.measureNumber, selectedNote) : null;
  const value = selectedEventValue(coreDocument, selectedNote);
  const valueKey = durationLabelKey(value.durationType);
  const valueName = valueKey ? t(`note.duration.${valueKey}` as TranslationKey).replace(/\s*\([^)]*\)\s*$/, '') : null;
  const valueLabel = valueName ? (value.isDotted ? `${valueName}, ${t('status.dotted')}` : valueName) : null;
  const staffCount = coreDocument?.score.parts.find((part) => (
    !selectedNote.corePartId || part.id === selectedNote.corePartId || part.sourcePartId === selectedNote.corePartId
  ))?.staves.length ?? 1;
  const guitarLabel = selectedNote.guitar
    ? t('status.stringFret', { string: selectedNote.guitar.string, fret: selectedNote.guitar.fret })
    : null;
  const text = [
    t('status.position', position),
    fault ? `${pitch} (${t(`status.range.${fault}`)})` : pitch,
    valueLabel,
    partLabelForSelection(coreDocument, selectedNote),
    staffCount > 1 ? `${t('status.staff')} ${selectedNote.staffIndex}` : null,
    `${t('note.voice')} ${inputVoiceOf(selectedNote.voiceId)}`,
    guitarLabel,
  ].filter(Boolean).join(' · ');
  return { text, bar: position.bar, beat: position.beat, pitch, value: value.durationType ?? '', dotted: value.isDotted };
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Where the playback stands, as a slider with times. While playing it follows the sound every frame, without React. */
function PlaybackPosition({ transport, beat, totalBeats, secondsAtBeat, playing, onSeek }: {
  transport: PlaybackTransport | null; beat: number; totalBeats: number; secondsAtBeat: (beats: number) => number; playing: boolean; onSeek: (beat: number) => void;
}) {
  const { t } = useI18n();
  const slider = useRef<HTMLInputElement | null>(null);
  const time = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    let frame = 0;
    const show = (at: number) => {
      if (slider.current) {
        slider.current.value = String(at);
        slider.current.style.setProperty('--nex-fill', `${totalBeats > 0 ? Math.min(100, (at / totalBeats) * 100) : 0}%`);
      }
      const text = clock(secondsAtBeat(at));
      if (time.current && time.current.textContent !== text) time.current.textContent = text;
    };
    show(beat);
    if (!playing || !transport) return undefined;
    const draw = () => {
      const position = transport.read();
      if (position) show(Math.max(0, position.location.beats));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [beat, playing, secondsAtBeat, totalBeats, transport]);
  return (
    <div className="flex min-w-[220px] flex-1 items-center gap-4 px-2 text-sm tabular-nums text-nex-ink" data-testid="playback-position">
      <span ref={time}>0:00</span>
      <input ref={slider} type="range" min={0} max={Math.max(totalBeats, 0.01)} step="any" defaultValue={0} disabled={totalBeats <= 0}
        aria-label={t('toolbar.position')} className="nex-range min-w-0 flex-1" onChange={(event) => onSeek(Number(event.target.value))} />
      <span>{clock(secondsAtBeat(totalBeats))}</span>
    </div>
  );
}

export default function NotationToolbar({
  statusSlot = null, selectedText = null, mode, panel = null, onTogglePanel, recordSlot = null, tupletLabel = null, layoutTools = null, printButton = null, loopEnabled = false, onToggleLoop, followPlayback = true, onToggleFollowPlayback,
  playbackState, currentMeasure, totalBeats, currentBeat, playbackOnset = 0, secondsAtBeat, playbackTransport = null, midiLoading,
  playbackError, tempoOverride, metronomeEnabled, onPlay, onPause, onStop, onTempoChange, onSeek, onToggleMetronome, mixerState, onMixerChange,
  noteInputMode, chordInputMode, stepInputKeyboardMode, inputByDurationMode, preparedDurationPitchLabel, midiInputEnabled, midiInputStatus, midiInputDevices, inputAuditionEnabled, microphoneInputEnabled, microphoneInputStatus, microphoneDetectedPitchLabel, microphoneDetectedSoundingPitchLabel, microphoneSignalLevelDb, microphoneSignalQuality, microphoneInputDevices, microphoneSelectedDeviceId, microphoneDetectionMode, microphoneInstrumentMode, microphoneInputProfile = 'microphone', microphoneAmpInputChoice = null, leadsheetMode, selectedDuration, selectedAccidental, isDotted, selectedVoice,
  guitarInputMode, selectedGuitarString, selectedGuitarFret, selectedGuitarTuning, guitarTuning, guitarFretBuffer,
  entryMode, selectedNote, selectedBarlineMeasureNumber = null, onChangeActivePitch, onChangeActiveOctave, onToggleNoteInput, onToggleEntryMode, onToggleChordInputMode, onToggleStepInputKeyboardMode, onToggleInputByDurationMode, onToggleMidiInput, onToggleInputAudition, onToggleMicrophoneInput, onSelectMicrophoneInput, onSelectMicrophoneDetectionMode, onSelectMicrophoneInstrumentMode, onSelectMicrophoneInputProfile, onToggleLeadsheetMode, onToggleGuitarInputMode, onInsertGuitarFret, onGuitarTuningChange, onToggleGuitarTechnique, onDurationChange, onAccidentalChange,
  onToggleDotted, onVoiceChange, onInsertRest, onInsertSlash, onFillSlashMeasure, onInsertStepInputPitch, onSetChordSymbol, onDeleteNote, canDelete,
  onCopySelection, onCutSelection, onPasteClipboard, clipboardCount,
  canUndo, canRedo, onUndo, onRedo,
  onToggleArticulation, onAddDynamic, onSetBarline, onToggleSlur, onAddGraceNote, onAddTuplet, onAddInterval,
  onLayoutCleanup, layoutCleanupLoading, coreDocument, showNoteInputTools = true,
}: Props) {
  const { t, say, pitch: pitchText } = useI18n();
  const isPlaying = playbackState === 'playing';
  const isPaused  = playbackState === 'paused';
  const isStopped = playbackState === 'stopped';
  const showPlaybackProgress = totalBeats > 0 && (isPlaying || isPaused || Boolean(selectedNote));
  // While the music plays, the tempo of the place it has reached; the slider changes all of them alike.
  const firstTempo = openingTempo(coreDocument) ?? 120;
  const markedTempo = useMemo(
    () => (coreDocument && !isStopped ? tempoBefore(coreDocument, currentMeasure, playbackOnset + 1e-6) : firstTempo),
    [coreDocument, currentMeasure, firstTempo, isStopped, playbackOnset],
  );
  const displayTempo = Math.round(markedTempo * (tempoOverride ?? firstTempo) / firstTempo);
  const progress = totalBeats > 0 ? Math.min(1, currentBeat / totalBeats) : 0;
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);

  // Edge fade masks: mark which side of the scrollable control row still has hidden content.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const update = () => {
      const max = row.scrollWidth - row.clientWidth;
      const holder = row.parentElement ?? row;
      // By the width alone, so that nothing moves when note input brings its own fields.
      holder.dataset.compact = String(holder.clientWidth < COMPACT_BELOW);
      holder.dataset.fadeStart = row.scrollLeft > 2 ? 'true' : 'false';
      holder.dataset.fadeEnd = max > 2 && row.scrollLeft < max - 2 ? 'true' : 'false';
    };
    update();
    row.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(row);
    if (row.firstElementChild) observer?.observe(row.firstElementChild);
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(update);
    mutations?.observe(row, { childList: true, subtree: true });
    return () => {
      row.removeEventListener('scroll', update);
      observer?.disconnect();
      mutations?.disconnect();
    };
  }, []);
  const followsTransport = isPlaying && Boolean(playbackTransport) && totalBeats > 0;
  useEffect(() => {
    // React publishes the position once per measure while playing; draw the bar per frame.
    if (!followsTransport || !playbackTransport) return;
    let frame = 0;
    let lastWidth = '';
    const draw = () => {
      const position = playbackTransport.read();
      const fill = progressFillRef.current;
      if (position && fill) {
        const width = `${(Math.min(1, Math.max(0, position.location.beats / totalBeats)) * 100).toFixed(2)}%`;
        if (width !== lastWidth) {
          fill.style.width = width;
          lastWidth = width;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [followsTransport, playbackTransport, totalBeats]);
  const selectionDescription = describeSelectionStatus(coreDocument, selectedNote, t, pitchText);
  const selectionStatus = selectionDescription?.text ?? (selectedText
    ? [selectedText.measureNumber == null ? null : `${t('toolbar.measure')} ${shownBar(coreDocument, selectedText.measureNumber)}`, selectedText.text].filter(Boolean).join(' · ')
    : null);
  // A pause leaves the place where the music stopped, until something else is selected.
  const [statusAtPause, setStatusAtPause] = useState(selectionStatus);
  if (!isPaused && statusAtPause !== selectionStatus) setStatusAtPause(selectionStatus);
  const toolbarStatus = (isPlaying || (isPaused && (selectionStatus === null || selectionStatus === statusAtPause)))
    ? `${t('toolbar.measure')} ${shownBar(coreDocument, currentMeasure)}`
    : selectionStatus ?? t('toolbar.ready');
  const undoDisabledReason = !canUndo ? t('command.disabled.undoEmpty') : undefined;
  const redoDisabledReason = !canRedo ? t('command.disabled.redoEmpty') : undefined;
  const playDisabledReason = midiLoading ? t('command.disabled.midiLoading') : undefined;
  const stopDisabledReason = isStopped ? t('command.disabled.alreadyStopped') : undefined;
  const layoutDisabledReason = layoutCleanupLoading ? t('command.disabled.layoutLoading') : undefined;
  const playButtonTitle = midiLoading
    ? t('toolbar.preparing')
    : !isPlaying
      ? t('toolbar.play')
      : t('toolbar.pause');
  const microphoneSignalLabel = microphoneSignalQuality === 'silent'
    ? t('mic.silent')
    : microphoneSignalQuality === 'too-low'
      ? t('mic.low')
      : microphoneSignalQuality === 'too-high'
        ? t('mic.high')
        : t('mic.good');
  const microphoneIdleLabel = microphoneSignalQuality === 'silent'
    ? t('mic.idleSilent')
    : microphoneSignalQuality === 'too-low'
      ? t('mic.idleLow')
      : microphoneSignalQuality === 'too-high'
        ? t('mic.idleHigh')
        : t('mic.idleLevel', { level: Math.round(microphoneSignalLevelDb) });
  const microphoneSelectedDeviceLabel = microphoneInputDevices
    .find((device) => device.deviceId === microphoneSelectedDeviceId)?.label ?? '';
  const microphoneAmpInputHint = microphoneInputProfile !== 'guitar-amp'
    ? ''
    : microphoneAmpInputChoice === 'spark'
      ? t('instrumentRecord.amp.autoSelected', { name: microphoneSelectedDeviceLabel || 'Spark' })
      : microphoneAmpInputChoice === 'several-sparks'
        ? t('instrumentRecord.amp.severalSparks')
        : microphoneAmpInputChoice === 'not-found'
          ? t('instrumentRecord.amp.chooseInput')
          : '';

  // The status bar at the foot of the score shows it; without one (tests, other hosts) it stays here.
  const status = (
    <div
      className="nex-toolbar-status min-w-[96px] max-w-[440px] truncate px-1 text-xs font-medium text-slate-600"
      title={toolbarStatus}
      data-testid="selection-status"
      data-status-bar={selectionDescription?.bar ?? ''}
      data-status-beat={selectionDescription?.beat ?? ''}
      data-status-pitch={selectionDescription?.pitch ?? ''}
      data-status-value={selectionDescription?.value ?? ''}
      data-status-dotted={selectionDescription?.dotted ? 'true' : 'false'}
    >
      {toolbarStatus}
    </div>
  );

  const transportTools = (
        <Group>
          <ToolBtn
            onClick={isPlaying ? onPause : onPlay}
            disabled={midiLoading}
            title={playButtonTitle}
            active={isPlaying || mode === 'playback'}
            disabledReason={playDisabledReason}
          >
            {midiLoading ? <IconSpinner /> : isPlaying ? <IconPause /> : <IconPlay />}
          </ToolBtn>
          <ToolBtn
            onClick={onStop}
            disabled={isStopped}
            title={t('toolbar.stop')}
            disabledReason={stopDisabledReason}
            ariaLabel={isStopped ? t('toolbar.stop') : undefined}
          >
            <IconStop />
          </ToolBtn>
          {mode === 'playback' && onToggleLoop && (
            <ToolBtn onClick={onToggleLoop} title={t(loopEnabled ? 'toolbar.loopOn' : 'toolbar.loopOff')} active={loopEnabled} pressed={loopEnabled}>
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19m0 0-3-3m3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5m0 0 3 3m-3-3 3-3" /></svg>
            </ToolBtn>
          )}
          <ToolBtn onClick={onToggleMetronome} title={metronomeEnabled ? t('toolbar.metronomeOn') : t('toolbar.metronomeOff')} active={metronomeEnabled}>
            <IconMetronome />
          </ToolBtn>
        </Group>
  );
  const tempoTools = (
        <details className="nex-tempo relative shrink-0">
          <summary title={t('toolbar.tempo', { bpm: displayTempo })} aria-label={t('toolbar.tempo', { bpm: displayTempo })}>
            <span aria-hidden className="text-base">♩</span><span aria-hidden className="px-1">=</span>
            <span data-testid="tempo-value" className="tabular-nums">{displayTempo}</span>
          </summary>
          <div className="nex-toolbar-popover flex items-center gap-3">
            <input
              type="range"
              min={20}
              max={320}
              value={displayTempo}
              onChange={e => onTempoChange(Number(e.target.value) * firstTempo / markedTempo)}
              className="h-1 w-44 cursor-pointer accent-nex-accent"
              title={t('toolbar.tempoTitle', { bpm: displayTempo })}
              aria-label={t('newScore.tempo')}
            />
          </div>
        </details>
  );
  const noteInputToggle = (
        <button
          onClick={onToggleNoteInput}
          title={t('toolbar.noteInputTitle')}
          aria-pressed={noteInputMode}
          className={`nex-note-input-toggle flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3.5 text-[13px] font-medium transition-colors ${
            noteInputMode ? 'nex-brand-active' : 'nex-toolbar-field'
          }`}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4 20 1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1Z" /></svg>
          <span className="nex-toolbar-word">{t('toolbar.noteInput')}</span>
        </button>
  );
  const microphoneTools = (
    <>
        <button
          type="button"
          data-testid="instrument-record-toggle"
          onClick={onToggleMicrophoneInput}
          disabled={microphoneInputStatus === 'requesting' || microphoneInputStatus === 'unsupported'}
          aria-pressed={microphoneInputEnabled}
          title={[
            microphoneInputEnabled ? t('mic.stop') : t('mic.start'),
            microphoneDetectionMode === 'single'
              ? t('mic.howSingle')
              : microphoneDetectionMode === 'strum'
                ? t('mic.howStrum')
                : t('mic.howBuild'),
            microphoneInputStatus === 'requesting' ? t('mic.requesting') : null,
            microphoneInputStatus === 'listening' ? t('mic.listening') : null,
            microphoneInputStatus === 'denied' ? t('mic.denied') : null,
            microphoneInputStatus === 'unsupported' ? t('mic.unsupported') : null,
            microphoneInputStatus === 'error' ? t('mic.failed') : null,
            microphoneDetectedPitchLabel ? t('mic.written', { pitch: microphoneDetectedPitchLabel }) : null,
            microphoneInstrumentMode === 'guitar' && microphoneDetectedSoundingPitchLabel
              ? t('mic.sounding', { pitch: microphoneDetectedSoundingPitchLabel })
              : null,
            microphoneInputEnabled ? t('mic.level', { level: Math.round(microphoneSignalLevelDb) }) : null,
            microphoneInputEnabled ? microphoneSignalLabel : null,
          ].filter(Boolean).join('\n')}
          className={`h-8 flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-semibold tracking-wide transition-colors shrink-0 ${
            microphoneInputEnabled
              ? 'border-red-500 bg-red-500 text-white shadow-[0_0_0_2px_rgba(239,68,68,0.12)]'
              : microphoneInputStatus === 'requesting' || microphoneInputStatus === 'unsupported'
                ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                : 'nex-brand-button border-nex-border bg-white text-slate-600 hover:border-slate-300'
          }`}
        >
          <span
            aria-hidden
            className={`h-2 w-2 rounded-full ${
              microphoneInputEnabled ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]' : 'bg-slate-400'
            }`}
          />
          {microphoneInputEnabled && microphoneDetectedPitchLabel
            ? t('mic.recordingPitch', { pitch: microphoneDetectedPitchLabel })
            : microphoneInputEnabled
              ? microphoneIdleLabel
              : t('mic.record')}
        </button>
        {microphoneInputEnabled ? (
          <>
            <span
              data-testid="microphone-signal-status"
              className={`shrink-0 whitespace-nowrap text-xs font-medium ${
                microphoneSignalQuality === 'good'
                  ? 'text-emerald-700'
                  : microphoneSignalQuality === 'too-low' || microphoneSignalQuality === 'too-high'
                    ? 'text-amber-700'
                    : 'text-red-700'
              }`}
            >
              {microphoneSignalLabel} · {Math.round(microphoneSignalLevelDb)} dB
            </span>
            {onSelectMicrophoneInputProfile ? (
              <select
                aria-label={t('instrumentRecord.profile.label')}
                data-testid="instrument-record-profile"
                title={t('instrumentRecord.profile.title')}
                value={microphoneInputProfile}
                onChange={(event) => onSelectMicrophoneInputProfile(event.target.value as InstrumentInputProfile)}
                className="nex-select shrink-0 text-xs text-slate-700"
              >
                <option value="microphone">{t('instrumentRecord.profile.microphone')}</option>
                <option value="guitar-amp">{t('instrumentRecord.profile.guitarAmp')}</option>
              </select>
            ) : null}
            {microphoneAmpInputHint ? (
              <span
                data-testid="instrument-record-amp-hint"
                className={`max-w-48 shrink-0 truncate whitespace-nowrap text-xs font-medium ${
                  microphoneAmpInputChoice === 'spark' ? 'text-emerald-700' : 'text-amber-700'
                }`}
                title={microphoneAmpInputHint}
              >
                {microphoneAmpInputHint}
              </span>
            ) : null}
            <select
              aria-label={t('mic.mode')}
              title={formatShortcutHint(microphoneInputProfile === 'guitar-amp'
                ? t('mic.modeHintStrum')
                : t('mic.modeHint'))}
              value={microphoneDetectionMode}
              onChange={(event) => onSelectMicrophoneDetectionMode(event.target.value as MicrophoneDetectionMode)}
              className="nex-select shrink-0 text-xs text-slate-700"
            >
              <option value="single">{t('mic.single')}</option>
              <option value="chord">{t('mic.build')}</option>
              {microphoneInputProfile === 'guitar-amp' ? (
                <option value="strum">{t('mic.strum')}</option>
              ) : null}
            </select>
            <select
              aria-label={t('mic.transposition')}
              title={t('mic.transpositionHint')}
              value={microphoneInstrumentMode}
              onChange={(event) => onSelectMicrophoneInstrumentMode(event.target.value as MicrophoneInstrumentMode)}
              className="nex-select shrink-0 text-xs text-slate-700"
            >
              <option value="concert">{t('mic.concert')}</option>
              <option value="guitar">{t('mic.guitar')}</option>
            </select>
          </>
        ) : null}
        {microphoneInputEnabled && microphoneInputDevices.length > 1 ? (
          <select
            aria-label={t('mic.input')}
            title={t('mic.inputHint')}
            value={microphoneSelectedDeviceId}
            onChange={(event) => onSelectMicrophoneInput(event.target.value)}
            className="nex-select max-w-40 shrink-0 text-xs text-slate-700"
          >
            {microphoneInputDevices.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>{say(device.label)}</option>
            ))}
          </select>
        ) : null}
    </>
  );
  const leadButton = (
        <button
          onClick={onToggleLeadsheetMode}
          title={leadsheetMode ? t('toolbar.leadOn') : t('toolbar.leadOff')}
          className={`h-8 flex items-center gap-1.5 whitespace-nowrap px-3 rounded-md text-xs font-medium transition-colors shrink-0 ${
            leadsheetMode
              ? 'nex-brand-active'
              : 'nex-brand-button'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${leadsheetMode ? 'bg-white' : 'bg-slate-400'}`} />
          {t('toolbar.lead')}
        </button>
  );
  const cleanupButton = (
        <button
          onClick={onLayoutCleanup}
          disabled={layoutCleanupLoading}
          title={layoutCleanupLoading ? `${t('toolbar.layoutTitle')} - ${layoutDisabledReason}` : t('toolbar.layoutTitle')}
          aria-label={layoutCleanupLoading ? `${t('toolbar.layoutTitle')} - ${layoutDisabledReason}` : t('toolbar.layoutTitle')}
          className={`h-8 flex items-center gap-1.5 whitespace-nowrap px-3 rounded-md text-xs font-medium transition-colors shrink-0 ${
            layoutCleanupLoading
              ? 'cursor-wait text-slate-400'
              : 'nex-brand-button'
          }`}
        >
          {layoutCleanupLoading ? <IconSpinner /> : <IconSparkles />}
          {t('toolbar.layout')}
        </button>
  );
  const panelButton = (id: ToolbarPanel, label: ReactNode, arrow: boolean) => (
    <button
      type="button"
      data-panel-button={id}
      aria-expanded={panel === id}
      // The next key belongs to the score.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onTogglePanel?.(id)}
      className={`nex-toolbar-field ${panel === id ? 'nex-toolbar-field--on' : ''}`}
    >
      {label}
      {arrow && <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="m2.5 4.5 3.5 3.5 3.5-3.5" /></svg>}
    </button>
  );
  const quickTools = (
    <QuickNoteTools
      selectedDuration={selectedDuration} isDotted={isDotted} selectedAccidental={selectedAccidental} canEditNote={Boolean(selectedNote)}
      isRest={selectedNote?.isRest ?? false} noteInputMode={noteInputMode} selectedVoice={selectedVoice} entryMode={entryMode} tupletLabel={tupletLabel}
      onDurationChange={onDurationChange} onToggleDotted={onToggleDotted} onAccidentalChange={onAccidentalChange}
      onInsertRest={onInsertRest} onToggleSlur={onToggleSlur} onVoiceChange={onVoiceChange} onToggleEntryMode={onToggleEntryMode}
    >
      {panelButton('rhythm', t('toolbar.rhythm'), true)}
      {panelButton('record', 'MIDI', false)}
    </QuickNoteTools>
  );

  return (
    <div className="nex-brand-toolbar relative shrink-0 select-none border-b px-3 py-2" data-testid="notation-toolbar">

      {/* Main row */}
      <div className="nex-toolbar-scroll" data-fade-start="false" data-fade-end="false">
      <div ref={rowRef} className="nex-toolbar-row flex items-center gap-1 overflow-x-auto">

        {/* History */}
        <Group>
          <ToolBtn
            onClick={onUndo}
            disabled={!canUndo}
            title={t('toolbar.undo')}
            disabledReason={undoDisabledReason}
          >
            <IconUndo />
          </ToolBtn>
          <ToolBtn
            onClick={onRedo}
            disabled={!canRedo}
            title={t('toolbar.redo')}
            disabledReason={redoDisabledReason}
          >
            <IconRedo />
          </ToolBtn>
        </Group>

        <Divider />

        {mode === 'layout' ? (
          <>
            {layoutTools}
            <div className="min-w-0 flex-1" />
            {cleanupButton}
            {printButton}
          </>
        ) : mode === 'playback' ? (
          <>
            <ToolBtn onClick={() => onSeek(0)} title={t('toolbar.toStart')}>
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M5 5h2.2v14H5zM19 5.6v12.8a.8.8 0 0 1-1.25.66L8.6 12.66a.8.8 0 0 1 0-1.32l9.15-6.4A.8.8 0 0 1 19 5.6z" /></svg>
            </ToolBtn>
            {transportTools}
            <Divider />
            {tempoTools}
            <Divider />
            <PlaybackPosition transport={playbackTransport} beat={currentBeat} totalBeats={totalBeats} secondsAtBeat={secondsAtBeat} playing={isPlaying} onSeek={onSeek} />
            <Divider />
            {onToggleFollowPlayback && (
              <label className="flex shrink-0 cursor-pointer items-center gap-3 px-2 text-sm text-nex-ink">
                {t('toolbar.follow')}
                <input type="checkbox" role="switch" className="nex-switch" checked={followPlayback} onChange={onToggleFollowPlayback} />
              </label>
            )}
            {panelButton('mixer', <><svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden><path d="M3 7h3m4 0h11M3 12h11m4 0h3M3 17h5m4 0h9M8 5v4M16 10v4M10 15v4" /></svg>{t('mixer.title')}</>, false)}
          </>
        ) : (
          <>
            {transportTools}
            {tempoTools}
            {!mode && onMixerChange && mixerState && coreDocument && (
              <PlaybackMixer parts={coreDocument.score.parts} state={mixerState} onChange={onMixerChange} />
            )}
            <Divider />
            {noteInputToggle}
            {!showNoteInputTools && quickTools}
            {(!mode || (microphoneInputEnabled && !recordSlot)) && microphoneTools}
            {!mode && leadButton}
            {!mode && cleanupButton}
          </>
        )}
        {mode && recordSlot && createPortal(microphoneTools, recordSlot)}
        {statusSlot ? createPortal(status, statusSlot) : status}
      </div>
      {(['start', 'end'] as const).map((side) => (
        <button key={side} type="button" className={`nex-toolbar-more nex-toolbar-more--${side}`} data-testid={`toolbar-scroll-${side}`}
          title={t(side === 'start' ? 'toolbar.scrollStart' : 'toolbar.scrollEnd')} aria-label={t(side === 'start' ? 'toolbar.scrollStart' : 'toolbar.scrollEnd')}
          // The next key belongs to the score.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => rowRef.current?.scrollTo({ left: side === 'start' ? 0 : rowRef.current.scrollWidth, behavior: 'smooth' })}>
          <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={side === 'start' ? 'm10 3.5-4.5 4.5 4.5 4.5' : 'm6 3.5 4.5 4.5L6 12.5'} /></svg>
        </button>
      ))}
      </div>

      {/* Playback progress bar. It lies over the toolbar's bottom edge and takes no room of its own:
          it appears with a selection or playback, and the score below must not move then (F2 in
          docs/note-entry-mastery-ledger.md: a click landed two staff steps off its preview). */}
      {showPlaybackProgress && mode !== 'playback' && (
        <div
          data-testid="playback-progress-bar"
          className="absolute inset-x-3 bottom-0.5 h-1 cursor-pointer overflow-hidden rounded-full bg-nex-border"
          onClick={e => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            onSeek(ratio * totalBeats);
          }}
        >
          <div
            ref={progressFillRef}
            data-testid="playback-progress-fill"
            className="h-full rounded-full bg-nex-accent transition-none"
            style={followsTransport ? undefined : { width: `${progress * 100}%` }}
          />
        </div>
      )}

      {playbackError && (
        <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {t('toolbar.playbackFailed')}: {say(playbackError)}
        </div>
      )}

      {showNoteInputTools && (
        <NoteInputToolbar
          coreDocument={coreDocument}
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
          onChangeActivePitch={onChangeActivePitch}
          onChangeActiveOctave={onChangeActiveOctave}
          onToggleEntryMode={onToggleEntryMode}
          onToggleChordInputMode={onToggleChordInputMode}
          onToggleStepInputKeyboardMode={onToggleStepInputKeyboardMode}
          onToggleInputByDurationMode={onToggleInputByDurationMode}
          onToggleMidiInput={onToggleMidiInput}
          onToggleInputAudition={onToggleInputAudition}
          onToggleLeadsheetMode={onToggleLeadsheetMode}
          onToggleGuitarInputMode={onToggleGuitarInputMode}
          onInsertGuitarFret={onInsertGuitarFret}
          onGuitarTuningChange={onGuitarTuningChange}
          onToggleGuitarTechnique={onToggleGuitarTechnique}
          onDurationChange={(duration) => {
            if (!noteInputMode && !selectedNote) onToggleNoteInput();
            onDurationChange(duration);
          }}
          onAccidentalChange={onAccidentalChange}
          onToggleDotted={onToggleDotted}
          onVoiceChange={onVoiceChange}
          onInsertRest={onInsertRest}
          onInsertSlash={onInsertSlash}
          onFillSlashMeasure={onFillSlashMeasure}
          onInsertStepInputPitch={onInsertStepInputPitch}
          onSetChordSymbol={onSetChordSymbol}
          onDeleteNote={onDeleteNote}
          canDelete={canDelete}
          onCopySelection={onCopySelection}
          onCutSelection={onCutSelection}
          onPasteClipboard={onPasteClipboard}
          clipboardCount={clipboardCount}
          onToggleArticulation={onToggleArticulation}
          onAddDynamic={onAddDynamic}
          onSetBarline={onSetBarline}
          onToggleSlur={onToggleSlur}
          onAddGraceNote={onAddGraceNote}
          onAddTuplet={onAddTuplet}
          onAddInterval={onAddInterval}
        />
      )}
    </div>
  );
}
