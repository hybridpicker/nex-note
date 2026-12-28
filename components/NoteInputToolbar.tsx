'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { NoteDuration, AccidentalChoice, NoteEntryMode, SelectedNote, ArticulationKind, BarlineKind, DynamicKind, GuitarTechniqueKind, TupletNumber } from '@/hooks/useNoteEditor';
import { EngravedClefGlyph } from '@/components/EngravedNoteGlyph';
import { translateMessage } from '@/lib/message-texts';
import { PaletteGroup, PaletteQuery } from '@/components/PaletteGroup';
import type { EditPaletteSectionId } from '@/components/EditPalette';
import { parseInlineEntry, type InlineEntryKind } from '@/src/score-input/inline-entry';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';
import { ARTICULATION_GLYPHS, RestValueGlyph, AccidentalGlyph, BarlineGlyph, NoteDurationGlyph, RestGlyph, type NotationBarline } from '@/components/NotationGlyphs';
import { describePosition } from '@/src/score-input/position-label';
import { inputVoiceOf } from '@/src/score-input/voice-mapping';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { keySignatureName } from '@/lib/key-names';
import { formatShortcutHint } from '@/lib/shortcut-hints';
import { GUITAR_TUNINGS, resolveGuitarFretPitch, resolveGuitarTuning, type GuitarTuningId, type GuitarTuningPreset } from '@/src/score-input/guitar-fretboard';
import { shownBar } from '@/src/score-core/bar-numbers';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { QWERTY_PIANO_KEYS } from '@/src/score-input/repitch-mode';
import type { MidiInputStatus } from '@/hooks/useMidiInput';
import type { DiatonicIntervalNumber } from '@/src/score-input/staff-pitch';

const NOTE_ICONS: Record<NoteDuration, React.ReactNode> = {
  '1': <NoteDurationGlyph duration="1" className="h-5 w-5" />,
  '2': <NoteDurationGlyph duration="2" />,
  '4': <NoteDurationGlyph duration="4" />,
  '8': <NoteDurationGlyph duration="8" />,
  '16': <NoteDurationGlyph duration="16" />,
  '32': <NoteDurationGlyph duration="32" />,
  '64': <NoteDurationGlyph duration="64" />,
  '128': <NoteDurationGlyph duration="128" />,
  breve: <NoteDurationGlyph duration="breve" className="h-[18px] w-[18px]" />,
  long: <NoteDurationGlyph duration="long" />,
};

// ─── Constants ────────────────────────────────────────────────────────────────

const DURATIONS: { key: NoteDuration; titleKey: TranslationKey }[] = [
  { key: '128', titleKey: 'note.duration.128' },
  { key: '64', titleKey: 'note.duration.64' },
  { key: '32', titleKey: 'note.duration.32' },
  { key: '16', titleKey: 'note.duration.16' },
  { key: '8',  titleKey: 'note.duration.8' },
  { key: '4',  titleKey: 'note.duration.4' },
  { key: '2',  titleKey: 'note.duration.2' },
  { key: '1',  titleKey: 'note.duration.1' },
  { key: 'breve', titleKey: 'note.duration.breve' },
  { key: 'long', titleKey: 'note.duration.long' },
];

const DURATION_SHORTCUTS: Record<NoteDuration, string> = {
  // No digit is left for it: half of a 64th.
  '128': '1, Q',
  '64': '1',
  '32': '2',
  '16': '3',
  '8': '4',
  '4': '5',
  '2': '6',
  '1': '7',
  breve: '8',
  long: '9',
};

const ACCIDENTALS: {
  value: Exclude<AccidentalChoice, null>;
  icon: React.ReactNode;
  titleKey: TranslationKey;
}[] = [
  { value: 'double-flat',  icon: <AccidentalGlyph accidental="double-flat" className="h-[18px] w-[18px]" />, titleKey: 'tool.doubleFlat' },
  { value: 'flat',         icon: <AccidentalGlyph accidental="flat" className="h-[18px] w-[18px]" />,        titleKey: 'tool.flat'        },
  { value: 'natural',      icon: <AccidentalGlyph accidental="natural" className="h-[18px] w-[18px]" />,     titleKey: 'tool.natural'     },
  { value: 'sharp',        icon: <AccidentalGlyph accidental="sharp" className="h-[18px] w-[18px]" />,       titleKey: 'tool.sharp'       },
  { value: 'double-sharp', icon: <AccidentalGlyph accidental="double-sharp" className="h-4 w-4" />,              titleKey: 'tool.doubleSharp' },
];

const ARTICULATIONS_QUICK: { kind: ArticulationKind; icon: React.ReactNode; titleKey: TranslationKey }[] = [
  { kind: 'strong-accent', icon: ARTICULATION_GLYPHS['strong-accent'],  titleKey: 'tool.marcato' },
  { kind: 'accent',        icon: ARTICULATION_GLYPHS.accent,   titleKey: 'tool.accentKey' },
  { kind: 'tenuto',        icon: ARTICULATION_GLYPHS.tenuto,   titleKey: 'tool.tenutoKey' },
  { kind: 'staccato',      icon: ARTICULATION_GLYPHS.staccato, titleKey: 'tool.staccatoKey' },
  { kind: 'staccatissimo', icon: ARTICULATION_GLYPHS.staccatissimo, titleKey: 'tool.staccatissimo' },
  { kind: 'fermata',       icon: ARTICULATION_GLYPHS.fermata, titleKey: 'tool.fermata' },
];

const TUPLETS_QUICK: { actual: TupletNumber; normal: number; titleKey: TranslationKey }[] = [
  { actual: 2, normal: 3, titleKey: 'tool.duplet' },
  { actual: 3, normal: 2, titleKey: 'tool.triplet' },
  { actual: 4, normal: 3, titleKey: 'tool.quadruplet' },
  { actual: 5, normal: 4, titleKey: 'tool.quintuplet' },
  { actual: 6, normal: 4, titleKey: 'tool.sextuplet' },
  { actual: 7, normal: 4, titleKey: 'tool.septuplet' },
  { actual: 8, normal: 6, titleKey: 'tool.octuplet' },
  { actual: 9, normal: 8, titleKey: 'tool.nonuplet' },
];

const INTERVALS_QUICK: Array<{ interval: DiatonicIntervalNumber; labelKey: TranslationKey }> = [
  { interval: 1, labelKey: 'note.interval.1' },
  { interval: 2, labelKey: 'note.interval.2' },
  { interval: 3, labelKey: 'note.interval.3' },
  { interval: 4, labelKey: 'note.interval.4' },
  { interval: 5, labelKey: 'note.interval.5' },
  { interval: 6, labelKey: 'note.interval.6' },
  { interval: 7, labelKey: 'note.interval.7' },
  { interval: 8, labelKey: 'note.interval.8' },
  { interval: 9, labelKey: 'note.interval.9' },
];

export const GUITAR_TECHNIQUES: Array<{ kind: GuitarTechniqueKind; label: string; titleKey: TranslationKey }> = [
  { kind: 'hammer-on', label: 'H', titleKey: 'tool.hammerOn' },
  { kind: 'pull-off', label: 'P', titleKey: 'tool.pullOff' },
  { kind: 'slide', label: 'SL', titleKey: 'tool.slide' },
  { kind: 'bend', label: 'B', titleKey: 'tool.bend' },
  { kind: 'vibrato', label: 'V', titleKey: 'tool.vibrato' },
  { kind: 'palm-mute', label: 'PM', titleKey: 'tool.palmMute' },
  { kind: 'let-ring', label: 'LR', titleKey: 'tool.letRing' },
  { kind: 'dead-note', label: 'X', titleKey: 'tool.deadNote' },
  { kind: 'harmonic', label: 'Harm', titleKey: 'tool.harmonic' },
  { kind: 'pick-up', label: 'Up', titleKey: 'tool.pickUp' },
  { kind: 'pick-down', label: 'Dn', titleKey: 'tool.pickDown' },
];

const DYNAMICS_QUICK: { kind: DynamicKind; label: string; title: string }[] = [
  { kind: 'pp', label: 'pp', title: 'Pianissimo' },
  { kind: 'p', label: 'p', title: 'Piano' },
  { kind: 'mp', label: 'mp', title: 'Mezzo piano' },
  { kind: 'mf', label: 'mf', title: 'Mezzo forte' },
  { kind: 'f', label: 'f', title: 'Forte' },
  { kind: 'ff', label: 'ff', title: 'Fortissimo' },
  { kind: 'fff', label: 'fff', title: 'Fortississimo' },
  { kind: 'sfz', label: 'sfz', title: 'Sforzando' },
];

const BARLINES_QUICK: { kind: BarlineKind & NotationBarline; titleKey: TranslationKey }[] = [
  { kind: 'regular', titleKey: 'tool.barRegular' },
  { kind: 'double', titleKey: 'tool.barDouble' },
  { kind: 'final', titleKey: 'tool.barFinal' },
  { kind: 'repeat-start', titleKey: 'tool.barRepeatStart' },
  { kind: 'repeat-end', titleKey: 'tool.barRepeatEnd' },
];

const ACCIDENTAL_SHORTCUTS: Record<Exclude<AccidentalChoice, null>, string> = {
  'double-flat': 'Alt/Option+-',
  flat: '-',
  natural: '=',
  sharp: '+',
  'double-sharp': 'Alt/Option+=',
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  placement?: 'toolbar' | 'sidebar';
  /** The groups that change notes which are already there, set between the groups of this component. */
  editSections?: (only: readonly EditPaletteSectionId[], openFirst: readonly EditPaletteSectionId[]) => React.ReactNode;
  /** Commits a clef, key or time signature at the selection. */
  onApplyEntry?: (commands: ScoreCommand[]) => unknown;
  /** A sign or mark that was clicked: it stands for its bar where a clef, a key or a meter is chosen. */
  selectedMark?: { corePartId: string; measureNumber: number; staffIndex: number } | null;
  pencilFocus?: boolean;
  coreDocument: ScoreDocumentModel | null;
  noteInputMode: boolean;
  chordInputMode: boolean;
  stepInputKeyboardMode: boolean;
  inputByDurationMode: boolean;
  preparedDurationPitchLabel: string;
  midiInputEnabled: boolean;
  midiInputStatus: MidiInputStatus;
  midiInputDevices: string[];
  inputAuditionEnabled: boolean;
  leadsheetMode: boolean;
  guitarInputMode: boolean;
  selectedGuitarString: 1 | 2 | 3 | 4 | 5 | 6;
  selectedGuitarFret: number;
  selectedGuitarTuning: GuitarTuningId;
  /** The strings frets are counted by: those of the score, or the chosen guitar tuning. */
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
  onToggleEntryMode: () => void;
  onToggleChordInputMode: () => void;
  onToggleStepInputKeyboardMode: () => void;
  onToggleInputByDurationMode: () => void;
  onToggleMidiInput: () => void;
  onToggleInputAudition: () => void;
  onToggleLeadsheetMode: () => void;
  onToggleGuitarInputMode: () => void;
  onInsertGuitarFret: (string: 1 | 2 | 3 | 4 | 5 | 6, fret: number, tuningId?: GuitarTuningId) => void;
  onGuitarTuningChange: (tuning: GuitarTuningId) => void;
  onToggleGuitarTechnique: (technique: GuitarTechniqueKind) => void;
  onDurationChange: (d: NoteDuration) => void;
  onAccidentalChange: (a: AccidentalChoice) => void;
  onToggleDotted: () => void;
  onVoiceChange: (v: number) => void;
  /** The rest of the armed value, or of the given one. */
  onInsertRest: (duration?: NoteDuration) => void;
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
  onToggleArticulation: (a: ArticulationKind) => void;
  onAddDynamic: (d: DynamicKind) => void;
  onSetBarline: (b: BarlineKind) => void;
  onToggleSlur: () => void;
  onAddGraceNote: () => void;
  onAddTuplet: (tuplet: TupletNumber) => void;
  onAddInterval: (interval: DiatonicIntervalNumber) => void;
}

function resolveSelectedHarmony(
  coreDocument: ScoreDocumentModel | null,
  selectedNote: SelectedNote | null,
): string {
  if (!coreDocument || !selectedNote) return '';
  for (const part of coreDocument.score.parts) {
    const selectedStaff = part.staves.find((entry) => entry.staffIndex === selectedNote.staffIndex);
    const hasSelectedMeasure = selectedStaff?.measures.some((entry) => entry.measureNumber === selectedNote.measureNumber);
    if (!hasSelectedMeasure) continue;
    const measure = part.staves
      .flatMap((entry) => entry.measures)
      .find((entry) => entry.measureNumber === selectedNote.measureNumber);
    const harmony = measure?.directions.find((direction) => (
      direction.kind === 'harmony'
      && direction.timestampNum === selectedNote.timestampNum
      && direction.timestampDen === selectedNote.timestampDen
    ));
    if (harmony?.value) return harmony.value;
  }
  return '';
}

function selectedPartLabel(coreDocument: ScoreDocumentModel | null, selectedNote: SelectedNote | null): string | null {
  if (!coreDocument || !selectedNote) return null;
  const part = coreDocument.score.parts.find((candidate) => (
    (selectedNote.corePartId && candidate.id === selectedNote.corePartId)
    || candidate.staves.some((staff) => staff.measures.some((measure) => measure.id === selectedNote.coreMeasureId))
  )) ?? null;
  return part?.abbreviation ?? part?.name ?? selectedNote.corePartId ?? null;
}

// ─── Primitives ───────────────────────────────────────────────────────────────

function Divider() {
  return <div className="nex-note-tool-divider nex-brand-divider mx-1 h-5 w-px shrink-0" aria-hidden />;
}

function TBtn({
  onClick, disabled, title, active, children, wide, disabledReason,
}: {
  onClick?: () => void;
  disabled?: boolean;
  title: string;
  active?: boolean;
  children: React.ReactNode;
  wide?: boolean;
  disabledReason?: string;
}) {
  const w = wide ? 'px-2.5 min-w-9' : 'w-8';
  const resolvedTitle = disabled && disabledReason ? `${title} - ${disabledReason}` : title;
  return (
    <button
      data-wide={wide || undefined}
      onClick={onClick}
      disabled={disabled}
      title={resolvedTitle}
      aria-label={resolvedTitle}
      aria-pressed={typeof active === 'boolean' ? active : undefined}
      className={`${w} h-8 flex items-center justify-center rounded-md transition-colors shrink-0 select-none ${
        disabled
          ? 'cursor-not-allowed text-slate-300'
          : active
            ? 'bg-nex-accent-muted text-nex-accent'
            : 'nex-brand-button'
      }`}
    >
      {children}
    </button>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return (
    <div className="nex-note-tool-group flex items-center gap-0.5 shrink-0">
      {children}
    </div>
  );
}

type SidebarSectionId = 'notes' | 'rests' | 'entry' | 'intervals' | 'keyboard' | 'tuplets' | 'clefs' | 'keys' | 'times' | 'text' | 'guitar' | 'active';

/** Groups that only show once their mode is on are open then. */
const SIDEBAR_SECTION_DEFAULTS: Partial<Record<SidebarSectionId, boolean>> = { keyboard: true, guitar: true };

/**
 * Those of MuseScore's palette (`PaletteCreator::newClefsPalette`); any other is typed. Its signs for drums and
 * tablature do nothing on another staff, there and here, so they come with the instrument.
 */
const CLEFS = [
  ['treble', 'Treble clef'], ['treble 8va', 'Treble clef 8va alta'], ['treble 15ma', 'Treble clef 15ma alta'], ['treble 8vb', 'Treble clef 8va bassa'],
  ['alto', 'Alto clef'], ['tenor', 'Tenor clef'], ['bass', 'Bass clef'], ['bass 8va', 'Bass clef 8va alta'], ['bass 8vb', 'Bass clef 8va bassa'],
] as const;
/** Sharps up, flats down, each with its major and its minor key. */
const KEYS = [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7];
/** Those of MuseScore's palette (`PaletteCreator::newTimePalette`); any other is typed. */
const TIMES = ['2/4', '3/4', '4/4', '5/4', '6/4', '3/8', '4/8', '5/8', '6/8', '7/8', '9/8', '12/8', '2/2', '3/2', 'c', 'c|'];
/** As the engraved signs look, close enough for a button. */
const TIME_SIGNS: Record<string, string> = { c: 'C', 'c|': '¢' };
const TEXT_ENTRIES = ['lyrics', 'staffText', 'systemText', 'expression', 'tempo', 'rehearsal', 'line', 'repeat'] as const;

function withShortcut(label: string, shortcut: string) {
  return `${label} (${formatShortcutHint(shortcut)})`;
}

function stripShortcutSuffix(label: string) {
  return label.replace(/\s*\([^)]*\)\s*$/, '');
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function NoteInputToolbar({
  placement = 'toolbar',
  editSections,
  onApplyEntry,
  selectedMark = null,
  pencilFocus = false,
  coreDocument,
  noteInputMode, chordInputMode, stepInputKeyboardMode, inputByDurationMode, preparedDurationPitchLabel, midiInputEnabled, midiInputStatus, midiInputDevices, inputAuditionEnabled, leadsheetMode, guitarInputMode, selectedGuitarString, selectedGuitarFret, selectedGuitarTuning, guitarTuning, guitarFretBuffer,
  selectedDuration, selectedAccidental, isDotted, selectedVoice,
  entryMode, selectedNote, selectedBarlineMeasureNumber = null, onChangeActivePitch, onChangeActiveOctave,
  onToggleEntryMode, onToggleChordInputMode, onToggleStepInputKeyboardMode, onToggleInputByDurationMode, onToggleMidiInput, onToggleInputAudition, onToggleLeadsheetMode, onToggleGuitarInputMode, onInsertGuitarFret, onGuitarTuningChange, onToggleGuitarTechnique,
  onDurationChange, onAccidentalChange, onToggleDotted,
  onVoiceChange, onInsertRest, onInsertSlash, onFillSlashMeasure, onInsertStepInputPitch, onSetChordSymbol, onDeleteNote, canDelete = Boolean(selectedNote),
  onCopySelection, onCutSelection, onPasteClipboard, clipboardCount,
  onToggleArticulation, onAddDynamic, onSetBarline, onToggleSlur, onAddGraceNote, onAddTuplet, onAddInterval,
}: Props) {
  const { t, locale, pitch: pitchText } = useI18n();
  const [chordDraft, setChordDraft] = useState('');
  const [sidebarSections, setSidebarSections] = useState(SIDEBAR_SECTION_DEFAULTS);
  const [query, setQuery] = useState('');
  const chordInputRef = useRef<HTMLInputElement | null>(null);
  const isSidebar = placement === 'sidebar';
  const isRest = selectedNote?.isRest ?? false;
  const pitchSteps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
  const fretRange = Array.from({ length: 25 }, (_, index) => index);
  const activeTuning = guitarTuning ?? resolveGuitarTuning(selectedGuitarTuning);
  const activeGuitarPitch = resolveGuitarFretPitch(selectedGuitarString, selectedGuitarFret, activeTuning);
  const selectedGuitar = selectedNote?.guitar;
  const selectedTechniqueSet = new Set(selectedGuitar?.techniques ?? []);
  const noteRequiredReason = t('command.disabled.noteRequired');
  const pitchedNoteRequiredReason = t('command.disabled.pitchedNoteRequired');
  const clipboardEmptyReason = t('command.disabled.clipboardEmpty');
  const selectionRequiredTitle = (title: string) => !selectedNote ? `${title} - ${noteRequiredReason}` : title;
  const pitchedSelectionDisabledReason = !selectedNote
    ? noteRequiredReason
    : isRest
      ? pitchedNoteRequiredReason
      : undefined;
  const pasteDisabledReason = !selectedNote
    ? noteRequiredReason
    : clipboardCount === 0
      ? clipboardEmptyReason
      : undefined;
  const selectedNoteLabel = selectedNote
    ? selectedNote.isRest
      ? t('note.rest')
      : pitchText(selectedNote)
    : '—';
  const selectedNoteContext = selectedNote
    ? [
        selectedPartLabel(coreDocument, selectedNote),
        t('status.position', describePosition(coreDocument, selectedNote)),
        `${t('status.staff')} ${selectedNote.staffIndex}`,
        `${t('note.voice')} ${inputVoiceOf(selectedNote.voiceId)}`,
        selectedNote.guitar ? `str.${selectedNote.guitar.string}` : null,
        selectedNote.guitar ? `fr.${selectedNote.guitar.fret}` : null,
      ].filter(Boolean).join(' ')
    : null;
  const hasBarlineTarget = Boolean(selectedNote || selectedBarlineMeasureNumber);
  const barlineDisabledReason = hasBarlineTarget ? undefined : noteRequiredReason;
  const selectedDurationTitleKey = DURATIONS.find((duration) => duration.key === selectedDuration)?.titleKey ?? 'note.duration.4';
  const selectedAccidentalLabel = selectedAccidental
    ? t(ACCIDENTALS.find((accidental) => accidental.value === selectedAccidental)?.titleKey ?? 'tool.natural')
    : t('note.natural');
  const primaryInputState = [
    t(noteInputMode ? 'tool.stateInput' : 'tool.stateNavigation'),
    `${t('note.voice')} ${selectedVoice}`,
    t(entryMode === 'overwrite' ? 'noteInputBar.modeReplace' : 'noteInputBar.modeStandard'),
    t(chordInputMode ? 'tool.stateChord' : 'tool.stateSingle'),
  ];
  const activeModes = [
    ...primaryInputState,
    stepInputKeyboardMode ? t('note.keysShort') : null,
    inputByDurationMode ? `${t('note.pitchFirstShort')} ${preparedDurationPitchLabel || '—'}` : null,
    midiInputEnabled ? 'MIDI' : null,
    leadsheetMode ? t('toolbar.leadShort') : null,
    guitarInputMode ? 'TAB' : null,
  ].filter(Boolean).join(' · ');
  const selectedHarmony = useMemo(
    () => resolveSelectedHarmony(coreDocument, selectedNote),
    [
      coreDocument,
      selectedNote?.coreEntityId,
      selectedNote?.measureNumber,
      selectedNote?.staffIndex,
      selectedNote?.timestampNum,
      selectedNote?.timestampDen,
    ],
  );
  const lowerStepKeys = useMemo(
    () => QWERTY_PIANO_KEYS.filter((entry) => entry.row === 'lower'),
    [],
  );
  const upperStepKeys = useMemo(
    () => QWERTY_PIANO_KEYS.filter((entry) => entry.row === 'upper'),
    [],
  );
  // Named anew on every render: another keyboard preset gives other keys.
  const durationTitle = (duration: (typeof DURATIONS)[number]) => (
    `${stripShortcutSuffix(t(duration.titleKey))} (${formatShortcutHint(DURATION_SHORTCUTS[duration.key])})`
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const focusChord = () => {
      if (isSidebar) {
        setSidebarSections((current) => ({
          ...current,
          text: true,
        }));
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          chordInputRef.current?.focus();
          chordInputRef.current?.select();
        });
      });
    };
    window.addEventListener('nex-note:focus-chord-symbol', focusChord);
    return () => window.removeEventListener('nex-note:focus-chord-symbol', focusChord);
  }, [isSidebar]);

  useEffect(() => {
    setChordDraft(selectedHarmony);
  }, [
    selectedHarmony,
    selectedNote?.coreEntityId,
    selectedNote?.measureNumber,
    selectedNote?.staffIndex,
    selectedNote?.voiceId,
    selectedNote?.timestampNum,
    selectedNote?.timestampDen,
  ]);

  useEffect(() => {
    if (!isSidebar) return;
    if (!stepInputKeyboardMode && !guitarInputMode) return;
    setSidebarSections((current) => ({
      ...current,
      keyboard: stepInputKeyboardMode ? true : current.keyboard,
      guitar: guitarInputMode ? true : current.guitar,
    }));
  }, [guitarInputMode, isSidebar, stepInputKeyboardMode]);

  const toggleSidebarSection = (section: SidebarSectionId) => {
    setSidebarSections((current) => ({
      ...current,
      [section]: !current[section],
    }));
  };

  const rootClassName = isSidebar
    ? 'nex-note-input-tools nex-note-input-tools--sidebar flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-y-auto border-r border-nex-border bg-white px-3 pb-3'
    : 'nex-note-input-tools mt-2 flex flex-wrap items-center gap-1 border-t border-nex-border pt-2';

  const inputStateSummary = (
    <div
      data-testid="note-input-state-summary"
      data-active-voice={selectedVoice}
      data-entry-mode={entryMode === 'overwrite' ? 'replace' : 'insert'}
      data-chord-input={chordInputMode ? 'chord' : 'single-note'}
      aria-label={t('note.inputState', { state: primaryInputState.join(', ') })}
      aria-live="off"
      title={t('note.inputStateTitle')}
      className="flex min-h-8 shrink-0 items-center rounded-md border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-semibold tracking-wide text-slate-700"
    >
      {primaryInputState.join(' · ')}
    </div>
  );

  const durationTools = (
    <Group>
      {DURATIONS.filter((d) => d.key !== '128' || selectedDuration === '128').map(d => (
        <TBtn
          key={d.key}
          onClick={() => onDurationChange(d.key)}
          title={durationTitle(d)}
          active={selectedDuration === d.key}
        >
          {NOTE_ICONS[d.key]}
        </TBtn>
      ))}
      <TBtn onClick={onToggleDotted} title={formatShortcutHint(t('note.dotted'))} active={isDotted}>
        <svg width="6" height="6" viewBox="0 0 6 6" fill="currentColor" aria-hidden>
          <circle cx="3" cy="3" r="2.2" />
        </svg>
      </TBtn>
    </Group>
  );

  const accidentalTools = (
    <Group>
      {ACCIDENTALS.map(a => (
        <TBtn
          key={a.value}
          onClick={() => onAccidentalChange(selectedAccidental === a.value ? null : a.value)}
          title={withShortcut(t(a.titleKey), ACCIDENTAL_SHORTCUTS[a.value])}
          active={selectedAccidental === a.value}
        >
          {a.icon}
        </TBtn>
      ))}
    </Group>
  );

  const intervalTools = (
    <Group>
      {INTERVALS_QUICK.map(({ interval, labelKey }) => (
        <TBtn
          key={interval}
          onClick={() => onAddInterval(interval)}
          disabled={!selectedNote || isRest}
          title={formatShortcutHint(`${t('note.addInterval', { interval: t(labelKey) })} (Alt/Option+${interval})`)}
          disabledReason={pitchedSelectionDisabledReason}
        >
          <span className="text-[11px] font-semibold tabular-nums">+{interval}</span>
        </TBtn>
      ))}
    </Group>
  );

  const tupletButtons = (<>
      {TUPLETS_QUICK.map((tuplet) => (
        <TBtn
          key={tuplet.actual}
          onClick={() => onAddTuplet(tuplet.actual)}
          disabled={!selectedNote}
          title={formatShortcutHint(t(tuplet.titleKey))}
          disabledReason={!selectedNote ? noteRequiredReason : undefined}
          wide
        >
          <span className="text-[11px] font-semibold tracking-wider">{tuplet.actual}:{tuplet.normal}</span>
        </TBtn>
      ))}
  </>);
  const graceButton = (
      <TBtn
        onClick={onAddGraceNote}
        disabled={!selectedNote}
        title={t('note.grace')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
      >
        <svg className="h-4 w-4" viewBox="0 0 16 20" fill="none" aria-hidden>
          <ellipse cx="5.5" cy="15" rx="3.7" ry="2.6" fill="currentColor" transform="rotate(-18 5.5 15)" />
          <line x1="8.8" y1="13.8" x2="8.8" y2="3.5" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" />
          <path d="M8.8 3.5C12.6 4.4 12.6 9.2 8.8 11.8" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" fill="none" />
          <line x1="3.2" y1="12" x2="12.2" y2="6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      </TBtn>
  );

  const expressionTools = (
    <Group>
      <TBtn
        onClick={onToggleSlur}
        disabled={!selectedNote || isRest}
        title={formatShortcutHint(t('note.slur'))}
        disabledReason={pitchedSelectionDisabledReason}
      >
        <svg width="16" height="9" viewBox="0 0 18 10" fill="none" aria-hidden>
          <path d="M1.2 8C4 3.2 14 3.2 16.8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      </TBtn>
      {ARTICULATIONS_QUICK.map(a => (
        <TBtn
          key={a.kind}
          onClick={() => onToggleArticulation(a.kind)}
          disabled={!selectedNote || (isRest && a.kind !== 'fermata')}
          title={formatShortcutHint(t(a.titleKey))}
          disabledReason={a.kind === 'fermata' && selectedNote ? undefined : pitchedSelectionDisabledReason}
        >
          {a.icon}
        </TBtn>
      ))}
      {graceButton}
      {tupletButtons}
    </Group>
  );

  const dynamicsTools = (
    <Group>
      {DYNAMICS_QUICK.map((dynamic) => (
        <TBtn
          key={dynamic.kind}
          onClick={() => onAddDynamic(dynamic.kind)}
          disabled={!selectedNote}
          title={dynamic.title}
          disabledReason={!selectedNote ? noteRequiredReason : undefined}
          wide
        >
          <span className="font-serif text-[13px] font-semibold italic leading-none tracking-normal">{dynamic.label}</span>
        </TBtn>
      ))}
    </Group>
  );

  const barlineTools = (
    <Group>
      {BARLINES_QUICK.map((barline) => (
        <TBtn
          key={barline.kind}
          onClick={() => onSetBarline(barline.kind)}
          disabled={!hasBarlineTarget}
          title={t(barline.titleKey)}
          disabledReason={barlineDisabledReason}
        >
          <BarlineGlyph barline={barline.kind} className="h-6 w-6" />
        </TBtn>
      ))}
    </Group>
  );

  const entryTools = (
    <Group>
      {([1, 2, 3, 4] as const).map(v => (
        <TBtn
          key={v}
          onClick={() => onVoiceChange(v)}
          title={withShortcut(`${t('note.voice')} ${v}`, `Cmd/Ctrl+Alt/Option+${v}`)}
          active={selectedVoice === v}
        >
          <span className="text-[11px] font-semibold tabular-nums">{v}</span>
        </TBtn>
      ))}
      <TBtn
        onClick={onToggleEntryMode}
        title={formatShortcutHint(`${t('note.entryMode')}: ${entryMode === 'overwrite' ? t('noteInputBar.modeReplace') : t('noteInputBar.modeStandard')} (I, Cmd/Ctrl+I, Cmd/Ctrl+Shift+I)`)}
        active={entryMode === 'overwrite'}
        wide
      >
        <span className="text-[11px] font-semibold">{entryMode === 'overwrite' ? t('noteInputBar.modeReplace') : t('noteInputBar.modeStandard')}</span>
      </TBtn>
      <TBtn
        onClick={onToggleChordInputMode}
        title={formatShortcutHint(`${chordInputMode ? t('note.chordInputOn') : t('note.chordInputOff')} (Cmd/Ctrl+Shift+H)`)}
        active={chordInputMode}
        wide
      >
        <span className="text-[11px] font-semibold">{t('note.chordShort')}</span>
      </TBtn>
      <TBtn
        onClick={onToggleInputAudition}
        title={t('note.inputAudition')}
        active={inputAuditionEnabled}
        wide
      >
        <span aria-hidden className="text-sm">{inputAuditionEnabled ? '♪' : '♩'}</span>
      </TBtn>
      <TBtn
        onClick={onToggleStepInputKeyboardMode}
        title={`${t('note.stepKeyboard')}${noteInputMode ? '' : t('note.startsInput')}`}
        active={stepInputKeyboardMode}
        wide
      >
        <span className="text-[11px] font-semibold">{t('note.keysShort')}</span>
      </TBtn>
      <TBtn
        onClick={onToggleInputByDurationMode}
        title={`${t('note.byDuration')}${inputByDurationMode && preparedDurationPitchLabel ? t('note.prepared', { pitch: preparedDurationPitchLabel }) : ''}${noteInputMode ? '' : t('note.startsInput')}`}
        active={inputByDurationMode}
        wide
      >
        <span className="text-[11px] font-semibold tracking-wider">
          {inputByDurationMode && preparedDurationPitchLabel ? `${t('note.pitchFirstShort')} ${preparedDurationPitchLabel}` : t('note.pitchFirstShort')}
        </span>
      </TBtn>
      <TBtn
        onClick={onToggleMidiInput}
        title={[
          midiInputEnabled ? t('midi.disable') : t('midi.enable'),
          t('midi.howTo'),
          t('midi.release'),
          midiInputStatus === 'requesting' ? t('midi.requesting') : null,
          midiInputStatus === 'waiting' ? t('midi.waiting') : null,
          midiInputStatus === 'denied' ? t('midi.denied') : null,
          midiInputStatus === 'unsupported' ? t('midi.unsupported') : null,
          midiInputStatus === 'error' ? t('midi.failed') : null,
          midiInputDevices.length > 0 ? midiInputDevices.join(', ') : null,
        ].filter(Boolean).join('\n')}
        active={midiInputEnabled}
        disabled={midiInputStatus === 'requesting' || midiInputStatus === 'unsupported'}
        disabledReason={midiInputStatus === 'unsupported' ? t('midi.unavailable') : undefined}
        wide
      >
        <span className="flex items-center gap-1 text-[11px] font-semibold tracking-wider">
          <span
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${
              midiInputEnabled ? 'bg-red-500 shadow-[0_0_5px_rgba(239,68,68,0.8)]' : 'bg-current opacity-45'
            }`}
          />
          MIDI
        </span>
      </TBtn>
      <TBtn
        onClick={onToggleLeadsheetMode}
        title={withShortcut(leadsheetMode ? t('toolbar.leadOn') : t('toolbar.leadOff'), 'L')}
        active={leadsheetMode}
        wide
      >
        <span className="text-[11px] font-semibold">{t('toolbar.leadShort')}</span>
      </TBtn>
      <TBtn
        onClick={onToggleGuitarInputMode}
        title={t('guitar.tabInput')}
        active={guitarInputMode}
        wide
      >
        <span className="text-[11px] font-semibold tracking-wider">TAB</span>
      </TBtn>
      <TBtn
        onClick={onInsertSlash}
        disabled={!selectedNote}
        title={t('note.insertSlash')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
      >
        <span className="text-base font-semibold leading-none">/</span>
      </TBtn>
      <TBtn
        onClick={onFillSlashMeasure}
        disabled={!selectedNote}
        title={t('note.fillSlashes')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
        wide
      >
        <span className="text-[11px] font-semibold tracking-wider">////</span>
      </TBtn>
      <TBtn
        onClick={() => onInsertRest()}
        disabled={!selectedNote}
        title={t('note.insertRest')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
      >
        <RestGlyph className="h-5 w-5" />
      </TBtn>
    </Group>
  );

  const stepKeyboardTools = stepInputKeyboardMode ? (
    <div
      className="flex shrink-0 items-center gap-2 rounded-md border border-nex-border bg-nex-surface px-2 py-1"
      data-testid="step-input-panel"
    >
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">QWERTY</span>
      <div className="flex flex-col gap-1">
        {[upperStepKeys, lowerStepKeys].map((row, rowIndex) => (
          <div key={rowIndex === 0 ? 'upper' : 'lower'} className="flex items-center gap-0.5">
            {row.map((entry) => {
              const isSharp = entry.alter !== 0;
              const noteLabel = pitchText(entry);
              return (
                <button
                  key={`${entry.key}:${noteLabel}`}
                  type="button"
                  onClick={() => onInsertStepInputPitch(entry.step, entry.octave, entry.alter)}
                  title={t('note.insertPitch', { pitch: noteLabel, key: entry.key })}
                  className={`h-7 min-w-8 rounded-md border px-1 text-[11px] font-semibold transition-colors ${
                    isSharp
                      ? 'border-slate-700 bg-slate-800 text-white hover:bg-slate-700'
                      : 'border-nex-border bg-white text-slate-700 hover:bg-slate-50 hover:text-nex-ink'
                  }`}
                >
                  <span className="block leading-none">{entry.key}</span>
                  <span className={`block pt-0.5 text-[11px] leading-none ${isSharp ? 'text-slate-200' : 'text-slate-500'}`}>
                    {noteLabel}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  ) : null;

  const chordTools = (
    <form
      className="flex items-center gap-1 shrink-0"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chordDraft.trim()) return;
        onSetChordSymbol(chordDraft);
        setChordDraft('');
      }}
    >
      <input
        ref={chordInputRef}
        value={chordDraft}
        onChange={(event) => setChordDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          setChordDraft(selectedHarmony);
          chordInputRef.current?.blur();
        }}
        disabled={!selectedNote}
        aria-label={t('note.chordSymbol')}
        placeholder="Cmaj7"
        title={selectionRequiredTitle(formatShortcutHint(`${t('note.chordSymbol')} (Cmd/Ctrl+K)`))}
        className="h-8 w-24 rounded-md border border-nex-border bg-white px-2 text-xs font-semibold text-nex-ink outline-none transition-colors placeholder:text-slate-300 focus:border-nex-accent disabled:bg-nex-surface disabled:text-slate-300"
      />
      <TBtn
        disabled={!selectedNote || !chordDraft.trim()}
        title={t('note.setChord')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
        wide
      >
        <span className="text-[11px] font-semibold tracking-wider">{t('note.addChord')}</span>
      </TBtn>
    </form>
  );

  const guitarTools = guitarInputMode ? (
    <div
      className="flex items-center gap-1.5 shrink-0 rounded-md border border-nex-border bg-nex-surface px-1.5 py-1"
      aria-label={t('guitar.fretInput')}
    >
      <select
        value={activeTuning.id}
        onChange={(event) => onGuitarTuningChange(event.target.value as GuitarTuningId)}
        title={t('guitar.tuning')}
        className="h-7 rounded border border-nex-border bg-white px-1.5 text-[11px] font-semibold text-slate-600 outline-none"
      >
        {activeTuning.id === 'score' && <option value="score">{activeTuning.label}</option>}
        {(activeTuning.id === 'score' && activeTuning.strings.length !== 6 ? [] : GUITAR_TUNINGS).map((tuning) => (
          <option key={tuning.id} value={tuning.id}>{tuning.label}</option>
        ))}
      </select>
      <div className="flex items-center gap-0.5">
        {activeTuning.strings.map((string) => (
          <button
            key={string.string}
            type="button"
            onClick={() => onInsertGuitarFret(string.string, selectedGuitarFret, selectedGuitarTuning)}
            disabled={!selectedNote}
            title={selectionRequiredTitle(t('guitar.string', { string: string.string, pitch: pitchText(resolveGuitarFretPitch(string.string, 0, activeTuning)) }))}
            className={`h-7 min-w-7 rounded px-1 text-[11px] font-semibold tabular-nums transition-colors ${
              selectedGuitarString === string.string
                ? 'nex-brand-active'
                : 'text-slate-600 hover:bg-white hover:text-nex-ink disabled:text-slate-300'
            }`}
          >
            {string.string}
          </button>
        ))}
      </div>
      <div className="h-5 w-px bg-nex-border" aria-hidden />
      <div className="flex items-center gap-0.5">
        {fretRange.map((fret) => {
          const pitch = resolveGuitarFretPitch(selectedGuitarString, fret, activeTuning);
          return (
            <button
              key={fret}
              type="button"
              onClick={() => onInsertGuitarFret(selectedGuitarString, fret, selectedGuitarTuning)}
              disabled={!selectedNote}
              title={selectionRequiredTitle(t('guitar.fret', { fret, pitch: pitchText(pitch) }))}
              className={`h-7 min-w-7 rounded px-1 text-[11px] font-semibold tabular-nums transition-colors ${
                selectedGuitarFret === fret
                  ? 'nex-brand-active'
                  : 'text-slate-600 hover:bg-white hover:text-nex-ink disabled:text-slate-300'
              }`}
            >
              {fret}
            </button>
          );
        })}
      </div>
      <span className="pl-1 text-[11px] font-semibold tabular-nums text-slate-500">
        {selectedGuitarString}/{guitarFretBuffer || selectedGuitarFret} {pitchText(activeGuitarPitch)}
      </span>
      <div className="h-5 w-px bg-nex-border" aria-hidden />
      <div className="grid w-28 grid-cols-[16px_repeat(4,1fr)] gap-x-1 gap-y-0.5 text-[11px] tabular-nums text-slate-500" data-testid="guitar-tab-mini-grid">
        {activeTuning.strings.map((string) => (
          <div key={`tab-string:${string.string}`} className="contents">
            <span className="text-right font-semibold">{string.string}</span>
            {[0, 1, 2, 3].map((slot) => (
              <span
                key={`${string.string}:${slot}`}
                className={`h-3 border-t border-slate-300 text-center leading-3 ${
                  selectedGuitar?.string === string.string && slot === 1 ? 'font-bold text-nex-accent' : ''
                }`}
              >
                {selectedGuitar?.string === string.string && slot === 1 ? selectedGuitar.fret : ''}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="h-5 w-px bg-nex-border" aria-hidden />
      <Group>
        {GUITAR_TECHNIQUES.map((technique) => (
          <button
            key={technique.kind}
            type="button"
            onClick={() => onToggleGuitarTechnique(technique.kind)}
            disabled={!selectedNote || isRest}
            title={selectedNote && isRest
              ? `${t(technique.titleKey)} - ${pitchedNoteRequiredReason}`
              : !selectedNote
                ? selectionRequiredTitle(t(technique.titleKey))
                : t(technique.titleKey)}
            className={`h-7 min-w-7 rounded px-1 text-[11px] font-semibold transition-colors ${
              selectedTechniqueSet.has(technique.kind)
                ? 'nex-brand-active'
                : 'text-slate-600 hover:bg-white hover:text-nex-ink disabled:text-slate-300'
            }`}
          >
            {technique.label}
          </button>
        ))}
      </Group>
    </div>
  ) : null;

  const editTools = (
    <Group>
      <TBtn
        onClick={onCopySelection}
        disabled={!selectedNote}
        title={t('note.copy')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <rect x="9" y="9" width="13" height="13" rx="2.5" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      </TBtn>
      <TBtn
        onClick={onCutSelection}
        disabled={!selectedNote}
        title={t('note.cut')}
        disabledReason={!selectedNote ? noteRequiredReason : undefined}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <circle cx="6.5" cy="17.5" r="2.5" />
          <circle cx="6.5" cy="6.5" r="2.5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 8.5 19 18.5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 15.5 19 5.5" />
        </svg>
      </TBtn>
      <TBtn
        onClick={onPasteClipboard}
        disabled={!selectedNote || clipboardCount === 0}
        title={t('note.paste')}
        disabledReason={pasteDisabledReason}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1.2" />
        </svg>
      </TBtn>
      <TBtn
        onClick={onDeleteNote}
        disabled={!canDelete}
        title={t('note.delete')}
        disabledReason={canDelete ? undefined : noteRequiredReason}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 7h14M10 7V5a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2M7 7l1 13a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2l1-13" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M10 11v7M14 11v7" />
        </svg>
      </TBtn>
    </Group>
  );

  const activeTools = (
    <div className="nex-note-active-summary ml-auto flex items-center gap-3 shrink-0 pl-2">
      <div className="flex items-baseline gap-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{t('note.active')}</span>
        <span className={`text-xs font-semibold tabular-nums ${selectedNote ? 'text-nex-ink' : 'text-slate-500'}`}>
          {selectedNoteLabel}
        </span>
        {selectedNoteContext && (
          <span className="text-[11px] text-slate-500 tabular-nums">{selectedNoteContext}</span>
        )}
      </div>
      {selectedNote && !isRest && (
        <div className="flex items-center gap-1 rounded-lg border border-nex-border bg-nex-surface px-1.5 py-1">
          <button
            type="button"
            onClick={() => onChangeActiveOctave(-1)}
            title={formatShortcutHint(`${t('note.lowerOctave')} (Shift+ArrowDown / Cmd/Ctrl+ArrowDown)`)}
            className="h-7 min-w-8 rounded-md px-2 text-[11px] font-semibold tracking-wide text-slate-600 transition-colors hover:bg-white hover:text-nex-ink"
          >
            8va-
          </button>
          {pitchSteps.map((step) => (
            <button
              key={step}
              type="button"
              onClick={(event) => onChangeActivePitch(step, inputByDurationMode && event.shiftKey)}
              title={`${withShortcut(t('note.setPitch', { step }), step)}${inputByDurationMode ? t('note.shiftClickChord') : ''}`}
              className={`h-7 min-w-7 rounded-md px-1.5 text-[11px] font-semibold transition-colors ${
                selectedNote.step === step
                  ? 'nex-brand-active'
                  : 'text-slate-600 hover:bg-white hover:text-nex-ink'
              }`}
            >
              {step}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChangeActiveOctave(1)}
            title={formatShortcutHint(`${t('note.raiseOctave')} (Shift+ArrowUp / Cmd/Ctrl+ArrowUp)`)}
            className="h-7 min-w-8 rounded-md px-2 text-[11px] font-semibold tracking-wide text-slate-600 transition-colors hover:bg-white hover:text-nex-ink"
          >
            8va+
          </button>
        </div>
      )}
    </div>
  );

  if (isSidebar && pencilFocus) {
    return (
      <div className={`${rootClassName} nex-pencil-tools`} data-testid="pencil-tools" aria-label={t('note.pencilTools')}>
        {inputStateSummary}
        <p className="text-xs font-semibold text-slate-500">{t('tool.noteValues')}</p>
        {durationTools}
        <p className="text-xs font-semibold text-slate-500">{t('tool.accidentals')}</p>
        {accidentalTools}
        <p className="text-xs font-semibold text-slate-500">{t('note.voice')}</p>
        <Group>{[1, 2, 3, 4].map(v => <TBtn key={v} title={`${t('note.voice')} ${v}`} active={selectedVoice === v} onClick={() => onVoiceChange(v)}>{v}</TBtn>)}</Group>
        <Group>
          <TBtn title={t('note.inputAudition')} active={inputAuditionEnabled} onClick={onToggleInputAudition}>♪</TBtn>
          <TBtn title={t('tool.insertRest')} disabled={!selectedNote} onClick={() => onInsertRest()}><RestGlyph className="h-6 w-6" /></TBtn>
          <TBtn title={t('tool.deleteNote')} disabled={!canDelete} onClick={onDeleteNote}>⌫</TBtn>
          <TBtn title={t('tool.chordInput')} active={chordInputMode} onClick={onToggleChordInputMode}>{t('note.chordShort')}</TBtn>
        </Group>
        {guitarInputMode && guitarTools}
      </div>
    );
  }

  if (isSidebar) {
    const group = (id: SidebarSectionId, title: string, children: React.ReactNode, summary?: React.ReactNode) => (
      <PaletteGroup key={id} title={title} summary={summary} open={Boolean(sidebarSections[id])} onToggle={() => toggleSidebarSection(id)}>{children}</PaletteGroup>
    );
    /** The same parser as the text field at the note, so both write the same signs. */
    const enter = (kind: InlineEntryKind, text: string) => {
      const place = selectedNote ?? (selectedMark && { ...selectedMark, voiceId: 1, timestampNum: 0, timestampDen: 1 });
      if (!place) return;
      const { corePartId, measureNumber, staffIndex, voiceId, timestampNum, timestampDen } = place;
      const entry = parseInlineEntry(kind, text, { anchor: { corePartId: corePartId ?? undefined, measureNumber, staffIndex, voiceId, timestampNum, timestampDen } });
      if (entry.ok) onApplyEntry?.(entry.commands);
    };
    const entryButton = (kind: InlineEntryKind, text: string, title: string, label: React.ReactNode, wide = false) => (
      <TBtn key={text} onClick={() => enter(kind, text)} disabled={!selectedNote && !selectedMark} title={title} disabledReason={noteRequiredReason} wide={wide}>{label}</TBtn>
    );
    return (
      <PaletteQuery.Provider value={query}>
        <div className={rootClassName} aria-label={t('note.tools')}>
          <div className="sr-only">{inputStateSummary}</div>
          <label className="nex-palette-search">
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" d="m21 21-4.35-4.35M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z" /></svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                // The first Escape empties the field, the next one gives the keys back to the score.
                if (query) setQuery('');
                else document.querySelector<HTMLElement>('[data-testid="score-viewport"]')?.focus();
              }}
              placeholder={t('palette.search')}
              aria-label={t('palette.search')}
            />
          </label>
          {guitarTools && group('guitar', t('note.section.guitar'), guitarTools, `${selectedGuitarString}/${guitarFretBuffer || selectedGuitarFret} ${pitchText(activeGuitarPitch)}`)}
          {stepKeyboardTools && group('keyboard', t('note.section.keyboard'), stepKeyboardTools)}
          {group('notes', t('note.section.notes'), <>{durationTools}{accidentalTools}</>, `${t(selectedDurationTitleKey)} · ${isDotted ? t('note.dotted') : selectedAccidentalLabel}`)}
          {group('rests', t('palette.rests'), (
            <Group>
              {(['1', '2', '4', '8', '16', '32'] as const).map((value) => (
                <TBtn key={value} onClick={() => onInsertRest(value)} disabled={!selectedNote} disabledReason={noteRequiredReason}
                  title={`${t('note.rest')}: ${stripShortcutSuffix(t(`note.duration.${value}`))}`}>
                  <RestValueGlyph duration={value} className="h-5 w-6" />
                </TBtn>
              ))}
            </Group>
          ))}
          {group('intervals', t('tool.intervals'), intervalTools)}
          {editSections?.(['dynamics', 'articulations', 'ornaments', 'playing', 'barlines'], ['dynamics', 'articulations'])}
          {group('clefs', t('palette.clefs'), <Group>{CLEFS.map(([clef, title]) => entryButton('clef', clef, translateMessage(locale, title), <EngravedClefGlyph clef={clef} />))}</Group>)}
          {group('keys', t('palette.keys'), (
            <div className="nex-palette-keys">
              {KEYS.map((fifths) => entryButton('key', `${Math.abs(fifths)}${fifths < 0 ? 'b' : '#'}`, keySignatureName(fifths, locale), (
                <span className="text-xs font-medium">{fifths === 0 ? 'C' : `${Math.abs(fifths)} ${fifths < 0 ? '♭' : '♯'}`}</span>
              ), true))}
            </div>
          ))}
          {group('times', t('palette.times'), <Group>{TIMES.map((time) => entryButton('time', time, `${t('entry.label.time')} ${TIME_SIGNS[time] ?? time}`, <span className={TIME_SIGNS[time] ? 'font-serif text-lg font-bold leading-none' : 'text-[13px] font-semibold tabular-nums'}>{TIME_SIGNS[time] ?? time}</span>, true))}
            <TBtn wide disabled={!selectedNote} disabledReason={noteRequiredReason} title={t('command.inlineEntry.title', { what: t('entry.label.time') })}
              onClick={() => window.dispatchEvent(new CustomEvent('nex-note:open-inline-entry', { detail: { kind: 'time' } }))}><span className="text-xs font-medium">{t('entry.label.time')}…</span></TBtn>
          </Group>)}
          {group('text', t('palette.text'), (
            <>
              {chordTools}
              <Group>
                {TEXT_ENTRIES.map((kind) => (
                  <TBtn key={kind} wide disabled={!selectedNote} disabledReason={noteRequiredReason} title={t('command.inlineEntry.title', { what: t(`entry.label.${kind}`) })}
                    onClick={() => window.dispatchEvent(new CustomEvent('nex-note:open-inline-entry', { detail: { kind } }))}>
                    <span className="text-xs font-medium">{t(`entry.label.${kind}`)}</span>
                  </TBtn>
                ))}
              </Group>
            </>
          ), selectedHarmony)}
          {group('tuplets', t('palette.tuplets'), <Group>{tupletButtons}{graceButton}</Group>)}
          {editSections?.(['ties', 'beams', 'accidentals', 'transpose'], [])}
          {group('entry', t('note.section.entry'), entryTools, activeModes)}
          {editSections?.(['selection'], [])}
          {group('active', t('note.section.active'), activeTools, selectedNote ? `${selectedNoteLabel} m.${shownBar(coreDocument, selectedNote.measureNumber)}` : selectedNoteLabel)}
        </div>
      </PaletteQuery.Provider>
    );
  }

  return (
    <div className={rootClassName} aria-label={t('note.tools')}>
      {inputStateSummary}
      <Divider />
      {durationTools}
      <Divider />
      {accidentalTools}
      <Divider />
      {intervalTools}
      <Divider />
      {expressionTools}
      <Divider />
      {dynamicsTools}
      <Divider />
      {barlineTools}
      <Divider />
      {entryTools}
      {stepKeyboardTools && (
        <>
          <Divider />
          {stepKeyboardTools}
        </>
      )}
      <Divider />
      {chordTools}
      {guitarTools && (
        <>
          <Divider />
          {guitarTools}
        </>
      )}
      <Divider />
      {editTools}
      {activeTools}
    </div>
  );
}
