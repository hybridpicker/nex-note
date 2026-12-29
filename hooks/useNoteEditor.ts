'use client';

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { type ArticulationKind, type DynamicKind, type BarlineKind } from '@/lib/note-editor';
import { MOST_REST_PLACE } from '@/src/shared/schemas/score-command';
import type { ScoreCommand } from '@/lib/score-commands';
import { dbg } from '@/lib/debug';
import { readClientVisualDebugEnabled } from '@/lib/debug-flags';
import { shouldUseNativeClipboardShortcut } from '@/lib/native-clipboard-shortcuts';
import { prepareDocumentCommands, type PreparedDocumentCommands } from '@/src/score-core/commands/apply-document-commands';
import { hasNoteMark } from '@/src/score-core/commands/core-command-executor';
import { chordSymbolProblem } from '@/src/musicxml-adapter/chord-symbol';
import { crossedLines, laneAcrossStaves } from '@/src/score-core/cross-staff';
import type { GuitarTechniqueKind, NoteEvent, ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import { validateScoreDocument } from '@/src/score-core/validation/validate-score-document';
import {
  buildSemanticSelectionEntries,
  compareSemanticSelectionEntries,
  expandSelectionWithTiedNotes,
  extractPitchSnapshotFromDocument,
  findDirectionByText,
  findEventReference,
  findSemanticSelectionEntry,
  resolveSelectionAnchorEntries,
  type ScoreEventLocator,
  type SemanticSelectionEntry,
} from '@/src/score-core/query/note-editor';
import { buildClipboardPayloadFromSelection, placeAfterSelection } from '@/src/score-core/query/clipboard';
import { buildNoteEntryCommitCommands, toResolvedEditLocator } from '@/src/score-input/commit-resolver';
import { resolveKeyboardAccidentalShortcut, resolveKeyboardArticulationShortcut, resolveKeyboardChordInputShortcut, resolveKeyboardDeleteAction, resolveKeyboardDurationShortcut, resolveKeyboardEditTarget, resolveKeyboardEntryModeShortcut, resolveKeyboardIntervalShortcut, resolveKeyboardTupletShortcut } from '@/src/score-input/keyboard-resolver';
import { getActiveKeyboardLayoutContext, isRepeatableNavigationKey, shortcutDigit } from '@/src/score-input/keyboard-layout';
import { inputVoiceOf, storedVoiceFor } from '@/src/score-input/voice-mapping';
import { endOfEvent } from '@/src/score-input/inline-entry-navigation';
import { atOneOnset } from '@/src/score-input/selection-onset';
import { publishPendingEntry } from '@/src/score-input/pending-entry';
import { nextSpanPlace, spanPlaces, type SpanEnd, type SpanPlace } from '@/src/score-core/span-ends';
import { notesTiedTo } from '@/src/score-core/query/tied-notes';
import { buildBarlineSplit, buildTupletValue, OVERWRITES_FOLLOWING, SPLITS_AT_BARLINE, writesOverMusic } from '@/src/score-input/long-values';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { MidiPitch } from '@/src/score-input/midi-input';
import type { Locale } from '@/lib/locales';
import { formatPreparedDurationPitches, prepareDurationPitch, updatePreparedDurationPitches, type PreparedDurationPitch } from '@/src/score-input/input-by-duration';
import type { NoteMark } from '@/lib/note-marks';
import type { PaletteLine } from '@/lib/palette-lines';
import type { BeamMode } from '@/src/score-core/beaming';
import { commandsWithoutSign, isSignKind } from '@/src/score-core/signs';
import { tuningForPart, tuningOfPart, openStringsOf } from '@/src/score-core/tab-tuning';
import { resolveGuitarFretPitch, resolveGuitarTuning, type GuitarFretPitch, type GuitarTuningId } from '@/src/score-input/guitar-fretboard';
import { resolveQwertyPianoKeyEvent } from '@/src/score-input/repitch-mode';
import { inspectResolvedEditTarget } from '@/src/score-input/note-entry-validator';
import type { ResolvedEditTarget } from '@/src/score-input/types';
import type { ScoreDocumentSelectedDuration, ScoreDocumentSelectionAnchor } from '@/src/score-session/types';
import type { ScoreClipboardPayload } from '@/src/shared/schemas/clipboard';
import type { ScoreMark } from '@/src/render-bridge/osmd/drawn-marks';
import { beatOfOnset, formatBeat } from '@/src/score-input/position-label';
import { timestampsEqual } from '@/src/shared/music/timestamp-match';
import { resolveNextEnharmonicPitch, writtenAccidentalToAlter, type AccidentalEnclosure, type WrittenAccidental } from '@/src/shared/music/accidentals';
import { drumPitchAt, drumPitchOfLetter, drumSound, drumStaffAt, neighbouringDrum } from '@/src/score-core/drums';
import { diatonicPitchIndex, keyFifthsAlterForStep, pitchFromDiatonicIndex, resolveDiatonicIntervalAbove, resolveKeyFifthsAtMeasure, resolveMeasureAccidentalAlter, resolvePitchNameEntry, type DiatonicIntervalNumber, topLineDiatonicIndex, resolveClefAtMeasure } from '@/src/score-input/staff-pitch';

export type { ArticulationKind, DynamicKind, BarlineKind };

export type NoteDuration = ScoreDocumentSelectedDuration;
export type AccidentalChoice = WrittenAccidental | null;
export type NoteEntryMode = 'insert' | 'overwrite';
export type TupletNumber = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type TupletPreset = 'triplet' | 'quintuplet' | TupletNumber;
export type GuitarStringNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type { GuitarTechniqueKind };

const DURATION_TYPE_MAP: Record<NoteDuration, string> = {
  '1': 'whole', '2': 'half', '4': 'quarter', '8': 'eighth', '16': '16th', '32': '32nd', '64': '64th', '128': '128th',
  breve: 'breve', long: 'long',
};

const NOTE_DURATION_FROM_TYPE: Record<string, NoteDuration> = {
  breve: 'breve',
  long: 'long',
  whole: '1',
  half: '2',
  quarter: '4',
  eighth: '8',
  '16th': '16',
  '32nd': '32',
  '64th': '64',
  '128th': '128',
};

const DURATION_ORDER: NoteDuration[] = ['128', '64', '32', '16', '8', '4', '2', '1', 'breve', 'long'];

const TUPLET_NORMAL_NOTES: Record<TupletNumber, number> = {
  2: 3,
  3: 2,
  4: 3,
  5: 4,
  6: 4,
  7: 4,
  8: 6,
  9: 8,
};

const NOTE_ENUM_TO_STEP: Record<number, string> = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };

const RHYTHMIC_BLOCKING_DIAGNOSTIC_CODES = new Set([
  'voice_overlap',
  'measure_balance',
  'voice_rhythm_sum_mismatch',
  'event_duration_notation_mismatch',
  'voice_timeline_gap',
  'voice_duration_mismatch',
  'multi_voice_rhythm_gap',
]);

function isRhythmicTargetDiagnostic(
  diagnostic: { code: string; message: string },
  target: { measureNumber: number; staffIndex: number; voiceId: number },
): boolean {
  return RHYTHMIC_BLOCKING_DIAGNOSTIC_CODES.has(diagnostic.code)
    && diagnostic.message.includes(`Measure ${target.measureNumber}`)
    && diagnostic.message.includes(`staff ${target.staffIndex}`)
    && diagnostic.message.includes(`voice ${target.voiceId}`);
}

function warnPostCommitDiagnostics(
  context: string,
  preDiagnostics: { code: string; message: string }[],
  postDiagnostics: { code: string; message: string }[],
  target: { measureNumber: number; staffIndex: number; voiceId: number },
  commands: unknown[],
) {
  const isTarget = (d: { code: string; message: string }) => isRhythmicTargetDiagnostic(d, target);
  const previousKeys = new Set(preDiagnostics.filter(isTarget).map((d) => `${d.code}:${d.message}`));
  const blocking = postDiagnostics.filter(isTarget).filter((d) => !previousKeys.has(`${d.code}:${d.message}`));
  if (blocking.length > 0) {
    // eslint-disable-next-line no-console
    console.warn('[nex-note:note-editor] post-commit diagnostics', { context, diagnostics: blocking, target, commands });
  }
}

/** Note values as fractions of a whole note, by MusicXML type name. */
const WHOLE_NOTE_FRACTION: Record<string, number> = {
  long: 4, breve: 2, whole: 1, half: 1 / 2, quarter: 1 / 4, eighth: 1 / 8,
  '16th': 1 / 16, '32nd': 1 / 32, '64th': 1 / 64, '128th': 1 / 128,
};

function formatRejectedEditMessage(details: Record<string, unknown>): string {
  const diagnostics = Array.isArray(details.diagnostics) ? details.diagnostics : [];
  const firstDiagnostic = diagnostics.find((diagnostic): diagnostic is { message: string } => (
    Boolean(diagnostic)
    && typeof diagnostic === 'object'
    && 'message' in diagnostic
    && typeof (diagnostic as { message?: unknown }).message === 'string'
  ));
  if (firstDiagnostic) return firstDiagnostic.message;
  if (typeof details.message === 'string') return details.message;
  if (details.rejectionReason === 'overflow-rejected') return 'This note value is longer than the rest of the bar.';
  if (details.rejectionReason === 'insert-target-missing' && diagnostics.includes('keyboard-cross-voice-cursor')) return 'The cursor stands inside a tuplet of another voice. Go to a beat first.';
  if (String(details.rejectionReason ?? '').startsWith('blocking-event:')) return 'This note value does not fit over the music that follows here.';
  // A sentence is for the reader; a code such as `next-rhythmic-slot-missing` is for the console.
  if (typeof details.rejectionReason === 'string' && details.rejectionReason.endsWith('.')) return details.rejectionReason;
  return 'This edit is not possible here.';
}

export interface SelectedNote {
  coreEntityId?: string | null;
  coreVoiceId?: string | null;
  coreMeasureId?: string | null;
  corePartId?: string | null;
  measureNumber: number;
  staffIndex: number;
  voiceId: number;
  timestampNum: number;
  timestampDen: number;
  step: string;
  octave: number;
  alter: number;
  writtenAccidental?: WrittenAccidental;
  accidentalCautionary?: boolean;
  accidentalEnclosure?: Exclude<AccidentalEnclosure, 'none'>;
  isRest: boolean;
  durationType?: string;
  isDotted?: boolean;
  guitar?: Extract<ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number]['voices'][number]['events'][number], { kind: 'note' }>['guitar'];
  /** What a drum note plays (General MIDI key); its step and octave are its place on the staff. */
  drumKey?: number;
  // OSMD graphical ref (for color management), typed as any to avoid importing OSMD types
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  graphicalNote: any;
}

export interface EditorSelection {
  entityIds: string[];
  anchorEntityId: string | null;
  anchor: SelectedNote | null;
  selectionCount?: number;
  partId?: string | null;
  staffIndex?: number;
  voiceId?: number;
}

export interface NoteEditorUpdateMeta {
  prepared?: PreparedDocumentCommands;
  selectionAnchor?: ScoreDocumentSelectionAnchor | null;
  /** Selection Undo restores. Note input sets it to the input position before the entry. */
  undoSelectionAnchor?: ScoreDocumentSelectionAnchor | null;
  /** Selection Redo restores. Note input sets it to the input position after the entry. */
  redoSelectionAnchor?: ScoreDocumentSelectionAnchor | null;
}

/** From the first to the end of the last note of the selection, on one staff. */
interface SelectionSpan {
  corePartId?: string;
  staffIndex: number;
  startMeasureNumber: number;
  startTimestampNum: number;
  startTimestampDen: number;
  stopMeasureNumber: number;
  stopTimestampNum: number;
  stopTimestampDen: number;
}

interface NoteClickOptions {
  additive?: boolean;
  range?: boolean;
  selectionNotes?: SelectedNote[];
  singleSelectionOnly?: boolean;
  visualOnly?: boolean;
  visualText?: string | null;
  visualMeasureNumber?: number | null;
  visualStaffIndex?: number | null;
  /** The part the clicked text belongs to, so a text direction is removed from that part only. */
  visualPartId?: string | null;
  /** The mark of the page that was clicked (FB11). */
  visualMark?: ScoreMark | null;
  /** Keyboard navigation along a staff: the cursor moves, the chosen input voice stays (K17). */
  keepInputVoice?: boolean;
}

interface VisualSelection {
  visualOnly: boolean;
  text: string | null;
  measureNumber: number | null;
  staffIndex: number | null;
  partId?: string | null;
  mark?: ScoreMark | null;
}

interface UseNoteEditorOptions {
  /** The language that names the prepared pitches. */
  locale?: Locale;
  /** The part on the page when it is not the whole score: the keys stay in it. */
  viewedPartId?: string;
  onNoteInputActivated?: () => void;
  /** The line of the staff a rest is drawn on, counted from below, as the page has it now. */
  drawnRestLine?: (rest: SelectedNote) => number | null;
  onActiveNotePreview?: (note: SelectedNote | null) => void;
  onActiveNotesPreview?: (notes: SelectedNote[]) => void;
  hydratedSession?: {
    selectedDuration?: NoteDuration;
    selectedVoice?: 1 | 2 | 3 | 4;
  };
}

interface DragTransposeCommitTarget {
  note: SelectedNote;
  step: string;
  octave: number;
  alter: number;
}

interface DragStringCommitTarget {
  note: SelectedNote;
  string: GuitarStringNumber;
  fret: number;
}

interface LegacyPointerPlacementTarget {
  coreMeasureId?: string | null;
  corePartId?: string | null;
  measureNumber: number;
  staffIndex: number;
  voiceId: number;
  timestampNum: number;
  timestampDen: number;
  step: string;
  octave: number;
  alter: number;
  placementMode?: 'replace' | 'insert' | 'chord';
}

/** The levels Alt/Option+. and Alt/Option+, move along. */
const DYNAMIC_SCALE: DynamicKind[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];

type VisualDeleteCommand =
  | Extract<ScoreCommand, { type: 'removeLyricLine' }>
  | Extract<ScoreCommand, { type: 'removeDirection' | 'addFingering' }>
  | Extract<ScoreCommand, { type: 'setTitle' | 'setSubtitle' | 'setComposer' | 'setArranger' | 'setLyricist' | 'setCopyright' }>;

function toSelectedNote(
  entry: SemanticSelectionEntry,
  graphicalNote: SelectedNote['graphicalNote'] = null,
): SelectedNote {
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
    writtenAccidental: entry.writtenAccidental,
    accidentalCautionary: entry.accidentalCautionary,
    accidentalEnclosure: entry.accidentalEnclosure,
    isRest: entry.isRest,
    durationType: entry.durationType,
    isDotted: entry.isDotted,
    guitar: entry.guitar,
    ...(entry.drumKey != null ? { drumKey: entry.drumKey } : {}),
    graphicalNote,
  };
}

type KeyTargetLike = {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
} | null | undefined;

/** A field the user types text into: an input, a textarea or editable content. */
export function isTypingTarget(target: EventTarget | null | undefined) {
  const element = target as KeyTargetLike;
  const tag = element?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(element?.isContentEditable);
}

/**
 * A control that owns the keys typed into it: a typing field, or a `<select>`, listbox or combobox,
 * which pick options with the arrows, letters and Space. Such keys must not reach the score.
 */
export function isTextEntryTarget(target: EventTarget | null | undefined) {
  if (isTypingTarget(target)) return true;
  const element = target as KeyTargetLike;
  if (!element) return false;
  if (element.tagName === 'SELECT') return true;
  const role = typeof element.getAttribute === 'function' ? element.getAttribute('role') : null;
  if (role === 'listbox' || role === 'combobox') return true;
  return typeof element.closest === 'function' && Boolean(element.closest('[role="listbox"], [role="combobox"]'));
}

/**
 * Whether Space belongs to the control in focus instead of playback. Sliders and number fields have no
 * use for it, and a list that was used with the mouse is done; one reached with Tab opens with Space.
 */
export function ownsSpaceKey(target: EventTarget | null | undefined, listUsedWithMouse: EventTarget | null = null) {
  const element = target as (KeyTargetLike & { type?: string }) | null | undefined;
  if (element?.tagName === 'INPUT' && (element.type === 'range' || element.type === 'number')) return false;
  if (target && target === listUsedWithMouse) return false;
  return isTextEntryTarget(target);
}

function announceSemanticSelectionNavigation() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('nex-note:semantic-selection-navigation'));
}

function focusChordSymbolInput() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('nex-note:focus-inline-chord-symbol'));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function coerceSelectedNote(input: SelectedNote | any | null): SelectedNote | null {
  if (!input) return null;
  if ('measureNumber' in input && 'timestampNum' in input && 'graphicalNote' in input) {
    return input as SelectedNote;
  }

  const sourceNote = input?.sourceNote ?? input?.SourceNote;
  if (!sourceNote) return null;

  const sourceMeasure = sourceNote.SourceMeasure ?? sourceNote.sourceMeasure;
  const parentVoiceEntry = sourceNote.ParentVoiceEntry ?? sourceNote.parentVoiceEntry;
  const parentVoice = parentVoiceEntry?.ParentVoice ?? parentVoiceEntry?.parentVoice;
  const parentStaff = sourceNote.ParentStaff ?? sourceNote.parentStaff;
  const timestamp = parentVoiceEntry?.Timestamp ?? parentVoiceEntry?.timestamp;
  const pitch = sourceNote.Pitch ?? sourceNote.pitch;

  let step = 'C';
  let octave = 4;
  let alter = 0;

  if (pitch) {
    const fundNote: number = pitch.FundamentalNote ?? pitch.fundamentalNote ?? 0;
    const accEnum: number = pitch.Accidental ?? pitch.accidental ?? 2;
    step = NOTE_ENUM_TO_STEP[fundNote] ?? 'C';
    octave = pitch.Octave ?? pitch.octave ?? 4;
    alter = accEnum === 0 ? 1 : accEnum === 1 ? -1 : 0;
  }

  return {
    measureNumber: sourceMeasure?.MeasureNumberXML ?? sourceMeasure?.measureNumberXML ?? 1,
    staffIndex: parentStaff?.Id ?? parentStaff?.id ?? 1,
    voiceId: parentVoice?.VoiceId ?? parentVoice?.voiceId ?? 1,
    timestampNum: timestamp?.Numerator ?? timestamp?.numerator ?? 0,
    timestampDen: timestamp?.Denominator ?? timestamp?.denominator ?? 1,
    step,
    octave,
    alter,
    isRest: !pitch,
    durationType: sourceNote.NoteTypeXml ?? sourceNote.noteTypeXml ?? undefined,
    isDotted: Boolean(sourceNote.NoteDots?.length ?? sourceNote.noteDots?.length ?? sourceNote.NoteDot ?? sourceNote.noteDot),
    graphicalNote: input,
  };
}

function selectedNotesEqual(a: SelectedNote | null | undefined, b: SelectedNote | null | undefined) {
  if (!a || !b) return false;
  if (a.corePartId && b.corePartId && a.corePartId !== b.corePartId) return false;
  if (a.coreMeasureId && b.coreMeasureId && a.coreMeasureId !== b.coreMeasureId) return false;
  if (a.coreEntityId && b.coreEntityId) return a.coreEntityId === b.coreEntityId;
  if (a.isRest !== b.isRest) return false;
  return a.measureNumber === b.measureNumber
    && a.staffIndex === b.staffIndex
    && a.voiceId === b.voiceId
    && timestampsEqual(a.timestampNum, a.timestampDen, b.timestampNum, b.timestampDen)
    && (
      a.isRest
      || (
        a.step === b.step
        && a.octave === b.octave
        && a.alter === b.alter
      )
    );
}

function noteMatchesPitchHint(
  note: SelectedNote | null | undefined,
  hint: {
    isRest: boolean;
    step?: string;
    octave?: number;
    alter?: number;
  } | null | undefined,
) {
  if (!note || !hint) return false;
  if (note.isRest !== hint.isRest) return false;
  if (hint.isRest) return true;
  return note.step === hint.step
    && note.octave === hint.octave
    && note.alter === hint.alter;
}

function selectionTimestampValue(note: Pick<SelectedNote, 'timestampNum' | 'timestampDen'>) {
  return note.timestampNum / Math.max(note.timestampDen, 1);
}

function compareSelectedNotes(a: SelectedNote, b: SelectedNote) {
  return (a.corePartId ?? '').localeCompare(b.corePartId ?? '')
    || a.measureNumber - b.measureNumber
    || a.staffIndex - b.staffIndex
    || a.voiceId - b.voiceId
    || selectionTimestampValue(a) - selectionTimestampValue(b)
    || a.step.localeCompare(b.step)
    || a.octave - b.octave
    || a.alter - b.alter;
}

/** `document` tells of voices that cross the staves: their notes belong together, whatever staff they stand on. */
function matchesSelectionLane(candidate: SelectedNote, reference: SelectedNote, document?: ScoreDocumentModel | null) {
  const staffOf = (note: SelectedNote) => (document ? crossedLines(document).staffOf(note) : note.staffIndex);
  if (staffOf(candidate) !== staffOf(reference)) return false;
  if (candidate.voiceId !== reference.voiceId) return false;
  if (reference.corePartId && candidate.corePartId) {
    return candidate.corePartId === reference.corePartId;
  }
  return true;
}

function getSemanticNoteOrder(document: ScoreDocumentModel | null | undefined): SelectedNote[] {
  return buildSemanticSelectionEntries(document).map((entry) => toSelectedNote(entry));
}

function getSimultaneousPitchedNotes(
  document: ScoreDocumentModel | null | undefined,
  reference: SelectedNote | null | undefined,
) {
  if (!document || !reference || reference.isRest) return reference && !reference.isRest ? [reference] : [];
  const notes = buildSemanticSelectionEntries(document)
    .filter((entry) => (
      !entry.isRest
      && entry.measureNumber === reference.measureNumber
      && entry.staffIndex === reference.staffIndex
      && (!reference.coreMeasureId || entry.coreMeasureId === reference.coreMeasureId)
      && (!reference.corePartId || entry.corePartId === reference.corePartId)
      && timestampsEqual(entry.timestampNum, entry.timestampDen, reference.timestampNum, reference.timestampDen)
    ))
    .map((entry) => toSelectedNote(entry))
    .sort(compareSelectedNotes);
  return notes.length > 0 ? notes : [reference];
}

function getSelectionLaneOrder(document: ScoreDocumentModel | null | undefined, reference: SelectedNote) {
  const ordered = getSemanticNoteOrder(document).filter((entry) => matchesSelectionLane(entry, reference, document) && !isFilledGap(document, entry));
  if (ordered.some((entry) => entry.staffIndex !== ordered[0]!.staffIndex)) {
    ordered.sort((left, right) => left.measureNumber - right.measureNumber || selectionTimestampValue(left) - selectionTimestampValue(right));
  }
  return gracesBeforeTheirNotes(document, ordered.length > 0 ? ordered : getSemanticNoteOrder(document));
}

/** Where the other staff has the music of a line there is nothing to select. */
const isFilledGap = (document: ScoreDocumentModel | null | undefined, note: SelectedNote) => Boolean(document && crossedLines(document).filled(note.coreEntityId));

/** The grace notes of a moment stand before its main note, in the order they sound in. */
function gracesBeforeTheirNotes(document: ScoreDocumentModel | null | undefined, ordered: SelectedNote[]) {
  const graces = new Set((document?.graceNotes ?? []).map((grace) => grace.eventId));
  if (!graces.size) return ordered;
  const isGrace = (note: SelectedNote) => Boolean(note.coreEntityId && graces.has(note.coreEntityId));
  const sameMoment = (a: SelectedNote, b: SelectedNote) => a.measureNumber === b.measureNumber && a.staffIndex === b.staffIndex && a.voiceId === b.voiceId
    && a.corePartId === b.corePartId && timestampsEqual(a.timestampNum, a.timestampDen, b.timestampNum, b.timestampDen);
  const result: SelectedNote[] = [];
  for (let from = 0; from < ordered.length;) {
    let to = from + 1;
    while (to < ordered.length && sameMoment(ordered[from]!, ordered[to]!)) to += 1;
    const moment = ordered.slice(from, to);
    from = to;
    const small = moment.filter(isGrace);
    if (small.length > 1) {
      const events = findEventReference(document, small[0]!)?.voice.events.map((event) => event.id) ?? [];
      small.sort((a, b) => events.indexOf(a.coreEntityId!) - events.indexOf(b.coreEntityId!));
    }
    result.push(...(small.length ? [...small, ...moment.filter((note) => !isGrace(note))] : moment));
  }
  return result;
}

function resolveRangeSelection(document: ScoreDocumentModel | null | undefined, anchor: SelectedNote, target: SelectedNote): SelectedNote[] {
  const ordered = getSelectionLaneOrder(document, anchor)
    .filter((entry) => matchesSelectionLane(entry, target, document));
  const startIndex = ordered.findIndex((entry) => selectedNotesEqual(entry, anchor));
  const endIndex = ordered.findIndex((entry) => selectedNotesEqual(entry, target));
  if (startIndex < 0 || endIndex < 0) return [anchor, target].sort(compareSelectedNotes);
  const [from, to] = startIndex <= endIndex ? [startIndex, endIndex] : [endIndex, startIndex];
  return ordered.slice(from, to + 1);
}

/**
 * Whether a note starts before the last of `notes` has ended. A range ends where its last note ends, not where it begins
 * (MuseScore): under a whole note all four quarters of another staff belong to it.
 */
function startsBeforeEndOf(document: ScoreDocumentModel, notes: SelectedNote[]) {
  const ids = new Set(notes.map((note) => note.coreEntityId).filter(Boolean));
  let last = { bar: Number.NEGATIVE_INFINITY, at: 0 };
  const reach = (bar: number, at: number) => { if (bar > last.bar || (bar === last.bar && at > last.at)) last = { bar, at }; };
  for (const note of notes) reach(note.measureNumber, note.timestampNum / note.timestampDen);
  for (const part of document.score.parts) for (const staff of part.staves) for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
    if (ids.has(event.id)) reach(event.measureNumber, (event.timestampNum + event.durationDivisions) / event.timestampDen);
  }
  return (note: SelectedNote) => note.measureNumber < last.bar || (note.measureNumber === last.bar && note.timestampNum / note.timestampDen < last.at - 1e-9);
}

/**
 * What Shift-click marks (FB13 in docs/first-class-editor-ledger.md): everything that starts between
 * the two notes, both included, in either direction. On one staff it stays in the voices that take
 * part (those of the two notes and of `voices`); across staves it takes every staff between them.
 */
function resolveClickedRange(document: ScoreDocumentModel | null | undefined, anchor: SelectedNote, target: SelectedNote, voices: number[]): SelectedNote[] {
  if (!document) return resolveRangeSelection(document, anchor, target);
  const staves = document.score.parts.flatMap((part) => part.staves.map((staff) => `${part.id}/${staff.staffIndex}`));
  const lines = crossedLines(document);
  const staffOf = (note: SelectedNote) => staves.findIndex((key) => (
    note.corePartId ? key === `${note.corePartId}/${lines.staffOf(note)}` : key.endsWith(`/${lines.staffOf(note)}`)
  ));
  const before = (left: SelectedNote, right: SelectedNote) => (
    left.measureNumber - right.measureNumber
    || left.timestampNum * right.timestampDen - right.timestampNum * left.timestampDen
  );
  const [top, bottom] = [staffOf(anchor), staffOf(target)].sort((left, right) => left - right) as [number, number];
  if (top < 0) return resolveRangeSelection(document, anchor, target);
  const [from, to] = before(anchor, target) <= 0 ? [anchor, target] : [target, anchor];
  const taken = new Set([anchor.voiceId, target.voiceId, ...voices]);
  const within = startsBeforeEndOf(document, [to]);
  const range = getSemanticNoteOrder(document).filter((entry) => {
    const staff = staffOf(entry);
    return !lines.filled(entry.coreEntityId) && staff >= top && staff <= bottom && (top !== bottom || taken.has(entry.voiceId))
      && before(entry, from) >= 0 && (within(entry) || before(entry, to) === 0);
  });
  return range.length > 0 ? range : [anchor, target].sort(compareSelectedNotes);
}

const everyVoice = (document: ScoreDocumentModel | null | undefined) => (document?.score.parts ?? [])
  .flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.map((voice) => voice.voiceId))));

/** The note a change of pitch starts from: in a range that ends with a rest its nearest note. */
function pitchedFocus(focus: SelectedNote | null, range: SelectedNote[]): SelectedNote | null {
  if (!focus?.isRest || range.length < 2) return focus;
  return range.findLast((entry) => !entry.isRest) ?? focus;
}

const STAFF_LEFT_OUT = 'The lower staff of the copy has no staff here and was left out.';

interface StaffRange { end: SelectedNote; notes: SelectedNote[]; from: SelectedNote; to: SelectedNote }

/**
 * MuseScore `select-staff-above` / `select-staff-below`: the end of the range goes to the next staff, over the same time.
 * Going back towards the anchor lets a staff go again. `last` is the range this made before: a note that only sounds into
 * it began earlier and must not widen it.
 */
function extendRangeToStaff(
  document: ScoreDocumentModel, selected: SelectedNote[], anchor: SelectedNote, focus: SelectedNote, direction: 'up' | 'down', last: StaffRange | null,
): StaffRange | null {
  const staves = document.score.parts.flatMap((part) => part.staves.map((staff) => `${part.id}/${staff.staffIndex}`));
  const lines = crossedLines(document);
  const staffOf = (note: SelectedNote) => staves.indexOf(`${note.corePartId}/${lines.staffOf(note)}`);
  const target = staffOf(focus) + (direction === 'up' ? -1 : 1);
  if (staffOf(anchor) < 0 || staffOf(focus) < 0 || target < 0 || target >= staves.length) return null;
  const before = (left: SelectedNote, right: SelectedNote) => (
    left.measureNumber - right.measureNumber || left.timestampNum * right.timestampDen - right.timestampNum * left.timestampDen
  );
  const ends = [...selected, anchor, focus].sort(before);
  const { from, to } = last && last.notes === selected ? last : { from: ends[0]!, to: ends.at(-1)! };
  const [top, bottom] = [staffOf(anchor), target].sort((left, right) => left - right) as [number, number];
  const voices = new Set(ends.filter((entry) => staffOf(entry) === staffOf(anchor)).map((entry) => entry.voiceId));
  const order = getSemanticNoteOrder(document);
  const within = startsBeforeEndOf(document, last && last.notes === selected ? [to] : ends);
  const notes = order.filter((entry) => {
    const staff = staffOf(entry);
    return !lines.filled(entry.coreEntityId) && staff >= top && staff <= bottom && (top !== bottom || voices.has(entry.voiceId)) && before(entry, from) >= 0 && (within(entry) || before(entry, to) === 0);
  });
  const onTarget = notes.filter((entry) => staffOf(entry) === target);
  // Nothing begins there within the range, as with a rest for the whole bar: what sounds at its start.
  const sounding = onTarget.length > 0 ? [] : order.filter((entry) => staffOf(entry) === target && before(entry, from) <= 0).slice(-1);
  const end = sounding[0] ?? (before(anchor, focus) <= 0 ? onTarget.at(-1) : onTarget[0]);
  return end ? { end, notes: [...sounding, ...notes], from, to } : null;
}

/** The first and the last bar of the row a bar stands on, as the page is drawn now. */
function rowOfBar(osmd: any, document: ScoreDocumentModel | null, measureNumber: number): { first: number; last: number } | null {
  const bars = document?.score.parts[0]?.staves[0]?.measures;
  const at = bars?.findIndex((bar) => bar.measureNumber === measureNumber) ?? -1;
  if (!bars || at < 0) return null;
  for (const page of osmd?.GraphicSheet?.MusicPages ?? []) {
    for (const system of page.MusicSystems) {
      const drawn: number[] = system.GraphicalMeasures
        .map((staves: any[]) => staves.find((bar) => bar?.parentSourceMeasure)?.parentSourceMeasure.measureListIndex)
        .filter((index: unknown) => typeof index === 'number');
      // Rests of several bars are drawn as one, so the row reaches to the start of the next.
      if (drawn.length > 0 && at >= drawn[0]! && at <= drawn.at(-1)!) return { first: bars[drawn[0]!]!.measureNumber, last: bars[drawn.at(-1)!]!.measureNumber };
    }
  }
  return null;
}

/** MuseScore `top-chord` / `bottom-chord`: the highest or the lowest note of the chord a note belongs to. */
function findChordEnd(document: ScoreDocumentModel | null | undefined, current: SelectedNote, end: 'top' | 'bottom'): SelectedNote | null {
  if (current.isRest) return null;
  // A chord typed a moment ago has no group of its own yet: its notes are those that begin together in the voice.
  const found = findEventReference(document, current);
  if (!found) return null;
  const chord = found.event.durationDivisions === 0
    ? document?.chordGroups.find((entry) => entry.eventIds.includes(found.event.id))?.eventIds ?? []
    : found.voice.events.filter((event) => event.kind === 'note' && event.durationDivisions > 0 && timestampsEqual(event.timestampNum, event.timestampDen, found.event.timestampNum, found.event.timestampDen)).map((event) => event.id);
  const tones = getSemanticNoteOrder(document).filter((entry) => chord.includes(entry.coreEntityId ?? ''))
    .sort((left, right) => diatonicPitchIndex(left.step, left.octave) - diatonicPitchIndex(right.step, right.octave) || left.alter - right.alter);
  return (end === 'top' ? tones.at(-1) : tones[0]) ?? null;
}

/**
 * Positional match that ignores entity ids. Generated events (e.g. padding
 * rests) get fresh timestamp-suffixed ids on every apply, so a selection can
 * legitimately carry a different id than the same logical event in the
 * current document. Used only as a fallback after the strict id-aware match.
 */
function sameRhythmicPosition(a: SelectedNote, b: SelectedNote) {
  return matchesSelectionLane(a, b)
    && a.measureNumber === b.measureNumber
    && timestampsEqual(a.timestampNum, a.timestampDen, b.timestampNum, b.timestampDen);
}

function selectedNotesPositionallyEqual(a: SelectedNote, b: SelectedNote) {
  if (a.isRest !== b.isRest) return false;
  return a.measureNumber === b.measureNumber
    && a.staffIndex === b.staffIndex
    && a.voiceId === b.voiceId
    && timestampsEqual(a.timestampNum, a.timestampDen, b.timestampNum, b.timestampDen)
    && (
      a.isRest
      || (
        a.step === b.step
        && a.octave === b.octave
        && a.alter === b.alter
      )
    );
}

function findSelectionIndex(ordered: SelectedNote[], current: SelectedNote) {
  const strictIndex = ordered.findIndex((entry) => selectedNotesEqual(entry, current));
  if (strictIndex >= 0) return strictIndex;
  return ordered.findIndex((entry) => selectedNotesPositionallyEqual(entry, current));
}

/**
 * Where a voice ends, navigation goes on in the first voice of the same staff (K13): a second voice
 * exists only in the bars that use it, and the arrow keys must not stop at its last note.
 * `next`: the first event of the nearest later bar; `prev`: the last event before the current onset,
 * or with `firstOfBar` the first event of the nearest earlier bar.
 */
function findStaffFallback(
  document: ScoreDocumentModel | null | undefined,
  current: SelectedNote,
  direction: 'prev' | 'next',
  firstOfBar: boolean,
): SelectedNote | null {
  const staff = getSemanticNoteOrder(document).filter((entry) => (
    entry.staffIndex === current.staffIndex
    && (!current.corePartId || !entry.corePartId || entry.corePartId === current.corePartId)
  ));
  if (!staff.length) return null;
  const firstVoice = Math.min(...staff.map((entry) => entry.voiceId));
  if (current.voiceId === firstVoice) return null;
  const lane = staff.filter((entry) => entry.voiceId === firstVoice);
  const onset = (entry: SelectedNote) => entry.timestampNum / Math.max(entry.timestampDen, 1);
  if (direction === 'next') return lane.find((entry) => entry.measureNumber > current.measureNumber) ?? null;
  if (firstOfBar) {
    const earlier = lane.filter((entry) => entry.measureNumber < current.measureNumber);
    const bar = earlier.at(-1)?.measureNumber;
    return bar == null ? null : earlier.find((entry) => entry.measureNumber === bar) ?? null;
  }
  return lane.filter((entry) => (
    entry.measureNumber < current.measureNumber
    || (entry.measureNumber === current.measureNumber && onset(entry) < onset(current) - 1e-9)
  )).at(-1) ?? null;
}

function findAdjacentSelection(document: ScoreDocumentModel | null | undefined, current: SelectedNote, direction: 'prev' | 'next') {
  const ordered = getSelectionLaneOrder(document, current);
  const currentIndex = findSelectionIndex(ordered, current);
  if (currentIndex < 0) return null;
  const nextIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
  if (nextIndex < 0 || nextIndex >= ordered.length) return findStaffFallback(document, current, direction, false);
  return ordered[nextIndex];
}

/**
 * Octave reference when no earlier note exists in the voice: the middle line of the effective
 * clef (MuseScore NoteInput::resolveNoteInputParams). A rest only carries a placeholder pitch, so
 * the first C on a bass staff is C3 and on a treble staff C5.
 */
function clefMiddleLineReference(document: ScoreDocumentModel | null | undefined, rest: SelectedNote): SelectedNote {
  const clef = resolveClefAtMeasure(document, rest.measureNumber, rest.staffIndex, {
    corePartId: rest.corePartId, measureId: rest.coreMeasureId, timestampNum: rest.timestampNum, timestampDen: rest.timestampDen,
  });
  const middle = pitchFromDiatonicIndex(topLineDiatonicIndex(clef) - 4);
  return { ...rest, step: middle.step, octave: middle.octave, alter: 0, isRest: false };
}

/** The note a grace note stands before. */
function mainNoteOfGrace(document: ScoreDocumentModel | null | undefined, grace: SelectedNote): SelectedNote | null {
  const graces = new Set((document?.graceNotes ?? []).map((entry) => entry.eventId));
  return getSemanticNoteOrder(document).find((note) => (
    !note.isRest && !graces.has(note.coreEntityId ?? '') && matchesSelectionLane(note, grace) && note.measureNumber === grace.measureNumber
    && note.timestampNum * grace.timestampDen === grace.timestampNum * note.timestampDen
  )) ?? null;
}

/**
 * The note a typed letter is resolved against at this position in the entry voice: the preceding
 * pitched note of that voice, else the clef's middle line. MuseScore looks up the previous chord in
 * the entry track only (NoteInput::resolveNoteInputParams), so other voices never set the register
 * and a rest's stored placeholder pitch does not either.
 */
function laneRegisterReference(document: ScoreDocumentModel | null | undefined, position: SelectedNote, voiceId: number): SelectedNote {
  const lanePosition = { ...position, voiceId };
  return getSemanticNoteOrder(document)
    .filter((note) => !note.isRest && matchesSelectionLane(note, lanePosition) && compareSelectedNotes(note, lanePosition) < 0)
    .at(-1) ?? clefMiddleLineReference(document, position);
}

/**
 * Where the cursor goes after a rest typed over silence in another voice. The document does not
 * change (a rest over a rest is the same music), but the cursor still moves past the value, as in
 * MuseScore. Returns null when the voice is not silent there or the value leaves the bar.
 */
function findCursorAfterSilentValue(
  document: ScoreDocumentModel | null | undefined,
  cursor: SelectedNote,
  voiceId: number,
  value: { duration: NoteDuration; dotted: boolean },
): SelectedNote | null {
  if (!document) return null;
  const part = document.score.parts.find((entry) => !cursor.corePartId || entry.id === cursor.corePartId);
  const staff = part?.staves.find((entry) => entry.staffIndex === cursor.staffIndex);
  const measure = staff?.measures.find((entry) => entry.measureNumber === cursor.measureNumber);
  if (!staff || !measure) return null;
  const timing = getEffectiveMeasureTimingFromStaff(staff, { measureId: measure.id, measureNumber: measure.measureNumber });
  if (!timing) return null;
  const onsetOf = (event: { timestampNum: number; timestampDen: number }) => event.timestampNum / Math.max(event.timestampDen, 1);
  const start = onsetOf(cursor);
  const end = start + inputValueWholeNotes(value.duration, value.dotted);
  const barEnd = timing.durationDivisions / Math.max(timing.divisions * 4, 1);
  if (end > barEnd + ONSET_EPSILON) return null;
  const voice = measure.voices.find((entry) => entry.voiceId === voiceId);
  const occupied = (voice?.events ?? []).some((event) => (
    event.kind === 'note'
    && onsetOf(event) < end - ONSET_EPSILON
    && onsetOf(event) + event.durationDivisions / Math.max(timing.divisions * 4, 1) > start + ONSET_EPSILON
  ));
  if (occupied) return null;
  const onStaff = getSemanticNoteOrder(document).filter((entry) => entry.corePartId === cursor.corePartId && entry.staffIndex === cursor.staffIndex);
  const atEnd = onStaff.filter((entry) => entry.measureNumber === cursor.measureNumber && Math.abs(onsetOf(entry) - end) < ONSET_EPSILON);
  const exact = atEnd.find((entry) => entry.voiceId === voiceId) ?? atEnd[0];
  if (exact) return exact;
  if (end < barEnd - ONSET_EPSILON) {
    // No event starts there in any voice (the value ends inside a longer rest). The cursor keeps
    // its lane, so the next entry still resolves through the cross-voice path at this onset.
    const timestampDen = Math.max(timing.divisions * 4, 1);
    return { ...cursor, coreEntityId: null, graphicalNote: null, isRest: true, timestampNum: Math.round(end * timestampDen), timestampDen };
  }
  const nextBar = onStaff.filter((entry) => isNextBarStartOnStaff(cursor, entry));
  return nextBar.find((entry) => entry.voiceId === voiceId) ?? nextBar[0] ?? null;
}

const isCue = (event: TimedEvent | null | undefined) => Boolean(event?.preservedXml?.beforePitch?.some((fragment) => fragment.trim().startsWith('<cue')));

function isCueAt(document: ScoreDocumentModel | null | undefined, target: ResolvedEditTarget) {
  return isCue(findEventReference(document, {
    coreMeasureId: target.measureId ?? null,
    corePartId: target.corePartId ?? null,
    measureNumber: target.measureNumber,
    staffIndex: target.staffIndex,
    voiceId: target.voiceId,
    timestampNum: target.timestampNum,
    timestampDen: target.timestampDen,
  })?.event);
}

function findNextRhythmicSelection(document: ScoreDocumentModel | null | undefined, current: SelectedNote, skipThroughOnset: number | null = null) {
  const ordered = getSelectionLaneOrder(document, current);
  const currentIndex = findSelectionIndex(ordered, current);
  if (currentIndex < 0) return null;
  return ordered.slice(currentIndex + 1).find((entry) => (
    entry.measureNumber !== current.measureNumber
    || (
      !timestampsEqual(entry.timestampNum, entry.timestampDen, current.timestampNum, current.timestampDen)
      && (skipThroughOnset === null || entry.timestampNum / Math.max(entry.timestampDen, 1) > skipThroughOnset + ONSET_EPSILON)
    )
  )) ?? null;
}

const ONSET_EPSILON = 1e-9;
const MESSAGE_MS = 8000;

/** Written length in whole notes of an input value (single dot only, as note input sets it). */
function inputValueWholeNotes(duration: NoteDuration, dotted: boolean) {
  const base = duration === 'breve' ? 2 : duration === 'long' ? 4 : 1 / Number(duration);
  return base * (dotted ? 1.5 : 1);
}

/**
 * The onset of the last fragment of the value just entered. A rest that crosses a beat is written as
 * several rests (a quarter rest after an eighth: two eighth rests), a note over the end of a tuplet
 * as tied notes; any other note keeps its typed value. The next input position comes after all of
 * them, never on the entered value's own tail, which the next entry would otherwise overwrite.
 * Only the entered value's own fragments are followed: tied notes of the same pitch, or rests,
 * that start before the value's nominal end in the same bar. Tuplet members are never split.
 */
function enteredValueLastFragmentOnset(
  document: ScoreDocumentModel | null | undefined,
  entered: SelectedNote,
  value: { duration: NoteDuration; dotted: boolean },
): number | null {
  const enteredId = entered.coreEntityId;
  if (!document || !enteredId) return null;
  if (document.tuplets.some((tuplet) => tuplet.eventIds.includes(enteredId))) return null;
  const graceIds = new Set(document.graceNotes.map((grace) => grace.eventId));
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          const first = voice.events.find((event) => event.id === enteredId);
          if (!first) continue;
          const onsetOf = (event: TimedEvent) => event.timestampNum / Math.max(event.timestampDen, 1);
          const lane = voice.events
            .filter((event) => !event.isChord && !graceIds.has(event.id))
            .sort((a, b) => onsetOf(a) - onsetOf(b));
          const nominalEnd = onsetOf(first) + inputValueWholeNotes(value.duration, value.dotted) - ONSET_EPSILON;
          let previous: TimedEvent = first;
          let lastOnset: number | null = null;
          for (const event of lane) {
            if (onsetOf(event) <= onsetOf(first) + ONSET_EPSILON) continue;
            if (onsetOf(event) >= nominalEnd) break;
            const continues = first.kind === 'rest'
              ? event.kind === 'rest'
              : event.kind === 'note' && previous.kind === 'note' && Boolean(previous.tieStart)
                && event.pitch.step === previous.pitch.step
                && event.pitch.octave === previous.pitch.octave
                && event.pitch.alter === previous.pitch.alter;
            if (!continues) break;
            previous = event;
            lastOnset = onsetOf(event);
          }
          return lastOnset;
        }
      }
    }
  }
  return null;
}

/**
 * The next input position after an entry. The active voice may not exist in the next bar yet (a
 * second voice written only in this bar); the position is then the start of the next bar on the
 * same staff, and the voice-aware entry path writes into the active voice at that onset.
 */
function findNextInputPosition(
  document: ScoreDocumentModel | null | undefined,
  current: SelectedNote,
  enteredValue?: { duration: NoteDuration; dotted: boolean },
) {
  const skipThroughOnset = enteredValue ? enteredValueLastFragmentOnset(document, current, enteredValue) : null;
  const sameLane = findNextRhythmicSelection(document, current, skipThroughOnset);
  if (sameLane) return sameLane;
  return getSemanticNoteOrder(document).find((entry) => isNextBarStartOnStaff(current, entry)) ?? null;
}

function isNextBarStartOnStaff(current: SelectedNote, candidate: SelectedNote) {
  return candidate.corePartId === current.corePartId
    && candidate.staffIndex === current.staffIndex
    && candidate.measureNumber === current.measureNumber + 1
    && candidate.timestampNum === 0;
}

function isLocalNoteInputAdvance(current: SelectedNote, candidate: SelectedNote | null) {
  if (!candidate) return false;
  if (!matchesSelectionLane(candidate, current)) return isNextBarStartOnStaff(current, candidate);
  return compareSelectedNotes(candidate, current) > 0;
}

function findMeasureBoundary(document: ScoreDocumentModel | null | undefined, current: SelectedNote, direction: 'prev' | 'next'): SelectedNote | null {
  // Navigate within the same part/staff/voice so measure jumps stay in context.
  const ordered = getSelectionLaneOrder(document, current);
  const currentIndex = findSelectionIndex(ordered, current);
  if (currentIndex < 0) return null;
  if (direction === 'next') {
    const firstInNext = ordered.findIndex((entry) => entry.measureNumber > current.measureNumber);
    return firstInNext >= 0 ? ordered[firstInNext] : findStaffFallback(document, current, 'next', true);
  }
  // direction === 'prev'
  const firstInCurrent = ordered.findIndex((entry) => entry.measureNumber === current.measureNumber);
  if (currentIndex === firstInCurrent) {
    // Already at the first note of this measure — jump to first of previous measure
    const prevMeasure = current.measureNumber - 1;
    const firstInPrev = ordered.findIndex((entry) => entry.measureNumber === prevMeasure);
    return firstInPrev >= 0 ? ordered[firstInPrev] : findStaffFallback(document, current, 'prev', true);
  }
  return firstInCurrent >= 0 ? ordered[firstInCurrent] : null;
}

/**
 * Where a range goes by bars, as in MuseScore (`Score::nextMeasure` with selectBehavior, `Score::prevMeasure`):
 * first to the last event of this bar, then to the last one of the next; back to the last event of the bar
 * before while the range shrinks, else to the first of this bar and of the bars before.
 */
function findBarExtension(document: ScoreDocumentModel | null | undefined, anchor: SelectedNote, focus: SelectedNote, direction: 'prev' | 'next'): SelectedNote | null {
  const lane = getSelectionLaneOrder(document, focus);
  const at = findSelectionIndex(lane, focus);
  const from = findSelectionIndex(lane, anchor);
  if (at < 0 || from < 0) return findMeasureBoundary(document, focus, direction);
  const firstOf = (bar: number) => lane.find((entry) => entry.measureNumber === bar);
  const lastOf = (bar: number) => lane.filter((entry) => entry.measureNumber === bar).at(-1);
  const bar = focus.measureNumber;
  const first = lane.findIndex((entry) => entry.measureNumber === bar);
  const isLast = lane[at + 1]?.measureNumber !== bar;
  if (direction === 'next') {
    if (at < from) return firstOf(bar + 1) ?? null;
    if (!isLast) return lastOf(bar)!;
    return (at === from ? firstOf(bar + 1) : lastOf(bar + 1)) ?? findStaffFallback(document, focus, 'next', true);
  }
  if (at > from && from <= first) return lastOf(bar - 1) ?? firstOf(bar)!;
  if (at !== first) return lane[first]!;
  return firstOf(bar - 1) ?? findStaffFallback(document, focus, 'prev', true);
}

function findVerticalSelection(document: ScoreDocumentModel | null | undefined, current: SelectedNote, direction: 'up' | 'down'): SelectedNote | null {
  // MuseScore `up-chord` / `down-chord`: the note above or below in a chord, then the next voice, the
  // next staff and the next part (K16: the keys stopped at the border of a part). A staff that has
  // no event at this very onset offers what sounds there: its latest event at or before it.
  const partOrder = new Map((document?.score.parts ?? []).map((part, index) => [part.id, index]));
  const partRank = (entry: SelectedNote) => partOrder.get(entry.corePartId ?? '') ?? 0;
  const onset = (entry: SelectedNote) => entry.timestampNum / Math.max(entry.timestampDen, 1);
  const lanes = new Map<string, SelectedNote[]>();
  for (const entry of getSemanticNoteOrder(document)) {
    if (entry.measureNumber !== current.measureNumber || onset(entry) > onset(current) + 1e-9) continue;
    const key = `${partRank(entry)}:${entry.staffIndex}:${entry.voiceId}`;
    lanes.set(key, [...(lanes.get(key) ?? []), entry]);
  }
  const sameMoment = [...lanes.values()].flatMap((lane) => {
    const latest = Math.max(...lane.map(onset));
    return lane.filter((entry) => Math.abs(onset(entry) - latest) < 1e-9);
  });
  if (!sameMoment.length) return null;

  const ranked = sameMoment.sort((a, b) => (
    partRank(a) - partRank(b)
    || a.staffIndex - b.staffIndex
    || a.voiceId - b.voiceId
    // From the top of a chord to its foot.
    || diatonicPitchIndex(b.step, b.octave) - diatonicPitchIndex(a.step, a.octave) || b.alter - a.alter
    || compareSelectedNotes(a, b)
  ));
  const currentIndex = findSelectionIndex(ranked, current);
  if (currentIndex < 0) return null;
  const nextIndex = direction === 'down' ? currentIndex + 1 : currentIndex - 1;
  if (nextIndex < 0 || nextIndex >= ranked.length) return null;
  return ranked[nextIndex];
}

function hasExternalEventReferences(
  document: ScoreDocumentModel,
  eventId: string,
  options?: { ignoreChordGroups?: boolean },
) {
  return document.slurs.some((slur) => slur.startEventId === eventId || slur.stopEventId === eventId)
    || document.beams.some((beam) => beam.eventIds.includes(eventId))
    || document.tuplets.some((tuplet) => tuplet.eventIds.includes(eventId))
    || (!options?.ignoreChordGroups && document.chordGroups.some((chord) => chord.eventIds.includes(eventId)))
    || document.graceNotes.some((grace) => grace.eventId === eventId)
    || document.lyricLines.some((lyric) => lyric.eventId === eventId);
}

function resolveAdjacentStaffMove(
  document: ScoreDocumentModel | null | undefined,
  current: SelectedNote | null,
  direction: 'up' | 'down',
): { target: SelectedNote; sourceEvent: TimedEvent; placement: 'replaceRest' | 'addChordTone' | 'selectRest' } | null {
  if (!document || !current) return null;
  const sourceRef = findEventReference(document, current);
  if (!sourceRef) return null;
  if (hasExternalEventReferences(document, sourceRef.event.id, { ignoreChordGroups: true })) return null;
  if (sourceRef.event.kind === 'note' && (sourceRef.event.tieStart || sourceRef.event.articulations?.length || sourceRef.event.lyrics?.length)) return null;

  const targetStaffIndex = current.staffIndex + (direction === 'down' ? 1 : -1);
  const targetStaff = sourceRef.part.staves.find((staff) => staff.staffIndex === targetStaffIndex);
  const targetMeasure = targetStaff?.measures.find((measure) => measure.measureNumber === current.measureNumber);
  const targetVoice = targetMeasure?.voices.find((voice) => voice.voiceId === current.voiceId);
  if (!targetStaff || !targetMeasure || !targetVoice) return null;

  if (sourceRef.event.kind === 'rest') {
    const targetRest = targetVoice.events.find((event) => (
      event.kind === 'rest'
      && !event.isChord
      && timestampsEqual(event.timestampNum, event.timestampDen, current.timestampNum, current.timestampDen)
      && event.durationDivisions >= sourceRef.event.durationDivisions
    ));
    if (!targetRest) return null;
    return {
      sourceEvent: sourceRef.event,
      placement: 'selectRest',
      target: {
        ...current,
        coreEntityId: targetRest.id,
        coreVoiceId: targetVoice.id,
        coreMeasureId: targetMeasure.id,
        staffIndex: targetStaff.staffIndex,
        isRest: true,
        durationType: targetRest.durationType ?? current.durationType,
        isDotted: targetRest.isDotted ?? current.isDotted,
        graphicalNote: null,
      },
    };
  }

  const targetRest = targetVoice.events.find((event) => (
    event.kind === 'rest'
    && !event.isChord
    && timestampsEqual(event.timestampNum, event.timestampDen, current.timestampNum, current.timestampDen)
    && event.durationDivisions >= sourceRef.event.durationDivisions
  ));
  const targetChordAnchor = targetVoice.events.find((event) => (
    event.kind === 'note'
    && !event.isChord
    && timestampsEqual(event.timestampNum, event.timestampDen, current.timestampNum, current.timestampDen)
    && event.durationDivisions === sourceRef.event.durationDivisions
    && !hasExternalEventReferences(document, event.id)
    && !event.tieStart
    && !event.articulations?.length
    && !event.lyrics?.length
  ));
  if (!targetRest && !targetChordAnchor) return null;

  return {
    sourceEvent: sourceRef.event,
    placement: targetChordAnchor ? 'addChordTone' : 'replaceRest',
    target: {
      ...current,
      coreEntityId: null,
      coreVoiceId: targetVoice.id,
      coreMeasureId: targetMeasure.id,
      staffIndex: targetStaff.staffIndex,
      graphicalNote: null,
    },
  };
}

function crossStaffInsertionKey(target: SelectedNote) {
  return [
    target.corePartId ?? '',
    target.measureNumber,
    target.staffIndex,
    target.voiceId,
    target.timestampNum,
    target.timestampDen,
  ].join(':');
}

function findScoreBoundary(document: ScoreDocumentModel | null | undefined, direction: 'start' | 'end'): SelectedNote | null {
  // MuseScore `first-element` and `last-element`: the top staff of the score. The order of all
  // entries of a score ranks parts by pitch name at equal positions, so its first entry could be a
  // rest of the third part (K14).
  const topPart = document?.score.parts[0];
  const topStaff = topPart?.staves[0];
  const ordered = getSemanticNoteOrder(document);
  const lane = topPart && topStaff
    ? ordered.filter((entry) => entry.staffIndex === topStaff.staffIndex && (!entry.corePartId || entry.corePartId === topPart.id))
    : [];
  const firstVoice = lane.length ? Math.min(...lane.map((entry) => entry.voiceId)) : null;
  const top = lane.filter((entry) => entry.voiceId === firstVoice);
  const candidates = top.length ? top : ordered;
  if (!candidates.length) return null;
  return direction === 'start' ? candidates[0] : candidates[candidates.length - 1];
}

function beamedTogether(document: ScoreDocumentModel | null, left: SelectedNote, right: SelectedNote) {
  return Boolean(left.coreEntityId && right.coreEntityId && document?.beams.some((beam) => (
    beam.number === 1 && beam.eventIds.includes(left.coreEntityId!) && beam.eventIds.includes(right.coreEntityId!)
  )));
}

function selectedTargets(selectedNote: SelectedNote | null, selectedNotes: SelectedNote[]) {
  const targets = selectedNotes.length > 0 ? selectedNotes : selectedNote ? [selectedNote] : [];
  return [...targets].sort(compareSelectedNotes);
}

/** The grace note a command is about by its id; a main note needs none, its place names it. */
function namedGrace(document: ScoreDocumentModel | null, note: SelectedNote) {
  return note.coreEntityId && document?.graceNotes?.some((grace) => grace.eventId === note.coreEntityId) ? { coreEntityId: note.coreEntityId } : {};
}

/** What a mark is set on: the main notes, and grace notes only when nothing else is selected. */
function markedTargets(document: ScoreDocumentModel | null, notes: SelectedNote[]) {
  const graces = new Set((document?.graceNotes ?? []).map((grace) => grace.eventId));
  const main = notes.filter((note) => !note.coreEntityId || !graces.has(note.coreEntityId));
  return main.length > 0 ? main : notes;
}

/** What reaches from one time to another starts at the clicked note when all selected notes start together (FB12). */
function selectedSpan(selectedNote: SelectedNote | null, selectedNotes: SelectedNote[]) {
  const targets = selectedTargets(selectedNote, selectedNotes);
  return selectedNote && targets.length > 1 && atOneOnset(targets) ? [selectedNote] : targets;
}

function selectionRange(targets: SelectedNote[]) {
  if (targets.length < 2) return null;
  const sorted = [...targets].sort(compareSelectedNotes);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return {
    start: {
      corePartId: first.corePartId ?? null,
      measureNumber: first.measureNumber,
      staffIndex: first.staffIndex,
      voiceId: first.voiceId,
      timestampNum: first.timestampNum,
      timestampDen: first.timestampDen,
    },
    end: {
      corePartId: last.corePartId ?? null,
      measureNumber: last.measureNumber,
      staffIndex: last.staffIndex,
      voiceId: last.voiceId,
      timestampNum: last.timestampNum,
      timestampDen: last.timestampDen,
    },
  };
}

function sameSelectionOnset(a: SelectedNote, b: SelectedNote) {
  return a.measureNumber === b.measureNumber
    && timestampsEqual(a.timestampNum, a.timestampDen, b.timestampNum, b.timestampDen);
}

/** One note for each chord: for commands that act on the whole chord, however many of its tones are selected. */
function oncePerChord(notes: SelectedNote[], ofStaff = false) {
  return notes.filter((note, index) => index === notes.findIndex((other) => (
    other.corePartId === note.corePartId && other.staffIndex === note.staffIndex && (ofStaff || other.voiceId === note.voiceId) && sameSelectionOnset(other, note)
  )));
}

/** The first note of every staff in a selection that is sorted by time. */
export function firstOfEachStaff(notes: SelectedNote[]) {
  return notes.filter((note, index) => index === notes.findIndex((other) => other.corePartId === note.corePartId && other.staffIndex === note.staffIndex));
}

/**
 * Where a dynamic goes: to the beginning of every stretch that is selected without a gap, once for each staff, as
 * MuseScore does with a range. Notes picked one by one get one each.
 */
function startsOfStretches(document: ScoreDocumentModel | null, notes: SelectedNote[]) {
  const reached = new Map<string, SelectedNote>();
  return splitSelectionIntoLaneRuns(document, notes, 'onsets').sort((left, right) => compareSelectedNotes(left[0]!, right[0]!)).flatMap((run) => {
    const staff = `${run[0]!.corePartId ?? ''}/${run[0]!.staffIndex}`;
    const last = reached.get(staff);
    const inside = last && compareOnsets(run[0]!, last) <= 0;
    if (!last || compareOnsets(run.at(-1)!, last) > 0) reached.set(staff, run.at(-1)!);
    return inside ? [] : [run[0]!];
  });
}

const compareOnsets = (left: SelectedNote, right: SelectedNote) => (
  left.measureNumber - right.measureNumber || left.timestampNum * right.timestampDen - right.timestampNum * left.timestampDen
);

/**
 * How a selection can be addressed by range commands. A range command (`deleteRange`,
 * `transposeRangeChromatic`, ...) covers EVERY event of ONE lane (part, staff, voice) between its
 * start and end, so it is right only for selected events that are neighbours in that lane. This
 * splits the selection into such runs: a Cmd-click selection with gaps, a selection over two staves
 * or two voices, or a part of a chord falls apart into several runs. A run of one event is meant for
 * the per-event command (addressed by its `coreEntityId`).
 *
 * - `events`: the lane's events in order (rests included).
 * - `pitched`: rests are left out of the lane, so a run may step over a rest (transposition).
 * - `onsets`: the lane's onsets, for ripple delete, which removes everything at an onset.
 *
 * A run that starts or ends inside a chord whose other notes are not selected is given back as
 * single events, because a range would take the unselected chord notes along.
 */
function splitSelectionIntoLaneRuns(
  document: ScoreDocumentModel | null | undefined,
  targets: SelectedNote[],
  mode: 'events' | 'pitched' | 'onsets',
): SelectedNote[][] {
  const lanes: SelectedNote[][] = [];
  for (const target of targets) {
    const lane = lanes.find((entry) => matchesSelectionLane(target, entry[0]!));
    if (lane) lane.push(target);
    else lanes.push([target]);
  }
  const semanticOrder = getSemanticNoteOrder(document);
  const runs: SelectedNote[][] = [];
  for (const laneTargets of lanes) {
    const reference = laneTargets[0]!;
    let ordered = semanticOrder.filter((entry) => (
      matchesSelectionLane(entry, reference) && (mode !== 'pitched' || !entry.isRest)
    ));
    if (mode === 'onsets') {
      ordered = ordered.filter((entry, index) => index === 0 || !sameSelectionOnset(entry, ordered[index - 1]!));
    }
    const indices = new Set<number>();
    for (const target of laneTargets) {
      const index = mode === 'onsets'
        ? ordered.findIndex((entry) => sameSelectionOnset(entry, target))
        : findSelectionIndex(ordered, target);
      if (index >= 0) indices.add(index);
      else runs.push([target]);
    }
    const sorted = [...indices].sort((a, b) => a - b);
    const pushRun = (from: number, to: number) => {
      const run = ordered.slice(from, to + 1);
      const partialStart = mode !== 'onsets' && from > 0 && sameSelectionOnset(ordered[from - 1]!, ordered[from]!);
      const partialEnd = mode !== 'onsets' && to < ordered.length - 1 && sameSelectionOnset(ordered[to + 1]!, ordered[to]!);
      if (run.length > 1 && (partialStart || partialEnd)) run.forEach((entry) => runs.push([entry]));
      else runs.push(run);
    };
    let runStart = -1;
    let previous = -1;
    for (const index of sorted) {
      if (runStart < 0) {
        runStart = index;
      } else if (index !== previous + 1) {
        pushRun(runStart, previous);
        runStart = index;
      }
      previous = index;
    }
    if (runStart >= 0) pushRun(runStart, previous);
  }
  return runs;
}

/** Tied notes are one sound: what changes the pitch of one changes the others with it (MuseScore `Score::upDown`). */
function alongTies(document: ScoreDocumentModel | null | undefined, commands: ScoreCommand[], targets: SelectedNote[]): ScoreCommand[] {
  const seen = new Set(targets.map((entry) => entry.coreEntityId));
  return [...commands, ...targets.flatMap((target) => notesTiedTo(document, target.coreEntityId, target).flatMap((partner): ScoreCommand[] => {
    if (seen.has(partner.coreEntityId)) return [];
    seen.add(partner.coreEntityId);
    const own = commands.find((command) => 'coreEntityId' in command && command.coreEntityId === target.coreEntityId);
    if (own?.type === 'changeNotePitch') return [{ ...own, ...partner, writtenAccidental: undefined }];
    if (own?.type === 'transposeChromatic') return [{ ...own, ...partner }];
    const range = commands.find((command) => command.type === 'transposeRangeChromatic');
    return range ? [{ type: 'transposeChromatic', semitones: range.semitones, step: target.step, octave: target.octave, alter: target.alter, isRest: false, ...partner }] : [];
  }))];
}

/** Chromatic transposition of the selected notes only: a range per run, the single note elsewhere. */
function transposeCommandsForSelection(
  document: ScoreDocumentModel | null | undefined,
  targets: SelectedNote[],
  semitones: number,
): ScoreCommand[] {
  return splitSelectionIntoLaneRuns(document, targets, 'pitched').flatMap((run): ScoreCommand[] => {
    const range = selectionRange(run);
    if (range) return [{ type: 'transposeRangeChromatic', semitones, range }];
    return run.map((loc) => ({
      type: 'transposeChromatic' as const,
      semitones,
      coreEntityId: loc.coreEntityId ?? undefined,
      coreMeasureId: loc.coreMeasureId ?? undefined,
      corePartId: loc.corePartId ?? undefined,
      step: loc.step,
      octave: loc.octave,
      alter: loc.alter,
      isRest: loc.isRest,
      measureNumber: loc.measureNumber,
      staffIndex: loc.staffIndex,
      voiceId: loc.voiceId,
      timestampNum: loc.timestampNum,
      timestampDen: loc.timestampDen,
    }));
  });
}

function toSelectionAnchor(selectedNote: SelectedNote | null, selectedNotes: SelectedNote[]): ScoreDocumentSelectionAnchor | null {
  const targets = selectedNotes.length > 0 ? selectedNotes : selectedNote ? [selectedNote] : [];
  if (!targets.length) return null;
  return {
    entityIds: targets
      .map((note) => note.coreEntityId)
      .filter((value): value is string => Boolean(value)),
    anchorEntityId: selectedNote?.coreEntityId ?? null,
    anchorLocator: selectedNote ? {
      coreMeasureId: selectedNote.coreMeasureId ?? null,
      corePartId: selectedNote.corePartId ?? null,
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
    } : null,
    selectionLocators: targets.map((note) => ({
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

function remapSelectionAnchor(
  anchor: ScoreDocumentSelectionAnchor | null,
  selectionRemap: Record<string, string> | null | undefined,
): ScoreDocumentSelectionAnchor | null {
  if (!anchor || !selectionRemap || Object.keys(selectionRemap).length === 0) return anchor;

  return {
    ...anchor,
    entityIds: [...new Set(anchor.entityIds.map((entityId) => selectionRemap[entityId] ?? entityId))],
    anchorEntityId: anchor.anchorEntityId ? selectionRemap[anchor.anchorEntityId] ?? anchor.anchorEntityId : null,
  };
}

function alterToAccidental(alter: number): AccidentalChoice {
  if (alter >= 2) return 'double-sharp';
  if (alter === 1) return 'sharp';
  if (alter === -1) return 'flat';
  if (alter <= -2) return 'double-flat';
  return null;
}

function halveDuration(duration: NoteDuration) {
  const index = DURATION_ORDER.indexOf(duration);
  return DURATION_ORDER[Math.max(0, index - 1)] ?? duration;
}

function doubleDuration(duration: NoteDuration) {
  const index = DURATION_ORDER.indexOf(duration);
  return DURATION_ORDER[Math.min(DURATION_ORDER.length - 1, index + 1)] ?? duration;
}

function decreaseDottedDuration(duration: NoteDuration, dotted: boolean) {
  if (dotted) return { duration, dotted: false };
  return { duration: halveDuration(duration), dotted: true };
}

function increaseDottedDuration(duration: NoteDuration, dotted: boolean) {
  if (dotted) return { duration: doubleDuration(duration), dotted: false };
  return { duration, dotted: true };
}

function normalizeTupletPreset(preset: TupletPreset): { actualNotes: TupletNumber; normalNotes: number; label: string } {
  const actualNotes = preset === 'triplet'
    ? 3
    : preset === 'quintuplet'
      ? 5
      : preset;
  return {
    actualNotes,
    normalNotes: TUPLET_NORMAL_NOTES[actualNotes],
    label: typeof preset === 'string' ? preset : `${actualNotes}:${TUPLET_NORMAL_NOTES[actualNotes]}`,
  };
}

const withBeyondScore = (anchor: ScoreDocumentSelectionAnchor | null, beyondScore: boolean) => (anchor && beyondScore ? { ...anchor, beyondScore } : anchor);

function resolveDurationState(
  note: Pick<SelectedNote, 'durationType' | 'isDotted'> | null,
  fallbackDuration: NoteDuration,
  fallbackDotted: boolean,
) {
  const mappedDuration = note?.durationType ? NOTE_DURATION_FROM_TYPE[note.durationType] : null;
  if (!mappedDuration) return { duration: fallbackDuration, dotted: fallbackDotted };
  return {
    duration: mappedDuration,
    dotted: Boolean(note?.isDotted),
  };
}

function transposeSelectedPitch(note: SelectedNote, semitones: number) {
  const STEP_TO_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SEMITONE_TO_STEP_ALTER: Array<{ step: string; alter: number }> = [
    { step: 'C', alter: 0 }, { step: 'C', alter: 1 }, { step: 'D', alter: 0 }, { step: 'D', alter: 1 },
    { step: 'E', alter: 0 }, { step: 'F', alter: 0 }, { step: 'F', alter: 1 }, { step: 'G', alter: 0 },
    { step: 'G', alter: 1 }, { step: 'A', alter: 0 }, { step: 'A', alter: 1 }, { step: 'B', alter: 0 },
  ];

  const midi = (STEP_TO_SEMITONE[note.step] ?? 0) + note.alter + note.octave * 12;
  const nextMidi = midi + semitones;
  const nextOctave = Math.floor(nextMidi / 12);
  const chroma = ((nextMidi % 12) + 12) % 12;
  const mapped = SEMITONE_TO_STEP_ALTER[chroma];

  return {
    step: mapped.step,
    alter: mapped.alter,
    octave: nextOctave,
  };
}

function resolveSelectionAnchor(document: ScoreDocumentModel | null | undefined, anchor: ScoreDocumentSelectionAnchor | null | undefined) {
  if (!anchor) return [];
  const restored = resolveSelectionAnchorEntries(document, anchor).map((entry) => toSelectedNote(entry));
  if (restored.length > 0) return restored;
  dbg.editor(`restoreSelection failed entityIds=${anchor.entityIds.length} locators=${anchor.selectionLocators?.length ?? 0} anchor=${anchor.anchorEntityId ?? 'null'}`);
  return restored;
}

export function useNoteEditor(
  xml: string,
  coreDocument: ScoreDocumentModel | null,
  onApplyCommandsCallback: (commands: ScoreCommand[], meta?: NoteEditorUpdateMeta) => void | { applied: boolean },
  options?: UseNoteEditorOptions,
) {
  const initialSelectedDuration = options?.hydratedSession?.selectedDuration ?? '4';
  const initialSelectedVoice = Math.max(1, Math.min(4, options?.hydratedSession?.selectedVoice ?? 1)) as 1 | 2 | 3 | 4;
  const [selectedNote, setSelectedNote] = useState<SelectedNote | null>(null);
  const [selectedNotes, setSelectedNotes] = useState<SelectedNote[]>([]);
  const [selectedVisual, setSelectedVisual] = useState<VisualSelection | null>(null);
  const [noteInputMode, setNoteInputMode] = useState(false);
  const [clipboard, setClipboard] = useState<ScoreClipboardPayload | null>(null);
  const [selectedDuration, setSelectedDuration] = useState<NoteDuration>(initialSelectedDuration);
  const [selectedAccidental, setSelectedAccidental] = useState<AccidentalChoice>(null);
  const [isDotted, setIsDotted] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<1 | 2 | 3 | 4>(initialSelectedVoice);
  const [entryMode, setEntryMode] = useState<NoteEntryMode>('insert');
  const [chordInputMode, setChordInputMode] = useState(false);
  const [stepInputKeyboardMode, setStepInputKeyboardMode] = useState(false);
  const [inputByDurationMode, setInputByDurationMode] = useState(false);
  const [preparedDurationPitches, setPreparedDurationPitches] = useState<PreparedDurationPitch[]>([]);
  const [preparedDurationRest, setPreparedDurationRest] = useState(false);
  const [leadsheetMode, setLeadsheetMode] = useState(false);
  const [guitarInputMode, setGuitarInputMode] = useState(false);
  const [selectedGuitarString, setSelectedGuitarString] = useState<GuitarStringNumber>(1);
  const [selectedGuitarFret, setSelectedGuitarFret] = useState(0);
  const [selectedGuitarTuning, setSelectedGuitarTuning] = useState<GuitarTuningId>('standard');
  const [guitarFretBuffer, setGuitarFretBuffer] = useState('');
  const [editorError, setEditorError] = useState<string | null>(null);
  const lastSelectedRef = useRef<SelectedNote | null>(null);
  const selectedNotesRef = useRef<SelectedNote[]>([]);
  const selectedNoteRef = useRef<SelectedNote | null>(null);
  const selectedVisualRef = useRef<VisualSelection | null>(null);
  const lastNoteInputRef = useRef<SelectedNote | null>(null);
  /** The note chosen by a click in note input, until something is written. */
  const clickedInInputRef = useRef<SelectedNote | null>(null);
  const noteInputModeRef = useRef(false);
  /**
   * The slur that note input keeps open (MuseScore InputState::slur): every note entered after `S`
   * extends it to the new note, until `S` again or the end of note input.
   */
  const inputSlurRef = useRef<{ start: SelectedNote; end: SelectedNote | null } | null>(null);
  /** The input cursor slot a Shift+Arrow range was started from; the range does not move it. */
  const rangeCursorRef = useRef<SelectedNote | null>(null);
  const staffRangeRef = useRef<StaffRange | null>(null);
  /** The range last made over whole bars, with every voice; the arrows go on from it with all of them. */
  const everyVoiceRangeRef = useRef<SelectedNote[] | null>(null);
  /** The last entered note when the input position is past the end of the score (MuseScore beyondScore). */
  const beyondScoreRef = useRef<SelectedNote | null>(null);
  const onNoteInputActivatedRef = useRef(options?.onNoteInputActivated);
  onNoteInputActivatedRef.current = options?.onNoteInputActivated;
  const selectedDurationRef = useRef<NoteDuration>(initialSelectedDuration);
  const selectedAccidentalRef = useRef<AccidentalChoice>(null);
  const isDottedRef = useRef(false);
  const selectedVoiceRef = useRef<1 | 2 | 3 | 4>(initialSelectedVoice);
  const entryModeRef = useRef<NoteEntryMode>('insert');
  const chordInputModeRef = useRef(false);
  const stepInputKeyboardModeRef = useRef(false);
  const inputByDurationModeRef = useRef(false);
  const preparedDurationPitchesRef = useRef<PreparedDurationPitch[]>([]);
  /** Where the last value of input by duration was written, and the cursor behind it. */
  const writtenByDurationRef = useRef<{ place: SelectedNote; cursor: SelectedNote | null } | null>(null);
  const preparedDurationRestRef = useRef(false);
  const leadsheetModeRef = useRef(false);
  const guitarInputModeRef = useRef(false);
  const selectedGuitarStringRef = useRef<GuitarStringNumber>(1);
  const selectedGuitarFretRef = useRef(0);
  const selectedGuitarTuningRef = useRef<GuitarTuningId>('standard');
  const guitarFretBufferRef = useRef('');
  const guitarFretCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const osmdRef = useRef<any>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setOsmd = useCallback((osmd: any) => { osmdRef.current = osmd; }, []);

  const preparedCommandsRef = useRef<PreparedDocumentCommands | undefined>(undefined);
  const pointerEntryRef = useRef(false);
  const viewedPartId = options?.viewedPartId;
  /** What the page shows, for everything that looks for a note to go to. What is hidden cannot be meant. */
  const shownScore = useMemo(() => (coreDocument && viewedPartId
    ? { ...coreDocument, score: { ...coreDocument.score, parts: coreDocument.score.parts.filter((part) => part.sourcePartId === viewedPartId) } }
    : coreDocument), [coreDocument, viewedPartId]);
  /** The part a note stands in; without one, the only part of the score with tablature. */
  const partOfNote = useCallback((note: SelectedNote | null | undefined) => {
    const parts = coreDocument?.score.parts ?? [];
    const own = note?.corePartId ? parts.find((part) => part.id === note.corePartId) : null;
    if (own) return own;
    const tabParts = parts.filter((part) => part.tabTunings?.length);
    return tabParts.length === 1 ? tabParts[0]! : null;
  }, [coreDocument]);
  const applyEditorCommands = useCallback((commands: ScoreCommand[]) => {
    const prepared = prepareDocumentCommands({ xml, coreDocument }, commands);
    preparedCommandsRef.current = prepared;
    const rejection = prepared.result.diagnostics.find(d => d.code.endsWith('_rejected'));
    if (rejection) {
      // A rejected command rejects its whole batch: callers see an unchanged document and commit
      // nothing, so no half of an edit reaches the score.
      setEditorError(rejection.message);
      preparedCommandsRef.current = undefined;
      return { ...prepared.result, xml, coreDocument: coreDocument ?? prepared.result.coreDocument };
    }
    return prepared.result;
  }, [coreDocument, xml]);
  const onApplyCommands = useCallback((commands: ScoreCommand[], meta?: NoteEditorUpdateMeta) => {
    const prepared = preparedCommandsRef.current;
    preparedCommandsRef.current = undefined;
    // Undo of a note-input edit returns the cursor to the input position the edit started from,
    // as MuseScore restores its input state with the undo step (F1 in note-entry-mastery-ledger).
    const inputCursor = noteInputModeRef.current ? selectedNoteRef.current : null;
    const undoSelectionAnchor = meta?.undoSelectionAnchor !== undefined || !inputCursor
      ? meta?.undoSelectionAnchor
      : withBeyondScore(toSelectionAnchor(inputCursor, [inputCursor]), Boolean(beyondScoreRef.current && sameRhythmicPosition(inputCursor, beyondScoreRef.current)));
    const result = onApplyCommandsCallback(commands, {
      ...meta,
      prepared,
      ...(undoSelectionAnchor !== undefined ? { undoSelectionAnchor } : {}),
    });
    if (result && !result.applied) {
      setEditorError('The score validation did not accept this input.');
      return false;
    }
    return true;
  }, [onApplyCommandsCallback]);

  const warnNoOpEdit = useCallback((context: string, command: ScoreCommand, details?: Record<string, unknown>) => {
    // eslint-disable-next-line no-console
    console.warn('[nex-note:note-editor] edit produced no xml change', {
      context,
      command,
      ...details,
    });
  }, []);

  // A message is there to be read once, not to cover the page for good.
  useEffect(() => {
    if (!editorError) return undefined;
    const timer = setTimeout(() => setEditorError(null), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [editorError]);

  const warnRejectedEdit = useCallback((context: string, details: Record<string, unknown>) => {
    setEditorError(formatRejectedEditMessage(details));
    // eslint-disable-next-line no-console
    console.warn('[nex-note:note-editor] edit rejected', {
      context,
      ...details,
    });
  }, []);

  const paintNote = useCallback((_note: SelectedNote | null, _color: string) => {
    // Visual selection now comes from ScoreEditor's overlay layer. Avoid
    // GraphicalNote.setColor here because OSMD can color whole chords/groups
    // when multiple notes share the same rendered SVG container.
  }, []);

  const setSelectedNoteLive = useCallback((note: SelectedNote | null) => {
    selectedNoteRef.current = note;
    setSelectedNote(note);
  }, []);

  const setSelectedVisualLive = useCallback((visual: VisualSelection | null) => {
    selectedVisualRef.current = visual;
    setSelectedVisual(visual);
  }, []);

  const setNoteInputModeLive = useCallback((value: boolean) => {
    const entering = value && !noteInputModeRef.current;
    noteInputModeRef.current = value;
    setNoteInputMode(value);
    if (!value) {
      inputSlurRef.current = null;
      rangeCursorRef.current = null;
    }
    if (entering) onNoteInputActivatedRef.current?.();
  }, []);

  const setInputByDurationModeLive = useCallback((value: boolean) => {
    inputByDurationModeRef.current = value;
    setInputByDurationMode(value);
  }, []);

  const setPreparedDurationPitchesLive = useCallback((value: PreparedDurationPitch[]) => {
    preparedDurationPitchesRef.current = value;
    setPreparedDurationPitches(value);
  }, []);

  const setPreparedDurationRestLive = useCallback((value: boolean) => {
    preparedDurationRestRef.current = value;
    setPreparedDurationRest(value);
  }, []);

  const setSelectedDurationLive = useCallback((value: NoteDuration) => {
    selectedDurationRef.current = value;
    setSelectedDuration(value);
  }, []);

  const setSelectedAccidentalLive = useCallback((value: AccidentalChoice) => {
    selectedAccidentalRef.current = value;
    setSelectedAccidental(value);
  }, []);

  const setIsDottedLive = useCallback((value: boolean) => {
    isDottedRef.current = value;
    setIsDotted(value);
  }, []);

  const setSelectedVoiceLive = useCallback((value: 1 | 2 | 3 | 4) => {
    selectedVoiceRef.current = value;
    setSelectedVoice(value);
  }, []);
  /** Another score begins in voice 1. */
  const resetInputVoice = useCallback(() => setSelectedVoiceLive(1), [setSelectedVoiceLive]);

  const setEntryModeLive = useCallback((value: NoteEntryMode) => {
    entryModeRef.current = value;
    setEntryMode(value);
  }, []);

  const setChordInputModeLive = useCallback((value: boolean) => {
    chordInputModeRef.current = value;
    setChordInputMode(value);
  }, []);

  const setStepInputKeyboardModeLive = useCallback((value: boolean) => {
    stepInputKeyboardModeRef.current = value;
    setStepInputKeyboardMode(value);
  }, []);

  const setLeadsheetModeLive = useCallback((value: boolean) => {
    leadsheetModeRef.current = value;
    setLeadsheetMode(value);
  }, []);

  const setGuitarInputModeLive = useCallback((value: boolean) => {
    guitarInputModeRef.current = value;
    setGuitarInputMode(value);
    if (value) setNoteInputModeLive(true);
  }, [setNoteInputModeLive]);

  const setSelectedGuitarStringLive = useCallback((value: GuitarStringNumber) => {
    selectedGuitarStringRef.current = value;
    setSelectedGuitarString(value);
  }, []);

  const setSelectedGuitarFretLive = useCallback((value: number) => {
    const next = Math.max(0, Math.min(24, Math.trunc(Number.isFinite(value) ? value : 0)));
    selectedGuitarFretRef.current = next;
    setSelectedGuitarFret(next);
  }, []);

  const setSelectedGuitarTuningLive = useCallback((value: GuitarTuningId) => {
    selectedGuitarTuningRef.current = value;
    setSelectedGuitarTuning(value);
  }, []);

  const setGuitarFretBufferLive = useCallback((value: string) => {
    guitarFretBufferRef.current = value;
    setGuitarFretBuffer(value);
  }, []);

  useEffect(() => { selectedNoteRef.current = selectedNote; }, [selectedNote]);
  useEffect(() => { noteInputModeRef.current = noteInputMode; }, [noteInputMode]);
  useEffect(() => { selectedDurationRef.current = selectedDuration; }, [selectedDuration]);
  useEffect(() => { selectedAccidentalRef.current = selectedAccidental; }, [selectedAccidental]);
  useEffect(() => { isDottedRef.current = isDotted; }, [isDotted]);
  useEffect(() => { selectedVoiceRef.current = selectedVoice; }, [selectedVoice]);
  const coreDocumentForVoicesRef = useRef(coreDocument);
  coreDocumentForVoicesRef.current = coreDocument;
  /** The stored voice number of the active input voice on the staff of `anchor`. */
  const storedInputVoiceAt = useCallback((anchor: { corePartId?: string | null; staffIndex: number } | null | undefined) => (
    anchor
      ? storedVoiceFor(coreDocumentForVoicesRef.current, { corePartId: anchor.corePartId, staffIndex: anchor.staffIndex }, selectedVoiceRef.current)
      : selectedVoiceRef.current
  ), []);
  useEffect(() => { entryModeRef.current = entryMode; }, [entryMode]);
  useEffect(() => { chordInputModeRef.current = chordInputMode; }, [chordInputMode]);
  useEffect(() => { stepInputKeyboardModeRef.current = stepInputKeyboardMode; }, [stepInputKeyboardMode]);
  useEffect(() => { leadsheetModeRef.current = leadsheetMode; }, [leadsheetMode]);
  useEffect(() => { guitarInputModeRef.current = guitarInputMode; }, [guitarInputMode]);
  useEffect(() => { selectedGuitarStringRef.current = selectedGuitarString; }, [selectedGuitarString]);
  useEffect(() => { selectedGuitarFretRef.current = selectedGuitarFret; }, [selectedGuitarFret]);
  useEffect(() => { selectedGuitarTuningRef.current = selectedGuitarTuning; }, [selectedGuitarTuning]);

  useEffect(() => () => {
    if (guitarFretCommitTimerRef.current) clearTimeout(guitarFretCommitTimerRef.current);
  }, []);

  const clearSelection = useCallback(() => {
    selectedNotesRef.current.forEach((note) => paintNote(note, '#000000'));
    selectedNotesRef.current = [];
    setSelectedNotes([]);
    setSelectedNoteLive(null);
    setSelectedVisualLive(null);
    lastSelectedRef.current = null;
  }, [paintNote, setSelectedNoteLive, setSelectedVisualLive]);

  const selectSingleNote = useCallback((note: SelectedNote | null, visual?: VisualSelection | null) => {
    if (!note) return false;
    if (beyondScoreRef.current && !sameRhythmicPosition(note, beyondScoreRef.current)) beyondScoreRef.current = null;
    rangeCursorRef.current = null;
    selectedNotesRef.current = [note];
    setSelectedNotes([note]);
    setSelectedNoteLive(note);
    setSelectedVisualLive(visual ?? { visualOnly: false, text: null, measureNumber: note.measureNumber, staffIndex: note.staffIndex });
    lastSelectedRef.current = note;
    return true;
  }, [setSelectedNoteLive, setSelectedVisualLive]);

  const selectMultipleNotes = useCallback((notes: SelectedNote[]) => {
    if (notes.length === 0) return false;
    const ordered = [...notes].sort(compareSelectedNotes);
    const anchorNote = ordered[ordered.length - 1] ?? null;
    if (!anchorNote) return false;
    selectedNotesRef.current = ordered;
    setSelectedNotes(ordered);
    setSelectedNoteLive(anchorNote);
    setSelectedVisualLive({
      visualOnly: false,
      text: null,
      measureNumber: anchorNote.measureNumber,
      staffIndex: anchorNote.staffIndex,
    });
    lastSelectedRef.current = anchorNote;
    return true;
  }, [setSelectedNoteLive, setSelectedVisualLive]);

  const ensureNoteInputAnchor = useCallback(() => {
    if (selectedNote) return selectedNote;
    const firstSemanticNote = findScoreBoundary(shownScore, 'start');
    if (!firstSemanticNote) return null;
    selectSingleNote(firstSemanticNote, { visualOnly: false, text: null, measureNumber: firstSemanticNote.measureNumber, staffIndex: firstSemanticNote.staffIndex });
    return firstSemanticNote;
  }, [selectedNote, selectSingleNote, shownScore]);

  const restoreSelection = useCallback((
    anchor: ScoreDocumentSelectionAnchor | null | undefined,
    reason?: 'load' | 'replace' | 'apply' | 'undo' | 'redo' | 'reset' | null,
  ) => {
    const fromHistoryStep = reason === 'undo' || reason === 'redo';
    const inNoteInput = noteInputModeRef.current && fromHistoryStep;
    let restored = resolveSelectionAnchor(coreDocument, anchor);
    if (!restored.length && inNoteInput && selectedNoteRef.current) {
      // An old transaction without an input anchor: keep the cursor where it is if it still exists.
      const cursor = selectedNoteRef.current;
      restored = getSemanticNoteOrder(coreDocument).filter((entry) => sameRhythmicPosition(entry, cursor)).slice(0, 1);
    }
    if (!restored.length && noteInputModeRef.current) {
      // The cursor is not an event of the document: the step removed its lane (Undo of the first
      // entry of a voice in that bar), or it stands inside a longer rest of another voice and an
      // edit elsewhere asks to restore it. It keeps its rhythmic position on the staff: the event of
      // another voice at or before it.
      const locator = anchor?.anchorLocator ?? selectedNoteRef.current;
      if (locator) {
        const onset = locator.timestampNum / Math.max(locator.timestampDen, 1);
        const sameStaff = getSemanticNoteOrder(coreDocument).filter((entry) => (
          entry.measureNumber === locator.measureNumber
          && entry.staffIndex === locator.staffIndex
          && (!('corePartId' in locator) || !locator.corePartId || entry.corePartId === locator.corePartId)
          && entry.timestampNum / Math.max(entry.timestampDen, 1) <= onset + 1e-9
        ));
        const latest = sameStaff.reduce<number>((max, entry) => Math.max(max, entry.timestampNum / Math.max(entry.timestampDen, 1)), -1);
        restored = sameStaff
          .filter((entry) => Math.abs(entry.timestampNum / Math.max(entry.timestampDen, 1) - latest) < 1e-9)
          .sort((left, right) => left.voiceId - right.voiceId)
          .slice(0, 1)
          // Inside a longer rest of that voice the cursor keeps its own onset, as it had before.
          .map((entry) => (entry.isRest && latest < onset - 1e-9
            ? { ...entry, timestampNum: locator.timestampNum, timestampDen: locator.timestampDen }
            : entry));
      }
    }
    if (inNoteInput) {
      // The state after Undo or Redo is the state of an earlier entry: what was entered after it,
      // an open slur and the past-the-end flag no longer describe the document.
      beyondScoreRef.current = null;
      inputSlurRef.current = null;
      rangeCursorRef.current = null;
    }
    if (!restored.length) {
      if (inNoteInput) lastNoteInputRef.current = null;
      clearSelection();
      return false;
    }
    const anchorNote = restored.find((note) => note.coreEntityId === anchor?.anchorEntityId) ?? restored[restored.length - 1] ?? null;
    selectedNotesRef.current = restored;
    setSelectedNotes(restored);
    setSelectedNoteLive(anchorNote);
    setSelectedVisualLive(anchorNote ? { visualOnly: false, text: null, measureNumber: anchorNote.measureNumber, staffIndex: anchorNote.staffIndex } : null);
    lastSelectedRef.current = anchorNote;
    if (inNoteInput && anchorNote) {
      // The note entered last in that state is the event before the cursor in its voice; it sets the
      // register of the next letter and is the target of the selection keys, as after a normal entry.
      lastNoteInputRef.current = getSelectionLaneOrder(coreDocument, anchorNote)
        .filter((entry) => matchesSelectionLane(entry, anchorNote) && compareSelectedNotes(entry, anchorNote) < 0)
        .at(-1) ?? null;
      if (anchor?.beyondScore) {
        beyondScoreRef.current = anchorNote;
        lastNoteInputRef.current = anchorNote;
      }
    }
    return true;
  }, [clearSelection, coreDocument, setSelectedNoteLive, setSelectedVisualLive]);

  // The selection holds copies of events. When the document changes under them (Delete or a rest
  // turns a note into a rest, a respell, Undo), refresh the copies by entity id, so a later command
  // never addresses a note that is now a rest (F10 in note-entry-mastery-ledger).
  useEffect(() => {
    if (!coreDocument) return;
    const entries = new Map(buildSemanticSelectionEntries(coreDocument).map((entry) => [entry.coreEntityId, entry]));
    const refresh = (note: SelectedNote | null): SelectedNote | null => {
      if (!note?.coreEntityId) return note;
      const entry = entries.get(note.coreEntityId);
      if (!entry) return note;
      const fresh = toSelectedNote(entry);
      const same = fresh.isRest === note.isRest
        && fresh.step === note.step && fresh.octave === note.octave && fresh.alter === note.alter
        && fresh.durationType === note.durationType && Boolean(fresh.isDotted) === Boolean(note.isDotted)
        && fresh.measureNumber === note.measureNumber
        && timestampsEqual(fresh.timestampNum, fresh.timestampDen, note.timestampNum, note.timestampDen);
      return same ? note : { ...note, ...fresh, graphicalNote: note.graphicalNote ?? null };
    };
    const current = selectedNoteRef.current;
    const refreshed = refresh(current);
    if (refreshed !== current) setSelectedNoteLive(refreshed);
    const list = selectedNotesRef.current;
    const refreshedList = list.map((note) => refresh(note) ?? note);
    if (refreshedList.some((note, index) => note !== list[index])) {
      selectedNotesRef.current = refreshedList;
      setSelectedNotes(refreshedList);
    }
    const last = lastNoteInputRef.current;
    const refreshedLast = refresh(last);
    if (refreshedLast !== last) lastNoteInputRef.current = refreshedLast;
    if (lastSelectedRef.current) lastSelectedRef.current = refresh(lastSelectedRef.current);
  }, [coreDocument, setSelectedNoteLive]);

  useEffect(() => {
    if (!selectedNote) return;
    if (!noteInputMode) {
      const duration = selectedNote.durationType ? NOTE_DURATION_FROM_TYPE[selectedNote.durationType] : null;
      if (duration) setSelectedDurationLive(duration);
      setSelectedAccidentalLive(selectedNote.writtenAccidental ?? alterToAccidental(selectedNote.alter));
      // Arm the dot from notes only. Rests often carry an invisible dot
      // (a 3/4 whole-measure rest is stored as a dotted half), and silently
      // latching it makes the next entry dotted when no dot was ever shown.
      setIsDottedLive(Boolean(!selectedNote.isRest && selectedNote.isDotted));
      setSelectedVoiceLive(inputVoiceOf(selectedNote.voiceId));
      if (selectedNote.guitar) {
        setSelectedGuitarStringLive(selectedNote.guitar.string);
        setSelectedGuitarFretLive(selectedNote.guitar.fret);
        if (selectedNote.guitar.tuning) setSelectedGuitarTuningLive(tuningForPart(partOfNote(selectedNote), selectedNote.guitar.tuning).id);
      }
    }
  }, [noteInputMode, partOfNote, selectedNote, setIsDottedLive, setSelectedAccidentalLive, setSelectedDurationLive, setSelectedGuitarFretLive, setSelectedGuitarStringLive, setSelectedGuitarTuningLive, setSelectedVoiceLive]);

  const handleNoteClick = useCallback((incoming: SelectedNote | null, clickOptions?: NoteClickOptions) => {
    beyondScoreRef.current = null;
    const rawNote = coerceSelectedNote(incoming);
    const semanticEntries = buildSemanticSelectionEntries(coreDocument);
    const semanticEntryMatchesClickedNote = (candidate: SelectedNote, entry: ReturnType<typeof buildSemanticSelectionEntries>[number]) => {
      const partIdMatches = (left: string | null | undefined, right: string | null | undefined) => {
        if (!left || !right) return true;
        if (left === right) return true;
        const trimPartPrefix = (value: string) => value.startsWith('part:') ? value.slice('part:'.length) : value;
        return trimPartPrefix(left) === trimPartPrefix(right);
      };
      const measureIdMatches = (left: string | null | undefined, right: string | null | undefined) => {
        if (!left || !right) return true;
        if (left === right) return true;
        return left === `measure:${entry.measureNumber}` || right === `measure:${candidate.measureNumber}`;
      };
      const sameCorePart = partIdMatches(candidate.corePartId, entry.corePartId);
      const sameCoreMeasure = measureIdMatches(candidate.coreMeasureId, entry.coreMeasureId);
      const sameCoreEvent = Boolean(candidate.coreEntityId && entry.coreEntityId === candidate.coreEntityId && sameCorePart && sameCoreMeasure);
      if (candidate.coreEntityId && entry.coreEntityId === candidate.coreEntityId) return sameCoreEvent;
      return sameCoreEvent || (sameCorePart && sameCoreMeasure && selectedNotesEqual(toSelectedNote(entry), candidate));
    };
    const normalizeClickedNote = (candidate: SelectedNote) => {
      const semanticMatch = semanticEntries.find((entry) => semanticEntryMatchesClickedNote(candidate, entry));
      if (!semanticMatch) return candidate;
      return {
        ...toSelectedNote(semanticMatch, candidate.graphicalNote),
        durationType: candidate.durationType ?? semanticMatch.durationType,
        isDotted: candidate.isDotted ?? semanticMatch.isDotted,
        graphicalNote: candidate.graphicalNote,
      };
    };
    const note = rawNote ? (() => {
      const semanticMatch = semanticEntries.find((entry) => semanticEntryMatchesClickedNote(rawNote, entry));
      if (!semanticMatch) return rawNote;
      return {
        ...toSelectedNote(semanticMatch, rawNote.graphicalNote),
        durationType: rawNote.durationType ?? semanticMatch.durationType,
        isDotted: rawNote.isDotted ?? semanticMatch.isDotted,
        graphicalNote: rawNote.graphicalNote,
      };
    })() : null;
    if (!note) {
      if (clickOptions?.visualOnly) {
        selectedNotesRef.current = [];
        setSelectedNotes([]);
        setSelectedNoteLive(null);
        setSelectedVisualLive({
          visualOnly: true,
          text: clickOptions.visualText ?? null,
          measureNumber: clickOptions.visualMeasureNumber ?? null,
          staffIndex: clickOptions.visualStaffIndex ?? null,
          partId: clickOptions.visualPartId ?? null,
          mark: clickOptions.visualMark ?? null,
        });
        lastSelectedRef.current = null;
        return;
      }
      dbg.editor('deselect');
      clearSelection();
      return;
    }

    dbg.editor(`selected: m.${note.measureNumber} staff=${note.staffIndex} voice=${note.voiceId} ts=${note.timestampNum}/${note.timestampDen} ${note.isRest ? 'rest' : `${note.step}${note.alter===1?'#':note.alter===-1?'b':''}${note.octave}`}`);
    if (noteInputModeRef.current) {
      lastNoteInputRef.current = note;
      clickedInInputRef.current = note;
      options?.onActiveNotePreview?.(note);
      if (!clickOptions?.additive && !clickOptions?.range && !clickOptions?.keepInputVoice) {
        // A MuseScore/Finale left hand is stored as voice 5-8; it is input voice 1-4.
        setSelectedVoiceLive(inputVoiceOf(note.voiceId));
      }
    }
    const current = selectedNotesRef.current;
    if (clickOptions?.range && lastSelectedRef.current) {
      const rangeNotes = resolveClickedRange(coreDocument, lastSelectedRef.current, note, current.map((entry) => entry.voiceId));
      selectedNotesRef.current = rangeNotes;
      setSelectedNotes(rangeNotes);
      setSelectedNoteLive(note);
      setSelectedVisualLive({
        visualOnly: Boolean(clickOptions?.visualOnly),
        text: clickOptions?.visualText ?? null,
        measureNumber: clickOptions?.visualMeasureNumber ?? note.measureNumber,
        staffIndex: clickOptions?.visualStaffIndex ?? note.staffIndex,
        partId: clickOptions?.visualPartId ?? note.corePartId ?? null,
      });
      return;
    }

    if (!clickOptions?.additive && clickOptions?.selectionNotes && clickOptions.selectionNotes.length > 1) {
      current.forEach((entry) => paintNote(entry, '#000000'));
      const ordered = clickOptions.selectionNotes.map(normalizeClickedNote).sort(compareSelectedNotes);
      selectedNotesRef.current = ordered;
      setSelectedNotes(ordered);
      setSelectedNoteLive(note);
      setSelectedVisualLive({
        visualOnly: Boolean(clickOptions?.visualOnly),
        text: clickOptions?.visualText ?? null,
        measureNumber: clickOptions?.visualMeasureNumber ?? note.measureNumber,
        staffIndex: clickOptions?.visualStaffIndex ?? note.staffIndex,
        partId: clickOptions?.visualPartId ?? note.corePartId ?? null,
      });
      lastSelectedRef.current = note;
      return;
    }

    if (!clickOptions?.additive) {
      current.forEach((entry) => paintNote(entry, '#000000'));
      paintNote(note, '#2563EB');
      selectedNotesRef.current = [note];
      setSelectedNotes([note]);
      setSelectedNoteLive(note);
      setSelectedVisualLive({
        visualOnly: Boolean(clickOptions?.visualOnly),
        text: clickOptions?.visualText ?? null,
        measureNumber: clickOptions?.visualMeasureNumber ?? note.measureNumber,
        staffIndex: clickOptions?.visualStaffIndex ?? note.staffIndex,
        partId: clickOptions?.visualPartId ?? note.corePartId ?? null,
      });
      lastSelectedRef.current = note;
      return;
    }

    const existingIndex = current.findIndex((entry) => selectedNotesEqual(entry, note));

    if (existingIndex >= 0) {
      paintNote(current[existingIndex], '#000000');
      const remaining = current.filter((_, index) => index !== existingIndex);
      const anchor = remaining[remaining.length - 1] ?? null;
      if (anchor) paintNote(anchor, '#2563EB');
      selectedNotesRef.current = remaining;
      setSelectedNotes(remaining);
      setSelectedNoteLive(anchor);
      setSelectedVisualLive(anchor ? { visualOnly: false, text: null, measureNumber: anchor.measureNumber, staffIndex: anchor.staffIndex } : null);
      lastSelectedRef.current = anchor;
      return;
    }

    current.forEach((entry) => paintNote(entry, '#0F766E'));
    paintNote(note, '#2563EB');
    const next = [...current, note];
    selectedNotesRef.current = next;
    setSelectedNotes(next);
    setSelectedNoteLive(note);
    setSelectedVisualLive({
      visualOnly: Boolean(clickOptions?.visualOnly),
      text: clickOptions?.visualText ?? null,
      measureNumber: clickOptions?.visualMeasureNumber ?? note.measureNumber,
      staffIndex: clickOptions?.visualStaffIndex ?? note.staffIndex,
      partId: clickOptions?.visualPartId ?? note.corePartId ?? null,
    });
    lastSelectedRef.current = note;
  }, [clearSelection, coreDocument, options, paintNote, setSelectedNoteLive, setSelectedVisualLive, setSelectedVoiceLive]);

  const findSelectedVisualDeleteCommand = useCallback((): VisualDeleteCommand | null => {
    // The key may come before the click before it has been rendered.
    const selectedVisual = selectedVisualRef.current;
    if (selectedVisual?.mark) {
      const { directionId, text, kind, corePartId, measureNumber, staffIndex, note } = selectedVisual.mark;
      if (note) {
        const at = { coreEntityId: note.eventId, corePartId, measureNumber, staffIndex, voiceId: note.voiceId, timestampNum: note.timestampNum, timestampDen: note.timestampDen };
        return note.verse ? { type: 'removeLyricLine', ...at, verseNumber: note.verse } : { type: 'addFingering', fingering: '', ...at };
      }
      return { type: 'removeDirection', directionId, text: text || kind, kind, corePartId, measureNumber, staffIndex };
    }
    if (!selectedVisual?.visualOnly || !selectedVisual.text) return null;
    const selectedText = selectedVisual.text.trim();
    if (!selectedText) return null;

    if (coreDocument?.metadata.title?.trim() === selectedText) return { type: 'setTitle', title: '' };
    if (coreDocument?.metadata.subtitle?.trim() === selectedText) return { type: 'setSubtitle', subtitle: '' };
    if (coreDocument?.metadata.composer?.trim() === selectedText) return { type: 'setComposer', composer: '' };
    if (coreDocument?.metadata.arranger?.trim() === selectedText) return { type: 'setArranger', arranger: '' };
    if (coreDocument?.metadata.lyricist?.trim() === selectedText) return { type: 'setLyricist', lyricist: '' };
    if (coreDocument?.metadata.copyright?.trim() === selectedText) return { type: 'setCopyright', copyright: '' };

    const matchingDirection = findDirectionByText(coreDocument, selectedText, {
      measureNumber: selectedVisual.measureNumber,
      staffIndex: selectedVisual.staffIndex,
      corePartId: selectedVisual.partId ?? selectedNote?.corePartId ?? null,
    });
    if (matchingDirection) {
      return {
        type: 'removeDirection',
        corePartId: selectedVisual.partId ?? selectedNote?.corePartId ?? matchingDirection.part.id,
        measureNumber: matchingDirection.measure.measureNumber,
        staffIndex: matchingDirection.direction.staffIndex ?? selectedVisual.staffIndex ?? matchingDirection.staff.staffIndex,
        kind: matchingDirection.direction.kind,
        text: selectedText,
      };
    }

    if (!selectedNote) return null;

    const eventRef = findEventReference(coreDocument, {
      coreMeasureId: selectedNote.coreMeasureId ?? null,
      corePartId: selectedNote.corePartId ?? null,
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
    });
    const matchingLyric = eventRef?.event.lyrics?.find((lyric) => lyric.text.trim() === selectedText);
    if (matchingLyric) {
      return {
        type: 'removeLyricLine',
        coreMeasureId: selectedNote.coreMeasureId ?? null,
        corePartId: selectedNote.corePartId ?? null,
        measureNumber: selectedNote.measureNumber,
        staffIndex: selectedNote.staffIndex,
        voiceId: selectedNote.voiceId,
        timestampNum: selectedNote.timestampNum,
        timestampDen: selectedNote.timestampDen,
        verseNumber: matchingLyric.verseNumber ?? 1,
      };
    }
    return null;
    // `selectedVisual` is read from its ref; it stays here so that the callers follow the selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coreDocument, selectedNote, selectedVisual]);
  const canDeleteMark = useMemo(() => {
    const sign = selectedVisual?.mark;
    if (selectedNote) return false;
    if (sign && coreDocument && isSignKind(sign.kind)) return Array.isArray(commandsWithoutSign(coreDocument, sign.corePartId, sign.staffIndex, sign.kind, sign.measureNumber));
    return findSelectedVisualDeleteCommand() != null;
  }, [coreDocument, findSelectedVisualDeleteCommand, selectedNote, selectedVisual]);

  /** The words of a selected text, as they stand in the score now: an edit changes them under the selection. */
  const selectedText = useMemo(() => {
    if (!selectedVisual?.visualOnly || !selectedVisual.text?.trim()) return null;
    const { mark, measureNumber } = selectedVisual;
    const { verse, eventId } = mark?.note ?? {};
    const syllable = verse ? coreDocument?.lyricLines.find((line) => line.eventId === eventId && line.verseNumber === verse)?.text.trim() : undefined;
    const written = syllable ? syllable : mark && ['words', 'rehearsal'].includes(mark.kind)
      ? coreDocument?.score.parts.flatMap((part) => part.staves).flatMap((staff) => staff.measures.filter((measure) => measure.measureNumber === mark.measureNumber))
        .flatMap((measure) => measure.directions).find((direction) => direction.id === mark.directionId)?.value?.trim()
      : undefined;
    return { text: written || selectedVisual.text.trim(), measureNumber };
  }, [coreDocument, selectedVisual]);

  const deleteSelectedNote = useCallback((behaviour?: unknown) => {
    // Buttons pass their click event here; only the cut asks for the collapsed selection.
    const collapseToFirst = Boolean(behaviour && typeof behaviour === 'object' && (behaviour as { collapseToFirst?: unknown }).collapseToFirst === true);
    const sign = selectedVisualRef.current?.mark;
    if (sign && coreDocument && isSignKind(sign.kind)) {
      const commands = commandsWithoutSign(coreDocument, sign.corePartId, sign.staffIndex, sign.kind, sign.measureNumber);
      if (typeof commands === 'string') { setEditorError(commands); return; }
      if (!commands.length || applyEditorCommands(commands).xml === xml) return;
      onApplyCommands(commands, { selectionAnchor: null });
      clearSelection();
      return;
    }
    const visualDeleteCommand = findSelectedVisualDeleteCommand();
    if (visualDeleteCommand) {
      dbg.editor(`deleteVisual type=${visualDeleteCommand.type}`);
      const commands = [visualDeleteCommand];
      const next = applyEditorCommands(commands);
      if (next.xml === xml) {
        warnNoOpEdit('deleteVisual', visualDeleteCommand);
        return;
      }
      onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
      clearSelection();
      return;
    }
    const currentSelectedNote = selectedNoteRef.current ?? lastSelectedRef.current ?? selectedNote;
    const currentSelectedNotes = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const targets = selectedTargets(currentSelectedNote, currentSelectedNotes);
    if (!targets.length) return;
    dbg.editor(`deleteSelection count=${targets.length}`);
    // One range per contiguous run in one lane, the per-note command elsewhere: a range over a
    // Cmd-click selection cleared the unselected notes between (and only the first staff/voice).
    const commands: ScoreCommand[] = splitSelectionIntoLaneRuns(coreDocument, targets, 'events').flatMap((run): ScoreCommand[] => {
      const range = selectionRange(run);
      return range ? [{ type: 'deleteRange' as const, range }] : run.map((note) => ({
        type: 'deleteNote' as const,
        coreEntityId: note.coreEntityId ?? undefined,
        step: note.isRest ? undefined : note.step,
        octave: note.isRest ? undefined : note.octave,
        alter: note.isRest ? undefined : note.alter,
        isRest: note.isRest,
        coreMeasureId: note.coreMeasureId ?? null,
        corePartId: note.corePartId ?? null,
        measureNumber: note.measureNumber,
        staffIndex: note.staffIndex,
        voiceId: note.voiceId,
        timestampNum: note.timestampNum,
        timestampDen: note.timestampDen,
      }));
    });
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('deleteSelection', commands[0]!);
      return;
    }
    // After a cut the selection is the first rest of what was cut: Paste there puts it back, and
    // Right is the next beat.
    const first = [...targets].sort(compareSelectedNotes)[0]!;
    const anchor = collapseToFirst ? toSelectionAnchor(first, [first]) : toSelectionAnchor(currentSelectedNote, currentSelectedNotes);
    onApplyCommands(commands, { selectionAnchor: anchor });
    // The selection is there at once, on the rests that are left (F51): the next key must not meet
    // an empty selection while the document is rendered.
    const restored = resolveSelectionAnchor(next.coreDocument, anchor);
    if (!restored.length && first.isRest) {
      // The rests of a second voice are gone for good: the selection goes to the music beside them.
      const beside = buildSemanticSelectionEntries(next.coreDocument).filter((entry) => entry.corePartId === first.corePartId && entry.staffIndex === first.staffIndex && entry.measureNumber === first.measureNumber);
      const place = first.timestampNum / Math.max(first.timestampDen, 1);
      const nearest = beside.filter((entry) => entry.timestampNum / Math.max(entry.timestampDen, 1) <= place).at(-1) ?? beside[0];
      if (nearest) restored.push(toSelectedNote(nearest));
    }
    if (!restored.length) {
      clearSelection();
      return;
    }
    const focus = restored.find((note) => note.coreEntityId === anchor?.anchorEntityId) ?? restored[restored.length - 1]!;
    selectedNotesRef.current = restored;
    setSelectedNotes(restored);
    setSelectedNoteLive(focus);
    setSelectedVisualLive({ visualOnly: false, text: null, measureNumber: focus.measureNumber, staffIndex: focus.staffIndex });
    lastSelectedRef.current = focus;
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, clearSelection, findSelectedVisualDeleteCommand, setSelectedNoteLive, setSelectedVisualLive, warnNoOpEdit, xml]);

  const resolveEditTargets = useCallback((): { note: SelectedNote | null; notes: SelectedNote[] } => {
    const current = selectedNoteRef.current ?? selectedNote;
    const currentNotes = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const entered = lastNoteInputRef.current;
    if (
      noteInputModeRef.current
      && entered
      && !entered.isRest
      && current
      && currentNotes.length <= 1
      && !selectedNotesPositionallyEqual(current, entered)
    ) {
      return { note: entered, notes: [] };
    }
    return { note: current, notes: currentNotes };
  }, [selectedNote, selectedNotes]);

  /** Finale: the note or chord just entered becomes a rest, and entry goes on behind it; without one, the selection. */
  const entryToRest = useCallback(() => {
    const cursor = selectedNoteRef.current;
    const written = inputByDurationModeRef.current ? writtenByDurationRef.current : null;
    const byDuration = written?.cursor && cursor && compareSelectedNotes(written.cursor, cursor) === 0 ? written.place : null;
    const note = byDuration ?? resolveEditTargets().note;
    if (!noteInputModeRef.current || !note || (!byDuration && note !== lastNoteInputRef.current)) {
      deleteSelectedNote();
      return;
    }
    const { measureNumber, staffIndex, voiceId, timestampNum, timestampDen } = note;
    const place = { corePartId: note.corePartId ?? null, measureNumber, staffIndex, voiceId, timestampNum, timestampDen };
    const commands: ScoreCommand[] = [{ type: 'deleteRange', range: { start: place, end: place } }];
    if (applyEditorCommands(commands).xml === xml) return;
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNoteRef.current, selectedNotesRef.current) });
    if (byDuration) writtenByDurationRef.current = null;
    else lastNoteInputRef.current = { ...note, isRest: true };
  }, [applyEditorCommands, deleteSelectedNote, onApplyCommands, resolveEditTargets, xml]);

  const rippleDelete = useCallback(() => {
    const targetNote = noteInputModeRef.current
      ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
      : (selectedNoteRef.current ?? selectedNote);
    if (!targetNote) return;

    const targets = noteInputModeRef.current ? [targetNote] : selectedTargets(targetNote, selectedNotes);
    if (!targets.length) return;

    // One ripple per contiguous run of onsets in one lane. The later runs go first, so pulling the
    // music left never moves an onset a following command still names.
    const commands: ScoreCommand[] = splitSelectionIntoLaneRuns(coreDocument, targets, 'onsets').reverse().map((run) => {
      const range = selectionRange(run);
      const note = run[0]!;
      return range
        ? { type: 'rippleDeleteRange' as const, range }
        : {
          type: 'rippleDelete' as const,
          coreMeasureId: note.coreMeasureId ?? null,
          corePartId: note.corePartId ?? null,
          measureNumber: note.measureNumber,
          staffIndex: note.staffIndex,
          voiceId: note.voiceId,
          timestampNum: note.timestampNum,
          timestampDen: note.timestampDen,
        };
    });
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('rippleDelete', commands[0]!);
      return;
    }

    const currentSelectionAnchor = noteInputModeRef.current ? null : toSelectionAnchor(selectedNote, selectedNotes);
    onApplyCommands(commands, {
      selectionAnchor: remapSelectionAnchor(currentSelectionAnchor, next.selectionRemap),
    });

    const remappedLastInput = lastNoteInputRef.current?.coreEntityId
      ? resolveSelectionByEntityId(next.coreDocument, next.selectionRemap[lastNoteInputRef.current.coreEntityId])
      : null;
    if (remappedLastInput) {
      lastNoteInputRef.current = remappedLastInput;
    }

    const remappedSelected = selectedNoteRef.current?.coreEntityId
      ? resolveSelectionByEntityId(next.coreDocument, next.selectionRemap[selectedNoteRef.current.coreEntityId])
      : null;
    const remappedAnchor = targetNote.coreEntityId
      ? resolveSelectionByEntityId(next.coreDocument, next.selectionRemap[targetNote.coreEntityId])
      : null;
    const nextSelection = remappedSelected ?? remappedAnchor ?? remappedLastInput ?? null;

    if (nextSelection) {
      selectSingleNote(nextSelection, {
        visualOnly: false,
        text: null,
        measureNumber: nextSelection.measureNumber,
        staffIndex: nextSelection.staffIndex,
      });
      return;
    }

    clearSelection();
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, clearSelection, resolveSelectionByEntityId, selectSingleNote, warnNoOpEdit, xml]);

  /** Copies the selection to the clipboard. False when nothing was copied (Cut must then not delete). */
  const copySelectedRange = useCallback((): boolean => {
    const currentSelectedNote = selectedNoteRef.current ?? lastSelectedRef.current ?? selectedNote;
    const currentSelectedNotes = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const targets = selectedTargets(currentSelectedNote, currentSelectedNotes);
    if (!targets.length) return false;
    const payload = buildClipboardPayloadFromSelection(
      coreDocument,
      targets.map((note) => ({
        coreEntityId: note.coreEntityId ?? null,
        coreMeasureId: note.coreMeasureId ?? null,
        corePartId: note.corePartId ?? null,
        measureNumber: note.measureNumber,
        staffIndex: note.staffIndex,
        voiceId: note.voiceId,
        timestampNum: note.timestampNum,
        timestampDen: note.timestampDen,
      })),
    );
    if (!payload) { setClipboard(null); setEditorError('Copy needs whole tuplets: select all notes of the tuplet.'); return false; }
    setClipboard(payload);
    dbg.editor(`copySelectedRange count=${payload.timeline.length}`);
    return true;
  }, [coreDocument, selectedNote, selectedNotes]);

  const cutSelection = useCallback(() => {
    const currentSelectedNote = selectedNoteRef.current ?? lastSelectedRef.current ?? selectedNote;
    const currentSelectedNotes = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const targets = selectedTargets(currentSelectedNote, currentSelectedNotes);
    if (!targets.length) return;
    // A cut whose copy failed keeps the music: deleting it would lose it with an empty clipboard.
    if (!copySelectedRange()) return;
    deleteSelectedNote({ collapseToFirst: true });
  }, [copySelectedRange, deleteSelectedNote, selectedNote, selectedNotes]);

  const pastePayloadAt = useCallback((
    payload: ScoreClipboardPayload,
    targetNote: Pick<SelectedNote, 'corePartId' | 'staffIndex' | 'measureNumber' | 'timestampNum' | 'timestampDen'>,
    mode: NoteEntryMode,
    context: string,
  ) => {
    const parts = shownScore?.score.parts ?? [];
    const top = Math.max(0, parts.findIndex((part) => part.id === targetNote.corePartId));
    const { below = [], ...first } = payload;
    // Each copied instrument goes as far below the target as it was below the first one; what has no instrument there is left out.
    const contents = [{ distance: 0, content: first }, ...below].filter(({ distance }) => distance === 0 || parts[top + distance]);
    const command = {
      type: 'pasteContent' as const,
      targetPartId: targetNote.corePartId ?? parts[0]?.id ?? 'P1',
      targetStaffIndex: targetNote.staffIndex,
      targetOffset: {
        measureNumber: targetNote.measureNumber,
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
      },
      clipboardData: first,
      mode,
    };
    const commands: ScoreCommand[] = contents.map(({ distance, content }) => (distance === 0 ? command : {
      ...command,
      targetPartId: parts[top + distance]!.id,
      targetStaffIndex: Math.min(content.lanes[0]?.sourceStaffIndex ?? 1, parts[top + distance]!.staves.length),
      clipboardData: content,
    }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit(context, command);
      return false;
    }

    const pastedSelection = contents.flatMap(({ content }) => content.timeline)
      .map((entry) => resolveSelectionByEntityId(next.coreDocument, next.selectionRemap[entry.event.id]))
      .filter((entry): entry is SelectedNote => Boolean(entry));

    onApplyCommands(commands, {
      selectionAnchor: pastedSelection.length > 0
        ? {
          entityIds: pastedSelection
            .map((note) => note.coreEntityId)
            .filter((value): value is string => Boolean(value)),
          anchorEntityId: pastedSelection[pastedSelection.length - 1]?.coreEntityId ?? null,
          anchorLocator: pastedSelection[pastedSelection.length - 1] ? {
            coreMeasureId: pastedSelection[pastedSelection.length - 1]!.coreMeasureId ?? null,
            corePartId: pastedSelection[pastedSelection.length - 1]!.corePartId ?? null,
            measureNumber: pastedSelection[pastedSelection.length - 1]!.measureNumber,
            staffIndex: pastedSelection[pastedSelection.length - 1]!.staffIndex,
            voiceId: pastedSelection[pastedSelection.length - 1]!.voiceId,
            timestampNum: pastedSelection[pastedSelection.length - 1]!.timestampNum,
            timestampDen: pastedSelection[pastedSelection.length - 1]!.timestampDen,
          } : null,
          selectionLocators: pastedSelection.map((note) => ({
            coreMeasureId: note.coreMeasureId ?? null,
            corePartId: note.corePartId ?? null,
            measureNumber: note.measureNumber,
            staffIndex: note.staffIndex,
            voiceId: note.voiceId,
            timestampNum: note.timestampNum,
            timestampDen: note.timestampDen,
          })),
        }
        : toSelectionAnchor(selectedNote, selectedNotes),
    });

    // Pasted too far down the lower staves of the copy have no staff left; nothing is left out in silence.
    const targetStaves = parts[top]?.staves ?? [];
    const copied = first.lanes.map((lane) => lane.sourceStaffIndex);
    if (targetStaves.length > 1 && targetNote.staffIndex + Math.max(...copied) - Math.min(...copied) > Math.max(...targetStaves.map((staff) => staff.staffIndex))) {
      setEditorError(STAFF_LEFT_OUT);
    }

    if (pastedSelection.length > 0) {
      selectMultipleNotes(pastedSelection);
      return true;
    }

    clearSelection();
    return true;
  }, [selectedNote, selectedNotes, coreDocument, applyEditorCommands, onApplyCommands, clearSelection, resolveSelectionByEntityId, selectMultipleNotes, warnNoOpEdit, xml, shownScore]);

  const pasteContent = useCallback(() => {
    const targetNote = noteInputModeRef.current
      ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
      : (selectedNoteRef.current ?? selectedNote);
    if (!targetNote || !clipboard) return;
    // Paste always overwrites, as in MuseScore, Dorico and Finale. The editor's default mode is
    // named insert but behaves like MuseScore's default entry; passing it to paste pushed the
    // following music over the barline (F6 in note-entry-mastery-ledger).
    pastePayloadAt(clipboard, targetNote, 'overwrite', 'pasteContent');
  }, [clipboard, pastePayloadAt, selectedNote]);

  /**
   * `R` outside note input: repeat the selection directly after itself, over the music that follows,
   * and select the copy (MuseScore "Repeat selection", Score::cmdRepeatSelection). The clipboard is
   * not touched. F5 in note-entry-mastery-ledger: `R` used to insert a rest and push the bar's last
   * note out.
   */
  const repeatNotes = useCallback((wholeChords: boolean) => {
    const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
    const currentSelectedNotes = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const chosen = selectedTargets(currentSelectedNote, currentSelectedNotes);
    const targets = wholeChords ? getSemanticNoteOrder(coreDocument).filter((entry) => chosen.some((note) => sameRhythmicPosition(note, entry))) : chosen;
    if (!targets.length || !coreDocument) return;
    const locators = targets.map((note) => ({
      coreEntityId: note.coreEntityId ?? null,
      coreMeasureId: note.coreMeasureId ?? null,
      corePartId: note.corePartId ?? null,
      measureNumber: note.measureNumber,
      staffIndex: note.staffIndex,
      voiceId: note.voiceId,
      timestampNum: note.timestampNum,
      timestampDen: note.timestampDen,
    }));
    const payload = buildClipboardPayloadFromSelection(coreDocument, locators);
    if (!payload) {
      setEditorError('Repeat needs whole tuplets: select all notes of the tuplet.');
      return;
    }
    const after = placeAfterSelection(coreDocument, locators);
    if (!after) {
      setEditorError('Nothing follows the selection to repeat it over.');
      return;
    }
    pastePayloadAt(payload, after, 'overwrite', 'repeatSelection');
  }, [coreDocument, pastePayloadAt, selectedNote, selectedNotes]);
  const repeatSelection = useCallback(() => repeatNotes(false), [repeatNotes]);

  /** `Cmd/Ctrl+D`: as `R`, with whole chords. Pushed in between, the copy moved one staff against the others. */
  const duplicateSelection = useCallback(() => repeatNotes(true), [repeatNotes]);

  // The public Copy keeps its void signature (menus and toolbars call it as an action).
  const copySelection = useCallback(() => { copySelectedRange(); }, [copySelectedRange]);
  const pasteClipboard = pasteContent;

  const changePitch = useCallback((letter: string, accidental: AccidentalChoice, ofTheKey = 0, octave?: number) => {
    if (!selectedNote || selectedNote.isRest) return;
    const currentPitch = extractPitchSnapshotFromDocument(coreDocument, {
      coreEntityId: selectedNote.coreEntityId ?? null,
      coreMeasureId: selectedNote.coreMeasureId ?? null,
      corePartId: selectedNote.corePartId ?? null,
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
    });
    const drum = drumPitchOfLetter(coreDocument, selectedNote, letter);
    const step = drum?.step ?? letter;
    const baseOctave = drum?.octave ?? octave ?? currentPitch?.octave ?? selectedNote.octave;
    const alter = drum ? 0 : accidental ? writtenAccidentalToAlter(accidental) : ofTheKey;
    dbg.editor(`changePitch → ${step}${alter===1?'#':alter===-1?'b':''}${baseOctave} (m.${selectedNote.measureNumber})`);
    const commands = alongTies(coreDocument, [{
      type: 'changeNotePitch',
      coreEntityId: selectedNote.coreEntityId ?? undefined,
      coreMeasureId: selectedNote.coreMeasureId ?? undefined,
      corePartId: selectedNote.corePartId ?? undefined,
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
      step,
      octave: baseOctave,
      alter,
      ...(drum ? { drumKey: drum.drumKey } : { writtenAccidental: accidental ?? undefined }),
    }], [selectedNote]);
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('changePitch', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
    const updated = { ...selectedNote, step, alter, octave: baseOctave, writtenAccidental: drum ? undefined : accidental ?? undefined, drumKey: drum?.drumKey };
    setSelectedNoteLive(updated);
    const updatedSelection = selectedNotesRef.current.length > 0
      ? selectedNotesRef.current.map((note) => selectedNotesEqual(note, selectedNote) ? updated : note)
      : [updated];
    selectedNotesRef.current = updatedSelection;
    setSelectedNotes(updatedSelection);
    lastSelectedRef.current = updated;
  }, [coreDocument, selectedNote, selectedNotes, xml, applyEditorCommands, onApplyCommands, setSelectedNoteLive, warnNoOpEdit]);

  /**
   * A letter on a selected note, outside note input: the note takes the accidental of the key and of its bar, as in
   * MuseScore. What the note bore belongs to the old letter: F sharp and `G` in D major is G. The new
   * letter stands as near to the old note as it can: D5 and `A` is A4.
   */
  const changePitchToLetter = useCallback((letter: string) => {
    const note = selectedNoteRef.current ?? selectedNote;
    if (!note) return;
    const { corePartId, measureNumber, staffIndex, timestampNum, timestampDen } = note;
    const { octave } = resolvePitchNameEntry(letter, 0, note, 'closest');
    changePitch(letter, null, resolveMeasureAccidentalAlter(coreDocument, { corePartId, measureNumber, staffIndex, timestampNum, timestampDen, step: letter, octave }), octave);
  }, [changePitch, coreDocument, selectedNote]);

  const replaceSelectedVoicePitchAtAnchor = useCallback((
    anchor: SelectedNote,
    /** Stored voice number on the anchor's staff (5-8 on a MuseScore/Finale lower staff). */
    voiceId: number,
    step: string,
    octave: number,
    alter: number,
    writtenAccidental?: WrittenAccidental,
  ) => {
    const targetEntry = buildSemanticSelectionEntries(coreDocument).find((entry) => (
      !entry.isRest
      && entry.measureNumber === anchor.measureNumber
      && entry.staffIndex === anchor.staffIndex
      && entry.voiceId === voiceId
      && (!anchor.corePartId || !entry.corePartId || entry.corePartId === anchor.corePartId)
      && timestampsEqual(entry.timestampNum, entry.timestampDen, anchor.timestampNum, anchor.timestampDen)
    ));
    if (!targetEntry) return false;
    const targetNote = toSelectedNote(targetEntry);
    const drum = drumPitchAt(coreDocument, targetNote, { step, octave });
    if (drum) { step = drum.step; octave = drum.octave; alter = 0; writtenAccidental = undefined; }
    const command: ScoreCommand = {
      type: 'changeNotePitch',
      coreEntityId: targetNote.coreEntityId ?? undefined,
      coreMeasureId: targetNote.coreMeasureId ?? undefined,
      corePartId: targetNote.corePartId ?? undefined,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
      step,
      octave,
      alter,
      writtenAccidental,
    };
    const next = applyEditorCommands([command]);
    if (next.xml === xml) {
      warnNoOpEdit('replaceSelectedVoicePitchAtAnchor', command);
      return false;
    }

    const updated = { ...targetNote, step, octave, alter, writtenAccidental };
    onApplyCommands([command], { selectionAnchor: toSelectionAnchor(updated, [updated]) });
    setSelectedNoteLive(updated);
    selectedNotesRef.current = [updated];
    setSelectedNotes([updated]);
    lastSelectedRef.current = updated;
    lastNoteInputRef.current = updated;
    options?.onActiveNotePreview?.(updated);
    if (writtenAccidental) setSelectedAccidentalLive(null);
    return true;
  }, [applyEditorCommands, coreDocument, onApplyCommands, options, setSelectedAccidentalLive, setSelectedNoteLive, warnNoOpEdit, xml]);

  const replaceSelectedPitchAndAdvance = useCallback((step: string, octave: number, alter: number) => {
    const targetNote = selectedNoteRef.current ?? selectedNote;
    if (!targetNote || targetNote.isRest) return;
    const drum = drumPitchAt(coreDocument, targetNote, { step, octave });
    if (drum) ({ step, octave, alter } = drum);

    const command: ScoreCommand = {
      type: 'changeNotePitch',
      coreEntityId: targetNote.coreEntityId ?? undefined,
      coreMeasureId: targetNote.coreMeasureId ?? undefined,
      corePartId: targetNote.corePartId ?? undefined,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
      step,
      octave,
      alter,
    };
    const next = applyEditorCommands([command]);
    if (next.xml === xml) {
      warnNoOpEdit('replaceSelectedPitchAndAdvance', command);
      return;
    }

    const updated = { ...targetNote, step, octave, alter };
    const nextSelection = findAdjacentSelection(coreDocument, targetNote, 'next');
    const selectionAnchor = toSelectionAnchor(updated, [updated]);
    onApplyCommands([command], { selectionAnchor: nextSelection ? toSelectionAnchor(nextSelection, [nextSelection]) : selectionAnchor });

    if (nextSelection) {
      setSelectedNoteLive(nextSelection);
      selectedNotesRef.current = [nextSelection];
      setSelectedNotes([nextSelection]);
      lastSelectedRef.current = nextSelection;
      options?.onActiveNotePreview?.(nextSelection);
      return;
    }

    setSelectedNoteLive(updated);
    selectedNotesRef.current = [updated];
    setSelectedNotes([updated]);
    lastSelectedRef.current = updated;
    options?.onActiveNotePreview?.(updated);
  }, [applyEditorCommands, coreDocument, onApplyCommands, options, selectedNote, setSelectedNoteLive, warnNoOpEdit, xml]);

  // Octave (Shift or Cmd+Arrow) or one step of the key (Alt+Shift+Arrow, MuseScore
  // `pitch-up-diatonic`): the new pitch of a note for either.
  const steppedPitch = useCallback((entry: SelectedNote, base: { step: string; octave: number; alter: number }, direction: 1 | -1, unit: 'octave' | 'diatonic'): { step: string; octave: number; alter: number; drumKey?: number } => {
    const drum = drumPitchAt(coreDocument, entry, unit === 'octave' ? { step: base.step, octave: base.octave + direction } : pitchFromDiatonicIndex(diatonicPitchIndex(base.step, base.octave) + direction));
    if (drum) return drum;
    if (unit === 'octave') return { step: base.step, alter: base.alter, octave: Math.max(0, Math.min(9, base.octave + direction)) };
    const next = pitchFromDiatonicIndex(diatonicPitchIndex(base.step, base.octave) + direction);
    const fifths = resolveKeyFifthsAtMeasure(coreDocument, { measureNumber: entry.measureNumber, staffIndex: entry.staffIndex, partId: entry.corePartId });
    return { step: next.step, octave: Math.max(0, Math.min(9, next.octave)), alter: keyFifthsAlterForStep(fifths, next.step) };
  }, [coreDocument]);

  const changeOctave = useCallback((direction: 1 | -1, unit: 'octave' | 'diatonic' = 'octave') => {
    const activeSelection = selectedNotesRef.current.length > 1 ? selectedNotesRef.current : selectedNotes;
    const targetNote = noteInputModeRef.current
      ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
      : pitchedFocus(selectedNoteRef.current ?? selectedNote, activeSelection);
    if (!targetNote || targetNote.isRest) return;
    const selectedPitchedTargets = !noteInputModeRef.current
      ? selectedTargets(targetNote, activeSelection).filter((entry) => !entry.isRest)
      : [];
    if (selectedPitchedTargets.length > 1) {
      const updatedTargets = selectedPitchedTargets.map((entry) => {
        const currentPitch = extractPitchSnapshotFromDocument(coreDocument, {
          coreEntityId: entry.coreEntityId ?? null,
          coreMeasureId: entry.coreMeasureId ?? null,
          corePartId: entry.corePartId ?? null,
          measureNumber: entry.measureNumber,
          staffIndex: entry.staffIndex,
          voiceId: entry.voiceId,
          timestampNum: entry.timestampNum,
          timestampDen: entry.timestampDen,
        });
        return { ...entry, ...steppedPitch(entry, { step: currentPitch?.step ?? entry.step, octave: currentPitch?.octave ?? entry.octave, alter: currentPitch?.alter ?? entry.alter }, direction, unit) };
      });
      const commands = alongTies(coreDocument, updatedTargets.map((entry): ScoreCommand => ({
        type: 'changeNotePitch',
        coreEntityId: entry.coreEntityId ?? undefined,
        coreMeasureId: entry.coreMeasureId ?? undefined,
        corePartId: entry.corePartId ?? undefined,
        measureNumber: entry.measureNumber,
        staffIndex: entry.staffIndex,
        voiceId: entry.voiceId,
        timestampNum: entry.timestampNum,
        timestampDen: entry.timestampDen,
        step: entry.step,
        octave: entry.octave,
        alter: entry.alter,
        ...(entry.drumKey != null ? { drumKey: entry.drumKey } : {}),
      })), updatedTargets);
      const next = applyEditorCommands(commands);
      if (next.xml === xml) {
        warnNoOpEdit('changeOctaveSelection', commands[0]!);
        return;
      }
      const nextFocus = updatedTargets.find((entry) => selectedNotesEqual(entry, targetNote)) ?? updatedTargets[updatedTargets.length - 1]!;
      setSelectedNoteLive(nextFocus);
      selectedNotesRef.current = updatedTargets;
      setSelectedNotes(updatedTargets);
      lastSelectedRef.current = nextFocus;
      onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(nextFocus, updatedTargets) });
      options?.onActiveNotePreview?.(nextFocus);
      return;
    }
    const currentPitch = extractPitchSnapshotFromDocument(coreDocument, {
      coreEntityId: targetNote.coreEntityId ?? null,
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    });
    const stepped = steppedPitch(targetNote, { step: currentPitch?.step ?? targetNote.step, octave: currentPitch?.octave ?? targetNote.octave, alter: currentPitch?.alter ?? targetNote.alter }, direction, unit);
    const newOctave = stepped.octave;
    dbg.editor(`changeOctave → ${stepped.step}${newOctave} (m.${targetNote.measureNumber})`);
    const commands = alongTies(coreDocument, [{
      type: 'changeNotePitch',
      coreEntityId: targetNote.coreEntityId ?? undefined,
      coreMeasureId: targetNote.coreMeasureId ?? undefined,
      corePartId: targetNote.corePartId ?? undefined,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
      step: stepped.step,
      octave: newOctave,
      alter: stepped.alter,
      ...(stepped.drumKey != null ? { drumKey: stepped.drumKey } : {}),
    }], [targetNote]);
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('changeOctave', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: noteInputModeRef.current ? null : toSelectionAnchor(targetNote, selectedNotes) });
    const updated = { ...targetNote, ...stepped };
    if (lastNoteInputRef.current && selectedNotesEqual(lastNoteInputRef.current, targetNote)) {
      lastNoteInputRef.current = updated;
    }
    if (selectedNoteRef.current && selectedNotesEqual(selectedNoteRef.current, targetNote)) {
      setSelectedNoteLive(updated);
      selectedNotesRef.current = [updated];
      setSelectedNotes([updated]);
    }
    options?.onActiveNotePreview?.(updated);
  }, [coreDocument, selectedNote, selectedNotes, xml, applyEditorCommands, onApplyCommands, options, setSelectedNoteLive, steppedPitch, warnNoOpEdit]);

  const resolveSelectionFromDocument = useCallback((document: ScoreDocumentModel | null, target: ScoreEventLocator) => {
    const resolved = findSemanticSelectionEntry(document, target);
    return resolved ? toSelectedNote(resolved) : null;
  }, []);

  const clearMeasureVoice = useCallback(() => {
    const targetNote = noteInputModeRef.current
      ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
      : (selectedNoteRef.current ?? selectedNote);
    if (!targetNote) return;

    const command: ScoreCommand = {
      type: 'clearMeasureVoice',
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
    };
    const next = applyEditorCommands([command]);
    if (next.xml === xml) {
      warnNoOpEdit('clearMeasureVoice', command);
      return;
    }

    onApplyCommands([command], { selectionAnchor: null });
    const resolved = resolveSelectionFromDocument(next.coreDocument, {
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: 0,
      timestampDen: 1,
    });
    if (resolved) {
      selectSingleNote(resolved, {
        visualOnly: false,
        text: null,
        measureNumber: resolved.measureNumber,
        staffIndex: resolved.staffIndex,
      });
      if (noteInputModeRef.current) lastNoteInputRef.current = resolved;
      return;
    }

    clearSelection();
  }, [applyEditorCommands, clearSelection, onApplyCommands, resolveSelectionFromDocument, selectSingleNote, selectedNote, warnNoOpEdit, xml]);

  /**
   * K8: bars from the keyboard, after MuseScore's `insert-measure` (Ins), `append-measure` (Ctrl+B)
   * and `time-delete` (Ctrl+Del). Insert and delete act on the bars the selection touches and leave
   * the selection on the first event of the bar that now stands there.
   */
  const editBars = useCallback((action: 'insertBefore' | 'append' | 'delete') => {
    const anchor = selectedNoteRef.current ?? selectedNote;
    const targets = selectedNotes.length > 0 ? selectedNotes : anchor ? [anchor] : [];
    const barCount = coreDocument?.score.parts[0]?.staves[0]?.measures.length ?? 0;
    if (!barCount) return false;
    if (action !== 'append' && (!anchor || !targets.length)) return false;
    const first = targets.length ? Math.min(...targets.map((note) => note.measureNumber)) : barCount;
    const last = targets.length ? Math.max(...targets.map((note) => note.measureNumber)) : barCount;
    const commands: ScoreCommand[] = action === 'append'
      ? [{ type: 'insertMeasureAfter', measureNumber: barCount }]
      : action === 'insertBefore'
        ? [{ type: 'insertMeasureBefore', measureNumber: first }]
        : Array.from({ length: last - first + 1 }, () => ({ type: 'deleteMeasure' as const, measureNumber: first }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      const rejected = next.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
      setEditorError(rejected?.message ?? 'The bars could not be changed here.');
      return true;
    }
    setEditorError(null);
    onApplyCommands(commands, { selectionAnchor: null });
    if (action === 'append' || !anchor) return true;
    const landingBar = Math.min(first, next.coreDocument?.score.parts[0]?.staves[0]?.measures.length ?? first);
    const landing = buildSemanticSelectionEntries(next.coreDocument)
      .filter((entry) => entry.measureNumber === landingBar && entry.staffIndex === anchor.staffIndex && (!anchor.corePartId || entry.corePartId === anchor.corePartId))
      .sort((left, right) => left.voiceId - right.voiceId || left.timestampNum / Math.max(left.timestampDen, 1) - right.timestampNum / Math.max(right.timestampDen, 1))[0];
    if (!landing) {
      clearSelection();
      return true;
    }
    const resolved = toSelectedNote(landing);
    lastNoteInputRef.current = null;
    selectSingleNote(resolved, { visualOnly: false, text: null, measureNumber: resolved.measureNumber, staffIndex: resolved.staffIndex });
    return true;
  }, [applyEditorCommands, clearSelection, coreDocument, onApplyCommands, selectSingleNote, selectedNote, selectedNotes, xml]);

  /**
   * K7: MuseScore's `voice-1` … `voice-4` in normal mode (`Score::changeSelectedElementsVoice`). The
   * selected notes go to the target voice where it has a rest, or join a chord of the same value
   * there; a rest stays behind. Where the target voice has other music, nothing is moved and a
   * sentence says where. Returns false when there is nothing to move (the key then only chooses the
   * input voice).
   */
  const moveSelectionToVoice = useCallback((inputVoice: 1 | 2 | 3 | 4) => {
    const document = coreDocument;
    if (!document) return false;
    const anchor = selectedNoteRef.current ?? selectedNote;
    const chosen = (selectedNotes.length > 0 ? selectedNotes : anchor ? [anchor] : [])
      .filter((note) => !note.isRest && inputVoiceOf(note.voiceId) !== inputVoice);
    if (!chosen.length) return false;
    const graceIds = new Set(document.graceNotes.map((grace) => grace.eventId));
    const sources = chosen
      .map((note) => ({ note, ref: findEventReference(document, note) }))
      .filter((entry): entry is { note: SelectedNote; ref: NonNullable<ReturnType<typeof findEventReference>> } => Boolean(entry.ref && entry.ref.event.kind === 'note' && !graceIds.has(entry.ref.event.id)))
      .sort((left, right) => left.note.measureNumber - right.note.measureNumber
        || left.ref.event.timestampNum / Math.max(left.ref.event.timestampDen, 1) - right.ref.event.timestampNum / Math.max(right.ref.event.timestampDen, 1)
        || Number(left.ref.event.isChord) - Number(right.ref.event.isChord));
    if (!sources.length) return false;
    const reject = (message: string) => { setEditorError(message); return true; };
    if (sources.some(({ ref }) => document.tuplets.some((tuplet) => tuplet.eventIds.includes(ref.event.id)))) {
      return reject('Notes of a tuplet cannot be moved to another voice one by one. Cut the tuplet and paste it into the other voice.');
    }
    const inserts: ScoreCommand[] = [];
    const marks: ScoreCommand[] = [];
    const ties: ScoreCommand[] = [];
    const removals: ScoreCommand[] = [];
    const written = new Set<string>();
    const samePitch = (left: TimedEvent, right: TimedEvent) => left.kind === 'note' && right.kind === 'note'
      && left.pitch.step === right.pitch.step && left.pitch.octave === right.pitch.octave && left.pitch.alter === right.pitch.alter;
    for (const [index, { note, ref }] of sources.entries()) {
      const event = ref.event;
      if (event.kind !== 'note') continue;
      const targetVoiceId = storedVoiceFor(document, { corePartId: ref.part.id, staffIndex: ref.staff.staffIndex }, inputVoice);
      const targetVoice = ref.measure.voices.find((voice) => voice.voiceId === targetVoiceId) ?? null;
      const start = event.timestampNum;
      const end = start + event.durationDivisions;
      const inTheWay = (targetVoice?.events ?? []).filter((entry) => (
        entry.kind === 'note' && !graceIds.has(entry.id)
        && entry.timestampDen === event.timestampDen
        && entry.timestampNum < end && entry.timestampNum + entry.durationDivisions > start
      ));
      const joins = inTheWay.length > 0 && inTheWay.every((entry) => entry.timestampNum === start && entry.durationDivisions === event.durationDivisions);
      if (inTheWay.length > 0 && !joins) {
        return reject(`Voice ${inputVoice} already has other music at bar ${note.measureNumber}, beat ${formatBeat(beatOfOnset(event.timestampNum, event.timestampDen, 4))}. Nothing was moved.`);
      }
      if (inTheWay.some((entry) => samePitch(entry, event))) {
        return reject(`Voice ${inputVoice} already has this note at bar ${note.measureNumber}. Nothing was moved.`);
      }
      const locator = {
        coreMeasureId: ref.measure.id,
        corePartId: ref.part.id,
        measureNumber: ref.measure.measureNumber,
        staffIndex: ref.staff.staffIndex,
        voiceId: targetVoiceId,
        timestampNum: event.timestampNum,
        timestampDen: event.timestampDen,
      };
      const onsetKey = `${locator.measureNumber}:${locator.staffIndex}:${locator.timestampNum}/${locator.timestampDen}`;
      inserts.push({
        type: 'insertNoteAt',
        ...locator,
        step: event.pitch.step,
        octave: event.pitch.octave,
        alter: event.pitch.alter,
        ...(note.drumKey != null ? { drumKey: note.drumKey } : {}),
        ...(event.writtenAccidental ? { writtenAccidental: event.writtenAccidental } : {}),
        durationType: event.durationType ?? 'quarter',
        isDotted: Boolean(event.isDotted),
        asChord: joins || written.has(onsetKey),
        preserveOverflow: false,
      } as ScoreCommand);
      if (!written.has(onsetKey) && !joins) {
        for (const articulation of event.articulations ?? []) {
          marks.push({ type: 'toggleArticulation', articulation, ...locator } as ScoreCommand);
        }
      }
      written.add(onsetKey);
      // A tie goes along when the note it runs into is moved as well.
      const continues = event.tieStart && sources.slice(index + 1).some((later) => (
        samePitch(later.ref.event, event)
        && (later.note.measureNumber > note.measureNumber || later.ref.event.timestampNum >= end)
      ));
      if (continues) {
        ties.push({ type: 'toggleTie', coreEntityId: null, ...locator, step: event.pitch.step, octave: event.pitch.octave, alter: event.pitch.alter } as ScoreCommand);
      }
      removals.push({
        type: 'deleteNote',
        coreEntityId: event.id,
        coreMeasureId: ref.measure.id,
        corePartId: ref.part.id,
        measureNumber: ref.measure.measureNumber,
        staffIndex: ref.staff.staffIndex,
        voiceId: ref.voice.voiceId,
        timestampNum: event.timestampNum,
        timestampDen: event.timestampDen,
      } as ScoreCommand);
    }
    const commands = [...inserts, ...marks, ...removals, ...ties];
    const next = applyEditorCommands(commands);
    if (next.xml === xml || next.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) {
      const rejected = next.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
      return reject(rejected?.message ?? `These notes cannot be moved to voice ${inputVoice}.`);
    }
    setEditorError(null);
    onApplyCommands(commands, { selectionAnchor: null });
    setSelectedVoiceLive(inputVoice);
    const firstInsert = inserts[0] as Extract<ScoreCommand, { type: 'insertNoteAt' }>;
    const landed = buildSemanticSelectionEntries(next.coreDocument).filter((entry) => (
      !entry.isRest
      && (inserts as Array<Extract<ScoreCommand, { type: 'insertNoteAt' }>>).some((insert) => (
        insert.measureNumber === entry.measureNumber && insert.staffIndex === entry.staffIndex && insert.voiceId === entry.voiceId
        && (!insert.corePartId || insert.corePartId === entry.corePartId)
        && timestampsEqual(insert.timestampNum, insert.timestampDen, entry.timestampNum, entry.timestampDen)
        && insert.step === entry.step && insert.octave === entry.octave
      ))
    )).map((entry) => toSelectedNote(entry));
    const first = landed.find((entry) => entry.measureNumber === firstInsert.measureNumber && timestampsEqual(entry.timestampNum, entry.timestampDen, firstInsert.timestampNum, firstInsert.timestampDen)) ?? landed[0];
    if (first) {
      selectSingleNote(first, { visualOnly: false, text: null, measureNumber: first.measureNumber, staffIndex: first.staffIndex });
      setSelectedVoiceLive(inputVoice);
    } else {
      clearSelection();
    }
    return true;
  }, [applyEditorCommands, clearSelection, coreDocument, onApplyCommands, selectSingleNote, selectedNote, selectedNotes, setSelectedVoiceLive, xml]);

  function resolveSelectionByEntityId(document: ScoreDocumentModel | null, entityId: string | null | undefined) {
    if (!document || !entityId) return null;
    const resolved = buildSemanticSelectionEntries(document).find((entry) => entry.coreEntityId === entityId);
    return resolved ? toSelectedNote(resolved) : null;
  }

  const resolveRecentInputFromDocument = useCallback((document: ScoreDocumentModel | null, target: ScoreEventLocator, hint?: {
    isRest: boolean;
    step?: string;
    octave?: number;
    alter?: number;
  }) => {
    const exact = resolveSelectionFromDocument(document, target);
    if (exact && (!hint || noteMatchesPitchHint(exact, hint))) return exact;
    if (!hint) return null;
    const ordered = buildSemanticSelectionEntries(document)
      .filter((entry) => (
        (!target.corePartId || entry.corePartId === target.corePartId)
        && (!target.coreMeasureId || entry.coreMeasureId === target.coreMeasureId)
        && entry.measureNumber === target.measureNumber
        && entry.staffIndex === target.staffIndex
        && entry.voiceId === target.voiceId
        && entry.isRest === hint.isRest
      ))
      .filter((entry) => (
        hint.isRest
          ? true
          : entry.step === hint.step && entry.octave === hint.octave && entry.alter === hint.alter
      ))
      .sort((a, b) => (
        Number(!timestampsEqual(a.timestampNum, a.timestampDen, target.timestampNum, target.timestampDen))
        - Number(!timestampsEqual(b.timestampNum, b.timestampDen, target.timestampNum, target.timestampDen))
        || Math.abs((a.timestampNum / Math.max(a.timestampDen, 1)) - (target.timestampNum / Math.max(target.timestampDen, 1)))
        - Math.abs((b.timestampNum / Math.max(b.timestampDen, 1)) - (target.timestampNum / Math.max(target.timestampDen, 1)))
        || compareSemanticSelectionEntries(a, b)
      ));
    return ordered[0] ? toSelectedNote(ordered[0]) : null;
  }, [resolveSelectionFromDocument]);

  const resolveEventTimingFromDocument = useCallback((document: ScoreDocumentModel | null, target: ScoreEventLocator) => {
    const ref = findEventReference(document, target);
    if (!ref) return null;
    return {
      timestampNum: ref.event.timestampNum,
      timestampDen: ref.event.timestampDen,
      durationDivisions: ref.event.durationDivisions,
    };
  }, []);

  const commitNoteInputUpdate = useCallback((
    commands: ScoreCommand[],
    nextDocument: ScoreDocumentModel | null,
    enteredLocator: {
      coreMeasureId?: string | null;
      corePartId?: string | null;
      measureNumber: number;
      staffIndex: number;
      voiceId: number;
      timestampNum: number;
      timestampDen: number;
    } | null,
    advanceFrom: SelectedNote | null,
    inputHint?: {
      isRest: boolean;
      step?: string;
      octave?: number;
      alter?: number;
    },
    behavior?: {
      audition?: boolean;
      advanceCursor?: boolean;
      useAdvancedSelectionAsInputAnchor?: boolean;
      skipHistory?: boolean;
      /** The value just entered, when it is not the selected duration (pitch-before-duration). */
      enteredValue?: { duration: NoteDuration; dotted: boolean };
    },
  ) => {
    setEditorError(null);
    if (behavior?.skipHistory) preparedCommandsRef.current = undefined;
    if (!enteredLocator) {
      return onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
    }

    const enteredNote = resolveRecentInputFromDocument(nextDocument, enteredLocator, inputHint);

    const rawNextSelection = behavior?.advanceCursor !== false
      && noteInputModeRef.current && !chordInputModeRef.current && advanceFrom && enteredNote
      ? findNextInputPosition(nextDocument, enteredNote, behavior?.enteredValue ?? { duration: selectedDurationRef.current, dotted: isDottedRef.current })
      : null;
    const nextSelection = enteredNote && isLocalNoteInputAdvance(enteredNote, rawNextSelection)
      ? rawNextSelection
      : null;
    if (enteredNote && rawNextSelection && !nextSelection) {
      dbg.editor(
        `noteInput advance rejected from m.${enteredNote.measureNumber} ${enteredNote.timestampNum}/${enteredNote.timestampDen}`
        + ` to m.${rawNextSelection.measureNumber} ${rawNextSelection.timestampNum}/${rawNextSelection.timestampDen}`,
      );
    }
    const selectionAfterUpdate = nextSelection ?? enteredNote ?? null;
    const persistedSelectionAnchor = noteInputModeRef.current
      ? null
      : (selectionAfterUpdate
        ? toSelectionAnchor(selectionAfterUpdate, [selectionAfterUpdate])
        : toSelectionAnchor(selectedNote, selectedNotes));

    // The open input slur follows the note just entered, in the same command batch (one Undo step).
    const inputSlur = inputSlurRef.current;
    const extendsInputSlur = Boolean(
      inputSlur && enteredNote && !enteredNote.isRest && !behavior?.skipHistory
      && enteredNote.corePartId === inputSlur.start.corePartId
      && enteredNote.staffIndex === inputSlur.start.staffIndex
      && enteredNote.voiceId === inputSlur.start.voiceId
      && compareSelectedNotes(enteredNote, inputSlur.end ?? inputSlur.start) > 0,
    );
    const slurLocator = (note: SelectedNote) => ({
      measureNumber: note.measureNumber,
      staffIndex: note.staffIndex,
      voiceId: note.voiceId,
      timestampNum: note.timestampNum,
      timestampDen: note.timestampDen,
    });
    const slurCommands: ScoreCommand[] = extendsInputSlur && inputSlur && enteredNote
      ? [inputSlur.end, enteredNote].flatMap((stop) => stop ? [{
        type: 'toggleSlur' as const,
        corePartId: inputSlur.start.corePartId ?? null,
        ...slurLocator(inputSlur.start),
        stopLocator: slurLocator(stop),
      }] : [])
      : [];

    if (!behavior?.skipHistory && !onApplyCommands([...commands, ...slurCommands], {
      selectionAnchor: persistedSelectionAnchor,
      ...(noteInputModeRef.current && selectionAfterUpdate
        ? { redoSelectionAnchor: withBeyondScore(toSelectionAnchor(selectionAfterUpdate, [selectionAfterUpdate]), !rawNextSelection && behavior?.advanceCursor !== false && Boolean(advanceFrom)) }
        : {}),
    })) return false;
    if (extendsInputSlur && inputSlur && enteredNote) inputSlur.end = enteredNote;

    // The entered note is shown at once, before the score is drawn again (gate 3, pending note).
    if (
      enteredNote && !enteredNote.isRest && !behavior?.skipHistory && nextDocument && !pointerEntryRef.current
      && enteredNote.step && enteredNote.octave != null
    ) {
      const value = behavior?.enteredValue ?? { duration: selectedDurationRef.current, dotted: isDottedRef.current };
      publishPendingEntry({
        revision: nextDocument.revision,
        note: {
          coreMeasureId: enteredNote.coreMeasureId ?? null,
          corePartId: enteredNote.corePartId ?? null,
          measureNumber: enteredNote.measureNumber,
          staffIndex: enteredNote.staffIndex,
          voiceId: enteredNote.voiceId,
          timestampNum: enteredNote.timestampNum,
          timestampDen: enteredNote.timestampDen,
          step: enteredNote.step,
          octave: enteredNote.octave,
          alter: enteredNote.alter ?? 0,
          duration: String(value.duration),
          dotted: Boolean(value.dotted),
        },
      });
    }

    if (enteredNote) {
      clickedInInputRef.current = null;
      lastNoteInputRef.current = {
        ...enteredNote,
        durationType: enteredNote.durationType ?? DURATION_TYPE_MAP[selectedDurationRef.current],
        isDotted: enteredNote.isDotted ?? isDottedRef.current,
      };
    }

    if (enteredNote && behavior?.audition !== false) {
      const soundingNotes = getSimultaneousPitchedNotes(nextDocument, enteredNote);
      if (options?.onActiveNotesPreview) {
        options.onActiveNotesPreview(soundingNotes);
      } else {
        options?.onActiveNotePreview?.(enteredNote);
      }
    }
    if (nextSelection) {
      if (behavior?.useAdvancedSelectionAsInputAnchor) {
        lastNoteInputRef.current = nextSelection;
      }
      selectSingleNote(nextSelection, { visualOnly: false, text: null, measureNumber: nextSelection.measureNumber, staffIndex: nextSelection.staffIndex });
      return true;
    }
    if (enteredNote) {
      selectSingleNote(enteredNote, { visualOnly: false, text: null, measureNumber: enteredNote.measureNumber, staffIndex: enteredNote.staffIndex });
      // Nothing follows this entry in the score: the next plain entry appends a bar.
      if (behavior?.advanceCursor !== false && noteInputModeRef.current && !chordInputModeRef.current && advanceFrom && !rawNextSelection) {
        beyondScoreRef.current = enteredNote;
      }
    }
    return true;
  }, [chordInputMode, noteInputMode, onApplyCommands, options, resolveRecentInputFromDocument, selectSingleNote, selectedNote, selectedNotes]);

  /** The last entered note, if the input position is still past the end of the score. */
  const beyondScoreCursor = useCallback(() => {
    const flagged = beyondScoreRef.current;
    const cursor = selectedNoteRef.current;
    if (!flagged || !cursor || !noteInputModeRef.current || chordInputModeRef.current) return null;
    if (!sameRhythmicPosition(cursor, flagged)) return null;
    // Undo or another edit may have changed the end of the voice since the entry.
    const last = getSemanticNoteOrder(coreDocument).filter((entry) => matchesSelectionLane(entry, flagged)).at(-1);
    if (!last || last.measureNumber !== flagged.measureNumber) return null;
    if (!timestampsEqual(last.timestampNum, last.timestampDen, flagged.timestampNum, flagged.timestampDen)) return null;
    return Boolean(last.isRest) === Boolean(flagged.isRest) ? flagged : null;
  }, [coreDocument]);

  /**
   * Entry past the end of the score: MuseScore appends one bar and writes there
   * (NoteInput::addPitch with is.beyondScore()). Both happen in one command batch, so one Undo step.
   */
  const enterBeyondScore = useCallback((
    lastEntered: SelectedNote,
    entered: Array<{ step: string; octave: number; alter: number; writtenAccidental?: WrittenAccidental; drumKey?: number }> | null,
    value?: { duration: NoteDuration; dotted: boolean },
    /** Commands that follow the new bar's note in the same batch, such as the ties of `T`. */
    followingCommands: ScoreCommand[] = [],
  ) => {
    const pitches = entered?.map((pitch): NonNullable<typeof entered>[number] => drumPitchAt(coreDocument, lastEntered, pitch) ?? pitch) ?? null;
    const duration = value?.duration ?? selectedDurationRef.current;
    const dotted = value?.dotted ?? isDottedRef.current;
    const durationType = DURATION_TYPE_MAP[duration];
    const newBar = {
      coreMeasureId: null,
      corePartId: lastEntered.corePartId ?? null,
      measureNumber: lastEntered.measureNumber + 1,
      staffIndex: lastEntered.staffIndex,
      voiceId: storedInputVoiceAt(lastEntered),
      timestampNum: 0,
      timestampDen: Math.max(lastEntered.timestampDen, 1),
    };
    const newBarHasEntryVoice = newBar.voiceId === Math.min(
      newBar.voiceId,
      ...getSemanticNoteOrder(coreDocument)
        .filter((entry) => entry.corePartId === lastEntered.corePartId && entry.staffIndex === lastEntered.staffIndex)
        .map((entry) => entry.voiceId),
    );
    const commands: ScoreCommand[] = [
      { type: 'insertMeasureAfter', measureNumber: lastEntered.measureNumber },
      ...(pitches
        ? pitches.map((pitch, index) => ({
          type: 'insertNoteAt' as const,
          ...newBar,
          step: pitch.step,
          octave: pitch.octave,
          alter: pitch.alter,
          ...(pitch.drumKey != null ? { drumKey: pitch.drumKey } : {}),
          ...(pitch.writtenAccidental ? { writtenAccidental: pitch.writtenAccidental } : {}),
          durationType,
          isDotted: dotted,
          asChord: index > 0,
          preserveOverflow: false,
        }))
        // The new bar's whole-bar rest sits in the staff's first voice; another voice has no event yet.
        : [newBarHasEntryVoice
          ? { type: 'replaceWithRest' as const, coreEntityId: null, ...newBar, durationType, isDotted: dotted }
          : { type: 'insertRestAt' as const, ...newBar, durationType, isDotted: dotted }]),
      ...followingCommands,
    ];
    const next = applyEditorCommands(commands);
    if (next.xml === xml || next.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) {
      warnNoOpEdit('enterBeyondScore', commands[0]!);
      return false;
    }
    return commitNoteInputUpdate(commands, next.coreDocument, newBar, lastEntered, pitches
      ? { isRest: false, step: pitches[0]!.step, octave: pitches[0]!.octave, alter: pitches[0]!.alter }
      : { isRest: true }, { advanceCursor: true, enteredValue: { duration, dotted } });
  }, [applyEditorCommands, commitNoteInputUpdate, coreDocument, storedInputVoiceAt, warnNoOpEdit, xml]);

  const resolveActiveDurationTarget = useCallback(() => {
    const activeSelection = selectedNoteRef.current ?? selectedNote;
    return noteInputModeRef.current
      ? (lastNoteInputRef.current ?? activeSelection)
      : activeSelection;
  }, [selectedNote]);

  const changeNoteDuration = useCallback((duration: NoteDuration, dotted: boolean) => {
    const target = resolveActiveDurationTarget();
    if (!target) return;
    const command: ScoreCommand = {
      type: 'changeNoteDuration',
      coreEntityId: target.coreEntityId ?? undefined,
      coreMeasureId: target.coreMeasureId ?? undefined,
      corePartId: target.corePartId ?? undefined,
      measureNumber: target.measureNumber,
      staffIndex: target.staffIndex,
      voiceId: target.voiceId,
      timestampNum: target.timestampNum,
      timestampDen: target.timestampDen,
      durationType: DURATION_TYPE_MAP[duration],
      isDotted: dotted,
    };
    const commands = [command];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      const written = findEventReference(coreDocument, target)?.event;
      if (written && written.durationType === command.durationType && Boolean(written.isDotted) === dotted && (written.dotCount ?? 0) < 2) {
        // It has this value already.
        setSelectedDurationLive(duration);
        setIsDottedLive(dotted);
        return;
      }
      warnNoOpEdit('changeNoteDuration', command);
      // Say why nothing happened, unless the core already did: a rejected action gives visible feedback.
      if (!next.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) setEditorError('This note value does not fit at this position.');
      return;
    }
    setSelectedDurationLive(duration);
    setIsDottedLive(dotted);
    const updatedTarget = {
      coreEntityId: target.coreEntityId ?? null,
      coreMeasureId: target.coreMeasureId ?? null,
      corePartId: target.corePartId ?? null,
      measureNumber: target.measureNumber,
      staffIndex: target.staffIndex,
      voiceId: target.voiceId,
      timestampNum: target.timestampNum,
      timestampDen: target.timestampDen,
    };
    const resolved = resolveSelectionFromDocument(next.coreDocument, updatedTarget);
    // In note input the changed note is usually the one just entered, behind the cursor. A longer
    // value can absorb the cursor's slot, so the cursor moves to the position after the changed
    // note (F8 in note-entry-mastery-ledger: the old slot was restored and the cursor was lost).
    const cursorBefore = selectedNoteRef.current ?? selectedNote;
    const inNoteInput = noteInputModeRef.current;
    const changedAtCursor = Boolean(cursorBefore && resolved && sameRhythmicPosition(cursorBefore, resolved));
    const rawCursorAfter = inNoteInput && resolved && !changedAtCursor
      ? findNextInputPosition(next.coreDocument, resolved, { duration, dotted })
      : null;
    const cursorAfter = inNoteInput && resolved
      ? (changedAtCursor ? resolved : (isLocalNoteInputAdvance(resolved, rawCursorAfter) ? rawCursorAfter : resolved))
      : null;
    onApplyCommands(commands, inNoteInput
      ? { selectionAnchor: null, ...(cursorAfter ? { redoSelectionAnchor: withBeyondScore(toSelectionAnchor(cursorAfter, [cursorAfter]), !rawCursorAfter && !changedAtCursor) } : {}) }
      : { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
    if (resolved) {
      lastNoteInputRef.current = resolved;
      if (cursorAfter) {
        selectSingleNote(cursorAfter, { visualOnly: false, text: null, measureNumber: cursorAfter.measureNumber, staffIndex: cursorAfter.staffIndex });
        if (!rawCursorAfter && !changedAtCursor) beyondScoreRef.current = resolved;
      } else if (selectedNote && selectedNotes.length <= 1) {
        setSelectedNoteLive(resolved);
        selectedNotesRef.current = [resolved];
        setSelectedNotes([resolved]);
      }
    }
  }, [applyEditorCommands, onApplyCommands, resolveActiveDurationTarget, resolveSelectionFromDocument, selectSingleNote, selectedNote, selectedNotes, setIsDottedLive, setSelectedDurationLive, setSelectedNoteLive, warnNoOpEdit, xml]);

  /** A click on a note while notes are entered gives it, and its chord, the armed value (FB18). */
  const setNoteToInputValue = useCallback((note: SelectedNote) => {
    if (!noteInputModeRef.current || note.isRest) return;
    const current = resolveDurationState(note, selectedDurationRef.current, isDottedRef.current);
    if (current.duration === selectedDurationRef.current && current.dotted === isDottedRef.current) return;
    lastNoteInputRef.current = note;
    changeNoteDuration(selectedDurationRef.current, isDottedRef.current);
  }, [changeNoteDuration]);

  const setDurationSelection = useCallback((duration: NoteDuration) => {
    // In note input the button arms the value of the next note, as its key does (MuseScore
    // `NoteInput::setDuration`), also behind a chord tone, where the chord stays selected (MO5).
    // Only a note that was clicked and is still selected gets the value itself.
    const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
    if (
      noteInputModeRef.current
      && (!currentSelectedNote || !selectedNotesEqual(currentSelectedNote, clickedInInputRef.current) || !selectedNotesEqual(currentSelectedNote, lastNoteInputRef.current))
    ) {
      setSelectedDurationLive(duration);
      setIsDottedLive(false);
      return;
    }
    if (currentSelectedNote) {
      const current = resolveDurationState(currentSelectedNote, selectedDurationRef.current, isDottedRef.current);
      changeNoteDuration(duration, current.dotted);
      return;
    }
    setSelectedDurationLive(duration);
    setIsDottedLive(false);
  }, [changeNoteDuration, selectedNote, setIsDottedLive, setSelectedDurationLive]);

  const commitResolvedNoteEntry = useCallback((entry: {
    target: ResolvedEditTarget;
    audition?: boolean;
    duration: NoteDuration;
    dotted: boolean;
    label: string;
    advanceFrom: SelectedNote;
    notehead?: 'slash';
    stem?: 'none';
    writtenAccidental?: WrittenAccidental;
    guitar?: { string: 1 | 2 | 3 | 4 | 5 | 6; fret: number; tuning?: string; techniques?: string[] };
  }) => {
    // A drum staff has places instead of pitches: no accidentals, no strings.
    const drum = drumPitchAt(coreDocument, entry.target, entry.target);
    const input = drum ? { ...entry, target: { ...entry.target, ...drum }, writtenAccidental: undefined, guitar: undefined, notehead: undefined } : entry;
    const { target, duration, label, advanceFrom } = input;
    // A tone added to a chord takes the chord's value, whatever value is armed (MuseScore adds the
    // note to the existing chord); a chord whose tones differ in length cannot be written.
    const chordRoot = target.mode === 'chord' ? (() => {
      const graceEventIds = new Set((coreDocument?.graceNotes ?? []).map((entry) => entry.eventId));
      const voiceEvents = findEventReference(coreDocument, {
        coreMeasureId: target.measureId ?? null,
        corePartId: target.corePartId ?? null,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
      })?.measure.voices.find((voice) => voice.voiceId === target.voiceId)?.events ?? [];
      // The note that carries the chord: not a grace note at that onset, not a chord tone.
      return voiceEvents.find((event) => (
        event.kind === 'note'
        && !event.isChord
        && !graceEventIds.has(event.id)
        && timestampsEqual(event.timestampNum, event.timestampDen, target.timestampNum, target.timestampDen)
      )) ?? null;
    })() : null;
    const takesChordValue = Boolean(chordRoot?.durationType);
    const durationType = takesChordValue ? chordRoot!.durationType! : DURATION_TYPE_MAP[duration];
    const dotted = takesChordValue ? Boolean(chordRoot!.isDotted) : input.dotted;

    // Write the entry value over whatever stands at the slot: a rest of that value first (which
    // overwrites the following music, MuseScore `Score::setNoteRest` -> `makeGap`), then the note.
    const commitOverwrite = (slotEvent: TimedEvent) => {
      const slot = {
        coreMeasureId: target.measureId ?? null,
        corePartId: target.corePartId ?? null,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
      };
      const overwriteCommands: ScoreCommand[] = [
        { type: 'replaceWithRest', coreEntityId: slotEvent.id, ...slot, durationType, isDotted: dotted },
        {
          type: 'insertNoteAt', ...slot,
          step: target.step, octave: target.octave, alter: target.alter,
          ...(target.drumKey != null ? { drumKey: target.drumKey } : {}),
          ...(input.writtenAccidental ? { writtenAccidental: input.writtenAccidental } : {}),
          durationType, isDotted: dotted, asChord: false, preserveOverflow: false,
        },
      ];
      const overwriteNext = applyEditorCommands(overwriteCommands);
      if (overwriteNext.xml === xml || overwriteNext.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) return false;
      commitNoteInputUpdate(overwriteCommands, overwriteNext.coreDocument, slot, advanceFrom, {
        isRest: false,
        step: target.step,
        octave: target.octave,
        alter: target.alter,
      }, {
        audition: input.audition,
        advanceCursor: true,
      });
      if (input.writtenAccidental) setSelectedAccidentalLive(null);
      return true;
    };

    // A value written in tied pieces, over a barline or the end of a tuplet.
    const enteredPitches = [{
      step: target.step,
      octave: target.octave,
      alter: target.alter,
      ...(target.drumKey != null ? { drumKey: target.drumKey } : {}),
      ...(input.writtenAccidental ? { writtenAccidental: input.writtenAccidental } : {}),
    }];
    const commitPieces = (pieces: ReturnType<typeof buildBarlineSplit>) => {
      if (!pieces) return false;
      const piecesNext = applyEditorCommands(pieces.commands);
      if (piecesNext.xml === xml || piecesNext.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) return false;
      commitNoteInputUpdate(pieces.commands, piecesNext.coreDocument, pieces.lastSlot, advanceFrom, {
        isRest: false,
        step: target.step,
        octave: target.octave,
        alter: target.alter,
      }, {
        audition: input.audition,
        advanceCursor: true,
      });
      if (input.writtenAccidental) setSelectedAccidentalLive(null);
      return true;
    };

    // Step-time entry into a tuplet slot: when the entry value is the slot's own unit, the pitch
    // (or chord tone) goes into the unit through the tuplet editor, so the group keeps its ratio.
    if (noteInputModeRef.current && (target.mode === 'replace' || target.mode === 'chord') && !input.guitar && !input.notehead) {
      const slot = findEventReference(coreDocument, {
        coreMeasureId: target.measureId ?? null,
        corePartId: target.corePartId ?? null,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
      })?.event ?? null;
      const slotInTuplet = Boolean(slot && coreDocument?.tuplets.some((tuplet) => tuplet.eventIds.includes(slot.id)));
      if (slot && slotInTuplet && slot.durationType === durationType && Boolean(slot.isDotted) === dotted) {
        const unitCommands: ScoreCommand[] = [{
          type: 'editTupletUnit',
          action: target.mode === 'chord' && slot.kind === 'note' ? 'chord' : 'pitch',
          step: target.step,
          alter: target.alter,
          octave: target.octave,
          coreEntityId: slot.id,
          coreMeasureId: target.measureId ?? null,
          corePartId: target.corePartId ?? null,
          measureNumber: target.measureNumber,
          staffIndex: target.staffIndex,
          voiceId: slot.voiceId,
          timestampNum: slot.timestampNum,
          timestampDen: slot.timestampDen,
        }];
        const unitNext = applyEditorCommands(unitCommands);
        const unitRejection = unitNext.diagnostics.find((entry) => entry.code === 'tuplet_command_rejected');
        if (unitNext.xml === xml || unitRejection) {
          warnRejectedEdit(label, {
            rejectionReason: unitRejection?.message ?? 'The tuplet unit could not take this pitch.',
            target,
          });
          return false;
        }
        const unitLocator = {
          coreEntityId: slot.id,
          coreMeasureId: target.measureId ?? null,
          corePartId: target.corePartId ?? null,
          measureNumber: target.measureNumber,
          staffIndex: target.staffIndex,
          voiceId: slot.voiceId,
          timestampNum: slot.timestampNum,
          timestampDen: slot.timestampDen,
        };
        commitNoteInputUpdate(unitCommands, unitNext.coreDocument, unitLocator, advanceFrom, {
          isRest: false,
          step: target.step,
          octave: target.octave,
          alter: target.alter,
        }, {
          audition: input.audition,
          advanceCursor: target.mode !== 'chord',
        });
        if (input.writtenAccidental) setSelectedAccidentalLive(null);
        return true;
      }
      // A value that starts on plain time and reaches into a tuplet of the voice takes the same
      // road: the gap removes the tuplet as a whole instead of cutting one of its units.
      const reachesTuplet = (() => {
        if (!slot || slotInTuplet || target.mode !== 'replace' || !coreDocument?.tuplets.length) return false;
        const value = WHOLE_NOTE_FRACTION[durationType];
        if (!value) return false;
        const start = target.timestampNum / Math.max(target.timestampDen, 1);
        const end = start + value * (dotted ? 1.5 : 1);
        const tupletEventIds = new Set(coreDocument.tuplets.flatMap((tuplet) => tuplet.eventIds));
        const voiceEvents = findEventReference(coreDocument, {
          coreMeasureId: target.measureId ?? null,
          corePartId: target.corePartId ?? null,
          measureNumber: target.measureNumber,
          staffIndex: target.staffIndex,
          voiceId: target.voiceId,
          timestampNum: target.timestampNum,
          timestampDen: target.timestampDen,
        })?.measure.voices.find((voice) => voice.voiceId === target.voiceId)?.events ?? [];
        return voiceEvents.some((event) => {
          const onset = event.timestampNum / Math.max(event.timestampDen, 1);
          return tupletEventIds.has(event.id) && onset > start + 1e-9 && onset < end - 1e-9;
        });
      })();
      if (slot && reachesTuplet && commitOverwrite(slot)) return true;
      // Another value on a tuplet unit is written in the tuplet's time (K11). Where that cannot be,
      // the core removes the tuplet from its first unit and rejects the entry on a later one (F30).
      if (slot && slotInTuplet && target.mode === 'replace') {
        if (commitPieces(buildTupletValue(coreDocument, target, durationType, dotted, enteredPitches))) return true;
        if (commitOverwrite(slot)) return true;
        // eslint-disable-next-line no-console
        console.warn('[nex-note:note-editor] edit rejected', { context: label, rejectionReason: 'tuplet-unit-value', target });
        return false;
      }
    }

    const inspected = inspectResolvedEditTarget({
      coreDocument,
      target,
      durationType,
      isDotted: dotted,
    });
    if (!inspected.target) {
      // Keyboard step-time entry longer than the rest of the bar (MuseScore): split at the barline
      // into a note filling this bar tied to the remainder in the next bar, as one action. A click
      // does the same where its preview was accepted for it (`acceptLongPointerValue`).
      if (
        noteInputModeRef.current
        && inspected.rejectionReason === 'overflow-rejected'
        && (target.source === 'keyboard'
          ? target.mode === 'replace' || target.diagnostics.includes('keyboard-cross-voice-cursor')
          : target.diagnostics.includes(SPLITS_AT_BARLINE))
        && !input.guitar
      ) {
        if (commitPieces(buildBarlineSplit(coreDocument, target, durationType, dotted, enteredPitches))) return true;
      }
      // Keyboard step-time entry of a value longer than the note at the cursor, with music after it
      // in the bar (F19). MuseScore `Score::setNoteRest` makes a gap of the entered value and writes
      // the note into it: the following music is overwritten, a cut note leaves a rest, and a tuplet
      // the gap reaches is removed as a whole (`makeGap`: "We have to remove the complete tuplet").
      let overwriteMessage: string | null = null;
      if (
        noteInputModeRef.current
        && writesOverMusic(inspected.rejectionReason)
        && target.mode === 'replace'
        && (target.source === 'keyboard' || target.diagnostics.includes(OVERWRITES_FOLLOWING))
        && !input.guitar
      ) {
        const slot = {
          coreMeasureId: target.measureId ?? null,
          corePartId: target.corePartId ?? null,
          measureNumber: target.measureNumber,
          staffIndex: target.staffIndex,
          voiceId: target.voiceId,
          timestampNum: target.timestampNum,
          timestampDen: target.timestampDen,
        };
        const slotReference = findEventReference(coreDocument, slot);
        const exactSlot = slotReference?.event.voiceId === target.voiceId
          && timestampsEqual(slotReference.event.timestampNum, slotReference.event.timestampDen, target.timestampNum, target.timestampDen)
          ? slotReference.event
          : null;
        if (slotReference && exactSlot) {
          if (commitOverwrite(exactSlot)) return true;
          overwriteMessage = 'This note value does not fit over the music that follows here.';
        }
      }
      warnRejectedEdit(label, {
        ...(overwriteMessage ? { message: overwriteMessage } : {}),
        rejectionReason: inspected.rejectionReason,
        diagnostics: inspected.diagnostics,
        target,
      });
      return false;
    }

    const validatedTarget = inspected.target;
    const locator = toResolvedEditLocator(validatedTarget);
    const writtenAccidental = input.writtenAccidental;
    const commands = buildNoteEntryCommitCommands({
      target: validatedTarget,
      durationType,
      isDotted: dotted,
      existingEventKind: validatedTarget.existingEventKind ?? null,
      existingIsCue: isCueAt(coreDocument, validatedTarget),
      preserveOverflow: Boolean(validatedTarget.preserveOverflow),
      writtenAccidental,
      notehead: input.notehead,
      stem: input.stem,
      guitar: input.guitar,
    });
    // A value that was written in tied pieces is one note: a tone that joins it goes into each piece and is tied too.
    if (validatedTarget.mode === 'chord' && !input.guitar && commands.length === 1 && commands[0]!.type === 'insertNoteAt') {
      const joined = findEventReference(coreDocument, locator);
      const pieces = joined?.event.kind === 'note' ? notesTiedTo(coreDocument, joined.event.id, { ...locator, voiceId: joined.event.voiceId }) : [];
      const lengthOf = (event: TimedEvent | undefined) => (event ? event.durationDivisions / Math.max(event.timestampDen, 1) : 0);
      const written = lengthOf(joined?.event) + pieces.reduce((sum, piece) => sum + lengthOf(findEventReference(coreDocument, piece)?.event), 0);
      if (joined && pieces.length && Math.abs(written - (WHOLE_NOTE_FRACTION[DURATION_TYPE_MAP[duration]] ?? 0) * (input.dotted ? 1.5 : 1)) < 1e-9) {
        const tone = commands[0]!;
        const placeOf = ({ coreMeasureId, corePartId, measureNumber, staffIndex, voiceId, timestampNum, timestampDen }: (typeof pieces)[number]) => (
          { coreMeasureId, corePartId, measureNumber, staffIndex, voiceId, timestampNum, timestampDen }
        );
        commands.push(...pieces.map((piece): ScoreCommand => {
          const event = findEventReference(coreDocument, piece)!.event;
          return { ...tone, ...placeOf(piece), durationType: event.durationType ?? durationType, isDotted: Boolean(event.isDotted), writtenAccidental: undefined };
        }));
        const inOrder = [...pieces.map(placeOf), { ...locator, voiceId: joined.event.voiceId, timestampNum: joined.event.timestampNum, timestampDen: joined.event.timestampDen }]
          .sort((left, right) => left.measureNumber - right.measureNumber || left.timestampNum / left.timestampDen - right.timestampNum / right.timestampDen);
        for (const place of inOrder.slice(0, -1)) {
          commands.push({ type: 'toggleTie', ...place, coreEntityId: null, step: validatedTarget.step, octave: validatedTarget.octave, alter: validatedTarget.alter });
        }
      }
    }
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      const enteredNote = resolveRecentInputFromDocument(coreDocument, locator, {
        isRest: false,
        step: validatedTarget.step,
        octave: validatedTarget.octave,
        alter: validatedTarget.alter,
      });
      const successfulNoChangeReplace = Boolean(
        noteInputModeRef.current
        && validatedTarget.mode === 'replace'
        && enteredNote,
      );
      if (!successfulNoChangeReplace) warnNoOpEdit(label, commands[0]);
      if (!enteredNote) setEditorError('This note value does not fit over the music that follows here.');
      if (enteredNote) {
        clickedInInputRef.current = null;
        lastNoteInputRef.current = {
          ...enteredNote,
          durationType: enteredNote.durationType ?? durationType,
          isDotted: enteredNote.isDotted ?? dotted,
        };
        const rawNextSelection = successfulNoChangeReplace
          ? findNextInputPosition(coreDocument, enteredNote)
          : null;
        const nextSelection = isLocalNoteInputAdvance(enteredNote, rawNextSelection)
          ? rawNextSelection
          : null;
        const soundingNotes = getSimultaneousPitchedNotes(coreDocument, enteredNote);
        if (input.audition !== false) {
          if (options?.onActiveNotesPreview) options.onActiveNotesPreview(soundingNotes);
          else options?.onActiveNotePreview?.(enteredNote);
        }
        const selectedAfterInput = nextSelection ?? enteredNote;
        selectSingleNote(selectedAfterInput, {
          visualOnly: false,
          text: null,
          measureNumber: selectedAfterInput.measureNumber,
          staffIndex: selectedAfterInput.staffIndex,
        });
        // The last note of the score written once more: the cursor stands behind it all the same.
        if (successfulNoChangeReplace && !rawNextSelection && !chordInputModeRef.current) beyondScoreRef.current = enteredNote;
      }
      if (successfulNoChangeReplace && writtenAccidental) setSelectedAccidentalLive(null);
      return successfulNoChangeReplace;
    }

    warnPostCommitDiagnostics(label, validateScoreDocument(coreDocument), next.diagnostics, validatedTarget, commands);

    commitNoteInputUpdate(commands, next.coreDocument, locator, advanceFrom, {
      isRest: false,
      step: validatedTarget.step,
      octave: validatedTarget.octave,
      alter: validatedTarget.alter,
    }, {
      audition: input.audition,
      advanceCursor: validatedTarget.mode !== 'chord',
    });
    if (writtenAccidental) setSelectedAccidentalLive(null);
    return true;
  }, [applyEditorCommands, commitNoteInputUpdate, coreDocument, options, resolveRecentInputFromDocument, selectSingleNote, setSelectedAccidentalLive, warnNoOpEdit, warnRejectedEdit, xml]);

  const placeNoteAt = useCallback((target: ResolvedEditTarget | LegacyPointerPlacementTarget, placementOptions?: { audition?: boolean }) => {
    // A click has its preview at the place already; the pending note is for keyboard and MIDI
    // entry. The commit below is synchronous, the flag goes with this task's microtasks.
    pointerEntryRef.current = true;
    queueMicrotask(() => { pointerEntryRef.current = false; });
    const normalizedTarget = (() => {
      if ('source' in target) return target;

      const existingEvent = findEventReference(coreDocument, {
        coreMeasureId: target.coreMeasureId ?? null,
        corePartId: target.corePartId ?? null,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
      })?.event ?? null;
      const mode = target.placementMode
        ?? (Boolean(existingEvent) && !chordInputModeRef.current ? 'replace' : 'insert');

      return {
        source: 'pointer' as const,
        mode,
        measureId: target.coreMeasureId ?? null,
        corePartId: target.corePartId ?? null,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
        ratio: target.timestampNum / Math.max(target.timestampDen, 1),
        domX: null,
        step: target.step,
        octave: target.octave,
        alter: target.alter,
        diagnostics: ['legacy-pointer-target'],
      } satisfies ResolvedEditTarget;
    })();

    // MuseScore `NoteInput::putNote`: "if a note with the same pitch already exists in the chord,
    // remove it"; when it is the chord's only note nothing happens. Adding it again used to write the
    // pitch twice into the chord (M4a in docs/note-entry-mastery-ledger.md).
    if (normalizedTarget.mode === 'chord' && coreDocument) {
      const wantedPart = normalizedTarget.corePartId?.replace(/^part:/, '') ?? null;
      for (const part of coreDocument.score.parts) {
        if (wantedPart && part.id.replace(/^part:/, '') !== wantedPart && part.sourcePartId !== wantedPart) continue;
        const staff = part.staves.find((entry) => entry.staffIndex === normalizedTarget.staffIndex);
        const measure = staff?.measures.find((entry) => entry.id === normalizedTarget.measureId)
          ?? staff?.measures.find((entry) => entry.measureNumber === normalizedTarget.measureNumber);
        for (const voice of measure?.voices ?? []) {
          if (voice.voiceId !== normalizedTarget.voiceId && inputVoiceOf(voice.voiceId) !== normalizedTarget.voiceId) continue;
          const graceIds = new Set((coreDocument.graceNotes ?? []).map((grace) => grace.eventId));
          const tones = voice.events.filter((event) => (
            event.kind === 'note' && !graceIds.has(event.id)
            && event.timestampNum * normalizedTarget.timestampDen === normalizedTarget.timestampNum * event.timestampDen
          ));
          const same = tones.find((event) => (
            event.kind === 'note' && event.pitch.step === normalizedTarget.step
            && event.pitch.octave === normalizedTarget.octave && event.pitch.alter === normalizedTarget.alter
          ));
          if (!same || same.kind !== 'note') continue;
          if (tones.length > 1) {
            const removal: ScoreCommand[] = [{
              type: 'deleteNote',
              coreEntityId: same.id,
              step: same.pitch.step,
              octave: same.pitch.octave,
              alter: same.pitch.alter,
              isRest: false,
              coreMeasureId: measure!.id,
              corePartId: part.id,
              measureNumber: measure!.measureNumber,
              staffIndex: staff!.staffIndex,
              voiceId: voice.voiceId,
              timestampNum: same.timestampNum,
              timestampDen: same.timestampDen,
            }];
            const cursor = selectedNoteRef.current ?? selectedNote;
            if (applyEditorCommands(removal).xml !== xml) {
              onApplyCommands(removal, cursor ? { selectionAnchor: toSelectionAnchor(cursor, [cursor]) } : undefined);
            }
          }
          return;
        }
      }
    }

    const advanceFrom = lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote ?? {
      measureNumber: normalizedTarget.measureNumber,
      staffIndex: normalizedTarget.staffIndex,
      voiceId: normalizedTarget.voiceId,
      timestampNum: normalizedTarget.timestampNum,
      timestampDen: normalizedTarget.timestampDen,
      step: normalizedTarget.step,
      octave: normalizedTarget.octave,
      alter: normalizedTarget.alter,
      isRest: false,
      graphicalNote: null,
    };
    if (readClientVisualDebugEnabled()) {
      console.groupCollapsed(
        '[nex-note manual-commit]',
        `m${normalizedTarget.measureNumber}`,
        `staff=${normalizedTarget.staffIndex}`,
        `voice=${normalizedTarget.voiceId}`,
        `ts=${normalizedTarget.timestampNum}/${normalizedTarget.timestampDen}`,
        `pitch=${normalizedTarget.step}${normalizedTarget.alter === 1 ? '#' : normalizedTarget.alter === -1 ? 'b' : ''}${normalizedTarget.octave}`,
      );
      console.log('normalizedTarget', normalizedTarget);
      console.log('durationState', {
        duration: selectedDurationRef.current,
        dotted: isDottedRef.current,
        chordInputMode: chordInputModeRef.current,
      });
      console.log('advanceFrom', {
        measureNumber: advanceFrom.measureNumber,
        staffIndex: advanceFrom.staffIndex,
        voiceId: advanceFrom.voiceId,
        timestamp: `${advanceFrom.timestampNum}/${advanceFrom.timestampDen}`,
        pitch: advanceFrom.isRest ? 'rest' : `${advanceFrom.step}${advanceFrom.alter === 1 ? '#' : advanceFrom.alter === -1 ? 'b' : ''}${advanceFrom.octave}`,
      });
      console.groupEnd();
    }
    commitResolvedNoteEntry({
      target: normalizedTarget,
      audition: placementOptions?.audition,
      duration: selectedDurationRef.current,
      dotted: isDottedRef.current,
      label: 'placeNoteAt',
      advanceFrom,
      writtenAccidental: selectedAccidentalRef.current ?? undefined,
      notehead: leadsheetModeRef.current ? 'slash' : undefined,
      stem: leadsheetModeRef.current ? 'none' : undefined,
    });
  }, [applyEditorCommands, commitResolvedNoteEntry, coreDocument, onApplyCommands, selectedNote, xml]);

  const insertNote = useCallback((step: string, octave: number, options?: {
    alter?: number;
    asChord?: boolean;
    insertAtCursor?: boolean;
    /** The music behind the place moves on, over the barlines too. */
    movesMusic?: boolean;
    /** Entry position to use instead of the selection (the input cursor in another voice). */
    target?: SelectedNote | null;
    duration?: NoteDuration;
    dotted?: boolean;
    notehead?: 'slash';
    stem?: 'none';
    writtenAccidental?: WrittenAccidental;
    guitar?: { string: 1 | 2 | 3 | 4 | 5 | 6; fret: number; tuning?: string; techniques?: string[] };
    drumKey?: number;
  }) => {
    const effectiveDuration = options?.duration ?? selectedDurationRef.current;
    const effectiveDotted = options?.dotted ?? isDottedRef.current;
    const alter = options?.alter ?? writtenAccidentalToAlter(selectedAccidentalRef.current);
    const forceChord = options?.asChord ?? false;
    const insertAtCursor = options?.insertAtCursor ?? false;
    const targetNote = options?.target
      ?? (insertAtCursor && noteInputModeRef.current
        ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
        : (selectedNoteRef.current ?? selectedNote));
    if (!targetNote) return;
    const selectedTiming = resolveEventTimingFromDocument(coreDocument, {
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    });
    const resolvedTarget = resolveKeyboardEditTarget({
      anchor: {
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: targetNote.voiceId,
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
      },
      pitch: {
        step,
        octave,
        alter,
        ...(options?.drumKey != null ? { drumKey: options.drumKey } : {}),
      },
      entryMode: entryModeRef.current,
      noteInputMode: noteInputModeRef.current,
      chordInputMode: chordInputModeRef.current,
      selectedVoice: storedInputVoiceAt(targetNote),
      selectedTiming: selectedTiming ? {
        timestampNum: selectedTiming.timestampNum,
        timestampDen: selectedTiming.timestampDen,
        durationDivisions: selectedTiming.durationDivisions,
      } : null,
      forceChord,
      insertAtCursor,
    });
    if (!resolvedTarget) return;
    if (options?.movesMusic) resolvedTarget.preserveOverflow = true;
    dbg.editor(
      `insertNote ${step}${octave} mode=${resolvedTarget.mode}`
      + ` dur=${DURATION_TYPE_MAP[effectiveDuration]} dotted=${effectiveDotted}`
      + ` voice=${resolvedTarget.voiceId}`
      + ` @m.${resolvedTarget.measureNumber} ${resolvedTarget.timestampNum}/${resolvedTarget.timestampDen}`,
    );
    setSelectedDurationLive(effectiveDuration);
    setIsDottedLive(effectiveDotted);
    commitResolvedNoteEntry({
      target: resolvedTarget,
      duration: effectiveDuration,
      dotted: effectiveDotted,
      label: 'insertNote',
      advanceFrom: targetNote,
      writtenAccidental: options?.writtenAccidental,
      notehead: options?.notehead ?? (leadsheetModeRef.current ? 'slash' : undefined),
      stem: options?.stem ?? (leadsheetModeRef.current ? 'none' : undefined),
      guitar: options?.guitar,
    });
  }, [commitResolvedNoteEntry, coreDocument, resolveEventTimingFromDocument, selectedNote, setIsDottedLive, setSelectedDurationLive]);

  const addIntervalAbove = useCallback((interval: DiatonicIntervalNumber, below = false) => {
    const targetNote = noteInputModeRef.current
      ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
      : (selectedNoteRef.current ?? selectedNote);
    if (!targetNote || targetNote.isRest) return;
    const chosen = noteInputModeRef.current ? [] : selectedNotesRef.current.filter((note) => !note.isRest);
    if (chosen.length > 1) {
      // As in MuseScore each selected note gets its own; of a chord the outer one of that side.
      const outer = new Map<string, SelectedNote>();
      const heightOf = (note: SelectedNote) => note.octave * 7 + 'CDEFGAB'.indexOf(note.step);
      for (const note of chosen) {
        const at = [note.corePartId, note.staffIndex, note.measureNumber, note.voiceId, note.timestampNum / note.timestampDen].join(':');
        const other = outer.get(at);
        if (!other || (below ? heightOf(note) < heightOf(other) : heightOf(note) > heightOf(other))) outer.set(at, note);
      }
      const commands = [...outer.values()].map((note): ScoreCommand => {
        const keyFifths = resolveKeyFifthsAtMeasure(coreDocument, { measureNumber: note.measureNumber, staffIndex: note.staffIndex, partId: note.corePartId });
        const pitch = resolveDiatonicIntervalAbove(note, interval, keyFifths, below);
        return {
          type: 'insertNoteAt', coreMeasureId: note.coreMeasureId, corePartId: note.corePartId, measureNumber: note.measureNumber, staffIndex: note.staffIndex, voiceId: note.voiceId,
          timestampNum: note.timestampNum, timestampDen: note.timestampDen, step: pitch.step, octave: pitch.octave, alter: pitch.alter,
          durationType: note.durationType ?? 'quarter', isDotted: note.isDotted, asChord: true,
        };
      });
      if (applyEditorCommands(commands).xml !== xml) onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNoteRef.current, selectedNotesRef.current) });
      return;
    }
    const keyFifths = resolveKeyFifthsAtMeasure(coreDocument, {
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      partId: targetNote.corePartId,
    });
    const pitch = resolveDiatonicIntervalAbove(targetNote, interval, keyFifths, below);
    const cursor = selectedNoteRef.current ?? selectedNote;
    insertNote(pitch.step, pitch.octave, { alter: pitch.alter, asChord: true, target: targetNote });
    // As with Shift and a letter: the tone joins the note just entered, and the input goes on where it was.
    if (noteInputModeRef.current && cursor && !selectedNotesPositionallyEqual(cursor, targetNote)) {
      selectSingleNote(cursor, { visualOnly: false, text: null, measureNumber: cursor.measureNumber, staffIndex: cursor.staffIndex });
    }
  }, [applyEditorCommands, coreDocument, insertNote, onApplyCommands, selectSingleNote, selectedNote, xml]);

  /**
   * One more tone for the note or chord entered last, as Shift and a letter add it: the input goes on
   * where it was. False when there is nothing to add it to.
   */
  const addToneToLastEntry = useCallback((pitch: Pick<PreparedDurationPitch, 'step' | 'octave' | 'alter' | 'writtenAccidental'> & { drumKey?: number }) => {
    const entered = lastNoteInputRef.current;
    if (!noteInputModeRef.current || !entered || entered.isRest) return false;
    const cursor = selectedNoteRef.current;
    insertNote(pitch.step, pitch.octave, { alter: pitch.alter, writtenAccidental: pitch.writtenAccidental, drumKey: pitch.drumKey, asChord: true, target: entered });
    if (cursor && !selectedNotesPositionallyEqual(cursor, entered)) {
      selectSingleNote(cursor, { visualOnly: false, text: null, measureNumber: cursor.measureNumber, staffIndex: cursor.staffIndex });
    }
    return true;
  }, [insertNote, selectSingleNote]);

  const insertMidiChord = useCallback((keys: Array<MidiPitch & { drumKey?: number }>, inputOptions?: {
    duration?: NoteDuration;
    dotted?: boolean;
    addToMatchingChord?: boolean;
    insertAtCursor?: boolean;
    advanceCursor?: boolean;
    /** The entered note, not the place after it, is the last entry: for a tone that joins it and for taking it back. */
    anchorOnEntered?: boolean;
  }) => {
    if (!noteInputModeRef.current) return false;
    // On a drum staff a key of the keyboard, or a pad of an electronic set, is its General MIDI drum.
    const place = selectedNoteRef.current ?? lastNoteInputRef.current ?? selectedNote;
    const inputPitches = place && drumStaffAt(coreDocument, place)
      ? keys.flatMap((key) => {
        const sound = drumSound(key.drumKey ?? key.midi);
        const drum = sound && drumPitchAt(coreDocument, place, { step: sound.at[0]!, octave: Number(sound.at.slice(1)), drumKey: sound.key });
        return drum ? [{ midi: sound.key, ...drum }] : [];
      })
      : keys;
    let pitches: Array<MidiPitch & { drumKey?: number }> = [...new Map(inputPitches.map((pitch) => [pitch.midi, pitch])).values()]
      .sort((left, right) => left.midi - right.midi);
    if (pitches.length === 0) return false;
    if (inputByDurationModeRef.current && !inputOptions) {
      setPreparedDurationRestLive(false);
      setPreparedDurationPitchesLive(pitches);
      return true;
    }

    // The input cursor is the target. After a typed letter the last input is the note just
    // entered (its octave reference), not the cursor, so a MIDI key or an M-mode commit that
    // followed it used to replace that note.
    const targetNote = selectedNoteRef.current ?? lastNoteInputRef.current ?? selectedNote;
    if (!targetNote) return false;
    const lastEntered = inputOptions?.advanceCursor !== false ? beyondScoreCursor() : null;
    if (lastEntered) {
      return enterBeyondScore(lastEntered, pitches, {
        duration: inputOptions?.duration ?? selectedDurationRef.current,
        dotted: inputOptions?.dotted ?? isDottedRef.current,
      });
    }
    const selectedTiming = resolveEventTimingFromDocument(coreDocument, {
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    });
    const duration = inputOptions?.duration ?? selectedDurationRef.current;
    const dotted = inputOptions?.dotted ?? isDottedRef.current;
    const durationType = DURATION_TYPE_MAP[duration];
    const initialPitch = pitches[0]!;
    let firstTarget = resolveKeyboardEditTarget({
      anchor: {
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: targetNote.voiceId,
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
      },
      pitch: initialPitch,
      entryMode: entryModeRef.current,
      noteInputMode: true,
      chordInputMode: false,
      selectedVoice: storedInputVoiceAt(targetNote),
      selectedTiming: selectedTiming ? {
        timestampNum: selectedTiming.timestampNum,
        timestampDen: selectedTiming.timestampDen,
        durationDivisions: selectedTiming.durationDivisions,
      } : null,
      insertAtCursor: inputOptions?.insertAtCursor,
    });
    if (!firstTarget) return false;

    const existingAtTarget = findEventReference(coreDocument, {
      coreMeasureId: firstTarget.measureId,
      corePartId: firstTarget.corePartId,
      measureNumber: firstTarget.measureNumber,
      staffIndex: firstTarget.staffIndex,
      voiceId: firstTarget.voiceId,
      timestampNum: firstTarget.timestampNum,
      timestampDen: firstTarget.timestampDen,
    })?.event ?? null;
    if (
      inputOptions?.addToMatchingChord
      && existingAtTarget?.kind === 'note'
      && existingAtTarget.durationType === durationType
      && Boolean(existingAtTarget.isDotted) === dotted
    ) {
      const matchingTarget = firstTarget;
      const existingMidis = new Set(getSimultaneousPitchedNotes(coreDocument, {
        ...targetNote,
        voiceId: matchingTarget.voiceId,
        timestampNum: matchingTarget.timestampNum,
        timestampDen: matchingTarget.timestampDen,
      }).filter((note) => note.voiceId === matchingTarget.voiceId).map((note) => (
        prepareDurationPitch({ step: note.step, octave: note.octave, alter: note.alter }).midi
      )));
      pitches = pitches.filter((pitch) => !existingMidis.has(pitch.midi));
      if (pitches.length === 0) return false;
      firstTarget = {
        ...firstTarget,
        mode: 'chord',
        step: pitches[0]!.step,
        octave: pitches[0]!.octave,
        alter: pitches[0]!.alter,
        relativeAfterTimestampNum: undefined,
        relativeAfterTimestampDen: undefined,
        existingEventKind: 'note',
        existingEventStartsAtTarget: true,
        diagnostics: [...firstTarget.diagnostics, 'input-by-duration-matching-chord'],
      };
    }
    const firstPitch = pitches[0]!;
    const inspected = inspectResolvedEditTarget({
      coreDocument,
      target: firstTarget,
      durationType,
      isDotted: dotted,
    });
    // The keys of the touch piano and a MIDI keyboard write what the letters write: a value longer
    // than the rest of the bar goes on in the next one, and one longer than the note at the cursor
    // overwrites the music that follows.
    const reason = String(inspected.rejectionReason ?? '');
    const enteredPitches = pitches.map((pitch) => ({
      step: pitch.step, octave: pitch.octave, alter: pitch.alter,
      ...(pitch.drumKey != null ? { drumKey: pitch.drumKey } : {}),
      ...((pitch as PreparedDurationPitch).writtenAccidental ? { writtenAccidental: (pitch as PreparedDurationPitch).writtenAccidental } : {}),
    }));
    const otherValueInTuplet = firstTarget.mode === 'replace' && existingAtTarget
      && (existingAtTarget.durationType !== durationType || Boolean(existingAtTarget.isDotted) !== dotted)
      ? buildTupletValue(coreDocument, firstTarget, durationType, dotted, enteredPitches)
      : null;
    const fitted = (!inspected.target || otherValueInTuplet) && inputOptions?.advanceCursor !== false && (() => {
      if (otherValueInTuplet) return otherValueInTuplet;
      if (reason === 'overflow-rejected' && (firstTarget.mode === 'replace' || firstTarget.diagnostics.includes('keyboard-cross-voice-cursor'))) {
        return buildBarlineSplit(coreDocument, firstTarget, durationType, dotted, enteredPitches);
      }
      if (!writesOverMusic(reason) || firstTarget.mode !== 'replace' || !existingAtTarget
        || existingAtTarget.voiceId !== firstTarget.voiceId
        || !timestampsEqual(existingAtTarget.timestampNum, existingAtTarget.timestampDen, firstTarget.timestampNum, firstTarget.timestampDen)) return null;
      const lastSlot = {
        coreMeasureId: firstTarget.measureId ?? null,
        corePartId: firstTarget.corePartId ?? null,
        measureNumber: firstTarget.measureNumber,
        staffIndex: firstTarget.staffIndex,
        voiceId: firstTarget.voiceId,
        timestampNum: firstTarget.timestampNum,
        timestampDen: firstTarget.timestampDen,
      };
      const commands: ScoreCommand[] = [
        { type: 'replaceWithRest', coreEntityId: existingAtTarget.id, ...lastSlot, durationType, isDotted: dotted },
        ...enteredPitches.map((pitch, index) => ({
          type: 'insertNoteAt' as const, ...lastSlot, ...pitch, durationType, isDotted: dotted, asChord: index > 0, preserveOverflow: false,
        })),
      ];
      return { commands, lastSlot };
    })();
    if (fitted) {
      const fittedNext = applyEditorCommands(fitted.commands);
      if (fittedNext.xml !== xml && !fittedNext.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) {
        return commitNoteInputUpdate(fitted.commands, fittedNext.coreDocument, fitted.lastSlot, targetNote, {
          isRest: false, step: firstPitch.step, octave: firstPitch.octave, alter: firstPitch.alter,
        }, {
          advanceCursor: true,
          useAdvancedSelectionAsInputAnchor: !inputOptions?.anchorOnEntered,
          enteredValue: { duration, dotted },
        });
      }
    }
    if (!inspected.target) {
      warnRejectedEdit('insertMidiChord', {
        rejectionReason: inspected.rejectionReason,
        diagnostics: inspected.diagnostics,
        target: firstTarget,
      });
      return false;
    }

    const validatedTarget = inspected.target;
    const commands = buildNoteEntryCommitCommands({
      target: validatedTarget,
      durationType,
      isDotted: dotted,
      existingEventKind: validatedTarget.existingEventKind ?? null,
      existingIsCue: isCueAt(coreDocument, validatedTarget),
      preserveOverflow: Boolean(validatedTarget.preserveOverflow),
      writtenAccidental: (firstPitch as PreparedDurationPitch).writtenAccidental,
    });
    for (const pitch of pitches.slice(1)) {
      commands.push(...buildNoteEntryCommitCommands({
        target: {
          ...validatedTarget,
          mode: 'chord',
          step: pitch.step,
          octave: pitch.octave,
          alter: pitch.alter,
          drumKey: pitch.drumKey,
          relativeAfterTimestampNum: undefined,
          relativeAfterTimestampDen: undefined,
          existingEventKind: 'note',
          existingEventStartsAtTarget: true,
          diagnostics: [...validatedTarget.diagnostics, 'midi-simultaneous-chord'],
        },
        durationType,
        isDotted: dotted,
        existingEventKind: 'note',
        writtenAccidental: (pitch as PreparedDurationPitch).writtenAccidental,
      }));
    }

    const next = applyEditorCommands(commands);
    if (!next.appliedCommands.length || next.diagnostics.some(d => d.code.endsWith('_rejected'))) {
      return false;
    }

    warnPostCommitDiagnostics(
      'insertMidiChord',
      validateScoreDocument(coreDocument),
      next.diagnostics,
      validatedTarget,
      commands,
    );
    return commitNoteInputUpdate(
      commands,
      next.xml === xml ? coreDocument : next.coreDocument,
      toResolvedEditLocator(validatedTarget),
      targetNote,
      {
        isRest: false,
        step: firstPitch.step,
        octave: firstPitch.octave,
        alter: firstPitch.alter,
      },
      {
        advanceCursor: inputOptions?.advanceCursor !== false,
        useAdvancedSelectionAsInputAnchor: inputOptions?.advanceCursor !== false && !inputOptions?.anchorOnEntered,
        enteredValue: { duration, dotted },
        // Confirming the pitch already at this onset is still a performed MIDI
        // input. Advance/audition it without inventing an Undo transaction.
        skipHistory: next.xml === xml,
      },
    );
  }, [applyEditorCommands, beyondScoreCursor, commitNoteInputUpdate, coreDocument, enterBeyondScore, resolveEventTimingFromDocument, selectedNote, setPreparedDurationPitchesLive, setPreparedDurationRestLive, warnNoOpEdit, warnRejectedEdit, xml]);

  const commitPreparedDurationPitches = useCallback((duration: NoteDuration) => {
    const pitches = preparedDurationPitchesRef.current;
    if (!inputByDurationModeRef.current || pitches.length === 0) return false;
    const anchor = selectedNoteRef.current ?? lastNoteInputRef.current ?? selectedNote;
    const committed = insertMidiChord(pitches, {
      duration,
      dotted: isDottedRef.current,
      addToMatchingChord: true,
      insertAtCursor: Boolean(anchor && storedInputVoiceAt(anchor) !== anchor.voiceId),
    });
    if (committed) {
      writtenByDurationRef.current = anchor && { place: anchor, cursor: selectedNoteRef.current };
      setSelectedDurationLive(duration);
      setSelectedAccidentalLive(null);
    }
    return committed;
  }, [insertMidiChord, selectedNote, setSelectedAccidentalLive, setSelectedDurationLive]);

  const insertTiedNote = useCallback(() => {
    if (!noteInputModeRef.current) return false;
    const visibleSelection = selectedNoteRef.current ?? selectedNote;
    const sourceAnchor = lastNoteInputRef.current ?? visibleSelection;
    if (!sourceAnchor || sourceAnchor.isRest) return false;

    // Grace notes share the onset of their main note but are not part of its chord.
    const graceEventIds = new Set((coreDocument?.graceNotes ?? []).map((entry) => entry.eventId));
    const sourceChord = getSimultaneousPitchedNotes(coreDocument, sourceAnchor)
      .filter((note) => note.voiceId === sourceAnchor.voiceId)
      .filter((note) => !note.coreEntityId || !graceEventIds.has(note.coreEntityId))
      .sort((left, right) => (
        diatonicPitchIndex(left.step, left.octave) - diatonicPitchIndex(right.step, right.octave)
        || left.alter - right.alter
      ));
    if (sourceChord.length === 0) return false;

    const sourceTieCommands: ScoreCommand[] = [];
    sourceChord.forEach((pitch) => {
      const sourceEvent = findEventReference(coreDocument, pitch)?.event;
      if (sourceEvent?.kind === 'note' && !sourceEvent.tieStart) {
        sourceTieCommands.push({
          type: 'toggleTie',
          coreEntityId: pitch.coreEntityId ?? null,
          coreMeasureId: pitch.coreMeasureId ?? null,
          corePartId: pitch.corePartId ?? null,
          step: pitch.step,
          octave: pitch.octave,
          alter: pitch.alter,
          measureNumber: pitch.measureNumber,
          staffIndex: pitch.staffIndex,
          voiceId: pitch.voiceId,
          timestampNum: pitch.timestampNum,
          timestampDen: pitch.timestampDen,
        });
      }
    });

    const selectedIsNextSlot = Boolean(
      visibleSelection
      && isLocalNoteInputAdvance(sourceAnchor, visibleSelection),
    );
    const targetAnchor = selectedIsNextSlot
      ? visibleSelection
      : findNextRhythmicSelection(coreDocument, sourceAnchor);
    if (!targetAnchor || !isLocalNoteInputAdvance(sourceAnchor, targetAnchor)) {
      // MuseScore EditTie::cmdAddTie: past the end of the score `T` appends a bar and ties into it.
      const atEnd = beyondScoreCursor();
      if (!targetAnchor && atEnd && sameRhythmicPosition(atEnd, sourceAnchor)) {
        return enterBeyondScore(
          atEnd,
          sourceChord.map((pitch) => ({ step: pitch.step, octave: pitch.octave, alter: pitch.alter, drumKey: pitch.drumKey })),
          undefined,
          sourceTieCommands,
        );
      }
      warnRejectedEdit('insertTiedNote', {
        rejectionReason: 'next-rhythmic-slot-missing',
        source: sourceAnchor,
      });
      return false;
    }

    const durationType = DURATION_TYPE_MAP[selectedDurationRef.current];
    const dotted = isDottedRef.current;
    const firstPitch = sourceChord[0]!;
    // A second voice may have nothing in the next bar yet: the note is written there, nothing is replaced.
    const isNewInBar = targetAnchor.voiceId !== sourceAnchor.voiceId && !findEventReference(coreDocument, { ...targetAnchor, coreEntityId: null, voiceId: sourceAnchor.voiceId });
    const target: ResolvedEditTarget = {
      source: 'keyboard',
      mode: isNewInBar ? 'insert' : 'replace',
      measureId: targetAnchor.coreMeasureId ?? null,
      corePartId: targetAnchor.corePartId ?? null,
      measureNumber: targetAnchor.measureNumber,
      staffIndex: targetAnchor.staffIndex,
      voiceId: sourceAnchor.voiceId,
      timestampNum: targetAnchor.timestampNum,
      timestampDen: targetAnchor.timestampDen,
      ratio: targetAnchor.timestampNum / Math.max(targetAnchor.timestampDen, 1),
      domX: null,
      step: firstPitch.step,
      octave: firstPitch.octave,
      alter: firstPitch.alter,
      diagnostics: ['tied-note-input', 'tied-chord-replace'],
    };
    const inspected = inspectResolvedEditTarget({
      coreDocument,
      target,
      durationType,
      isDotted: dotted,
    });
    if (!inspected.target) {
      warnRejectedEdit('insertTiedNote', {
        rejectionReason: inspected.rejectionReason,
        diagnostics: inspected.diagnostics,
        target,
      });
      return false;
    }

    const validatedTarget = inspected.target;
    const targetLocator = toResolvedEditLocator(validatedTarget);
    // The tied note lands on a tuplet unit of the armed value: write it into the unit, so the tuplet
    // keeps its ratio (the plain value of that name is longer than the unit).
    const targetSlot = findEventReference(coreDocument, {
      coreMeasureId: validatedTarget.measureId ?? null,
      corePartId: validatedTarget.corePartId ?? null,
      measureNumber: validatedTarget.measureNumber,
      staffIndex: validatedTarget.staffIndex,
      voiceId: validatedTarget.voiceId,
      timestampNum: validatedTarget.timestampNum,
      timestampDen: validatedTarget.timestampDen,
    })?.event ?? null;
    const targetIsTupletUnit = Boolean(
      targetSlot
      && coreDocument?.tuplets.some((tuplet) => tuplet.eventIds.includes(targetSlot.id))
      && targetSlot.durationType === durationType
      && Boolean(targetSlot.isDotted) === dotted,
    );
    const commands: ScoreCommand[] = targetIsTupletUnit && targetSlot ? sourceChord.map((pitch, index) => ({
      type: 'editTupletUnit' as const,
      action: index > 0 ? 'chord' as const : 'pitch' as const,
      step: pitch.step,
      alter: pitch.alter,
      octave: pitch.octave,
      coreEntityId: targetSlot.id,
      coreMeasureId: validatedTarget.measureId ?? null,
      corePartId: validatedTarget.corePartId ?? null,
      measureNumber: validatedTarget.measureNumber,
      staffIndex: validatedTarget.staffIndex,
      voiceId: targetSlot.voiceId,
      timestampNum: targetSlot.timestampNum,
      timestampDen: targetSlot.timestampDen,
    })) : isNewInBar ? [] : [{
      type: 'replaceWithRest',
      coreEntityId: targetAnchor.coreEntityId ?? null,
      coreMeasureId: targetAnchor.coreMeasureId ?? null,
      corePartId: targetAnchor.corePartId ?? null,
      measureNumber: validatedTarget.measureNumber,
      staffIndex: validatedTarget.staffIndex,
      voiceId: validatedTarget.voiceId,
      timestampNum: validatedTarget.timestampNum,
      timestampDen: validatedTarget.timestampDen,
      durationType,
      isDotted: dotted,
    }];
    if (!targetIsTupletUnit) sourceChord.forEach((pitch, index) => {
      commands.push({
        type: 'insertNoteAt',
        coreMeasureId: validatedTarget.measureId,
        corePartId: validatedTarget.corePartId,
        measureNumber: validatedTarget.measureNumber,
        staffIndex: validatedTarget.staffIndex,
        voiceId: validatedTarget.voiceId,
        timestampNum: validatedTarget.timestampNum,
        timestampDen: validatedTarget.timestampDen,
        step: pitch.step,
        octave: pitch.octave,
        alter: pitch.alter,
        durationType,
        isDotted: dotted,
        asChord: index > 0,
        preserveOverflow: false,
        guitar: pitch.guitar,
        ...(pitch.drumKey != null ? { drumKey: pitch.drumKey } : {}),
      });
    });
    commands.push(...sourceTieCommands);

    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('insertTiedNote', commands[0]!);
      return false;
    }
    warnPostCommitDiagnostics(
      'insertTiedNote',
      validateScoreDocument(coreDocument),
      next.diagnostics,
      validatedTarget,
      commands,
    );
    commitNoteInputUpdate(
      commands,
      next.coreDocument,
      targetLocator,
      targetAnchor,
      {
        isRest: false,
        step: firstPitch.step,
        octave: firstPitch.octave,
        alter: firstPitch.alter,
      },
    );
    return true;
  }, [applyEditorCommands, beyondScoreCursor, commitNoteInputUpdate, coreDocument, enterBeyondScore, selectedNote, warnNoOpEdit, warnRejectedEdit, xml]);

  // The tablature under the cursor, or the only one of the score, says how its strings are tuned.
  const tabPart = partOfNote(selectedNote);
  const scoreTuning = useMemo(() => tuningOfPart(tabPart), [tabPart]);
  const scoreTuningKey = scoreTuning ? `${tabPart?.id} ${scoreTuning.label}` : '';
  useEffect(() => {
    if (!scoreTuning) return;
    setSelectedGuitarTuningLive(scoreTuning.id);
    if (!scoreTuning.strings.some((entry) => entry.string === selectedGuitarStringRef.current)) setSelectedGuitarStringLive(1);
  }, [scoreTuningKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const guitarTuning = useMemo(() => tuningForPart(tabPart, selectedGuitarTuning), [selectedGuitarTuning, tabPart]);
  const chooseGuitarTuning = useCallback((tuningId: GuitarTuningId) => {
    if (tuningId === 'score') return;
    const tuning = resolveGuitarTuning(tuningId);
    const hasTab = tabPart?.staves.some((staff) => staff.measures.some((measure) => measure.attributes.some((attribute) => (
      attribute.clefs.some((clef) => clef.staffIndex === staff.staffIndex && clef.sign?.toUpperCase() === 'TAB')
    ))));
    if (tabPart && hasTab) {
      const command: ScoreCommand = { type: 'setTabTuning', partId: tabPart.sourcePartId, strings: openStringsOf(tuning) };
      const next = applyEditorCommands([command]);
      if (next.xml === xml) return;
      const anchor = selectedNoteRef.current ?? selectedNote;
      onApplyCommands([command], { selectionAnchor: anchor ? toSelectionAnchor(anchor, selectedNotesRef.current) : null });
    }
    setSelectedGuitarTuningLive(tuning.id);
  }, [applyEditorCommands, onApplyCommands, selectedNote, setSelectedGuitarTuningLive, tabPart, xml]);

  const insertGuitarFret = useCallback((string: GuitarStringNumber, fret: number, tuningId = selectedGuitarTuningRef.current) => {
    const tuning = tuningForPart(partOfNote(selectedNoteRef.current ?? selectedNote), tuningId);
    if (!tuning.strings.some((entry) => entry.string === string)) return;
    const pitch: GuitarFretPitch = resolveGuitarFretPitch(string, fret, tuning);
    const targetNote = selectedNoteRef.current ?? selectedNote;
    const replaceSelectedTabNote = Boolean(targetNote && !targetNote.isRest && targetNote.guitar);
    const preservedTechniques = (!noteInputModeRef.current || replaceSelectedTabNote) && targetNote && !targetNote.isRest
      ? targetNote.guitar?.techniques
      : undefined;
    setSelectedGuitarStringLive(string);
    setSelectedGuitarFretLive(pitch.fret);
    setSelectedGuitarTuningLive(tuning.id);
    setGuitarFretBufferLive('');
    setGuitarInputModeLive(true);
    if (replaceSelectedTabNote && targetNote && !targetNote.isRest && targetNote.guitar) {
      const commands: ScoreCommand[] = [{
        type: 'setGuitarFret',
        coreEntityId: targetNote.coreEntityId ?? null,
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
        step: targetNote.step,
        octave: targetNote.octave,
        alter: targetNote.alter,
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: targetNote.voiceId,
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
        string,
        fret: pitch.fret,
        tuning: tuning.id,
        techniques: preservedTechniques,
      }];
      const next = applyEditorCommands(commands);
      if (next.xml === xml) {
        warnNoOpEdit('insertGuitarFret', commands[0]!);
        return;
      }
      onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(targetNote, selectedNotesRef.current) });
      const updated = {
        ...targetNote,
        step: pitch.step,
        octave: pitch.octave,
        alter: pitch.alter,
        guitar: {
          ...targetNote.guitar,
          string,
          fret: pitch.fret,
          tuning: tuning.id,
          techniques: preservedTechniques,
        },
      };
      setSelectedNoteLive(updated);
      selectedNotesRef.current = selectedNotesRef.current.length > 0
        ? selectedNotesRef.current.map((note) => selectedNotesEqual(note, targetNote) ? updated : note)
        : [updated];
      setSelectedNotes(selectedNotesRef.current);
      lastSelectedRef.current = updated;
      return;
    }
    insertNote(pitch.step, pitch.octave, {
      alter: pitch.alter,
      insertAtCursor: noteInputModeRef.current && !replaceSelectedTabNote,
      guitar: {
        string,
        fret: pitch.fret,
        tuning: tuning.id,
        techniques: preservedTechniques,
      },
    });
  }, [applyEditorCommands, insertNote, onApplyCommands, partOfNote, selectedNote, setGuitarFretBufferLive, setGuitarInputModeLive, setSelectedGuitarFretLive, setSelectedGuitarStringLive, setSelectedGuitarTuningLive, setSelectedNoteLive, warnNoOpEdit, xml]);

  const setGuitarFretAtNote = useCallback((targetNote: SelectedNote, fret: number, tuningId?: GuitarTuningId) => {
    if (!targetNote.guitar || targetNote.isRest) return;
    const tuning = tuningForPart(partOfNote(targetNote), targetNote.guitar.tuning ?? tuningId ?? selectedGuitarTuningRef.current);
    const commandTuning = targetNote.guitar.tuning || tuningId ? tuning.id : undefined;
    const pitch = resolveGuitarFretPitch(targetNote.guitar.string, fret, tuning);
    const commands: ScoreCommand[] = [{
      type: 'setGuitarFret',
      coreEntityId: targetNote.coreEntityId ?? null,
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      step: targetNote.step,
      octave: targetNote.octave,
      alter: targetNote.alter,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
      string: targetNote.guitar.string,
      fret: pitch.fret,
      tuning: commandTuning,
      techniques: targetNote.guitar.techniques,
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('setGuitarFret', commands[0]!);
      return;
    }
    setSelectedGuitarStringLive(targetNote.guitar.string);
    setSelectedGuitarFretLive(pitch.fret);
    setSelectedGuitarTuningLive(tuning.id);
    setGuitarFretBufferLive('');
    setGuitarInputModeLive(true);
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(targetNote, selectedNotesRef.current) });
    const updated = {
      ...targetNote,
      step: pitch.step,
      octave: pitch.octave,
      alter: pitch.alter,
      guitar: {
        ...targetNote.guitar,
        string: targetNote.guitar.string,
        fret: pitch.fret,
        tuning: commandTuning,
        techniques: targetNote.guitar.techniques,
      },
    };
    if (selectedNoteRef.current && selectedNotesEqual(selectedNoteRef.current, targetNote)) {
      setSelectedNoteLive(updated);
      const updatedSelection = selectedNotesRef.current.length > 0
        ? selectedNotesRef.current.map((note) => selectedNotesEqual(note, targetNote) ? updated : note)
        : [updated];
      selectedNotesRef.current = updatedSelection;
      setSelectedNotes(updatedSelection);
      lastSelectedRef.current = updated;
    }
  }, [
    applyEditorCommands,
    onApplyCommands,
    partOfNote,
    setSelectedNoteLive,
    setGuitarFretBufferLive,
    setGuitarInputModeLive,
    setSelectedGuitarFretLive,
    setSelectedGuitarStringLive,
    setSelectedGuitarTuningLive,
    warnNoOpEdit,
    xml,
  ]);

  const toggleGuitarTechnique = useCallback((technique: GuitarTechniqueKind) => {
    const targetNote = selectedNoteRef.current ?? selectedNote;
    if (!targetNote || targetNote.isRest) return;
    const commands: ScoreCommand[] = [{
      type: 'toggleGuitarTechnique',
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
      technique,
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleGuitarTechnique', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(targetNote, selectedNotesRef.current) });
  }, [applyEditorCommands, onApplyCommands, selectedNote, warnNoOpEdit, xml]);

  const insertSlash = useCallback(() => {
    const targetNote = selectedNoteRef.current ?? selectedNote;
    if (!targetNote) return;
    insertNote(targetNote.step || 'C', targetNote.octave || 4, {
      insertAtCursor: noteInputModeRef.current,
      notehead: 'slash',
    });
  }, [insertNote, selectedNote]);

  const setHarmonyAtSelection = useCallback((value: string, targetOverride?: SelectedNote | null) => {
    const chord = value.trim();
    const targetNote = targetOverride ?? selectedNoteRef.current ?? selectedNote;
    if (!targetNote || !chord) return false;
    const problem = chordSymbolProblem(chord);
    if (problem) { setEditorError(problem); return false; }
    const commands: ScoreCommand[] = [{
      type: 'setHarmonyAt',
      value: chord,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('setHarmonyAtSelection', commands[0]!, {
        diagnostics: next.diagnostics,
        appliedCommands: next.appliedCommands,
      });
      return false;
    }
    onApplyCommands(commands, { selectionAnchor: noteInputModeRef.current ? null : toSelectionAnchor(targetNote, selectedNotesRef.current) });
    return true;
  }, [applyEditorCommands, onApplyCommands, selectedNote, warnNoOpEdit, xml]);

  /**
   * Commit the commands of the inline-entry popover as one Undo step. The selection (or the input
   * cursor) stays where it is. Returns the reason when the score does not accept them.
   */
  const applyInlineEntryCommands = useCallback((commands: ScoreCommand[]): { ok: boolean; message?: string } => {
    if (commands.length === 0) return { ok: true };
    const prepared = prepareDocumentCommands({ xml, coreDocument }, commands);
    const rejection = prepared.result.diagnostics.find((diagnostic) => diagnostic.code.endsWith('_rejected'));
    if (rejection) return { ok: false, message: rejection.message };
    // A barline or a syllable that is there already is what was asked for: every new score ends with a final barline.
    if (prepared.result.xml === xml && commands.every((command) => command.type === 'setBarline' || command.type === 'setLyricLine')) return { ok: true };
    if (prepared.result.xml === xml) return { ok: false, message: 'Nothing changed.' };
    preparedCommandsRef.current = prepared;
    const target = selectedNoteRef.current ?? selectedNote;
    const applied = onApplyCommands(commands, {
      selectionAnchor: noteInputModeRef.current || !target ? null : toSelectionAnchor(target, selectedNotesRef.current),
    });
    return applied ? { ok: true } : { ok: false, message: 'The score validation did not accept this input.' };
  }, [coreDocument, onApplyCommands, selectedNote, xml]);

  /** Fills every bar of the selection with slashes, on each staff, in the voice of note input. */
  const fillSlashMeasure = useCallback(() => {
    const targetNote = selectedNoteRef.current ?? selectedNote;
    if (!targetNote) return;
    const bars = new Map<string, ScoreCommand>();
    for (const note of selectedTargets(targetNote, selectedNotesRef.current)) {
      const command: ScoreCommand = {
        type: 'fillSlashMeasure',
        corePartId: note.corePartId ?? null,
        measureNumber: note.measureNumber,
        staffIndex: note.staffIndex,
        voiceId: storedInputVoiceAt(note),
        stem: 'none',
      };
      bars.set(`${note.corePartId}:${note.staffIndex}:${note.measureNumber}`, command);
    }
    const commands = [...bars.values()];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('fillSlashMeasure', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: noteInputModeRef.current ? null : toSelectionAnchor(targetNote, selectedNotesRef.current) });
  }, [applyEditorCommands, onApplyCommands, selectedNote, warnNoOpEdit, xml]);

  const insertRest = useCallback((duration?: NoteDuration) => {
    // Callers also hand this to a button, which passes its event.
    if (typeof duration === 'string') setSelectedDurationLive(duration);
    const targetNote = selectedNoteRef.current ?? selectedNote;
    if (!targetNote) return false;
    const lastEntered = beyondScoreCursor();
    if (lastEntered) return enterBeyondScore(lastEntered, null);
    dbg.editor(`insertRest mode=${entryModeRef.current} dur=${DURATION_TYPE_MAP[selectedDurationRef.current]} dotted=${isDottedRef.current} voice=${selectedVoiceRef.current} after m.${targetNote.measureNumber} ts=${targetNote.timestampNum}/${targetNote.timestampDen}`);
    const overwriteSlot = entryModeRef.current === 'overwrite' || (noteInputModeRef.current && storedInputVoiceAt(targetNote) === targetNote.voiceId);
    const selectedDurationType = DURATION_TYPE_MAP[selectedDurationRef.current];
    const advanceFromEnteredRest = (enteredRest: SelectedNote, shouldAdvance: boolean) => {
      lastNoteInputRef.current = {
        ...enteredRest,
        durationType: enteredRest.durationType ?? selectedDurationType,
        isDotted: enteredRest.isDotted ?? isDottedRef.current,
      };
      const rawNextSelection = shouldAdvance
        ? findNextInputPosition(coreDocument, enteredRest, { duration: selectedDurationRef.current, dotted: isDottedRef.current })
        : null;
      const nextSelection = isLocalNoteInputAdvance(enteredRest, rawNextSelection)
        ? rawNextSelection
        : null;
      if (options?.onActiveNotesPreview) options.onActiveNotesPreview([]);
      else options?.onActiveNotePreview?.(enteredRest);
      const selectedAfterInput = nextSelection ?? enteredRest;
      selectSingleNote(selectedAfterInput, {
        visualOnly: false,
        text: null,
        measureNumber: selectedAfterInput.measureNumber,
        staffIndex: selectedAfterInput.staffIndex,
      });
      if (shouldAdvance && !rawNextSelection) beyondScoreRef.current = enteredRest;
    };
    const matchingRestSlot = overwriteSlot
      && targetNote.isRest
      && targetNote.durationType === selectedDurationType
      && Boolean(targetNote.isDotted) === isDottedRef.current;
    if (matchingRestSlot) {
      const positionalLocator = {
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: targetNote.voiceId,
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
      };
      const canonicalRest = resolveRecentInputFromDocument(coreDocument, {
        ...positionalLocator,
        coreEntityId: targetNote.coreEntityId ?? null,
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
      }, { isRest: true })
        ?? resolveRecentInputFromDocument(coreDocument, positionalLocator, { isRest: true })
        ?? targetNote;
      advanceFromEnteredRest(canonicalRest, noteInputModeRef.current);
      return true;
    }
    // A rest typed in another voice goes to the cursor's onset in that voice.
    const crossVoiceAtCursor = !overwriteSlot && noteInputModeRef.current && storedInputVoiceAt(targetNote) !== targetNote.voiceId;
    // A rest longer than what is left of the tuplet goes on after it, as a note does.
    const restInTuplet = overwriteSlot
      ? buildTupletValue(coreDocument, {
        source: 'keyboard', mode: 'replace', ratio: 0, domX: 0, step: 'B', octave: 4, alter: 0, diagnostics: [],
        measureId: targetNote.coreMeasureId ?? null, corePartId: targetNote.corePartId ?? null,
        measureNumber: targetNote.measureNumber, staffIndex: targetNote.staffIndex, voiceId: targetNote.voiceId,
        timestampNum: targetNote.timestampNum, timestampDen: targetNote.timestampDen,
      }, selectedDurationType, isDottedRef.current, [])
      : null;
    const commands: ScoreCommand[] = restInTuplet ? restInTuplet.commands : crossVoiceAtCursor
      ? [{
        type: 'insertRestAt',
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: storedInputVoiceAt(targetNote),
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
        durationType: selectedDurationType,
        isDotted: isDottedRef.current,
      }]
      : overwriteSlot
      ? [{
        type: 'replaceWithRest',
        coreEntityId: targetNote.coreEntityId ?? null,
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: targetNote.voiceId,
        timestampNum: targetNote.timestampNum,
        timestampDen: targetNote.timestampDen,
        durationType: selectedDurationType,
        isDotted: isDottedRef.current,
      }]
      : [{
        type: 'insertRest',
        coreMeasureId: targetNote.coreMeasureId ?? null,
        corePartId: targetNote.corePartId ?? null,
        measureNumber: targetNote.measureNumber,
        staffIndex: targetNote.staffIndex,
        voiceId: storedInputVoiceAt(targetNote),
        afterTimestampNum: targetNote.timestampNum,
        afterTimestampDen: targetNote.timestampDen,
        durationType: selectedDurationType,
        isDotted: isDottedRef.current,
      }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      if (crossVoiceAtCursor) {
        const afterSilence = findCursorAfterSilentValue(coreDocument, targetNote, storedInputVoiceAt(targetNote), { duration: selectedDurationRef.current, dotted: isDottedRef.current });
        if (afterSilence) {
          selectSingleNote(afterSilence, { visualOnly: false, text: null, measureNumber: afterSilence.measureNumber, staffIndex: afterSilence.staffIndex });
          return true;
        }
      }
      const enteredRest = overwriteSlot
        ? resolveRecentInputFromDocument(coreDocument, {
          coreEntityId: targetNote.coreEntityId ?? null,
          coreMeasureId: targetNote.coreMeasureId ?? null,
          corePartId: targetNote.corePartId ?? null,
          measureNumber: targetNote.measureNumber,
          staffIndex: targetNote.staffIndex,
          voiceId: targetNote.voiceId,
          timestampNum: targetNote.timestampNum,
          timestampDen: targetNote.timestampDen,
        }, { isRest: true })
        : null;
      const successfulNoChangeReplace = Boolean(noteInputModeRef.current && enteredRest);
      if (!successfulNoChangeReplace) warnNoOpEdit('insertRest', commands[0]!);
      if (enteredRest) advanceFromEnteredRest(enteredRest, successfulNoChangeReplace);
      return successfulNoChangeReplace;
    }
    const diagnosticTarget = {
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: overwriteSlot ? targetNote.voiceId : storedInputVoiceAt(targetNote),
    };
    warnPostCommitDiagnostics('insertRest', validateScoreDocument(coreDocument), next.diagnostics, diagnosticTarget, commands);
    const selectedTiming = resolveEventTimingFromDocument(coreDocument, {
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    });
    const enteredLocator = restInTuplet ? restInTuplet.lastSlot : {
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: overwriteSlot ? targetNote.voiceId : storedInputVoiceAt(targetNote),
      timestampNum: overwriteSlot || crossVoiceAtCursor ? targetNote.timestampNum : ((selectedTiming?.timestampNum ?? targetNote.timestampNum) + (selectedTiming?.durationDivisions ?? 1)),
      timestampDen: overwriteSlot || crossVoiceAtCursor ? targetNote.timestampDen : (selectedTiming?.timestampDen ?? targetNote.timestampDen),
    };
    const lastRest = restInTuplet && NOTE_DURATION_FROM_TYPE[restInTuplet.lastValue.type];
    commitNoteInputUpdate(commands, next.coreDocument, enteredLocator, targetNote, { isRest: true }, restInTuplet && lastRest
      ? { enteredValue: { duration: lastRest, dotted: restInTuplet.lastValue.dotted } }
      : undefined);
    return true;
  }, [applyEditorCommands, commitNoteInputUpdate, coreDocument, options, resolveEventTimingFromDocument, resolveRecentInputFromDocument, selectSingleNote, selectedNote, warnNoOpEdit, xml]);

  const prepareInputByDurationRest = useCallback(() => {
    if (!inputByDurationModeRef.current) {
      insertRest();
      return;
    }
    setPreparedDurationPitchesLive([]);
    setPreparedDurationRestLive(true);
  }, [insertRest, setPreparedDurationPitchesLive, setPreparedDurationRestLive]);

  const commitPreparedDurationInput = useCallback((duration: NoteDuration) => {
    if (!inputByDurationModeRef.current) return false;
    setSelectedDurationLive(duration);
    if (preparedDurationRestRef.current) return insertRest();
    return commitPreparedDurationPitches(duration);
  }, [commitPreparedDurationPitches, insertRest, setSelectedDurationLive]);

  const setDuration = useCallback((duration: NoteDuration) => {
    if (inputByDurationModeRef.current) {
      commitPreparedDurationInput(duration);
      return;
    }
    setDurationSelection(duration);
  }, [commitPreparedDurationInput, setDurationSelection]);

  const toggleNoteInput = useCallback(() => {
    const next = !noteInputModeRef.current;
    if (next) {
      const activeSelection = selectedNoteRef.current ?? selectedNote;
      lastNoteInputRef.current = activeSelection;
      ensureNoteInputAnchor();
      setSelectedAccidentalLive(null);
    }
    if (!next) {
      setStepInputKeyboardModeLive(false);
      setInputByDurationModeLive(false);
      // Guitar fret entry requires note input; leaving guitar mode armed
      // without it makes fret digits silently act as duration shortcuts.
      setGuitarInputModeLive(false);
    }
    setNoteInputModeLive(next);
  }, [ensureNoteInputAnchor, selectedNote, setGuitarInputModeLive, setInputByDurationModeLive, setNoteInputModeLive, setSelectedAccidentalLive, setStepInputKeyboardModeLive]);

  const toggleInputByDurationMode = useCallback(() => {
    const next = !inputByDurationModeRef.current;
    if (next) {
      const enteringNoteInput = !noteInputModeRef.current;
      const activeSelection = enteringNoteInput ? (selectedNoteRef.current ?? selectedNote) : null;
      if (enteringNoteInput) lastNoteInputRef.current = activeSelection;
      ensureNoteInputAnchor();
      setNoteInputModeLive(true);
      setStepInputKeyboardModeLive(false);
      const anchor = lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote;
      const cursor = selectedNoteRef.current ?? selectedNote ?? anchor;
      if (!preparedDurationRestRef.current && preparedDurationPitchesRef.current.length === 0) {
        const entryVoice = cursor ? storedInputVoiceAt(cursor) : selectedVoiceRef.current;
        const pitchSource = anchor && cursor && !anchor.isRest && matchesSelectionLane(anchor, { ...cursor, voiceId: entryVoice })
          ? anchor
          : cursor ? laneRegisterReference(coreDocument, cursor, entryVoice) : null;
        setPreparedDurationPitchesLive([
          prepareDurationPitch(pitchSource
            ? { step: pitchSource.step, octave: pitchSource.octave, alter: pitchSource.alter }
            : { step: 'C', octave: 4, alter: 0 }),
        ]);
      }
    }
    setInputByDurationModeLive(next);
  }, [coreDocument, ensureNoteInputAnchor, selectedNote, setInputByDurationModeLive, setNoteInputModeLive, setPreparedDurationPitchesLive, setStepInputKeyboardModeLive, storedInputVoiceAt]);

  const toggleStepInputKeyboardMode = useCallback(() => {
    const next = !stepInputKeyboardModeRef.current;
    if (next) {
      const enteringNoteInput = !noteInputModeRef.current;
      const activeSelection = enteringNoteInput ? (selectedNoteRef.current ?? selectedNote) : null;
      if (enteringNoteInput) lastNoteInputRef.current = activeSelection;
      ensureNoteInputAnchor();
      setNoteInputModeLive(true);
      setInputByDurationModeLive(false);
    }
    setStepInputKeyboardModeLive(next);
  }, [ensureNoteInputAnchor, selectedNote, setInputByDurationModeLive, setNoteInputModeLive, setStepInputKeyboardModeLive]);

  /**
   * Targets of selection commands. In MuseScore the note just entered is selected while the input
   * cursor sits after it, so articulation, grace, respell, stem and notehead keys act on that note.
   * nex-note's selection is the cursor slot; in note input with a single (cursor) selection the
   * last entered note is the target instead. Explicit range selections are kept.
   */
  const toggleArticulation = useCallback((articulation: ArticulationKind) => {
    const editTargets = resolveEditTargets();
    // Only a fermata stands over a rest too.
    const selected = selectedTargets(editTargets.note, editTargets.notes).filter((note) => articulation === 'fermata' || !note.isRest);
    const targets = oncePerChord(markedTargets(coreDocument, selected));
    if (!targets.length) return;
    dbg.editor(`toggleArticulation ${articulation} count=${targets.length}`);
    const commands = targets.map((loc) => ({ type: 'toggleArticulation' as const, articulation, ...namedGrace(coreDocument, loc), coreMeasureId: loc.coreMeasureId ?? null, corePartId: loc.corePartId ?? null, measureNumber: loc.measureNumber, staffIndex: loc.staffIndex, voiceId: loc.voiceId, timestampNum: loc.timestampNum, timestampDen: loc.timestampDen }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleArticulation', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml, resolveEditTargets]);

  /** One command for every selected note, chord by chord. `current` says what the first of them is now. */
  const changeSelectedOnsets = useCallback((name: string, build: (at: Omit<ScoreEventLocator, 'coreEntityId'>, event: TimedEvent) => ScoreCommand | null, pitchedOnly: boolean) => {
    const editTargets = resolveEditTargets();
    const seen = new Set<string>();
    const commands = selectedTargets(editTargets.note, editTargets.notes).filter((note) => !pitchedOnly || !note.isRest).flatMap((note) => {
      const grace = namedGrace(coreDocument, note);
      const key = `${note.corePartId ?? ''}:${note.staffIndex}:${note.voiceId}:${note.measureNumber}:${note.timestampNum / Math.max(note.timestampDen, 1)}:${grace.coreEntityId ?? ''}`;
      const event = coreDocument ? findEventReference(coreDocument, note)?.event : null;
      if (seen.has(key) || !event) return [];
      seen.add(key);
      const command = build({ ...grace, coreMeasureId: note.coreMeasureId ?? null, corePartId: note.corePartId ?? null, measureNumber: note.measureNumber, staffIndex: note.staffIndex, voiceId: note.voiceId, timestampNum: note.timestampNum, timestampDen: note.timestampDen }, event);
      return command ? [command] : [];
    });
    if (!commands.length) return;
    if (applyEditorCommands(commands).xml === xml) {
      warnNoOpEdit(name, commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, applyEditorCommands, coreDocument, onApplyCommands, warnNoOpEdit, xml, resolveEditTargets]);

  /** A second dot on the selected notes, or away again. */
  const toggleDoubleDot = useCallback(() => {
    let on: boolean | null = null;
    changeSelectedOnsets('changeNoteDuration', (at, event) => {
      on ??= event.dotCount !== 2;
      return { type: 'changeNoteDuration', ...at, durationType: event.durationType ?? 'quarter', isDotted: on, ...(on ? { dotCount: 2 as const } : {}) } as ScoreCommand;
    }, false);
  }, [changeSelectedOnsets]);

  /** Small notes that show what another part plays. */
  const toggleCueNotes = useCallback(() => {
    let on: boolean | null = null;
    changeSelectedOnsets('setCueNote', (at, event) => {
      on ??= !isCue(event);
      return { type: 'setCueNote', ...at, isCue: on } as ScoreCommand;
    }, true);
  }, [changeSelectedOnsets]);

  /** Takes the selected notes and rests off the paper, or puts them back when all are hidden. */
  const toggleHidden = useCallback(() => {
    const editTargets = resolveEditTargets();
    const events = selectedTargets(editTargets.note, editTargets.notes).flatMap((note) => {
      const event = coreDocument ? findEventReference(coreDocument, note)?.event : null;
      return event ? [{ note, event }] : [];
    });
    if (!events.length) return;
    const hidden = events.some(({ event }) => !event.hidden);
    const commands = events.map(({ note, event }) => ({
      type: 'setNoteHidden' as const, hidden, coreEntityId: event.id, coreMeasureId: note.coreMeasureId ?? null, corePartId: note.corePartId ?? null,
      measureNumber: note.measureNumber, staffIndex: note.staffIndex, voiceId: note.voiceId, timestampNum: note.timestampNum, timestampDen: note.timestampDen,
    }));
    if (applyEditorCommands(commands).xml === xml) {
      warnNoOpEdit('setNoteHidden', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [applyEditorCommands, coreDocument, onApplyCommands, resolveEditTargets, selectedNote, selectedNotes, warnNoOpEdit, xml]);

  /** A bend of this many semitones on the selected TAB notes; the same again takes it away. */
  const toggleBend = useCallback((semitones: number) => {
    let on: boolean | null = null;
    changeSelectedOnsets('addGuitarBend', (at, event) => {
      const guitar = event.kind === 'note' ? event.guitar : undefined;
      const bends = Boolean(guitar?.techniques?.includes('bend')) && (guitar?.bendAlter ?? 1) === semitones;
      on ??= !bends;
      return (on ? { type: 'addGuitarBend', ...at, bendSemitones: semitones } : bends ? { type: 'toggleGuitarTechnique', ...at, technique: 'bend' } : null) as ScoreCommand | null;
    }, true);
  }, [changeSelectedOnsets]);

  /** Sets an ornament, tremolo or arpeggio on the selected notes, or takes it away where all have it. */
  const toggleNoteMark = useCallback((mark: NoteMark) => {
    const editTargets = resolveEditTargets();
    const seen = new Set<string>();
    const graces = new Set((coreDocument?.graceNotes ?? []).map((grace) => grace.eventId));
    const isGrace = (note: SelectedNote) => Boolean(note.coreEntityId && graces.has(note.coreEntityId));
    const notes = selectedTargets(editTargets.note, editTargets.notes).filter((note) => !note.isRest);
    // Grace notes are meant only when nothing else is selected.
    const onlyGraces = notes.every(isGrace);
    const all = notes
      .filter((note) => onlyGraces || !isGrace(note))
      // The notes of a chord share the mark.
      .filter((note) => {
        const key = `${note.corePartId ?? ''}:${note.staffIndex}:${note.voiceId}:${note.measureNumber}:${note.timestampNum / Math.max(note.timestampDen, 1)}`;
        return !seen.has(key) && Boolean(seen.add(key));
      })
      // A line leads to the next note: several selected notes are joined among themselves.
      .filter((_, index, notes) => !mark.startsWith('glissando') || notes.length === 1 || index < notes.length - 1)
      // A trill line goes over all selected notes of its voice.
      .flatMap((note, _index, notes) => {
        if (mark !== 'trill-line') return [{ note, until: undefined }];
        const ofLane = notes.filter((other) => other.corePartId === note.corePartId && other.staffIndex === note.staffIndex && other.voiceId === note.voiceId);
        const last = ofLane[ofLane.length - 1]!;
        return ofLane[0] === note ? [{ note, until: last === note ? undefined : { measureNumber: last.measureNumber, timestampNum: last.timestampNum, timestampDen: last.timestampDen } }] : [];
      })
      .map(({ note, until }) => ({ type: 'toggleNoteMark' as const, mark, ...(until ? { until } : {}), ...(onlyGraces ? { coreEntityId: note.coreEntityId } : {}), coreMeasureId: note.coreMeasureId ?? null, corePartId: note.corePartId ?? null, measureNumber: note.measureNumber, staffIndex: note.staffIndex, voiceId: note.voiceId, timestampNum: note.timestampNum, timestampDen: note.timestampDen }));
    // Where only some of them have the mark, the others get it.
    const without = all.filter((command) => {
      const found = findEventReference(coreDocument, command);
      if (!coreDocument || found?.event.kind !== 'note') return true;
      const { event } = found;
      const chord = found.voice.events.filter((other) => other.kind === 'note' && other.timestampNum === event.timestampNum && (other.durationDivisions === 0) === (event.durationDivisions === 0));
      return !hasNoteMark(coreDocument, chord, event, mark);
    });
    const commands = without.length ? without : all;
    if (!commands.length) return;
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleNoteMark', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, applyEditorCommands, coreDocument, onApplyCommands, warnNoOpEdit, xml, resolveEditTargets]);

  /**
   * Beams by hand: a selection of notes is joined into one group, a single note to the one before it;
   * broken is before the first selected note.
   */
  const setBeam = useCallback((mode: BeamMode) => {
    const editTargets = resolveEditTargets();
    const at = (note: SelectedNote) => note.timestampNum / Math.max(note.timestampDen, 1);
    const notes = selectedTargets(editTargets.note, editTargets.notes).filter((note) => !note.isRest);
    const main = notes.filter((note) => !Object.keys(namedGrace(coreDocument, note)).length);
    if (notes.length && !main.length) { setEditorError('Short grace notes in a row are joined on their own.'); return; }
    const onsets = main
      .filter((note, index, notes) => index === 0 || note.measureNumber !== notes[index - 1]!.measureNumber || note.staffIndex !== notes[index - 1]!.staffIndex || note.voiceId !== notes[index - 1]!.voiceId || Math.abs(at(note) - at(notes[index - 1]!)) > 1e-6);
    const sameBar = (note: SelectedNote, other: SelectedNote | undefined) => other?.measureNumber === note.measureNumber && other.staffIndex === note.staffIndex && other.voiceId === note.voiceId && other.corePartId === note.corePartId;
    const targets = mode === 'none' ? onsets
      : mode === 'auto' ? onsets.filter((note, index) => !sameBar(note, onsets[index - 1]))
        : mode === 'break' ? onsets.slice(0, 1)
          : onsets.length === 1 ? onsets : onsets.filter((note, index) => sameBar(note, onsets[index - 1]) && !beamedTogether(coreDocument, onsets[index - 1]!, note));
    if (!targets.length) return;
    const commands = targets.map((note) => ({ type: 'setBeam' as const, mode, coreMeasureId: note.coreMeasureId ?? null, corePartId: note.corePartId ?? null, measureNumber: note.measureNumber, staffIndex: note.staffIndex, voiceId: note.voiceId, timestampNum: note.timestampNum, timestampDen: note.timestampDen }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) return;
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [applyEditorCommands, coreDocument, onApplyCommands, resolveEditTargets, selectedNote, selectedNotes, xml]);

  /** Something that reaches over the selection (or the note just entered), up to the end of its last note: once for each staff. */
  const addSpan = useCallback((commandOf: (span: SelectionSpan) => ScoreCommand) => {
    const editTargets = resolveEditTargets();
    const targets = [...selectedSpan(editTargets.note, editTargets.notes)].sort(compareSelectedNotes);
    const first = targets[0];
    const last = targets[targets.length - 1];
    if (!first || !last) return;
    const stop = endOfEvent(coreDocument, {
      corePartId: last.corePartId ?? null, staffIndex: last.staffIndex, voiceId: last.voiceId, measureNumber: last.measureNumber,
      coreMeasureId: last.coreMeasureId ?? null, coreEntityId: last.coreEntityId ?? null, timestampNum: last.timestampNum, timestampDen: last.timestampDen,
    });
    if (!stop) return;
    const commands = firstOfEachStaff(targets).map((staff) => commandOf({
      ...(staff.corePartId ? { corePartId: staff.corePartId } : {}),
      staffIndex: staff.staffIndex,
      startMeasureNumber: first.measureNumber,
      startTimestampNum: first.timestampNum,
      startTimestampDen: first.timestampDen,
      stopMeasureNumber: stop.measureNumber,
      stopTimestampNum: stop.timestampNum,
      stopTimestampDen: stop.timestampDen,
    }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) return;
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [applyEditorCommands, coreDocument, onApplyCommands, resolveEditTargets, selectedNote, selectedNotes, xml]);

  const addHairpin = useCallback((kind: 'crescendo' | 'diminuendo') => {
    addSpan((span) => ({ type: 'addWedge', kind, ...span, placement: 'below' }));
  }, [addSpan]);

  const addLine = useCallback((kind: PaletteLine) => {
    addSpan((span) => (kind === 'pedal'
      ? { type: 'addPedalSpan', ...span }
      : { type: 'addOttava', kind, ...span, placement: kind === '8vb' ? 'below' : 'above' }));
  }, [addSpan]);

  /** Moves one end of a line or slur; it stays the selected mark. */
  const moveSpanEnd = useCallback((mark: ScoreMark, end: SpanEnd, place: SpanPlace) => {
    const commands: ScoreCommand[] = [{
      type: 'moveSpanEnd', kind: mark.kind as Extract<ScoreCommand, { type: 'moveSpanEnd' }>['kind'], spanId: mark.directionId, end,
      measureNumber: place.measureNumber, timestampNum: place.timestampNum, timestampDen: place.timestampDen,
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) return;
    onApplyCommands(commands);
    const bar = end === 'start'
      ? next.coreDocument?.score.parts.find((part) => part.id === mark.corePartId)?.staves.find((staff) => staff.staffIndex === mark.staffIndex)?.measures.find((measure) => measure.measureNumber === place.measureNumber)
      : null;
    const visual = selectedVisualRef.current;
    if (visual?.mark) setSelectedVisualLive({ ...visual, mark: bar ? { ...mark, measureId: bar.id, measureNumber: bar.measureNumber } : mark });
  }, [applyEditorCommands, onApplyCommands, setSelectedVisualLive, xml]);

  /** Moves the end of the selected slur or line, or of the last one of a kind that begins at the selected note, by a note. */
  const moveLineEnd = useCallback((kind: string, direction: 1 | -1) => {
    const selected = selectedNoteRef.current ? null : selectedVisualRef.current?.mark;
    const note = selectedNoteRef.current;
    const staff = note && coreDocument?.score.parts.find((part) => part.id === note.corePartId)?.staves.find((entry) => entry.staffIndex === note.staffIndex);
    const spanId = selected?.directionId ?? (kind === 'slur'
      ? coreDocument?.slurs.findLast((slur) => slur.startEventId === note?.coreEntityId)?.id
      : staff && staff.measures.find((measure) => measure.measureNumber === note.measureNumber)?.directions.findLast((entry) => (
        entry.kind === 'wedge' && entry.value !== 'stop' && (entry.timestampNum ?? 0) * note.timestampDen === note.timestampNum * (entry.timestampDen ?? 1)
      ))?.id);
    if (!spanId) return false;
    const mark = selected ?? { kind, directionId: spanId, text: '', corePartId: note!.corePartId ?? '', measureId: note!.coreMeasureId ?? '', measureNumber: note!.measureNumber, staffIndex: note!.staffIndex };
    const found = spanPlaces(coreDocument, mark.kind, spanId, 'stop');
    const place = found && nextSpanPlace(found, direction);
    if (place) moveSpanEnd(mark, 'stop', place);
    return Boolean(found);
  }, [coreDocument, moveSpanEnd]);

  const setAccidentalDisplay = useCallback((cautionary: boolean, enclosure: AccidentalEnclosure) => {
    const targets = selectedTargets(selectedNote, selectedNotes)
      .filter((entry) => !entry.isRest && Boolean(entry.writtenAccidental));
    if (!targets.length) return;
    dbg.editor(`setAccidentalDisplay cautionary=${cautionary} enclosure=${enclosure} count=${targets.length}`);
    const commands = targets.map((loc) => ({
      type: 'setAccidentalDisplay' as const,
      coreEntityId: loc.coreEntityId ?? undefined,
      coreMeasureId: loc.coreMeasureId ?? undefined,
      corePartId: loc.corePartId ?? undefined,
      measureNumber: loc.measureNumber,
      staffIndex: loc.staffIndex,
      voiceId: loc.voiceId,
      timestampNum: loc.timestampNum,
      timestampDen: loc.timestampDen,
      cautionary,
      enclosure,
    }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('setAccidentalDisplay', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  const toggleStemDirection = useCallback(() => {
    const editTargets = resolveEditTargets();
    const targets = markedTargets(coreDocument, selectedTargets(editTargets.note, editTargets.notes).filter((entry) => !entry.isRest));
    if (!targets.length) return;
    dbg.editor(`toggleStemDirection count=${targets.length}`);
    const commands = targets.map((loc) => ({
      type: 'toggleStemDirection' as const,
      ...namedGrace(coreDocument, loc),
      coreMeasureId: loc.coreMeasureId ?? null,
      corePartId: loc.corePartId ?? null,
      measureNumber: loc.measureNumber,
      staffIndex: loc.staffIndex,
      voiceId: loc.voiceId,
      timestampNum: loc.timestampNum,
      timestampDen: loc.timestampDen,
    }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleStemDirection', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml, resolveEditTargets]);

  const toggleSlashNotehead = useCallback(() => {
    const editTargets = resolveEditTargets();
    const targets = markedTargets(coreDocument, selectedTargets(editTargets.note, editTargets.notes).filter((entry) => !entry.isRest));
    if (!targets.length) return;
    dbg.editor(`toggleSlashNotehead count=${targets.length}`);
    const commands = targets.map((loc) => {
      const event = findEventReference(coreDocument, loc)?.event;
      return {
        type: 'setNoteStyle' as const,
        ...namedGrace(coreDocument, loc),
        coreMeasureId: loc.coreMeasureId ?? null,
        corePartId: loc.corePartId ?? null,
        measureNumber: loc.measureNumber,
        staffIndex: loc.staffIndex,
        voiceId: loc.voiceId,
        timestampNum: loc.timestampNum,
        timestampDen: loc.timestampDen,
        notehead: event?.notehead === 'slash' ? undefined : 'slash' as const,
        stem: event?.stem,
      };
    });
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleSlashNotehead', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, coreDocument, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml, resolveEditTargets]);

  const clearArticulations = useCallback(() => {
    const targets = selectedTargets(selectedNote, selectedNotes);
    if (!targets.length) return;
    dbg.editor(`clearArticulations count=${targets.length}`);
    const commands: ScoreCommand[] = splitSelectionIntoLaneRuns(coreDocument, targets, 'events').flatMap((run): ScoreCommand[] => {
      const range = selectionRange(run);
      return range
        ? [{ type: 'clearRangeArticulations' as const, range }]
        : run.map((loc) => ({ type: 'clearArticulations' as const, coreEntityId: loc.coreEntityId ?? undefined, coreMeasureId: loc.coreMeasureId ?? null, corePartId: loc.corePartId ?? null, measureNumber: loc.measureNumber, staffIndex: loc.staffIndex, voiceId: loc.voiceId, timestampNum: loc.timestampNum, timestampDen: loc.timestampDen }));
    });
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('clearArticulations', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  /**
   * Alt/Option+. and Alt/Option+, (MuseScore increase-dynamic / decrease-dynamic): move the dynamic of
   * the note just entered, or of the selection, one level along pp..fff. A note without a dynamic starts
   * from mf. The part comes from each note, so a second part is edited alone.
   */
  const stepDynamic = useCallback((direction: 1 | -1) => {
    const editTargets = resolveEditTargets();
    const targets = selectedTargets(editTargets.note, editTargets.notes).filter((entry) => !entry.isRest);
    if (!targets.length) return false;
    const commands: ScoreCommand[] = [];
    const seen = new Set<string>();
    for (const target of targets) {
      const key = `${target.corePartId}:${target.measureNumber}:${target.staffIndex}:${target.timestampNum}/${target.timestampDen}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const current = coreDocument?.score.parts
        .filter((part) => !target.corePartId || part.id === target.corePartId)
        .flatMap((part) => part.staves.filter((staff) => staff.staffIndex === target.staffIndex))
        .flatMap((staff) => staff.measures.filter((measure) => measure.measureNumber === target.measureNumber))
        .flatMap((measure) => measure.directions)
        .find((entry) => entry.kind === 'dynamics' && entry.staffIndex === target.staffIndex
          && timestampsEqual(entry.timestampNum ?? 0, entry.timestampDen ?? 1, target.timestampNum, target.timestampDen));
      const index = DYNAMIC_SCALE.indexOf((current?.value ?? 'mf') as DynamicKind);
      const next = DYNAMIC_SCALE[Math.max(0, Math.min(DYNAMIC_SCALE.length - 1, (index < 0 ? DYNAMIC_SCALE.indexOf('mf') : index) + direction))]!;
      if (current && current.value === next) continue;
      commands.push({
        type: 'addDynamic',
        dynamic: next,
        corePartId: target.corePartId ?? null,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
      });
    }
    if (!commands.length) return false;
    dbg.editor(`stepDynamic ${direction} count=${commands.length}`);
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('stepDynamic', commands[0]!);
      return false;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
    return true;
  }, [applyEditorCommands, coreDocument, onApplyCommands, resolveEditTargets, selectedNote, selectedNotes, warnNoOpEdit, xml]);

  const addDynamic = useCallback((dynamic: DynamicKind) => {
    const targets = startsOfStretches(coreDocument, selectedTargets(selectedNote, selectedNotes));
    if (!targets.length) return;
    dbg.editor(`addDynamic ${dynamic} count=${targets.length}`);
    const commands = targets.map((loc) => ({ type: 'addDynamic' as const, dynamic, corePartId: loc.corePartId ?? null, measureNumber: loc.measureNumber, staffIndex: loc.staffIndex, voiceId: loc.voiceId, timestampNum: loc.timestampNum, timestampDen: loc.timestampDen }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('addDynamic', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  const toggleTie = useCallback(() => {
    const targets = selectedTargets(selectedNote, selectedNotes).filter((target) => !target.isRest);
    if (!targets.length) return;
    dbg.editor(`toggleTie count=${targets.length}`);
    const commands = targets.map((loc) => ({
      type: 'toggleTie' as const,
      coreEntityId: loc.coreEntityId ?? null,
      coreMeasureId: loc.coreMeasureId ?? null,
      corePartId: loc.corePartId ?? null,
      step: loc.step,
      octave: loc.octave,
      alter: loc.alter,
      measureNumber: loc.measureNumber,
      staffIndex: loc.staffIndex,
      voiceId: loc.voiceId,
      timestampNum: loc.timestampNum,
      timestampDen: loc.timestampDen,
    }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleTie', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  const activateTie = useCallback(() => {
    if (noteInputModeRef.current) return insertTiedNote();
    toggleTie();
    return true;
  }, [insertTiedNote, toggleTie]);

  const toggleSlur = useCallback(() => {
    const targets = markedTargets(coreDocument, selectedSpan(selectedNote, selectedNotes).filter((entry) => !entry.isRest));
    if (!targets.length) return;
    dbg.editor(`toggleSlur count=${targets.length}`);
    // Every voice of a range gets its own slur (`NotationInteraction::doAddSlur` in MuseScore).
    const lanes = new Map<string, SelectedNote[]>();
    // A line that goes from one staff of a piano to the other is one voice.
    const crossing = new Set(targets.flatMap((note) => {
      const part = coreDocument?.score.parts.find((entry) => entry.id === note.corePartId);
      const lane = part && laneAcrossStaves(part, note.measureNumber, note.voiceId);
      return lane?.some(({ voice }) => voice.events.some((event) => event.kind === 'rest' && event.gap)) ? [`${note.corePartId}:${note.voiceId}`] : [];
    }));
    for (const note of [...targets].sort((left, right) => left.measureNumber - right.measureNumber || compareOnsets(left, right))) {
      const lane = crossing.has(`${note.corePartId}:${note.voiceId}`) ? `${note.corePartId}:${note.voiceId}` : `${note.corePartId ?? ''}:${note.staffIndex}:${note.voiceId}`;
      lanes.set(lane, [...(lanes.get(lane) ?? []), note]);
    }
    const spans = [...lanes.values()].map((notes) => ({ first: notes[0]!, last: notes.length > 1 && !atOneOnset(notes) ? notes[notes.length - 1]! : null }));
    // A voice with a single place leads nowhere, unless nothing else is selected.
    const reaching = spans.some(({ last }) => last) ? spans.filter(({ last }) => last) : spans.slice(0, 1);
    const eventId = (note: SelectedNote) => findEventReference(coreDocument, note)?.event.id;
    // Where only some of the voices have their slur, the others get it.
    const without = reaching.filter(({ first, last }) => !last || !coreDocument?.slurs.some((slur) => slur.startEventId === eventId(first) && slur.stopEventId === eventId(last)));
    const commands: ScoreCommand[] = (without.length ? without : reaching).map(({ first, last }) => ({
      type: 'toggleSlur' as const,
      ...namedGrace(coreDocument, first),
      coreMeasureId: first.coreMeasureId ?? null,
      corePartId: first.corePartId ?? null,
      measureNumber: first.measureNumber,
      staffIndex: first.staffIndex,
      voiceId: first.voiceId,
      timestampNum: first.timestampNum,
      timestampDen: first.timestampDen,
      stopLocator: last ? {
        ...namedGrace(coreDocument, last),
        measureNumber: last.measureNumber,
        staffIndex: last.staffIndex,
        voiceId: last.voiceId,
        timestampNum: last.timestampNum,
        timestampDen: last.timestampDen,
      } : undefined,
    }));
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('toggleSlur', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  const transposeSemitones = useCallback((semitones: number) => {
    const targets = selectedTargets(selectedNote, selectedNotes).filter((entry) => !entry.isRest);
    if (!targets.length) return;
    dbg.editor(`transposeChromatic ${semitones} count=${targets.length}`);
    const commands: ScoreCommand[] = transposeCommandsForSelection(coreDocument, targets, semitones);
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('transposeSemitones', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  const respellEnharmonically = useCallback(() => {
    const editTargets = resolveEditTargets();
    const currentSelectedNote = editTargets.note;
    const currentSelectedNotes = editTargets.notes;
    const originalRangeAnchorId = lastSelectedRef.current?.coreEntityId;
    const originalTargets = selectedTargets(currentSelectedNote, currentSelectedNotes).filter((entry) => !entry.isRest);
    const semanticTargets = originalTargets
      .map((entry) => findSemanticSelectionEntry(coreDocument, entry))
      .filter((entry): entry is SemanticSelectionEntry => Boolean(entry));
    const targets = expandSelectionWithTiedNotes(coreDocument, semanticTargets).filter((entry) => entry.drumKey == null);
    if (!targets.length) return;

    const commands: ScoreCommand[] = targets.map((target) => {
      const pitch = resolveNextEnharmonicPitch(target);
      return {
        type: 'changeNotePitch',
        coreEntityId: target.coreEntityId,
        coreMeasureId: target.coreMeasureId,
        corePartId: target.corePartId,
        measureNumber: target.measureNumber,
        staffIndex: target.staffIndex,
        voiceId: target.voiceId,
        timestampNum: target.timestampNum,
        timestampDen: target.timestampDen,
        step: pitch.step,
        octave: pitch.octave,
        alter: pitch.alter,
      };
    });
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('respellEnharmonically', commands[0]!);
      return;
    }

    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(currentSelectedNote, currentSelectedNotes) });
    const resolvedSelection = originalTargets
      .map((target) => target.coreEntityId ? resolveSelectionByEntityId(next.coreDocument, target.coreEntityId) : null)
      .filter((entry): entry is SelectedNote => Boolean(entry));
    const anchorId = currentSelectedNote?.coreEntityId;
    const resolvedAnchor = (anchorId ? resolvedSelection.find((entry) => entry.coreEntityId === anchorId) : null)
      ?? resolvedSelection[resolvedSelection.length - 1]
      ?? null;
    const resolvedRangeAnchor = originalRangeAnchorId
      ? resolvedSelection.find((entry) => entry.coreEntityId === originalRangeAnchorId) ?? null
      : null;
    if (resolvedAnchor) {
      setSelectedNoteLive(resolvedAnchor);
      selectedNotesRef.current = resolvedSelection;
      setSelectedNotes(resolvedSelection);
      lastSelectedRef.current = resolvedRangeAnchor ?? resolvedAnchor;
      if (noteInputModeRef.current) lastNoteInputRef.current = resolvedAnchor;
    }
    setSelectedAccidentalLive(null);
  }, [applyEditorCommands, coreDocument, onApplyCommands, resolveSelectionByEntityId, selectedNote, selectedNotes, setSelectedAccidentalLive, setSelectedNoteLive, warnNoOpEdit, xml, resolveEditTargets]);

  const setBarline = useCallback((barline: BarlineKind, measureNumberOverride?: number | null) => {
    const measureNumber = measureNumberOverride ?? selectedVisual?.measureNumber ?? selectedNote?.measureNumber ?? null;
    if (!measureNumber) return;
    dbg.editor(`setBarline ${barline} m.${measureNumber}`);
    const commands: ScoreCommand[] = [{
      type: 'setBarline',
      measureNumber,
      barline,
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('setBarline', commands[0]!);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, selectedVisual, applyEditorCommands, onApplyCommands, warnNoOpEdit, xml]);

  const addGrace = useCallback((slash: boolean) => {
    const target = resolveEditTargets().note;
    if (!target) return;
    // On a grace note of the same kind the next one goes between it and the main note.
    const own = coreDocument?.graceNotes.find((entry) => entry.eventId === target.coreEntityId);
    const main = own && Boolean(own.slash) === slash ? mainNoteOfGrace(coreDocument, target) : null;
    const selectedNote = main ?? target;
    dbg.editor(`addGraceNote m.${selectedNote.measureNumber} ts=${selectedNote.timestampNum}/${selectedNote.timestampDen}`);
    const commands: ScoreCommand[] = [{
      type: 'addGraceNote',
      coreEntityId: selectedNote.coreEntityId ?? undefined,
      coreMeasureId: selectedNote.coreMeasureId ?? undefined,
      corePartId: selectedNote.corePartId ?? undefined,
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
      slash,
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('addGraceNote', commands[0]!);
      return;
    }
    const anchor = toSelectionAnchor(selectedNote, selectedNotes);
    const known = new Set(coreDocument?.graceNotes.map((entry) => entry.eventId));
    const added = new Set(next.coreDocument?.graceNotes.map((entry) => entry.eventId).filter((id) => !known.has(id)));
    // The new note is selected, so that the next key gives it its pitch (MuseScore, `Score::cmdAddGrace`).
    const grace = noteInputModeRef.current ? undefined : buildSemanticSelectionEntries(next.coreDocument)
      .find((entry) => entry.coreEntityId && added.has(entry.coreEntityId) && entry.staffIndex === selectedNote.staffIndex);
    if (!grace) { onApplyCommands(commands, { selectionAnchor: anchor }); return; }
    const selected = toSelectedNote(grace);
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selected, [selected]), undoSelectionAnchor: anchor });
    selectSingleNote(selected, { visualOnly: false, text: null, measureNumber: selected.measureNumber, staffIndex: selected.staffIndex });
  }, [coreDocument, selectedNote, selectedNotes, selectSingleNote, xml, applyEditorCommands, onApplyCommands, warnNoOpEdit, resolveEditTargets]);

  /** With a slash through the stem, and without one: a long one that takes its time from the note. */
  const addGraceNoteAtSelection = useCallback(() => addGrace(true), [addGrace]);
  const addAppoggiatura = useCallback(() => addGrace(false), [addGrace]);

  const addTupletToSelection = useCallback((preset: TupletPreset) => {
    const targets = selectedSpan(selectedNote, selectedNotes);
    if (targets.length !== 1) {
      warnRejectedEdit('addTuplet', {
        rejectionReason: 'Select exactly one note or rest whose duration should be divided into the tuplet.',
        selectionCount: targets.length,
      });
      return;
    }
    const first = targets[0]!;
    const { actualNotes, normalNotes, label } = normalizeTupletPreset(preset);
    dbg.editor(`addTuplet preset=${label} anchor=${first.coreEntityId ?? 'timestamp'} m.${first.measureNumber}`);

    // Note input (MuseScore): the active duration is the total length of the new tuplet at the
    // cursor. Quarter + Cmd/Ctrl+3 gives three triplet eighths, and entry continues with the unit.
    if (noteInputModeRef.current) {
      // Past the end of the score the cursor still shows the last note. A tuplet there would
      // replace that note (F31); MuseScore has no chord or rest at that position and does nothing.
      if (beyondScoreCursor()) {
        warnRejectedEdit('addTuplet', {
          message: 'The cursor is at the end of the score. Enter a note or a rest first; the tuplet starts there.',
          rejectionReason: 'beyond-score',
        });
        return;
      }
      const totalDuration = selectedDurationRef.current;
      const totalDotted = isDottedRef.current;
      // The tuplet goes into the voice of the input, which can be one that has nothing at the cursor yet:
      // a note makes the place there (rests alone would run together).
      const voiceId = storedInputVoiceAt(first);
      const ownVoice = voiceId === first.voiceId;
      const place = {
        coreMeasureId: first.coreMeasureId ?? null,
        corePartId: first.corePartId ?? null,
        measureNumber: first.measureNumber,
        staffIndex: first.staffIndex,
        voiceId,
        timestampNum: first.timestampNum,
        timestampDen: first.timestampDen,
        durationType: DURATION_TYPE_MAP[totalDuration],
        isDotted: totalDotted,
      };
      const tupletAtCursor: ScoreCommand[] = [
        ...(ownVoice ? [] : [{ type: 'insertNoteAt' as const, ...place, step: 'B', octave: 4, alter: 0, asChord: false, preserveOverflow: false }]),
        { type: 'replaceWithRest', coreEntityId: ownVoice ? first.coreEntityId ?? null : null, ...place, replacesTuplet: true }, {
        type: 'addTuplet',
        coreMeasureId: first.coreMeasureId ?? undefined,
        corePartId: first.corePartId ?? undefined,
        measureNumber: first.measureNumber,
        staffIndex: first.staffIndex,
        voiceId,
        startTimestampNum: first.timestampNum,
        startTimestampDen: first.timestampDen,
        stopTimestampNum: first.timestampNum,
        stopTimestampDen: first.timestampDen,
        actualNotes,
        normalNotes,
        showNumber: 'actual',
      }];
      const nextAtCursor = applyEditorCommands(tupletAtCursor);
      const rejectedAtCursor = nextAtCursor.diagnostics.find((entry) => entry.code === 'tuplet_command_rejected');
      if (nextAtCursor.xml === xml || rejectedAtCursor) {
        warnRejectedEdit('addTuplet', {
          command: tupletAtCursor.at(-1),
          rejectionReason: rejectedAtCursor?.message ?? 'The active duration cannot hold this tuplet at the cursor.',
        });
        return;
      }
      onApplyCommands(tupletAtCursor, { selectionAnchor: toSelectionAnchor(first, []) });
      const firstUnit = resolveRecentInputFromDocument(nextAtCursor.coreDocument, {
        coreEntityId: ownVoice ? first.coreEntityId ?? null : null,
        coreMeasureId: first.coreMeasureId ?? null,
        corePartId: first.corePartId ?? null,
        measureNumber: first.measureNumber,
        staffIndex: first.staffIndex,
        voiceId,
        timestampNum: first.timestampNum,
        timestampDen: first.timestampDen,
      }, { isRest: true });
      if (firstUnit) {
        selectSingleNote(firstUnit, {
          visualOnly: false,
          text: null,
          measureNumber: firstUnit.measureNumber,
          staffIndex: firstUnit.staffIndex,
        });
      }
      // The input goes on with the value of the units: a quarter gives triplet eighths, a dotted one duplet eighths.
      const unit = resolveDurationState(firstUnit, totalDuration, totalDotted);
      setSelectedDurationLive(unit.duration);
      setIsDottedLive(unit.dotted);
      return;
    }

    const commands: ScoreCommand[] = [{
      type: 'addTuplet',
      coreEntityId: first.coreEntityId ?? undefined,
      coreMeasureId: first.coreMeasureId ?? undefined,
      corePartId: first.corePartId ?? undefined,
      measureNumber: first.measureNumber,
      staffIndex: first.staffIndex,
      voiceId: first.voiceId,
      startTimestampNum: first.timestampNum,
      startTimestampDen: first.timestampDen,
      stopTimestampNum: first.timestampNum,
      stopTimestampDen: first.timestampDen,
      actualNotes,
      normalNotes,
      showNumber: 'actual',
    }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      const rejection = next.diagnostics.find((entry) => entry.code === 'tuplet_command_rejected');
      warnRejectedEdit('addTuplet', {
        command: commands[0],
        rejectionReason: rejection?.message ?? 'The selected duration cannot be divided into this tuplet safely.',
      });
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(selectedNote, selectedNotes) });
  }, [selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, resolveRecentInputFromDocument, selectSingleNote, setSelectedDurationLive, storedInputVoiceAt, warnRejectedEdit, beyondScoreCursor, xml]);

  /**
   * The arrows move from chord to chord (`next-chord` in MuseScore), Alt with an arrow through its tones.
   * A grace note shares the onset of its main note and is a stop of its own.
   */
  const nextOnset = useCallback((from: SelectedNote, direction: 'prev' | 'next') => {
    const graceIds = new Set((coreDocument?.graceNotes ?? []).map((grace) => grace.eventId));
    const isGrace = (entry: SelectedNote) => Boolean(entry.coreEntityId && graceIds.has(entry.coreEntityId));
    const sameOnset = (entry: SelectedNote) => (
      !isGrace(from)
      && !isGrace(entry)
      && entry.measureNumber === from.measureNumber
      && entry.staffIndex === from.staffIndex
      && entry.voiceId === from.voiceId
      && entry.timestampNum * from.timestampDen === from.timestampNum * entry.timestampDen
    );
    let next = findAdjacentSelection(coreDocument, from, direction);
    for (let step = 0; next && sameOnset(next) && step < 16; step += 1) {
      next = findAdjacentSelection(coreDocument, next, direction);
    }
    return next;
  }, [coreDocument]);

  const navigateNote = useCallback((direction: 'prev' | 'next') => {
    if (!selectedNote) return;
    let next = nextOnset(selectedNote, direction);
    const isGrace = (entry: SelectedNote) => Boolean(coreDocument?.graceNotes.some((grace) => grace.eventId === entry.coreEntityId));
    // Outside note input the top note of the chord is taken (`Score::move` selects `upNote`).
    if (next && !noteInputModeRef.current && !next.isRest && !isGrace(next)) next = findChordEnd(coreDocument, next, 'top') ?? next;
    if (!next) return;
    dbg.editor(`navigateNote ${direction} → m.${next.measureNumber} ts=${next.timestampNum}/${next.timestampDen}`);
    announceSemanticSelectionNavigation();
    handleNoteClick(next, { keepInputVoice: true });
    options?.onActiveNotePreview?.(next);
  }, [coreDocument, selectedNote, handleNoteClick, nextOnset, options]);

  // Extend or shrink the selection by one note in the given direction.
  // The anchor (lastSelectedRef) stays fixed; selectedNote acts as the moving focus.
  const extendSelection = useCallback((direction: 'prev' | 'next' | 'up' | 'down', unit: 'note' | 'bar' | 'row' | 'score' = 'note') => {
    // MuseScore: during note input the note just entered is the selection, so a range grows
    // from it (after "c d e", two Shift+Left select C to E), not from the cursor slot.
    const entered = resolveEditTargets().note;
    const cursor = selectedNoteRef.current ?? selectedNote;
    const startsFromEntered = Boolean(noteInputModeRef.current && entered && cursor && entered !== cursor);
    if (startsFromEntered) lastSelectedRef.current = entered;
    if (noteInputModeRef.current && cursor && selectedNotesRef.current.length <= 1) rangeCursorRef.current = cursor;
    const anchor = lastSelectedRef.current;
    if (!anchor) {
      if (direction === 'prev' || direction === 'next') navigateNote(direction);
      return;
    }
    const focus = startsFromEntered && entered ? entered : (selectedNote ?? anchor);
    if (direction === 'up' || direction === 'down') {
      const range = shownScore && extendRangeToStaff(shownScore, startsFromEntered ? [] : selectedNotesRef.current, anchor, focus, direction, staffRangeRef.current);
      if (!range) return;
      staffRangeRef.current = range;
      selectedNotesRef.current = range.notes;
      setSelectedNotes(range.notes);
      setSelectedNote(range.end);
      return;
    }
    const row = unit === 'row' ? rowOfBar(osmdRef.current, coreDocument, focus.measureNumber) : null;
    staffRangeRef.current = null;
    const adjacent = unit === 'row' ? (direction === 'next'
      ? getSelectionLaneOrder(coreDocument, focus).filter((entry) => entry.measureNumber <= (row?.last ?? -1)).at(-1)
      : getSelectionLaneOrder(coreDocument, focus).find((entry) => entry.measureNumber >= (row?.first ?? Infinity))) ?? null
      : unit === 'score' ? (getSelectionLaneOrder(coreDocument, focus).at(direction === 'next' ? -1 : 0) ?? null)
      : unit === 'bar' ? findBarExtension(coreDocument, anchor, focus, direction) : nextOnset(focus, direction);
    if (!adjacent) return;
    dbg.editor(`extendSelection ${direction} anchor=m.${anchor.measureNumber}/ts=${anchor.timestampNum} focus=m.${focus.measureNumber}/ts=${focus.timestampNum} → m.${adjacent.measureNumber}/ts=${adjacent.timestampNum}`);
    // A range holds whole chords, as after Shift and a click. Note by note the arrows stay in the voice they begin in; whole
    // bars, rows and the way to the end take every voice, so that a copy holds the music of the bars, and keep it so.
    const rangeNotes = resolveClickedRange(shownScore, anchor, adjacent, unit !== 'note' || everyVoiceRangeRef.current === selectedNotesRef.current ? everyVoice(shownScore) : []);
    if (unit !== 'note' || everyVoiceRangeRef.current === selectedNotesRef.current) everyVoiceRangeRef.current = rangeNotes;
    selectedNotesRef.current = rangeNotes;
    setSelectedNotes(rangeNotes);
    setSelectedNote(adjacent);
    // lastSelectedRef stays as the anchor — do not update it here
  }, [coreDocument, selectedNote, navigateNote, nextOnset, resolveEditTargets, shownScore]);

  // Jump to the first note of the previous or next measure (within the same staff+voice).
  const navigateToMeasureBoundary = useCallback((direction: 'prev' | 'next') => {
    if (!selectedNote) return;
    const target = findMeasureBoundary(coreDocument, selectedNote, direction);
    if (!target) return;
    dbg.editor(`navigateMeasure ${direction} → m.${target.measureNumber} ts=${target.timestampNum}/${target.timestampDen}`);
    announceSemanticSelectionNavigation();
    handleNoteClick(target, { keepInputVoice: true });
    options?.onActiveNotePreview?.(target);
  }, [coreDocument, selectedNote, handleNoteClick, options]);

  const navigateVertical = useCallback((direction: 'up' | 'down') => {
    if (!selectedNote) return;
    const target = findVerticalSelection(shownScore, selectedNote, direction);
    if (!target) return;
    dbg.editor(`navigateVertical ${direction} → m.${target.measureNumber} staff=${target.staffIndex} voice=${target.voiceId} ts=${target.timestampNum}/${target.timestampDen}`);
    announceSemanticSelectionNavigation();
    handleNoteClick(target);
    options?.onActiveNotePreview?.(target);
  }, [selectedNote, handleNoteClick, options, shownScore]);

  const navigateToChordEnd = useCallback((end: 'top' | 'bottom') => {
    const target = selectedNote && findChordEnd(coreDocument, selectedNote, end);
    if (!target) return;
    announceSemanticSelectionNavigation();
    handleNoteClick(target);
    options?.onActiveNotePreview?.(target);
  }, [coreDocument, selectedNote, handleNoteClick, options]);

  const navigateToScoreBoundary = useCallback((direction: 'start' | 'end') => {
    const target = findScoreBoundary(shownScore, direction);
    if (!target) return;
    dbg.editor(`navigateScoreBoundary ${direction} → m.${target.measureNumber} ts=${target.timestampNum}/${target.timestampDen}`);
    announceSemanticSelectionNavigation();
    handleNoteClick(target, { keepInputVoice: true });
    options?.onActiveNotePreview?.(target);
  }, [handleNoteClick, options, shownScore]);

  /** Selected notes of a drum staff become other drums; the selection stays on them. */
  const setDrums = useCallback((targets: SelectedNote[], focus: SelectedNote, keyFor: (entry: SelectedNote) => number | undefined) => {
    const moved = targets.map((entry) => {
      const sound = drumSound(keyFor(entry));
      const drum = sound && drumPitchAt(coreDocument, entry, { step: sound.at[0]!, octave: Number(sound.at.slice(1)), drumKey: sound.key });
      return drum ? { ...entry, ...drum } : entry;
    });
    const commands: ScoreCommand[] = moved.filter((entry, index) => entry !== targets[index]).map((entry) => ({
      type: 'changeNotePitch',
      coreEntityId: entry.coreEntityId ?? undefined,
      coreMeasureId: entry.coreMeasureId ?? undefined,
      corePartId: entry.corePartId ?? undefined,
      measureNumber: entry.measureNumber,
      staffIndex: entry.staffIndex,
      voiceId: entry.voiceId,
      timestampNum: entry.timestampNum,
      timestampDen: entry.timestampDen,
      step: entry.step,
      octave: entry.octave,
      alter: 0,
      drumKey: entry.drumKey,
    }));
    if (commands.length === 0 || applyEditorCommands(commands).xml === xml) return;
    const current = moved[targets.findIndex((entry) => selectedNotesEqual(entry, focus))] ?? moved.at(-1)!;
    onApplyCommands(commands, { selectionAnchor: noteInputModeRef.current ? null : toSelectionAnchor(current, moved) });
    if (noteInputModeRef.current) {
      lastNoteInputRef.current = current;
      const cursor = selectedNoteRef.current;
      if (cursor && selectedNotesPositionallyEqual(cursor, current)) setSelectedNoteLive(current);
    } else {
      setSelectedNoteLive(current);
      selectedNotesRef.current = moved;
      setSelectedNotes(moved);
      lastSelectedRef.current = current;
    }
    options?.onActiveNotePreview?.(current);
  }, [applyEditorCommands, coreDocument, onApplyCommands, options, setSelectedNoteLive, xml]);

  /** A pad of the drum set: the note at the cursor, or the drum of the selected notes. */
  const pressDrum = useCallback((key: number, joinsLast = false) => {
    const sound = drumSound(key);
    if (!sound) return;
    if (noteInputModeRef.current) {
      const pitch = { midi: key, step: sound.at[0]!, octave: Number(sound.at.slice(1)), alter: 0, drumKey: key };
      if (!joinsLast || !addToneToLastEntry(pitch)) insertMidiChord([pitch], inputByDurationModeRef.current ? undefined : { anchorOnEntered: true });
      return;
    }
    const focus = selectedNoteRef.current ?? selectedNote;
    if (!focus) return;
    if (focus.isRest) {
      lastNoteInputRef.current = focus;
      setNoteInputModeLive(true);
      insertNote(sound.at[0]!, Number(sound.at.slice(1)), { drumKey: key });
      return;
    }
    setDrums(selectedTargets(focus, selectedNotesRef.current).filter((entry) => !entry.isRest && drumStaffAt(coreDocument, entry)), focus, () => key);
  }, [addToneToLastEntry, coreDocument, insertMidiChord, insertNote, selectedNote, setDrums, setNoteInputModeLive]);

  /** Moves the rests by a space, as MuseScore does; null gives their place back to the engraver. Notes among them stay. */
  const drawnRestLine = options?.drawnRestLine;
  const moveRests = useCallback((direction: 1 | -1 | null) => {
    const focus = selectedNoteRef.current ?? selectedNote;
    const range = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const commands = selectedTargets(focus, range).flatMap((rest): ScoreCommand[] => {
      const event = findEventReference(coreDocument, rest)?.event;
      if (event?.kind !== 'rest') return [];
      // On the page a whole rest hangs from the line above the middle one.
      const drawn = event.place ?? Math.round(((drawnRestLine?.(rest) ?? (event.durationType === 'whole' || event.measureRest ? 4 : 3)) - 3) * 2);
      const place = direction === null ? null : drawn + 2 * direction;
      if (place === (event.place ?? null) || (place !== null && Math.abs(place) > MOST_REST_PLACE)) return [];
      return [{
        type: 'setRestPlace', place, coreEntityId: event.id, coreMeasureId: rest.coreMeasureId ?? undefined, corePartId: rest.corePartId ?? undefined,
        measureNumber: rest.measureNumber, staffIndex: rest.staffIndex, voiceId: rest.voiceId, timestampNum: rest.timestampNum, timestampDen: rest.timestampDen,
      }];
    });
    if (commands.length) onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(focus, range) });
  }, [coreDocument, drawnRestLine, onApplyCommands, selectedNote, selectedNotes]);

  const transposeSelectedBySemitone = useCallback((semitones: 1 | -1) => {
    const explicitMultiSelection = selectedNotesRef.current.length > 1
      ? selectedNotesRef.current
      : null;
    const focus = selectedNoteRef.current ?? selectedNote;
    const targetNote = noteInputModeRef.current && !explicitMultiSelection
      ? (lastNoteInputRef.current ?? focus)
      : pitchedFocus(focus ?? explicitMultiSelection?.at(-1) ?? null, explicitMultiSelection ?? []);
    if (targetNote?.isRest) moveRests(semitones);
    if (!targetNote || targetNote.isRest) return;
    const selectionTargets = noteInputModeRef.current
      ? (explicitMultiSelection ?? [targetNote])
      : (selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes);
    const targets = selectedTargets(targetNote, selectionTargets).filter((entry) => !entry.isRest);
    // Drums have no semitones: the arrows go through the set, each note to its neighbour.
    if (targets.every((entry) => drumStaffAt(coreDocument, entry))) {
      setDrums(targets, targetNote, (entry) => {
        const found = drumStaffAt(coreDocument, entry);
        const event = found && findEventReference(coreDocument, entry)?.event;
        return found && event?.kind === 'note' ? neighbouringDrum(found.part, found.staff, event, semitones > 0 ? 1 : -1)?.key : undefined;
      });
      return;
    }
    if (targets.length > 1) {
      const commands = alongTies(coreDocument, transposeCommandsForSelection(coreDocument, targets, semitones), targets);
      const next = applyEditorCommands(commands);
      if (next.xml === xml) {
        warnNoOpEdit('transposeSelectedRangeBySemitone', commands[0]!);
        return;
      }
      const movedTargets = targets.map((entry) => ({ ...entry, ...transposeSelectedPitch(entry, semitones) }));
      const movedCurrent = movedTargets.find((entry) => selectedNotesEqual(entry, targetNote)) ?? movedTargets[movedTargets.length - 1]!;
      dbg.editor(`transposeSelectedBySemitone ${semitones} count=${movedTargets.length}`);
      onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(movedCurrent, movedTargets) });
      setSelectedNoteLive(movedCurrent);
      selectedNotesRef.current = movedTargets;
      setSelectedNotes(movedTargets);
      lastSelectedRef.current = movedCurrent;
      if (noteInputModeRef.current) lastNoteInputRef.current = movedCurrent;
      options?.onActiveNotePreview?.(movedCurrent);
      return;
    }
    const nextPitch = transposeSelectedPitch(targetNote, semitones);
    const command = {
      type: 'transposeChromatic' as const,
      semitones,
      coreEntityId: targetNote.coreEntityId ?? undefined,
      coreMeasureId: targetNote.coreMeasureId ?? undefined,
      corePartId: targetNote.corePartId ?? undefined,
      step: targetNote.step,
      octave: targetNote.octave,
      alter: targetNote.alter,
      isRest: targetNote.isRest,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    };
    dbg.editor(`transposeSelectedBySemitone ${semitones} → ${nextPitch.step}${nextPitch.alter === 1 ? '#' : ''}${nextPitch.octave} (m.${targetNote.measureNumber})`);
    const commands = alongTies(coreDocument, [command], [targetNote]);
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('transposeSelectedBySemitone', command);
      return;
    }
    const updated = resolveRecentInputFromDocument(next.coreDocument, {
      coreMeasureId: targetNote.coreMeasureId ?? null,
      corePartId: targetNote.corePartId ?? null,
      measureNumber: targetNote.measureNumber,
      staffIndex: targetNote.staffIndex,
      voiceId: targetNote.voiceId,
      timestampNum: targetNote.timestampNum,
      timestampDen: targetNote.timestampDen,
    }, {
      isRest: false,
      step: nextPitch.step,
      octave: nextPitch.octave,
      alter: nextPitch.alter,
    }) ?? { ...targetNote, ...nextPitch };
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(updated, [updated]) });
    if (noteInputModeRef.current) lastNoteInputRef.current = updated;
    setSelectedNoteLive(updated);
    selectedNotesRef.current = [updated];
    setSelectedNotes([updated]);
    lastSelectedRef.current = updated;
    options?.onActiveNotePreview?.(updated);
  }, [coreDocument, selectedNote, selectedNotes, applyEditorCommands, onApplyCommands, options, resolveRecentInputFromDocument, setDrums, setSelectedNoteLive, warnNoOpEdit, xml, moveRests]);

  const moveSelectedNoteToAdjacentStaff = useCallback((direction: 'up' | 'down') => {
    const current = selectedNoteRef.current ?? selectedNote;
    const activeSelection = selectedNotesRef.current.length > 0 ? selectedNotesRef.current : selectedNotes;
    const targets = selectedTargets(current, activeSelection);
    if (!current || !targets.length) return;

    const chosen = new Set(targets.flatMap((target) => target.coreEntityId ?? []));
    const refs = coreDocument ? targets.map((target) => findEventReference(coreDocument, target)) : [];
    // One tone of a chord goes alone (below); a whole chord goes with all it carries.
    const whole = refs.some((ref) => ref?.event.kind === 'note') && refs.every((ref) => ref && chosen.has(ref.event.id)
      && ref.voice.events.every((event) => event.kind !== 'note' || event.durationDivisions === 0 || event.timestampNum !== ref.event.timestampNum || chosen.has(event.id)));
    if (whole) {
      const commands: ScoreCommand[] = [{ type: 'moveToStaff', eventIds: [...chosen], direction: direction === 'down' ? 1 : -1 }];
      const next = applyEditorCommands(commands);
      const rejected = next.diagnostics.find((entry) => entry.code.endsWith('_rejected'));
      if (rejected || !next.coreDocument) { setEditorError(rejected?.message ?? null); return; }
      const landed = targets.map((target): SelectedNote => {
        const place = { ...target, coreMeasureId: null, staffIndex: target.staffIndex + (direction === 'down' ? 1 : -1) };
        // The line keeps its voice number, or gets that of its staff when the other hand has the same.
        const voices = next.coreDocument!.score.parts.find((part) => part.id === refs[0]!.part.id)?.staves.find((staff) => staff.staffIndex === place.staffIndex)
          ?.measures.find((measure) => measure.measureNumber === target.measureNumber)?.voices ?? [];
        const voice = voices.find((entry) => entry.events.some((event) => event.id === target.coreEntityId));
        const ref = voice && findEventReference(next.coreDocument!, { ...place, voiceId: voice.voiceId });
        return ref ? { ...target, staffIndex: ref.staff.staffIndex, voiceId: ref.voice.voiceId, coreVoiceId: ref.voice.id, coreMeasureId: ref.measure.id, coreEntityId: ref.event.id, graphicalNote: null } : target;
      });
      const active = landed[Math.max(0, targets.findIndex((target) => selectedNotesEqual(target, current)))]!;
      setEditorError(null);
      setSelectedNoteLive(active);
      selectedNotesRef.current = landed;
      setSelectedNotes(landed);
      lastSelectedRef.current = active;
      options?.onActiveNotePreview?.(active);
      onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(active, landed) });
      return;
    }

    const moves = targets.map((target) => ({
      current: target,
      move: resolveAdjacentStaffMove(coreDocument, target, direction),
    })).sort((left, right) => (
      Number(Boolean(left.move?.sourceEvent.isChord)) - Number(Boolean(right.move?.sourceEvent.isChord))
      || compareSelectedNotes(left.current, right.current)
    ));
    if (moves.some((entry) => !entry.move)) return;

    const insertionHasRoot = new Set<string>();
    const commands: ScoreCommand[] = moves.flatMap(({ current: source, move }) => {
      const resolvedMove = move!;
      if (resolvedMove.placement === 'selectRest') return [];
      const insertionKey = crossStaffInsertionKey(resolvedMove.target);
      const asChord = resolvedMove.placement === 'addChordTone' || insertionHasRoot.has(insertionKey);
      insertionHasRoot.add(insertionKey);
      return [{
        type: 'deleteNote',
        coreEntityId: source.coreEntityId ?? undefined,
        step: source.isRest ? undefined : source.step,
        octave: source.isRest ? undefined : source.octave,
        alter: source.isRest ? undefined : source.alter,
        isRest: source.isRest,
        coreMeasureId: source.coreMeasureId ?? null,
        corePartId: source.corePartId ?? null,
        measureNumber: source.measureNumber,
        staffIndex: source.staffIndex,
        voiceId: source.voiceId,
        timestampNum: source.timestampNum,
        timestampDen: source.timestampDen,
      }, {
        type: 'insertNoteAt',
        corePartId: source.corePartId ?? null,
        measureNumber: source.measureNumber,
        staffIndex: resolvedMove.target.staffIndex,
        voiceId: source.voiceId,
        timestampNum: source.timestampNum,
        timestampDen: source.timestampDen,
        step: source.step,
        octave: source.octave,
        alter: source.alter,
        ...(source.drumKey != null ? { drumKey: source.drumKey } : {}),
        durationType: resolvedMove.sourceEvent.durationType ?? source.durationType ?? 'quarter',
        isDotted: resolvedMove.sourceEvent.isDotted ?? source.isDotted,
        asChord: asChord ? true : undefined,
        notehead: resolvedMove.sourceEvent.notehead,
        stem: resolvedMove.sourceEvent.stem === 'none' ? 'none' : undefined,
        guitar: resolvedMove.sourceEvent.kind === 'note' ? resolvedMove.sourceEvent.guitar : undefined,
      }];
    });
    const movedTargets = moves.map((entry) => entry.move!.target);
    const movedCurrent = moves.find((entry) => selectedNotesEqual(entry.current, current))?.move!.target ?? movedTargets[0]!;
    dbg.editor(`moveSelectedNoteToAdjacentStaff ${direction} count=${movedTargets.length} → staff=${movedCurrent.staffIndex} m.${movedCurrent.measureNumber} ts=${movedCurrent.timestampNum}/${movedCurrent.timestampDen}`);
    if (commands.length === 0) {
      setSelectedNoteLive(movedCurrent);
      selectedNotesRef.current = movedTargets;
      setSelectedNotes(movedTargets);
      lastSelectedRef.current = movedCurrent;
      options?.onActiveNotePreview?.(movedCurrent);
      return;
    }
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('moveSelectedNoteToAdjacentStaff', commands[1] ?? commands[0]!);
      return;
    }

    setSelectedNoteLive(movedCurrent);
    selectedNotesRef.current = movedTargets;
    setSelectedNotes(movedTargets);
    lastSelectedRef.current = movedCurrent;
    options?.onActiveNotePreview?.(movedCurrent);
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(movedCurrent, movedTargets) });
  }, [selectedNote, selectedNotes, coreDocument, applyEditorCommands, onApplyCommands, options, setSelectedNoteLive, warnNoOpEdit, xml]);

  const commitDraggedPitch = useCallback((dropped: DragTransposeCommitTarget) => {
    if (dropped.note.isRest) return;
    const target = { ...dropped, ...drumPitchAt(coreDocument, dropped.note, dropped) };
    const command: ScoreCommand = {
      type: 'changeNotePitch',
      coreEntityId: target.note.coreEntityId ?? undefined,
      coreMeasureId: target.note.coreMeasureId ?? undefined,
      corePartId: target.note.corePartId ?? undefined,
      measureNumber: target.note.measureNumber,
      staffIndex: target.note.staffIndex,
      voiceId: target.note.voiceId,
      timestampNum: target.note.timestampNum,
      timestampDen: target.note.timestampDen,
      step: target.step,
      octave: target.octave,
      alter: target.alter,
    };
    const commands = alongTies(coreDocument, [command], [target.note]);
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('commitDraggedPitch', command);
      return;
    }
    // Of a chord that is selected as a whole only the grabbed note has moved: it is what stays selected.
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(target.note, [target.note]) });
    const updated = { ...target.note, step: target.step, alter: target.alter, octave: target.octave, ...(target.drumKey != null ? { drumKey: target.drumKey } : {}) };
    setSelectedNote(updated);
    selectedNotesRef.current = [updated];
    setSelectedNotes([updated]);
    lastSelectedRef.current = updated;
    options?.onActiveNotePreview?.(updated);
  }, [applyEditorCommands, coreDocument, onApplyCommands, options, warnNoOpEdit, xml]);

  // Commit a TAB-staff string drag: same pitch, new string, fret recomputed by
  // the caller from the tuning. Reuses setGuitarFret so paired staves stay in sync.
  const commitDraggedGuitarString = useCallback((target: DragStringCommitTarget) => {
    const note = target.note;
    if (note.isRest || !note.guitar) return;
    const command: ScoreCommand = {
      type: 'setGuitarFret',
      coreEntityId: note.coreEntityId ?? null,
      coreMeasureId: note.coreMeasureId ?? null,
      corePartId: note.corePartId ?? null,
      step: note.step,
      octave: note.octave,
      alter: note.alter,
      measureNumber: note.measureNumber,
      staffIndex: note.staffIndex,
      voiceId: note.voiceId,
      timestampNum: note.timestampNum,
      timestampDen: note.timestampDen,
      string: target.string,
      fret: target.fret,
      tuning: note.guitar.tuning ? tuningForPart(partOfNote(note), note.guitar.tuning).id : undefined,
      techniques: note.guitar.techniques,
    };
    const commands = [command];
    const next = applyEditorCommands(commands);
    if (next.xml === xml) {
      warnNoOpEdit('commitDraggedGuitarString', command);
      return;
    }
    onApplyCommands(commands, { selectionAnchor: toSelectionAnchor(note, selectedNotesRef.current) });
    const updated = {
      ...note,
      guitar: {
        ...note.guitar,
        string: target.string,
        fret: target.fret,
      },
    };
    setSelectedNote(updated);
    selectedNotesRef.current = [updated];
    setSelectedNotes([updated]);
    lastSelectedRef.current = updated;
    options?.onActiveNotePreview?.(updated);
  }, [applyEditorCommands, partOfNote, onApplyCommands, options, warnNoOpEdit, xml]);

  /** Selects these notes of the score, such as those the Select More dialog has found. */
  const selectNotes = useCallback((entries: SemanticSelectionEntry[]) => selectMultipleNotes(entries.map((entry) => toSelectedNote(entry))), [selectMultipleNotes]);

  // Select all notes in the current staff+voice across all measures.
  const selectAllInVoice = useCallback(() => {
    if (!selectedNote) return;
    const targets = getSelectionLaneOrder(coreDocument, selectedNote);
    if (!targets.length) return;
    dbg.editor(`selectAllInVoice count=${targets.length} staff=${selectedNote.staffIndex} voice=${selectedNote.voiceId}`);
    selectedNotesRef.current = targets;
    setSelectedNotes(targets);
    setSelectedNote(targets[targets.length - 1]);
    lastSelectedRef.current = targets[0]; // anchor at the first note
  }, [coreDocument, selectedNote]);

  const repeatLastInput = useCallback(() => {
    const lastInput = lastNoteInputRef.current;
    if (!(selectedNoteRef.current ?? selectedNote) || !lastInput || lastInput.isRest) return;
    const durationState = {
      duration: selectedDurationRef.current,
      dotted: isDottedRef.current,
    };
    setSelectedDurationLive(durationState.duration);
    setIsDottedLive(durationState.dotted);
    // The whole chord, as MuseScore repeats it, without its grace notes.
    const graceEventIds = new Set((coreDocument?.graceNotes ?? []).map((entry) => entry.eventId));
    const chord = getSimultaneousPitchedNotes(coreDocument, lastInput)
      .filter((note) => note.voiceId === lastInput.voiceId && !graceEventIds.has(note.coreEntityId ?? ''));
    if (chord.length > 1) {
      insertMidiChord(chord.map(({ step, octave, alter, drumKey }) => ({ ...prepareDurationPitch({ step, octave, alter }), drumKey })), {});
      return;
    }
    insertNote(lastInput.step, lastInput.octave, {
      alter: lastInput.alter,
      drumKey: lastInput.drumKey,
      duration: durationState.duration,
      dotted: durationState.dotted,
    });
  }, [coreDocument, insertMidiChord, insertNote, selectedNote, setIsDottedLive, setSelectedDurationLive]);

  const applyDurationTransform = useCallback((transform: (duration: NoteDuration, dotted: boolean) => { duration: NoteDuration; dotted: boolean }) => {
    const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
    const source = noteInputModeRef.current ? (lastNoteInputRef.current ?? currentSelectedNote) : currentSelectedNote;
    const current = resolveDurationState(source, selectedDurationRef.current, isDottedRef.current);
    const next = transform(current.duration, current.dotted);
    // In note input the note just entered, outside it the selected note or rest (MuseScore: the
    // duration keys "change the duration of one or more selected notes in normal mode", K1).
    if (source) {
      changeNoteDuration(next.duration, next.dotted);
      return;
    }
    setSelectedDurationLive(next.duration);
    setIsDottedLive(next.dotted);
  }, [changeNoteDuration, selectedNote, setIsDottedLive, setSelectedDurationLive]);

  const applyAccidentalChoice = useCallback((value: AccidentalChoice, toggle = false) => {
    const next = toggle && selectedAccidentalRef.current === value ? null : value;
    setSelectedAccidentalLive(next);
    const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
    // The prepared tones take the sign at once, and give it back with the second press (MuseScore `applyAccidentalToInputNotes`).
    if (inputByDurationModeRef.current && currentSelectedNote && !drumStaffAt(coreDocument, currentSelectedNote)) {
      setPreparedDurationRestLive(false);
      setPreparedDurationPitchesLive(preparedDurationPitchesRef.current.map((pitch) => prepareDurationPitch({
        step: pitch.step, octave: pitch.octave, alter: next ? writtenAccidentalToAlter(next) : 0, writtenAccidental: next ?? undefined,
      })));
      return;
    }
    if (noteInputModeRef.current || !currentSelectedNote || currentSelectedNote.isRest || drumStaffAt(coreDocument, currentSelectedNote)) return;
    changePitch(currentSelectedNote.step, next);
  }, [changePitch, coreDocument, selectedNote, setPreparedDurationPitchesLive, setPreparedDurationRestLive, setSelectedAccidentalLive]);

  const prepareInputByDurationPitch = useCallback((step: string, addToChord = false) => {
    const anchor = selectedNoteRef.current ?? selectedNote;
    if (!anchor || !/^[A-G]$/i.test(step)) return;
    setPreparedDurationRestLive(false);
    const normalizedStep = step.toUpperCase();
    const highestPreparedPitch = preparedDurationPitchesRef.current.reduce<PreparedDurationPitch | null>((highest, pitch) => (
      !highest || diatonicPitchIndex(pitch.step, pitch.octave) > diatonicPitchIndex(highest.step, highest.octave)
        ? pitch
        : highest
    ), null);
    const reference: SelectedNote = highestPreparedPitch
      ? { ...anchor, ...highestPreparedPitch, isRest: false }
      : anchor.isRest ? laneRegisterReference(coreDocument, anchor, storedInputVoiceAt(anchor)) : anchor;
    const drum = drumPitchOfLetter(coreDocument, anchor, normalizedStep);
    const resolved = drum ?? resolvePitchNameEntry(normalizedStep, 0, reference, addToChord ? 'above' : 'closest');
    const alter = drum ? 0 : selectedAccidentalRef.current
      ? writtenAccidentalToAlter(selectedAccidentalRef.current)
      : resolveMeasureAccidentalAlter(coreDocument, {
        corePartId: anchor.corePartId,
        measureNumber: anchor.measureNumber,
        staffIndex: anchor.staffIndex,
        timestampNum: anchor.timestampNum,
        timestampDen: anchor.timestampDen,
        step: normalizedStep,
        octave: resolved.octave,
      });
    setPreparedDurationPitchesLive(updatePreparedDurationPitches(
      preparedDurationPitchesRef.current,
      prepareDurationPitch({
        ...resolved,
        alter,
        writtenAccidental: selectedAccidentalRef.current ?? undefined,
      }),
      addToChord ? 'add' : 'replace',
    ));
    if (selectedAccidentalRef.current) setSelectedAccidentalLive(null);
  }, [coreDocument, selectedNote, setPreparedDurationPitchesLive, setPreparedDurationRestLive, setSelectedAccidentalLive, storedInputVoiceAt]);

  /** All prepared tones go to the next line or space, with the signs that hold there (MuseScore `NotationNoteInput::moveInputNotes`). */
  const stepInputByDurationPitches = useCallback((direction: 1 | -1) => {
    const anchor = selectedNoteRef.current ?? selectedNote;
    if (!anchor) return;
    const current = preparedDurationPitchesRef.current;
    const tones = current.length > 0 ? current : [anchor.isRest ? laneRegisterReference(coreDocument, anchor, storedInputVoiceAt(anchor)) : anchor];
    setSelectedAccidentalLive(null);
    setPreparedDurationRestLive(false);
    setPreparedDurationPitchesLive(tones.map(({ step, octave, alter }) => {
      const drums = drumStaffAt(coreDocument, anchor);
      if (drums) {
        const next = neighbouringDrum(drums.part, drums.staff, { kind: 'note', pitch: { step, octave, alter } } as NoteEvent, direction);
        return prepareDurationPitch((next && drumPitchAt(coreDocument, anchor, { step, octave, drumKey: next.key })) ?? { step, octave, alter });
      }
      const line = Math.max(0, Math.min(74, diatonicPitchIndex(step, octave) + direction));
      const moved = { step: 'CDEFGAB'[line % 7]!, octave: Math.floor(line / 7) };
      return prepareDurationPitch({ ...moved, alter: resolveMeasureAccidentalAlter(coreDocument, {
        corePartId: anchor.corePartId, measureNumber: anchor.measureNumber, staffIndex: anchor.staffIndex, timestampNum: anchor.timestampNum, timestampDen: anchor.timestampDen, ...moved,
      }) });
    }));
  }, [coreDocument, selectedNote, setPreparedDurationPitchesLive, setPreparedDurationRestLive, setSelectedAccidentalLive, storedInputVoiceAt]);

  const moveInputByDurationPitchCursor = useCallback((direction: 1 | -1) => {
    const anchor = selectedNoteRef.current ?? selectedNote;
    if (!anchor) return;
    const current = preparedDurationPitchesRef.current;
    const active = current[current.length - 1]
      ?? prepareDurationPitch((({ step, octave, alter }) => ({ step, octave, alter }))(
        anchor.isRest ? laneRegisterReference(coreDocument, anchor, storedInputVoiceAt(anchor)) : anchor,
      ));
    const semitones = (active.midi === 0 && direction < 0) || (active.midi === 127 && direction > 0)
      ? 0
      : direction;
    const movedPitch = transposeSelectedPitch({
      ...anchor,
      ...active,
      isRest: false,
    }, semitones);
    const moved = prepareDurationPitch(movedPitch);
    const next = current.length > 0 ? [...current.slice(0, -1), moved] : [moved];
    setPreparedDurationRestLive(false);
    setPreparedDurationPitchesLive([...new Map(next.map((pitch) => [pitch.midi, pitch])).values()]
      .sort((left, right) => left.midi - right.midi));
  }, [coreDocument, selectedNote, setPreparedDurationPitchesLive, setPreparedDurationRestLive, storedInputVoiceAt]);

  const removeLastPreparedDurationTone = useCallback(() => {
    if (preparedDurationRestRef.current) {
      setPreparedDurationRestLive(false);
      const anchor = selectedNoteRef.current ?? selectedNote;
      const pitchSource = anchor?.isRest ? laneRegisterReference(coreDocument, anchor, storedInputVoiceAt(anchor)) : anchor;
      setPreparedDurationPitchesLive([prepareDurationPitch(pitchSource
        ? { step: pitchSource.step, octave: pitchSource.octave, alter: pitchSource.alter }
        : { step: 'C', octave: 4, alter: 0 })]);
      return true;
    }
    if (preparedDurationPitchesRef.current.length <= 1) return false;
    setPreparedDurationPitchesLive(preparedDurationPitchesRef.current.slice(0, -1));
    return true;
  }, [coreDocument, selectedNote, setPreparedDurationPitchesLive, setPreparedDurationRestLive, storedInputVoiceAt]);

  const changeInputByDurationOctave = useCallback((direction: 1 | -1) => {
    if (!inputByDurationModeRef.current) {
      changeOctave(direction);
      return;
    }
    if (preparedDurationRestRef.current || preparedDurationPitchesRef.current.length === 0) return;
    const pitches = preparedDurationPitchesRef.current;
    const active = pitches[pitches.length - 1]!;
    const moved = prepareDurationPitch({
      ...active,
      octave: Math.max(-1, Math.min(9, active.octave + direction)),
    });
    setPreparedDurationPitchesLive([...pitches.slice(0, -1), moved]
      .sort((left, right) => left.midi - right.midi));
  }, [changeOctave, setPreparedDurationPitchesLive]);

  /**
   * Backspace in note input (K3): the note or chord just entered becomes a rest again and the cursor
   * stands on its place, as MuseScore's `cmdDeleteSelection` sets the input position to the deleted
   * chord. False when there is nothing entered before the cursor.
   */
  const takeBackLastEntry = useCallback(() => {
    const entered = lastNoteInputRef.current;
    const cursor = selectedNoteRef.current ?? selectedNote;
    if (!entered || entered.isRest || !cursor || selectedNotesRef.current.length > 1) return false;
    if (selectedNotesPositionallyEqual(cursor, entered)) return false;
    const slot = {
      coreMeasureId: entered.coreMeasureId ?? null,
      corePartId: entered.corePartId ?? null,
      measureNumber: entered.measureNumber,
      staffIndex: entered.staffIndex,
      voiceId: entered.voiceId,
      timestampNum: entered.timestampNum,
      timestampDen: entered.timestampDen,
    };
    const main = findEventReference(coreDocument, slot)?.event ?? null;
    if (!main?.durationType) return false;
    const commands: ScoreCommand[] = [{ type: 'replaceWithRest', coreEntityId: null, ...slot, durationType: main.durationType, isDotted: Boolean(main.isDotted) }];
    const next = applyEditorCommands(commands);
    if (next.xml === xml || next.diagnostics.some((entry) => entry.code.endsWith('_rejected'))) return false;
    const onset = entered.timestampNum / Math.max(entered.timestampDen, 1);
    const lane = getSelectionLaneOrder(next.coreDocument, entered).filter((entry) => matchesSelectionLane(entry, entered));
    // The rest that is left may be merged with the rests after it; the cursor keeps the onset.
    const host = lane.filter((entry) => (
      entry.measureNumber === entered.measureNumber && entry.timestampNum / Math.max(entry.timestampDen, 1) <= onset + 1e-9
    )).at(-1) ?? null;
    if (!host) return false;
    const cursorAfter: SelectedNote = { ...host, timestampNum: entered.timestampNum, timestampDen: entered.timestampDen };
    onApplyCommands(commands, { selectionAnchor: null, redoSelectionAnchor: toSelectionAnchor(cursorAfter, [cursorAfter]) });
    beyondScoreRef.current = null;
    inputSlurRef.current = null;
    lastNoteInputRef.current = lane.filter((entry) => compareSelectedNotes(entry, cursorAfter) < 0 && !entry.isRest).at(-1) ?? null;
    selectSingleNote(cursorAfter, { visualOnly: false, text: null, measureNumber: cursorAfter.measureNumber, staffIndex: cursorAfter.staffIndex });
    return true;
  }, [applyEditorCommands, coreDocument, onApplyCommands, selectSingleNote, selectedNote, xml]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Don't intercept when the user types in a field or picks in a select/listbox. Cmd/Ctrl
    // shortcuts (Copy, Paste, ...) still reach the score from a select, which has no use for them.
    const target = e.target as HTMLElement;
    if (isTypingTarget(target) || (isTextEntryTarget(target) && !(e.metaKey || e.ctrlKey))) return;

    // A held key repeats navigation only. Entry, edit and mode keys act once per physical press,
    // so a held note name, rest, Delete or N never commits or toggles again.
    if (e.repeat && !isRepeatableNavigationKey(e.key)) {
      e.preventDefault();
      return;
    }

    const metaKey = e.metaKey || e.ctrlKey;
    // H is the German name of B (MuseScore `note-b`: B, H); the keyboard piano reads the key itself.
    const typedKey = e.key.toUpperCase();
    const key = typedKey === 'H' && !metaKey && !e.altKey ? 'B' : typedKey;
    const keyboardLayout = getActiveKeyboardLayoutContext();
    // MuseScore: Shift and an arrow move the end of the selected line or slur.
    const line = selectedNoteRef.current ? null : selectedVisualRef.current?.mark;
    if (line && e.shiftKey && !metaKey && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && spanPlaces(coreDocument, line.kind, line.directionId, 'stop')) {
      e.preventDefault();
      moveLineEnd(line.kind, e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    // Enter opens the field of a text that is selected, as a double click does.
    if (line && e.key === 'Enter' && !metaKey && !e.shiftKey && !e.altKey && !noteInputModeRef.current && (e.target as Element | null)?.closest?.('a, button, input, select, textarea') == null) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent('nex-note:open-inline-entry', { detail: { kind: 'selectedMark' } }));
      return;
    }
    // Selection commands in note input act on the note just entered; the cursor stays put.
    const keepingInputCursor = (action: () => void) => {
      const cursor = selectedNoteRef.current ?? selectedNote;
      const actsOnEnteredNote = Boolean(cursor && resolveEditTargets().note !== cursor);
      // A Shift+Arrow range in note input leaves the cursor where it was; the action ends the range.
      const rangeCursor = noteInputModeRef.current && selectedNotesRef.current.length > 1 ? rangeCursorRef.current : null;
      action();
      const restore = rangeCursor ?? (actsOnEnteredNote ? cursor : null);
      if (restore) {
        selectSingleNote(restore, { visualOnly: false, text: null, measureNumber: restore.measureNumber, staffIndex: restore.staffIndex });
      }
    };

    // Electron owns the platform quit accelerator. Never let Cmd/Ctrl+Q fall
    // through to the bare Q notation action if the renderer receives it.
    if (metaKey && key === 'Q') return;

    // Dynamics: Alt/Option+. louder, Alt/Option+, softer. The physical code is Period/Comma on US, UK
    // and German/Austrian keyboards; macOS Option replaces the printed character.
    if (e.altKey && !metaKey && !e.shiftKey && (e.code === 'Period' || e.code === 'Comma' || e.key === '.' || e.key === ',')) {
      const louder = e.code === 'Period' || (e.code !== 'Comma' && e.key === '.');
      e.preventDefault();
      if (selectedNote || selectedNotes.length > 0) keepingInputCursor(() => { stepDynamic(louder ? 1 : -1); });
      return;
    }

    if (metaKey && key === 'D' && !(noteInputModeRef.current && e.shiftKey)) {
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        duplicateSelection();
      }
      return;
    }

    if (metaKey && key === 'X') {
      if (shouldUseNativeClipboardShortcut(target)) return;
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        // Only a successful copy may delete: a failed copy keeps the music and shows its error.
        if (copySelectedRange()) deleteSelectedNote({ collapseToFirst: true });
      }
      return;
    }

    if (metaKey && key === 'C' && !(noteInputModeRef.current && e.shiftKey)) {
      if (shouldUseNativeClipboardShortcut(target)) return;
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        copySelectedRange();
      }
      return;
    }

    if (metaKey && key === 'V' && !(noteInputModeRef.current && e.shiftKey)) {
      if (shouldUseNativeClipboardShortcut(target)) return;
      if (selectedNote && clipboard) {
        e.preventDefault();
        pasteContent();
      }
      return;
    }

    if (metaKey && key === 'A' && !(noteInputModeRef.current && e.shiftKey)) {
      // Without a selection there is no voice to go by: everything that is written.
      e.preventDefault();
      if (selectedNote) selectAllInVoice();
      else selectNotes(buildSemanticSelectionEntries(coreDocument).filter((entry) => !entry.isRest));
      return;
    }

    const chordInputShortcut = resolveKeyboardChordInputShortcut({
      key: e.key,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
    });
    if (chordInputShortcut) {
      e.preventDefault();
      if (chordInputShortcut === 'toggleChordInput') {
        setChordInputModeLive(!chordInputModeRef.current);
      } else {
        focusChordSymbolInput();
      }
      return;
    }

    if (metaKey && key === 'H') {
      e.preventDefault();
      focusChordSymbolInput();
      return;
    }

    if (
      stepInputKeyboardModeRef.current
      && !e.metaKey
      && !e.ctrlKey
      && !e.altKey
      && !e.shiftKey
    ) {
      const qwertyPitch = resolveQwertyPianoKeyEvent(e);
      if (qwertyPitch) {
        const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
        if (currentSelectedNote) {
          e.preventDefault();
          if (noteInputModeRef.current) {
            const writtenAccidental = selectedAccidentalRef.current ?? undefined;
            insertNote(qwertyPitch.step, qwertyPitch.octave, {
              alter: writtenAccidental ? writtenAccidentalToAlter(writtenAccidental) : qwertyPitch.alter,
              writtenAccidental,
            });
          } else {
            replaceSelectedPitchAndAdvance(qwertyPitch.step, qwertyPitch.octave, qwertyPitch.alter);
          }
        }
        return;
      }
    }

    if (key === 'J' && !metaKey && !e.altKey && !e.shiftKey) {
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        keepingInputCursor(respellEnharmonically);
      }
      return;
    }

    if (key === 'P' && !metaKey && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      toggleStepInputKeyboardMode();
      return;
    }

    if (key === 'M' && !metaKey && !e.altKey) {
      e.preventDefault();
      toggleInputByDurationMode();
      return;
    }

    if (key === 'N' && !e.shiftKey) {
      e.preventDefault();
      toggleNoteInput();
      return;
    }

    const entryModeShortcut = resolveKeyboardEntryModeShortcut({
      key: e.key,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
    });
    if (entryModeShortcut) {
      e.preventDefault();
      setEntryModeLive(entryModeShortcut === 'toggle'
        ? (entryModeRef.current === 'insert' ? 'overwrite' : 'insert')
        : entryModeShortcut);
      return;
    }

    const altNumberKeyMap: Record<string, string> = { '¡': '1', '™': '2', '£': '3', '¢': '4' };
    const voiceCodeMatch = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    const voiceShortcut = /^[1-4]$/.test(e.key)
      ? e.key
      : altNumberKeyMap[e.key] ?? voiceCodeMatch?.[1] ?? null;
    if ((e.ctrlKey || e.metaKey) && e.altKey && voiceShortcut) {
      e.preventDefault();
      const voice = Number(voiceShortcut) as 1 | 2 | 3 | 4;
      // Outside note input the key moves the selected notes to that voice (K7); otherwise, and with
      // a rest or nothing selected, it chooses the voice the next entry goes to.
      if (!noteInputModeRef.current && moveSelectionToVoice(voice)) return;
      setSelectedVoiceLive(voice);
      return;
    }

    if (key === 'ESCAPE') {
      e.preventDefault();
      setStepInputKeyboardModeLive(false);
      setInputByDurationModeLive(false);
      setNoteInputModeLive(false);
      clearSelection();
      return;
    }

    if (
      inputByDurationModeRef.current
      && (key === 'BACKSPACE' || key === 'DELETE')
      && removeLastPreparedDurationTone()
    ) {
      e.preventDefault();
      return;
    }

    const deleteAction = resolveKeyboardDeleteAction({
      key: e.key,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      ctrlKey: e.ctrlKey,
      hasSelection: Boolean(selectedNote || selectedNotes.length > 0)
        || (!e.shiftKey && !metaKey && findSelectedVisualDeleteCommand() != null),
      noteInputMode,
    });
    if (deleteAction === 'deleteBars') {
      e.preventDefault();
      editBars('delete');
      return;
    }
    if (e.key === 'Insert' && !metaKey && !e.altKey && !e.shiftKey) {
      if (editBars('insertBefore')) e.preventDefault();
      return;
    }
    if (key === 'B' && metaKey && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      editBars('append');
      return;
    }
    // The key beside the digits of a Mac keypad, and Finale's R.
    if (e.key === 'Clear' && !metaKey && !e.altKey) {
      e.preventDefault();
      entryToRest();
      return;
    }
    if (deleteAction === 'delete') {
      e.preventDefault();
      if (e.key === 'Backspace' && noteInputModeRef.current && takeBackLastEntry()) return;
      deleteSelectedNote();
      return;
    }
    if (deleteAction === 'rippleDelete') {
      e.preventDefault();
      rippleDelete();
      return;
    }
    if (deleteAction === 'clearMeasureVoice') {
      e.preventDefault();
      clearMeasureVoice();
      return;
    }

    if (key === 'Q' && e.shiftKey && !metaKey && !e.altKey) {
      e.preventDefault();
      applyDurationTransform(decreaseDottedDuration);
      return;
    }

    if (key === 'W' && e.shiftKey && !metaKey && !e.altKey) {
      e.preventDefault();
      applyDurationTransform(increaseDottedDuration);
      return;
    }

    if (key === 'Q' && !metaKey && !e.altKey) {
      e.preventDefault();
      applyDurationTransform((duration, dotted) => ({ duration: halveDuration(duration), dotted }));
      return;
    }

    if (key === 'W' && !metaKey && !e.altKey) {
      e.preventDefault();
      applyDurationTransform((duration, dotted) => ({ duration: doubleDuration(duration), dotted }));
      return;
    }

    const accidentalShortcut = resolveKeyboardAccidentalShortcut(e, keyboardLayout);
    if (accidentalShortcut) {
      e.preventDefault();
      applyAccidentalChoice(accidentalShortcut, true);
      return;
    }

    // Tie and slur — standard shortcuts matching MuseScore
    if (key === 'X' && e.shiftKey && !metaKey && !e.altKey) {
      if (selectedNote || selectedNotes.length > 0) { e.preventDefault(); keepingInputCursor(toggleSlashNotehead); }
      return;
    }

    if (key === 'V' && !e.shiftKey && !metaKey && !e.altKey) {
      if (selectedNote || selectedNotes.length > 0) { e.preventDefault(); keepingInputCursor(toggleHidden); }
      return;
    }

    if (key === 'X' && !e.shiftKey && !metaKey && !e.altKey) {
      if (selectedNote || selectedNotes.length > 0) { e.preventDefault(); keepingInputCursor(toggleStemDirection); }
      return;
    }

    if (key === 'T') {
      if (noteInputModeRef.current || selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        activateTie();
      }
      return;
    }

    // MuseScore `add-hairpin` and `add-hairpin-reverse`: the characters `<` and `>` as typed.
    if ((e.key === '<' || e.key === '>') && !metaKey && !e.altKey) {
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        keepingInputCursor(() => addHairpin(e.key === '<' ? 'crescendo' : 'diminuendo'));
      }
      return;
    }

    const articulationShortcut = resolveKeyboardArticulationShortcut(e, keyboardLayout);
    if (articulationShortcut) {
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        keepingInputCursor(() => toggleArticulation(articulationShortcut));
      }
      return;
    }

    if (key === 'S') {
      if (noteInputModeRef.current && !chordInputModeRef.current) {
        // MuseScore: S ends the open input slur; otherwise it slurs the selection (the note just
        // entered, or a Shift+Arrow range) and keeps that slur open for the notes entered next.
        e.preventDefault();
        if (inputSlurRef.current) {
          inputSlurRef.current = null;
          return;
        }
        const range = selectedNotesRef.current.length > 1 ? [...selectedNotesRef.current].filter((entry) => !entry.isRest).sort(compareSelectedNotes) : [];
        if (range.length > 1) {
          keepingInputCursor(toggleSlur);
          inputSlurRef.current = { start: range[0]!, end: range[range.length - 1]! };
          return;
        }
        const entered = resolveEditTargets().note;
        if (entered && !entered.isRest) inputSlurRef.current = { start: entered, end: null };
        return;
      }
      if (selectedNote || selectedNotes.length > 0) { e.preventDefault(); toggleSlur(); }
      return;
    }

    const tupletShortcut = resolveKeyboardTupletShortcut(e);
    if (tupletShortcut) {
      if (selectedNote || selectedNotes.length > 0) {
        e.preventDefault();
        addTupletToSelection(tupletShortcut as TupletNumber);
      }
      return;
    }

    if (e.key === '/' && (selectedNote || selectedNotes.length > 0)) {
      if (metaKey) {
        e.preventDefault();
        fillSlashMeasure();
        return;
      }
      e.preventDefault();
      keepingInputCursor(addGraceNoteAtSelection);
      return;
    }

    const guitarStringDigit = e.altKey && !metaKey ? shortcutDigit(e) : null;
    const guitarStringShortcut = guitarStringDigit && /^[1-6]$/.test(guitarStringDigit)
      ? Number(guitarStringDigit) as GuitarStringNumber
      : null;
    if (guitarInputModeRef.current && guitarStringShortcut) {
      e.preventDefault();
      setSelectedGuitarStringLive(guitarStringShortcut);
      return;
    }

    const intervalShortcut = resolveKeyboardIntervalShortcut({
      key: e.key,
      code: e.code,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
    });
    if (!guitarInputModeRef.current && intervalShortcut) {
      const currentSelectedNote = noteInputModeRef.current
        ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote)
        : (selectedNoteRef.current ?? selectedNote);
      if (currentSelectedNote && !currentSelectedNote.isRest) {
        e.preventDefault();
        addIntervalAbove(intervalShortcut, e.shiftKey);
      }
      return;
    }

    const guitarFretShortcut = guitarInputModeRef.current && noteInputModeRef.current && !e.altKey && !metaKey
      ? shortcutDigit(e)
      : null;
    if (guitarFretShortcut !== null && guitarFretShortcut !== undefined) {
      const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
      if (currentSelectedNote) {
        e.preventDefault();
        if (guitarFretCommitTimerRef.current) clearTimeout(guitarFretCommitTimerRef.current);
        const nextBuffer = `${guitarFretBufferRef.current}${guitarFretShortcut}`.slice(-2);
        setGuitarFretBufferLive(nextBuffer);
        setSelectedGuitarFretLive(Number(nextBuffer));
        const commit = () => insertGuitarFret(selectedGuitarStringRef.current, Number(guitarFretBufferRef.current || nextBuffer));
        if (nextBuffer.length >= 2 || guitarFretShortcut === '0') {
          commit();
        } else {
          guitarFretCommitTimerRef.current = setTimeout(commit, 450);
        }
      }
      return;
    }

    const durationShortcut = resolveKeyboardDurationShortcut({
      key: e.key,
      code: e.code,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      ctrlKey: e.ctrlKey,
    });

    // Duration shortcuts - MuseScore layout: 1=64th ... 7=whole, 8=breve, 9=longa.
    if (durationShortcut) {
      e.preventDefault();
      if (durationShortcut.type === 'selectDuration') {
        if (inputByDurationModeRef.current) commitPreparedDurationInput(durationShortcut.duration);
        else if (!noteInputModeRef.current && (selectedNoteRef.current ?? selectedNote)) {
          // Outside note input the key changes the selected note or rest and arms the value (K1).
          applyDurationTransform(() => ({ duration: durationShortcut.duration, dotted: false }));
        } else {
          // As in MuseScore, choosing a note value clears the augmentation dot; duration-first
          // input (M) keeps it because the dot is set before the committing duration key.
          setSelectedDurationLive(durationShortcut.duration);
          setIsDottedLive(false);
        }
      }
      return;
    }

    // Rest insert
    // Cmd+0 is the zoom.
    if (!metaKey && (key === 'R' || e.key === '0')) {
      if (inputByDurationModeRef.current && e.key === '0') {
        e.preventDefault();
        prepareInputByDurationRest();
        return;
      }
      if (key === 'R' && noteInputMode && lastNoteInputRef.current && !e.shiftKey) {
        e.preventDefault();
        repeatLastInput();
        return;
      }
      if (key === 'R' && !noteInputMode && !e.shiftKey) {
        if (selectedNote || selectedNotes.length > 0) { e.preventDefault(); repeatSelection(); }
        return;
      }
      if (!selectedNote) return;
      e.preventDefault();
      // MuseScore `putRestToSelection`: outside note input, `0` starts note input at the selection
      // and writes a rest of the armed value over it (F16); it never pushes the bar later.
      if (!noteInputModeRef.current && e.key === '0') toggleNoteInput();
      insertRest();
      return;
    }

    // MuseScore `pitch-up-diatonic` in this mode: always the prepared pitch, also right after a note was entered.
    if (inputByDurationModeRef.current && e.altKey && e.shiftKey && !metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      stepInputByDurationPitches(e.key === 'ArrowUp' ? 1 : -1);
      return;
    }
    const activeNoteInputTarget = noteInputModeRef.current ? lastNoteInputRef.current : null;
    if (
      inputByDurationModeRef.current
      && (!activeNoteInputTarget || activeNoteInputTarget.isRest)
      && !e.altKey
      && !e.shiftKey
    ) {
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && metaKey) {
        e.preventDefault();
        changeInputByDurationOctave(e.key === 'ArrowUp' ? 1 : -1);
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        moveInputByDurationPitchCursor(e.key === 'ArrowUp' ? 1 : -1);
        return;
      }
    }

    // Dotted toggle
    // The key of a German keypad types a comma.
    if (e.key === '.' || e.code === 'NumpadDecimal') {
      e.preventDefault();
      if (!noteInputModeRef.current && (selectedNoteRef.current ?? selectedNote)) {
        applyDurationTransform((duration, dotted) => ({ duration, dotted: !dotted }));
        return;
      }
      setIsDottedLive(!isDottedRef.current);
      return;
    }

    // Ctrl/Cmd+Shift+vertical arrows: move a single selected note to the adjacent staff.
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && metaKey && e.altKey && !e.shiftKey) {
      e.preventDefault();
      navigateToChordEnd(e.key === 'ArrowUp' ? 'top' : 'bottom');
      return;
    }
    if (e.key === 'ArrowUp' && e.shiftKey && metaKey) { e.preventDefault(); moveSelectedNoteToAdjacentStaff('up'); return; }
    if (e.key === 'ArrowDown' && e.shiftKey && metaKey) { e.preventDefault(); moveSelectedNoteToAdjacentStaff('down'); return; }

    // Alt+Shift+vertical arrows: one step of the key (MuseScore `pitch-up-diatonic`, K2).
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey && e.altKey && !metaKey) {
      e.preventDefault();
      changeOctave(e.key === 'ArrowUp' ? 1 : -1, 'diatonic');
      return;
    }

    // Shift+vertical arrows: octave the active/last typed note.
    if (e.key === 'ArrowUp' && e.shiftKey) { e.preventDefault(); changeOctave(1); return; }
    if (e.key === 'ArrowDown' && e.shiftKey) { e.preventDefault(); changeOctave(-1); return; }

    // Shift+horizontal arrows: extend or shrink the selection by one note.
    if (e.key === 'ArrowLeft' && e.shiftKey) { e.preventDefault(); extendSelection('prev', metaKey ? 'bar' : 'note'); return; }
    if (e.key === 'ArrowRight' && e.shiftKey) { e.preventDefault(); extendSelection('next', metaKey ? 'bar' : 'note'); return; }

    // Ctrl/Cmd+Arrow: jump by measure.
    if (e.key === 'ArrowLeft' && metaKey) { e.preventDefault(); navigateToMeasureBoundary('prev'); return; }
    if (e.key === 'ArrowRight' && metaKey) { e.preventDefault(); navigateToMeasureBoundary('next'); return; }

    // Alt/Option+ArrowUp/Down: move vertically across voices/staves at the same timestamp.
    if (e.key === 'ArrowUp' && e.altKey) { e.preventDefault(); navigateVertical('up'); return; }
    if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); navigateVertical('down'); return; }

    if (metaKey && e.shiftKey && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); extendSelection(e.key === 'End' ? 'next' : 'prev', 'score'); return; }
    if (e.shiftKey && !e.altKey && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); extendSelection(e.key === 'End' ? 'next' : 'prev', 'row'); return; }
    if (metaKey && e.key === 'Home') { e.preventDefault(); navigateToScoreBoundary('start'); return; }
    if (metaKey && e.key === 'End') { e.preventDefault(); navigateToScoreBoundary('end'); return; }

    // Plain Arrow keys: note navigation and chromatic pitch change
    if (e.key === 'ArrowLeft') { e.preventDefault(); navigateNote('prev'); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); navigateNote('next'); return; }
    if (e.key === 'ArrowUp' && metaKey) { e.preventDefault(); changeOctave(1); return; }
    if (e.key === 'ArrowDown' && metaKey) { e.preventDefault(); changeOctave(-1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); transposeSelectedBySemitone(1); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); transposeSelectedBySemitone(-1); return; }

    // Pitch keys (A–G): change pitch of selected note or insert in note-input mode. With Cmd/Ctrl or Alt a
    // letter is another command (Cmd+F finds a bar), except Cmd+Shift+letter, which adds a tone in note input.
    if (/^[A-G]$/.test(key)) {
      if (e.altKey || (metaKey && !(e.shiftKey && noteInputModeRef.current))) return;
      e.preventDefault();
      const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
      const currentSelectedVisual = selectedVisualRef.current ?? selectedVisual;
      const measureAnchorSelection = Boolean(currentSelectedVisual?.visualOnly && !currentSelectedVisual.text);
      const resolveTypedPitch = (reference: SelectedNote, placement: 'closest' | 'above'): { step: string; octave: number; alter: number; drumKey?: number } => {
        const drum = drumPitchOfLetter(coreDocument, currentSelectedNote ?? reference, key);
        if (drum) return drum;
        const diatonicPitch = resolvePitchNameEntry(key, 0, reference, placement);
        const inputPosition = currentSelectedNote ?? reference;
        const alter = selectedAccidentalRef.current
          ? writtenAccidentalToAlter(selectedAccidentalRef.current)
          : resolveMeasureAccidentalAlter(coreDocument, {
            corePartId: inputPosition.corePartId,
            measureNumber: inputPosition.measureNumber,
            staffIndex: inputPosition.staffIndex,
            timestampNum: inputPosition.timestampNum,
            timestampDen: inputPosition.timestampDen,
            step: key,
            octave: diatonicPitch.octave,
          });
        return { ...diatonicPitch, alter };
      };
      if (inputByDurationModeRef.current && currentSelectedNote) {
        prepareInputByDurationPitch(key, e.shiftKey);
        return;
      }
      if (noteInputModeRef.current && currentSelectedNote) {
        const addingChordTone = (e.shiftKey && !metaKey) || chordInputModeRef.current;
        const inputReference = lastNoteInputRef.current ?? currentSelectedNote;
        // Rests carry a placeholder pitch, not a new melodic register, and another voice's note
        // does not set this voice's register. Resolve the preceding pitch from the entry voice
        // so a voice change, Undo and navigation cannot leave a stale octave behind.
        const entryVoice = storedInputVoiceAt(currentSelectedNote);
        const precedingNote = inputReference.isRest || !matchesSelectionLane(inputReference, { ...currentSelectedNote, voiceId: entryVoice })
          ? laneRegisterReference(coreDocument, inputReference.isRest ? inputReference : currentSelectedNote, entryVoice)
          : inputReference;
        // MuseScore resolves a plain letter nearest to the lowest note of the previous chord
        // (NoteInput::resolveNoteInputParams uses downNote()).
        const precedingChord = precedingNote.isRest
          ? []
          : getSimultaneousPitchedNotes(coreDocument, precedingNote).filter((note) => note.voiceId === precedingNote.voiceId);
        const melodicReference = precedingChord.length > 1
          ? precedingChord.reduce((lowest, note) => (
            diatonicPitchIndex(note.step, note.octave) < diatonicPitchIndex(lowest.step, lowest.octave) ? note : lowest
          ), precedingChord[0]!)
          : precedingNote;
        // MuseScore adds a Shift chord tone to the current selection, which after an entry is the
        // note just entered (NoteInput::addPitch with addFlag). nex-note's selection is the next
        // slot, so the chord anchor is the last entered note; the cursor stays where it is.
        const shiftChordAnchor = e.shiftKey && !metaKey && !chordInputModeRef.current
          && lastNoteInputRef.current && !lastNoteInputRef.current.isRest
          ? lastNoteInputRef.current
          : null;
        const chordReferenceNote = shiftChordAnchor ?? currentSelectedNote;
        const sameVoiceChord = addingChordTone
          ? getSimultaneousPitchedNotes(coreDocument, chordReferenceNote)
            .filter((note) => note.voiceId === chordReferenceNote.voiceId)
          : [];
        const pitchReference = sameVoiceChord.length > 0
          ? sameVoiceChord.slice(1).reduce((highest, note) => (
            diatonicPitchIndex(note.step, note.octave) > diatonicPitchIndex(highest.step, highest.octave)
              ? note
              : highest
          ), sameVoiceChord[0]!)
          : melodicReference;
        const pitch = resolveTypedPitch(pitchReference, addingChordTone ? 'above' : 'closest');
        const writtenAccidental = selectedAccidentalRef.current ?? undefined;
        const lastEntered = !e.shiftKey && !metaKey ? beyondScoreCursor() : null;
        if (lastEntered) {
          if (enterBeyondScore(lastEntered, [{ ...pitch, writtenAccidental }]) && writtenAccidental) {
            setSelectedAccidentalLive(null);
          }
        } else if (metaKey && e.shiftKey) {
          insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental, insertAtCursor: true, movesMusic: true, target: currentSelectedNote });
        } else if (e.shiftKey && shiftChordAnchor) {
          const cursor = currentSelectedNote;
          insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental, asChord: true, target: shiftChordAnchor });
          if (!selectedNotesPositionallyEqual(cursor, shiftChordAnchor)) {
            selectSingleNote(cursor, {
              visualOnly: false,
              text: null,
              measureNumber: cursor.measureNumber,
              staffIndex: cursor.staffIndex,
            });
          }
        } else if (e.shiftKey) {
          insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental, asChord: true });
        } else if (storedInputVoiceAt(currentSelectedNote) !== currentSelectedNote.voiceId) {
          // The input voice already has a note at the cursor's onset: enter over it like any entry in
          // that voice, with the armed value and an advancing cursor (F35; MuseScore writes the input
          // state's duration with setNoteRest). It used to change the pitch only.
          const entryVoice = storedInputVoiceAt(currentSelectedNote);
          const voiceNoteAtCursor = buildSemanticSelectionEntries(coreDocument).find((entry) => (
            !entry.isRest
            && entry.measureNumber === currentSelectedNote.measureNumber
            && entry.staffIndex === currentSelectedNote.staffIndex
            && entry.voiceId === entryVoice
            && (!currentSelectedNote.corePartId || !entry.corePartId || entry.corePartId === currentSelectedNote.corePartId)
            && timestampsEqual(entry.timestampNum, entry.timestampDen, currentSelectedNote.timestampNum, currentSelectedNote.timestampDen)
          ));
          const replacedSelectedVoice = Boolean(voiceNoteAtCursor);
          if (voiceNoteAtCursor) {
            insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental, target: toSelectedNote(voiceNoteAtCursor) });
          }
          // The active voice has no note at the cursor yet: enter it at the cursor's onset (MuseScore
          // keeps the input position when the voice changes), not at the last entered note.
          if (!replacedSelectedVoice) insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental, insertAtCursor: true, target: currentSelectedNote });
        } else {
          insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental });
        }
      } else if (measureAnchorSelection && currentSelectedNote) {
        const pitch = resolveTypedPitch(currentSelectedNote.isRest ? clefMiddleLineReference(coreDocument, currentSelectedNote) : currentSelectedNote, 'closest');
        setNoteInputModeLive(true);
        insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental: selectedAccidentalRef.current ?? undefined });
      } else if (currentSelectedNote?.isRest) {
        // The octave comes from the note before the rest in its voice, as it does when note input was
        // started with N; the middle line of the clef only when the voice has no note yet (K12).
        const pitch = resolveTypedPitch(laneRegisterReference(coreDocument, currentSelectedNote, storedInputVoiceAt(currentSelectedNote)), 'closest');
        // A letter on a selected rest starts note input with the cursor on that rest; the entry then
        // takes the note-input path, which keeps a tuplet the rest belongs to (F22).
        lastNoteInputRef.current = currentSelectedNote;
        setNoteInputModeLive(true);
        insertNote(pitch.step, pitch.octave, { alter: pitch.alter, drumKey: pitch.drumKey, writtenAccidental: selectedAccidentalRef.current ?? undefined });
      } else if (currentSelectedNote && !currentSelectedNote.isRest) {
        changePitchToLetter(key);
      }
      return;
    }
  }, [coreDocument, selectedNote, selectedNotes.length, selectedVisual, Boolean(clipboard), duplicateSelection, copySelectedRange, pasteContent, deleteSelectedNote, entryToRest, rippleDelete, clearMeasureVoice, applyDurationTransform, applyAccidentalChoice, addGraceNoteAtSelection, addTupletToSelection, addIntervalAbove, fillSlashMeasure, changeInputByDurationOctave, changeOctave, changePitchToLetter, replaceSelectedPitchAndAdvance, replaceSelectedVoicePitchAtAnchor, insertNote, insertGuitarFret, insertRest, moveInputByDurationPitchCursor, navigateNote, extendSelection, navigateToMeasureBoundary, navigateToScoreBoundary, navigateToChordEnd, navigateVertical, selectAllInVoice, toggleStemDirection, toggleSlashNotehead, toggleArticulation, addHairpin, moveLineEnd, stepInputByDurationPitches, takeBackLastEntry, editBars, moveSelectionToVoice, activateTie, toggleSlur, toggleHidden, handleNoteClick, clearSelection, transposeSelectedBySemitone, respellEnharmonically, moveSelectedNoteToAdjacentStaff, prepareInputByDurationPitch, prepareInputByDurationRest, removeLastPreparedDurationTone, toggleInputByDurationMode, toggleNoteInput, toggleStepInputKeyboardMode, repeatLastInput, repeatSelection, commitPreparedDurationInput, setChordInputModeLive, setDuration, setEntryModeLive, setInputByDurationModeLive, setIsDottedLive, setNoteInputModeLive, setPreparedDurationPitchesLive, setStepInputKeyboardModeLive, setSelectedDurationLive, setSelectedVoiceLive, setSelectedGuitarStringLive, resolveEditTargets, selectSingleNote, beyondScoreCursor, enterBeyondScore]);

  return {
    selection: {
      entityIds: selectedNotes
        .map((note) => note.coreEntityId)
        .filter((value): value is string => Boolean(value)),
      anchorEntityId: (lastSelectedRef.current ?? selectedNote)?.coreEntityId ?? null,
      anchor: lastSelectedRef.current ?? selectedNote,
      selectionCount: selectedNotes.length || ((lastSelectedRef.current ?? selectedNote) ? 1 : 0),
      partId: (lastSelectedRef.current ?? selectedNote)?.corePartId ?? null,
      staffIndex: (lastSelectedRef.current ?? selectedNote)?.staffIndex,
      voiceId: (lastSelectedRef.current ?? selectedNote)?.voiceId,
    } satisfies EditorSelection,
    noteInputAnchor: noteInputMode ? (lastNoteInputRef.current ?? selectedNoteRef.current ?? selectedNote) : (selectedNoteRef.current ?? selectedNote),
    selectedText,
    selectedNote,
    selectedNotes,
    clipboardCount: [clipboard, ...(clipboard?.below ?? []).map((entry) => entry.content)].reduce((count, content) => count + (content?.timeline.length ?? 0), 0),
    noteInputMode,
    entryMode,
    chordInputMode,
    stepInputKeyboardMode,
    inputByDurationMode,
    preparedDurationPitchLabel: preparedDurationRest ? 'REST' : formatPreparedDurationPitches(preparedDurationPitches, options?.locale),
    preparedDurationActivePitch: preparedDurationRest
      ? null
      : preparedDurationPitches[preparedDurationPitches.length - 1] ?? null,
    leadsheetMode,
    guitarInputMode,
    selectedGuitarString,
    selectedGuitarFret,
    selectedGuitarTuning,
    guitarFretBuffer,
    selectedDuration,
    selectedAccidental,
    isDotted,
    selectedVoice,
    editorError,
    setEditorError,
    resetInputVoice,
    toggleNoteInput,
    toggleStepInputKeyboardMode,
    toggleInputByDurationMode,
    toggleEntryMode: () => setEntryModeLive(entryModeRef.current === 'insert' ? 'overwrite' : 'insert'),
    toggleChordInputMode: () => setChordInputModeLive(!chordInputModeRef.current),
    toggleLeadsheetMode: () => setLeadsheetModeLive(!leadsheetModeRef.current),
    toggleGuitarInputMode: () => {
      const next = !guitarInputModeRef.current;
      if (next && !noteInputModeRef.current) {
        ensureNoteInputAnchor();
        setNoteInputModeLive(true);
      }
      setGuitarInputModeLive(next);
    },
    setGuitarTuning: chooseGuitarTuning,
    guitarTuning,
    handleNoteClick,
    handleKeyDown,
    setDuration,
    setAccidental: applyAccidentalChoice,
    toggleDotted: () => {
      const currentSelectedNote = selectedNoteRef.current ?? selectedNote;
      if (!noteInputModeRef.current && currentSelectedNote) {
        const current = resolveDurationState(currentSelectedNote, selectedDurationRef.current, isDottedRef.current);
        changeNoteDuration(current.duration, !current.dotted);
        return;
      }
      setIsDottedLive(!isDottedRef.current);
    },
    setVoice: (v: 1 | 2 | 3 | 4) => setSelectedVoiceLive(v),
    deleteSelectedNote,
    canDeleteMark,
    selectedMark: selectedNote ? null : selectedVisual?.mark ?? null,
    selectedMarkText: canDeleteMark ? selectedVisual?.mark?.text ?? selectedVisual?.text ?? '' : null,
    rippleDelete,
    duplicateSelection,
    copySelectedRange,
    copySelection,
    cutSelection,
    pasteContent,
    pasteClipboard,
    clearSelection,
    restoreSelection,
    changePitch,
    changePitchToLetter,
    prepareInputByDurationPitch,
    prepareInputByDurationRest,
    changeInputByDurationOctave,
    replaceSelectedPitchAndAdvance,
    changeNoteDuration,
    changeOctave,
    insertNote,
    insertMidiChord,
    insertGuitarFret,
    setGuitarFretAtNote,
    toggleGuitarTechnique,
    placeNoteAt,
    insertRest,
    insertSlash,
    setHarmonyAtSelection,
    applyInlineEntryCommands,
    addHairpin,
    addLine,
    moveLineEnd,
    moveSpanEnd,
    fillSlashMeasure,
    navigateNote,
    extendSelection,
    navigateToMeasureBoundary,
    navigateVertical,
    navigateToScoreBoundary,
    selectAllInVoice,
    toggleArticulation,
    toggleNoteMark,
    toggleDoubleDot,
    toggleCueNotes,
    toggleHidden,
    moveRests,
    toggleBend,
    setBeam,
    setAccidentalDisplay,
    clearArticulations,
    addDynamic,
    toggleTie: activateTie,
    toggleSlur,
    stepDynamic,
    transposeSemitones,
    respellEnharmonically,
    moveSelectedNoteToAdjacentStaff,
    commitDraggedPitch,
    setNoteToInputValue,
    commitDraggedGuitarString,
    setBarline,
    addGraceNoteAtSelection,
    addAppoggiatura,
    addTupletToSelection,
    selectNotes,
    addIntervalAbove,
    addToneToLastEntry,
    pressDrum,
    takeBackLastEntry,
    setOsmd,
    DURATION_TYPE_MAP,
  };
}
