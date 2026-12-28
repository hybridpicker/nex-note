'use client';

import NoteEntryPanel, { type NoteEntryActions } from '@/components/NoteEntryPanel';
import { NOTE_COLORS } from '@/lib/note-colors';
import { drumName } from '@/components/DrumPads';
import { shownBar } from '@/src/score-core/bar-numbers';
import { drumKeyOfNote } from '@/src/score-core/drums';
import { atOneOnset } from '@/src/score-input/selection-onset';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanelSection } from '@/components/PanelSection';
import type { EditorSelection, SelectedNote } from '@/hooks/useNoteEditor';
import type { ArticulationKind, DynamicKind } from '@/lib/note-editor';
import { summarizeScoreDocument, type ScoreCommand } from '@/lib/score-commands';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { tupletsOfNotes } from '@/src/score-core/query/tuplets-of-notes';
import { findEventReference } from '@/src/score-core/query/note-editor';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { describePosition, durationLabelKey } from '@/src/score-input/position-label';
import { inputVoiceOf } from '@/src/score-input/voice-mapping';
import type { AccidentalEnclosure } from '@/src/shared/music/accidentals';

interface Props {
  xml: string;
  coreDocument: ScoreDocumentModel | null;
  selection?: EditorSelection;
  selectedNote: SelectedNote | null;
  selectedNotes: SelectedNote[];
  currentMeasure: number;
  onApplyCommands: (commands: ScoreCommand[], label?: string) => void;
  /** The selected rests a space up (1) or down (-1), or back to where the page puts them. */
  onMoveRests?: (direction: 1 | -1 | null) => void;
  onOpenExtractedPart: (partId: string, partName: string) => void;
  /** While note input is on: its controls above the properties of the note. */
  noteEntry?: NoteEntryActions | null;
}

const KEY_PRESETS = [
  { label: 'C', fifths: 0 },
  { label: 'G', fifths: 1 },
  { label: 'D', fifths: 2 },
  { label: 'A', fifths: 3 },
  { label: 'F', fifths: -1 },
  { label: 'Bb', fifths: -2 },
];

const TIME_PRESETS = [
  { label: '4/4', beats: 4, beatType: 4 },
  { label: '3/4', beats: 3, beatType: 4 },
  { label: '6/8', beats: 6, beatType: 8 },
  { label: '2/2', beats: 2, beatType: 2 },
];

const CLEF_PRESETS = [
  { label: 'Treble', title: 'palette.clefTreble', sign: 'G' as const, line: 2 as const },
  { label: 'Bass', title: 'palette.clefBass', sign: 'F' as const, line: 4 as const },
  { label: 'Alto', title: 'palette.clefAlto', sign: 'C' as const, line: 3 as const },
] as const;

const PRINT_LAYOUT_PRESETS = [
  { label: 'Compact', title: 'insp.presetCompact', hint: 'insp.presetCompactHint', spacing: 84 },
  { label: 'Balanced', title: 'insp.presetBalanced', hint: 'insp.presetBalancedHint', spacing: 96 },
  { label: 'Roomy', title: 'insp.presetRoomy', hint: 'insp.presetRoomyHint', spacing: 112 },
  { label: 'Choir', title: 'insp.presetChoir', hint: 'insp.presetChoirHint', spacing: 124 },
] as const;

const COLLISION_POLICIES = [
  ['balanced', 'insp.collisionBalanced'],
  ['relaxed', 'insp.collisionRelaxed'],
  ['open', 'insp.collisionOpen'],
] as const;

const DYNAMIC_CHOICES: DynamicKind[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz'];
const ARTICULATION_LABELS: Record<string, string> = {
  staccato: 'Staccato',
  staccatissimo: 'Staccatissimo',
  accent: 'Accent',
  'strong-accent': 'Marcato',
  tenuto: 'Tenuto',
  fermata: 'Fermata',
};

type ScoreSectionId =
  | 'score-setup'
  | 'key'
  | 'repeats-endings'
  | 'time-clef'
  | 'measure'
  | 'text-rehearsal'
  | 'lyrics'
  | 'parts';
/** The three groups below the note; the sections of the score sit inside the last one. */
type InspectorGroupId = 'accidentals' | 'appearance' | 'score';
type InspectorSectionId = InspectorGroupId | ScoreSectionId;

const SCORE_SECTION_LABELS: Record<ScoreSectionId, TranslationKey> = {
  'score-setup': 'insp.scoreSetup',
  key: 'insp.key',
  'repeats-endings': 'insp.repeats',
  'time-clef': 'insp.timeClef',
  measure: 'insp.measure',
  'text-rehearsal': 'insp.textRehearsal',
  lyrics: 'insp.lyrics',
  parts: 'insp.parts',
};
const isScoreSection = (target: unknown): target is ScoreSectionId => typeof target === 'string' && target in SCORE_SECTION_LABELS;

function buildSelectionRange(selectedNotes: SelectedNote[]) {
  if (selectedNotes.length < 2) return null;
  const sorted = [...selectedNotes].sort((a, b) => (
    a.measureNumber - b.measureNumber
    || a.staffIndex - b.staffIndex
    || a.voiceId - b.voiceId
    || (a.timestampNum / Math.max(a.timestampDen, 1)) - (b.timestampNum / Math.max(b.timestampDen, 1))
  ));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return {
    start: {
      ...partScope(first),
      measureNumber: first.measureNumber,
      staffIndex: first.staffIndex,
      voiceId: first.voiceId,
      timestampNum: first.timestampNum,
      timestampDen: first.timestampDen,
    },
    end: {
      ...partScope(last),
      measureNumber: last.measureNumber,
      staffIndex: last.staffIndex,
      voiceId: last.voiceId,
      timestampNum: last.timestampNum,
      timestampDen: last.timestampDen,
    },
  };
}

function sortSelection(selectedNotes: SelectedNote[]) {
  return [...selectedNotes].sort((a, b) => (
    a.measureNumber - b.measureNumber
    || a.staffIndex - b.staffIndex
    || a.voiceId - b.voiceId
    || (a.timestampNum / Math.max(a.timestampDen, 1)) - (b.timestampNum / Math.max(b.timestampDen, 1))
  ));
}

function resolveSelectedDynamic(
  coreDocument: ScoreDocumentModel | null,
  selectedNote: SelectedNote | null,
): { value: DynamicKind; placement: 'above' | 'below' } {
  if (!coreDocument || !selectedNote) return { value: 'mf', placement: 'below' };
  for (const part of coreDocument.score.parts) {
    const staff = part.staves.find((entry) => entry.staffIndex === selectedNote.staffIndex);
    const measure = staff?.measures.find((entry) => entry.measureNumber === selectedNote.measureNumber);
    const dynamic = measure?.directions.find((direction) => (
      direction.kind === 'dynamics'
      && direction.staffIndex === selectedNote.staffIndex
      && direction.timestampNum === selectedNote.timestampNum
      && direction.timestampDen === selectedNote.timestampDen
      && DYNAMIC_CHOICES.includes(direction.value as DynamicKind)
    ));
    if (dynamic?.value && DYNAMIC_CHOICES.includes(dynamic.value as DynamicKind)) {
      return {
        value: dynamic.value as DynamicKind,
        placement: dynamic.placement === 'above' ? 'above' : 'below',
      };
    }
  }
  return { value: 'mf', placement: 'below' };
}

function resolveSelectedLyric(
  coreDocument: ScoreDocumentModel | null,
  selectedNote: SelectedNote | null,
): { text: string; verse: string } {
  if (!coreDocument || !selectedNote) return { text: '', verse: '1' };
  const event = findEventReference(coreDocument, {
    coreEntityId: selectedNote.coreEntityId ?? null,
    coreMeasureId: selectedNote.coreMeasureId ?? null,
    corePartId: selectedNote.corePartId ?? null,
    measureNumber: selectedNote.measureNumber,
    staffIndex: selectedNote.staffIndex,
    voiceId: selectedNote.voiceId,
    timestampNum: selectedNote.timestampNum,
    timestampDen: selectedNote.timestampDen,
  })?.event;
  const lyric = event?.kind === 'note' ? event.lyrics?.[0] : undefined;
  return {
    text: lyric?.text ?? '',
    verse: String(lyric?.verseNumber ?? 1),
  };
}

function resolveSelectedSlur(
  coreDocument: ScoreDocumentModel | null,
  selectedNotes: SelectedNote[],
): {
  placement: 'above' | 'below';
  start: SelectedNote;
  stop: SelectedNote;
} | null {
  if (!coreDocument || selectedNotes.length < 2) return null;
  const pitchedSelection = sortSelection(selectedNotes).filter((note) => !note.isRest);
  if (pitchedSelection.length < 2) return null;
  const first = pitchedSelection[0];
  const last = pitchedSelection[pitchedSelection.length - 1];
  const startEvent = findEventReference(coreDocument, first)?.event;
  const stopEvent = findEventReference(coreDocument, last)?.event;
  if (startEvent?.kind !== 'note' || stopEvent?.kind !== 'note' || startEvent.id === stopEvent.id) return null;
  const slur = coreDocument.slurs.find((entry) => entry.startEventId === startEvent.id && entry.stopEventId === stopEvent.id);
  if (!slur) return null;
  return {
    placement: slur.placement === 'below' ? 'below' : 'above',
    start: first,
    stop: last,
  };
}

function resolveSelectedTie(
  coreDocument: ScoreDocumentModel | null,
  selectedNote: SelectedNote | null,
): { placement: 'above' | 'below'; note: SelectedNote } | null {
  if (!coreDocument || !selectedNote || selectedNote.isRest) return null;
  const event = findEventReference(coreDocument, selectedNote)?.event;
  if (event?.kind !== 'note' || !event.tieStart) return null;
  return {
    placement: event.tiePlacement === 'below' ? 'below' : 'above',
    note: selectedNote,
  };
}

function resolveSelectedArticulations(
  coreDocument: ScoreDocumentModel | null,
  selectedNote: SelectedNote | null,
): Array<{ kind: ArticulationKind; label: string; placement: 'above' | 'below' }> {
  if (!coreDocument || !selectedNote || selectedNote.isRest) return [];
  const event = findEventReference(coreDocument, selectedNote)?.event;
  if (!event?.id) return [];
  const kinds = new Set<string>(event.articulations ?? []);
  if (coreDocument.fermataEventIds.has(event.id)) kinds.add('fermata');
  return [...kinds]
    .filter((kind): kind is ArticulationKind => (
      kind === 'staccato'
      || kind === 'staccatissimo'
      || kind === 'accent'
      || kind === 'strong-accent'
      || kind === 'tenuto'
      || kind === 'fermata'
    ))
    .map((kind) => ({
      kind,
      label: ARTICULATION_LABELS[kind] ?? kind,
      placement: event.articulationPlacements?.[kind] === 'below' ? 'below' : 'above',
    }));
}

function buildPerNoteCommands(
  selectedNotes: SelectedNote[],
  mapNote: (note: SelectedNote) => ScoreCommand,
) {
  return sortSelection(selectedNotes).map(mapNote);
}

function buildAccidentalDisplayCommands(
  selectedNotes: SelectedNote[],
  cautionary: boolean,
  enclosure: AccidentalEnclosure,
): ScoreCommand[] {
  return sortSelection(selectedNotes)
    .filter((note) => !note.isRest && Boolean(note.writtenAccidental))
    .map((note) => ({
      type: 'setAccidentalDisplay',
      coreEntityId: note.coreEntityId ?? undefined,
      coreMeasureId: note.coreMeasureId ?? undefined,
      corePartId: note.corePartId ?? undefined,
      measureNumber: note.measureNumber,
      staffIndex: note.staffIndex,
      voiceId: note.voiceId,
      timestampNum: note.timestampNum,
      timestampDen: note.timestampDen,
      cautionary,
      enclosure,
    }));
}

function uniquePartMeasureNumbers(part: ScoreDocumentModel['score']['parts'][number]) {
  return Array.from(new Set(part.staves.flatMap((staff) => staff.measures.map((measure) => measure.measureNumber))))
    .sort((a, b) => a - b);
}

/** One group of score commands inside "Score": the same line and chevron as its parent, one step smaller. */
function SubSection({ id, title, open, onToggle, children }: {
  id: ScoreSectionId; title: string; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <section className="border-t border-nex-border first:border-t-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`score-inspector-section-${id}`}
        className="flex min-h-10 w-full items-center justify-between gap-3 text-left text-sm font-medium text-nex-ink hover:text-nex-accent"
      >
        {title}
        <svg className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" />
        </svg>
      </button>
      {open && <div id={`score-inspector-section-${id}`} className="pb-4 pt-1">{children}</div>}
    </section>
  );
}

function partScope(note: { corePartId?: string | null }) {
  return note.corePartId ? { corePartId: note.corePartId } : {};
}

const propertyName = 'flex min-h-9 items-center text-slate-600';

export default function ScoreInspector({ xml, coreDocument, selection, selectedNote, selectedNotes, currentMeasure, onApplyCommands, onMoveRests, onOpenExtractedPart, noteEntry = null,
}: Props) {
  const { t, pitch: pitchText } = useI18n();
  // Properties of the one selected note or rest (O3 in docs/note-entry-mastery-ledger.md).
  const noteProperties = useMemo(() => {
    if (!coreDocument || !selectedNote || (selectedNotes.length > 1 && !atOneOnset(selectedNotes))) return null;
    let found: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number]['voices'][number]['events'][number] | null = null;
    for (const part of coreDocument.score.parts) {
      for (const staff of part.staves) {
        for (const measure of staff.measures) {
          if (selectedNote.coreMeasureId ? measure.id !== selectedNote.coreMeasureId : measure.measureNumber !== selectedNote.measureNumber) continue;
          for (const voice of measure.voices) {
            found = voice.events.find((event) => event.id === selectedNote.coreEntityId) ?? found;
          }
        }
      }
    }
    if (!found) return null;
    const event = found;
    const position = describePosition(coreDocument, selectedNote);
    const valueKey = durationLabelKey(event.durationType);
    const valueName = valueKey ? t(`note.duration.${valueKey}` as TranslationKey).replace(/\s*\([^)]*\)\s*$/, '') : (event.durationType ?? '');
    return {
      isRest: event.kind === 'rest',
      pitch: event.kind === 'note' && event.unpitched ? drumName(drumKeyOfNote(coreDocument, selectedNote) ?? 38, t) : event.kind === 'note' ? pitchText(event.pitch) : t('status.rest'),
      value: event.isDotted ? `${valueName}, ${t('status.dotted')}` : valueName,
      position: t('inspector.where', position),
      voice: String(inputVoiceOf(event.voiceId)),
      stem: event.stem === 'up' || event.stem === 'down' ? event.stem : 'auto',
      hidden: Boolean(event.hidden),
      placed: event.kind === 'rest' && event.place != null,
      styleCommand: (change: { stem?: 'up' | 'down'; hidden?: boolean }): ScoreCommand => ({
        type: 'setNoteStyle',
        coreEntityId: selectedNote.coreEntityId ?? undefined,
        coreMeasureId: selectedNote.coreMeasureId ?? undefined,
        corePartId: selectedNote.corePartId ?? undefined,
        measureNumber: selectedNote.measureNumber,
        staffIndex: selectedNote.staffIndex,
        voiceId: selectedNote.voiceId,
        timestampNum: selectedNote.timestampNum,
        timestampDen: selectedNote.timestampDen,
        notehead: event.notehead,
        stem: 'stem' in change ? change.stem : (event.stem === 'none' || event.stem === 'up' || event.stem === 'down' ? event.stem : undefined),
        ...('hidden' in change ? { hidden: change.hidden } : {}),
      } as ScoreCommand),
    };
  }, [coreDocument, selectedNote, selectedNotes.length, t]);
  const { colorTargets, noteColor } = useMemo(() => {
    const events = (selectedNotes.length ? selectedNotes : selectedNote ? [selectedNote] : [])
      .flatMap((note) => (coreDocument && findEventReference(coreDocument, note)?.event) || []);
    const colors = new Set(events.map((event) => event.color ?? null));
    // Notes of several colours press none of the buttons.
    return { colorTargets: events.map((event) => event.id), noteColor: colors.size === 1 ? [...colors][0]! : undefined };
  }, [coreDocument, selectedNote, selectedNotes]);
  const tuplets = useMemo(() => (coreDocument ? tupletsOfNotes(coreDocument, colorTargets) : []), [coreDocument, colorTargets]);
  /** What all chosen tuplets have in common; '' where they differ. */
  const tupletValue = (read: (tuplet: (typeof tuplets)[number]) => string) => (new Set(tuplets.map(read)).size === 1 ? read(tuplets[0]!) : '');
  const [lyricText, setLyricText] = useState('');
  const [lyricVerse, setLyricVerse] = useState('1');
  const [staffSpacing, setStaffSpacing] = useState('');
  const [partLayoutDrafts, setPartLayoutDrafts] = useState<Record<string, { staffSpacing: string }>>({});
  const [rehearsalText, setRehearsalText] = useState('');
  const [staffText, setStaffText] = useState('');
  const [textKind, setTextKind] = useState<'words' | 'expression'>('words');
  const [textPlacement, setTextPlacement] = useState<'above' | 'below'>('above');
  const [dynamicMarking, setDynamicMarking] = useState<DynamicKind>('mf');
  const [dynamicPlacement, setDynamicPlacement] = useState<'above' | 'below'>('below');
  const [articulationPlacementKind, setArticulationPlacementKind] = useState<ArticulationKind | ''>('');
  const [articulationPlacement, setArticulationPlacement] = useState<'above' | 'below'>('above');
  const [tiePlacement, setTiePlacement] = useState<'above' | 'below'>('above');
  const [slurPlacement, setSlurPlacement] = useState<'above' | 'below'>('above');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [composer, setComposer] = useState('');
  const [arranger, setArranger] = useState('');
  const [lyricist, setLyricist] = useState('');
  const [copyright, setCopyright] = useState('');
  const [openSections, setOpenSections] = useState<Partial<Record<InspectorSectionId, boolean>>>({});
  const [partDrafts, setPartDrafts] = useState<Record<string, { name: string; abbreviation: string; instrumentName: string; chromatic: string; diatonic: string }>>({});
  const staffTextRef = useRef<HTMLInputElement>(null);
  const rehearsalTextRef = useRef<HTMLInputElement>(null);
  const lyricTextRef = useRef<HTMLInputElement>(null);
  const dynamicMarkingRef = useRef<HTMLSelectElement>(null);
  const selectionSummaryRef = useRef<HTMLDivElement>(null);
  const scoreSetupTitleRef = useRef<HTMLInputElement>(null);
  const keyPresetRef = useRef<HTMLButtonElement>(null);
  const repeatActionRef = useRef<HTMLButtonElement>(null);
  const timePresetRef = useRef<HTMLButtonElement>(null);
  const measureActionRef = useRef<HTMLButtonElement>(null);
  const partNameRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Without a note there is only the score to work on: its group is open then until it is closed.
  const isOpen = (id: InspectorSectionId) => openSections[id] ?? (id === 'score' ? !selectedNote : id === 'score-setup');
  const toggleSection = (id: InspectorSectionId) => setOpenSections((state) => ({ ...state, [id]: !isOpen(id) }));

  const targetMeasure = selectedNote?.measureNumber ?? Math.max(currentMeasure, 1);
  /** A bracket over the selected bars, closed at its end. */
  const writeEnding = (number: string) => {
    const bars = [targetMeasure, ...(selectedNote ? selectedNotes.map((note) => note.measureNumber) : [])];
    onApplyCommands([
      { type: 'setEnding', measureNumber: Math.min(...bars), number, endingType: 'start' },
      { type: 'setEnding', measureNumber: Math.max(...bars), number, endingType: 'stop' },
    ], `Ending ${number}`);
  };
  const noteRequiredReason = t('command.disabled.noteRequired');
  const dynamicMarkingLabel = selectedNote ? t('insp.dynamicMarking') : `${t('insp.dynamicMarking')} - ${noteRequiredReason}`;
  const addDynamicLabel = selectedNote ? t('insp.addDynamic') : `${t('insp.addDynamic')} - ${noteRequiredReason}`;
  const lyricTextLabel = selectedNote ? t('insp.lyricFor') : `${t('insp.lyricFor')} - ${noteRequiredReason}`;
  const lyricVerseLabel = selectedNote ? t('insp.lyricVerse') : `${t('insp.lyricVerse')} - ${noteRequiredReason}`;
  const attachLyricLabel = selectedNote ? t('insp.attachLyric') : `${t('insp.attachLyric')} - ${noteRequiredReason}`;
  const pitchedSelection = useMemo(() => sortSelection(selectedNotes).filter((note) => !note.isRest), [selectedNotes]);
  const selectedTie = useMemo(() => resolveSelectedTie(coreDocument, selectedNote), [coreDocument, selectedNote]);
  const selectedSlur = useMemo(() => resolveSelectedSlur(coreDocument, selectedNotes), [coreDocument, selectedNotes]);
  const selectedArticulations = useMemo(() => resolveSelectedArticulations(coreDocument, selectedNote), [coreDocument, selectedNote]);
  const selectedArticulationKey = selectedArticulations.map((entry) => `${entry.kind}:${entry.placement}`).join('|');
  const range = useMemo(() => buildSelectionRange(selectedNotes), [selectedNotes]);
  const accidentalDisplayTargets = useMemo(
    () => sortSelection(selectedNotes.length > 0 ? selectedNotes : selectedNote ? [selectedNote] : [])
      .filter((note) => !note.isRest && Boolean(note.writtenAccidental)),
    [selectedNote, selectedNotes],
  );
  const accidentalDisplayAnchor = accidentalDisplayTargets[0] ?? null;
  const summary = useMemo(() => {
    if (coreDocument) {
      return {
        title: coreDocument.metadata.title,
        subtitle: coreDocument.metadata.subtitle,
        composer: coreDocument.metadata.composer,
        arranger: coreDocument.metadata.arranger,
        parts: coreDocument.score.parts.map((part) => ({
          id: part.sourcePartId,
          name: part.name,
          abbreviation: part.abbreviation,
          instrumentName: part.instrumentName,
          chromaticTranspose: part.playerPart?.chromatic ?? part.chromaticTranspose,
          diatonicTranspose: part.playerPart?.diatonic ?? part.diatonicTranspose,
        })),
      };
    }
    return summarizeScoreDocument(xml);
  }, [coreDocument, xml]);

  useEffect(() => {
    setTitle(summary.title ?? '');
    setSubtitle(summary.subtitle ?? '');
    setComposer(summary.composer ?? '');
    setArranger(summary.arranger ?? '');
    setLyricist(coreDocument?.metadata.lyricist ?? '');
    setCopyright(coreDocument?.metadata.copyright ?? '');
    setPartDrafts(Object.fromEntries(summary.parts.map((part) => [part.id, {
      name: part.name ?? '',
      abbreviation: part.abbreviation ?? '',
      instrumentName: part.instrumentName ?? '',
      chromatic: String(part.chromaticTranspose ?? 0),
      diatonic: String(part.diatonicTranspose ?? 0),
    }])));
    setPartLayoutDrafts(Object.fromEntries(summary.parts.map((part) => [part.id, {
      staffSpacing: '',
    }])));
  }, [summary]);

  useEffect(() => {
    const lyric = resolveSelectedLyric(coreDocument, selectedNote);
    const dynamic = resolveSelectedDynamic(coreDocument, selectedNote);
    setLyricText(lyric.text);
    setLyricVerse(lyric.verse);
    setDynamicMarking(dynamic.value);
    setDynamicPlacement(dynamic.placement);
  }, [
    coreDocument,
    selectedNote?.coreEntityId,
    selectedNote?.coreMeasureId,
    selectedNote?.corePartId,
    selectedNote?.measureNumber,
    selectedNote?.staffIndex,
    selectedNote?.voiceId,
    selectedNote?.timestampNum,
    selectedNote?.timestampDen,
  ]);

  useEffect(() => {
    setSlurPlacement(selectedSlur?.placement ?? 'above');
  }, [selectedSlur?.placement]);

  useEffect(() => {
    setTiePlacement(selectedTie?.placement ?? 'above');
  }, [selectedTie?.placement]);

  useEffect(() => {
    const current = selectedArticulations.find((entry) => entry.kind === articulationPlacementKind)
      ?? selectedArticulations[0];
    setArticulationPlacementKind(current?.kind ?? '');
    setArticulationPlacement(current?.placement ?? 'above');
  }, [selectedArticulationKey]);

  const submitRehearsalMark = () => {
    if (!rehearsalText.trim()) return;
    onApplyCommands([{ type: 'addRehearsalMark', measureNumber: targetMeasure, text: rehearsalText.trim() }], 'Rehearsal mark');
    setRehearsalText('');
  };

  const submitStaffText = () => {
    if (!staffText.trim()) return;
    onApplyCommands([{
      type: textKind === 'expression' ? 'addExpressionText' : 'addWords',
      measureNumber: targetMeasure,
      text: staffText.trim(),
      placement: textPlacement,
      // Staff text belongs to the selected staff; without a selection it stays score-wide.
      ...(selectedNote ? { corePartId: selectedNote.corePartId ?? null, staffIndex: selectedNote.staffIndex } : {}),
    }], textKind === 'expression' ? 'Expression text' : 'Staff text');
    setStaffText('');
  };

  const submitDynamic = () => {
    if (!selectedNote) return;
    onApplyCommands([{
      type: 'addDynamic',
      dynamic: dynamicMarking,
      placement: dynamicPlacement,
      corePartId: selectedNote.corePartId ?? null,
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
    }], `Add ${dynamicMarking} dynamic`);
  };

  const submitLyricLine = () => {
    if (!selectedNote || !lyricText.trim()) return;
    onApplyCommands([{
      type: 'setLyricLine',
      ...partScope(selectedNote),
      verseNumber: Math.max(1, Number(lyricVerse) || 1),
      text: lyricText.trim(),
      syllabic: 'single',
      measureNumber: selectedNote.measureNumber,
      staffIndex: selectedNote.staffIndex,
      voiceId: selectedNote.voiceId,
      timestampNum: selectedNote.timestampNum,
      timestampDen: selectedNote.timestampDen,
    }], 'Add lyric');
  };

  const staffTextActionLabel = t(textKind === 'expression'
    ? (textPlacement === 'below' ? 'insp.addExpressionBelow' : 'insp.addExpressionAbove')
    : (textPlacement === 'below' ? 'insp.addTextBelow' : 'insp.addTextAbove'));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;

    const focusTarget = (event: Event) => {
      const target = event instanceof CustomEvent ? event.detail?.target : null;
      const sectionId: ScoreSectionId | null =
        target === 'staff-text' || target === 'rehearsal-mark' || target === 'dynamic'
          ? 'text-rehearsal'
          : target === 'lyric' ? 'lyrics' : isScoreSection(target) ? target : null;
      if (sectionId) {
        setOpenSections((state) => ({ ...state, score: true, [sectionId]: true }));
      }
      const applyFocus = () => {
        const input =
          target === 'staff-text'
            ? staffTextRef.current
            : target === 'rehearsal-mark'
              ? rehearsalTextRef.current
              : target === 'lyric'
                ? lyricTextRef.current
                : target === 'dynamic'
                  ? dynamicMarkingRef.current
                  : target === 'selection'
                    ? selectionSummaryRef.current
                    : target === 'score-setup'
                      ? scoreSetupTitleRef.current
                      : target === 'key'
                        ? keyPresetRef.current
                        : target === 'repeats-endings'
                          ? repeatActionRef.current
                          : target === 'time-clef'
                            ? timePresetRef.current
                            : target === 'measure'
                              ? measureActionRef.current
                              : target === 'parts'
                                ? summary.parts[0] ? partNameRefs.current[summary.parts[0].id] ?? null : null
                                : target === 'text-rehearsal'
                                  ? rehearsalTextRef.current
                                  : target === 'lyrics'
                                    ? lyricTextRef.current
                  : null;
        if (!input) return false;
        if ('disabled' in input && input.disabled) return true;
        input.focus();
        if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
          input.select();
        }
        return true;
      };
      if (sectionId) {
        // The section was only just opened: its field mounts after React commits the state, which
        // can be later than a zero-delay timer when the main thread is busy rendering the score.
        let attempts = 0;
        const tryFocus = () => {
          if (applyFocus() || attempts >= 20) return;
          attempts += 1;
          window.setTimeout(tryFocus, 25);
        };
        window.setTimeout(tryFocus, 0);
        return;
      }
      applyFocus();
    };

    window.addEventListener('nex-note:focus-inspector-field', focusTarget);
    return () => window.removeEventListener('nex-note:focus-inspector-field', focusTarget);
  }, [summary.parts]);

  const selectionCount = selection?.selectionCount ?? selectedNotes.length;
  const heading = range
    ? t('insp.items', { count: selectionCount })
    : noteProperties ? t(noteProperties.isRest ? 'status.rest' : 'insp.note') : t('insp.groupScore');
  const context = range
    ? t(range.start.measureNumber === range.end.measureNumber ? 'insp.inBar' : 'insp.inBars', { from: shownBar(coreDocument, range.start.measureNumber), to: shownBar(coreDocument, range.end.measureNumber) })
    : noteProperties?.position ?? (selectionCount ? t('insp.items', { count: selectionCount }) : t('insp.nothing'));
  const hasPlacement = Boolean(selectedSlur || selectedTie || (selectedNote && selectedArticulations.length));

  return (
    <div className="h-full overflow-auto px-2 pb-6" data-testid="score-inspector">
      {noteEntry && (
        <NoteEntryPanel
          actions={noteEntry}
          pitch={noteProperties?.pitch ?? null}
          isRest={noteProperties?.isRest ?? false}
          articulations={selectedArticulations.map((entry) => entry.kind)}
          slurred={Boolean(selectedSlur)}
        />
      )}
      <div ref={selectionSummaryRef} tabIndex={-1} data-testid="inspector-note-properties" role="group" aria-label={t('inspector.noteProperties')} className="pb-4 pt-3 outline-none">
        <h2 className="text-lg font-semibold text-nex-ink">{heading}</h2>
        <p data-property="position" className="mt-0.5 text-sm text-slate-600">{context}</p>
        {noteProperties && (
          <dl className="mt-4 grid grid-cols-[minmax(110px,auto)_1fr] items-center gap-x-4 gap-y-1 text-sm">
            {/* Note entry above has them as controls. */}
            {!noteEntry && <>
            <dt className={propertyName}>{t('inspector.pitch')}</dt>
            <dd data-property="pitch" className="font-semibold text-nex-ink">{noteProperties.pitch}</dd>
            <dt className={propertyName}>{t('inspector.value')}</dt>
            <dd data-property="value" className="font-medium text-nex-ink">{noteProperties.value}</dd>
            <dt className={propertyName}>{t('note.voice')}</dt>
            <dd data-property="voice" className="font-medium text-nex-ink">{noteProperties.voice}</dd>
            </>}
            {!noteProperties.isRest && (
              <>
                <dt className={propertyName}>{t('inspector.stem')}</dt>
                <dd data-property="stem" className="flex gap-1.5">
                  {([['auto', 'inspector.stemAuto', t('inspector.auto')], ['up', 'inspector.stemUp', '↑'], ['down', 'inspector.stemDown', '↓']] as const).map(([stem, key, glyph]) => (
                    <button
                      key={stem}
                      type="button"
                      title={t(key)}
                      aria-label={t(key)}
                      aria-pressed={noteProperties.stem === stem}
                      // Keep the keyboard focus on the score: the next key is Undo or a note.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onApplyCommands([noteProperties.styleCommand({ stem: stem === 'auto' ? undefined : stem })], t(key))}
                      className={`h-8 min-w-9 rounded-md border px-2.5 text-sm font-medium ${noteProperties.stem === stem ? 'border-transparent bg-nex-accent-muted text-nex-accent' : 'border-nex-border text-nex-ink hover:bg-nex-surface'}`}
                    >
                      {glyph}
                    </button>
                  ))}
                </dd>
              </>
            )}
            {noteProperties.isRest && onMoveRests && (
              <>
                <dt className={propertyName}>{t('inspector.restHeight')}</dt>
                <dd data-property="rest-height" className="flex gap-1.5">
                  {([[null, 'inspector.restAuto', t('inspector.auto')], [1, 'inspector.restUp', '↑'], [-1, 'inspector.restDown', '↓']] as const).map(([direction, key, glyph]) => (
                    <button
                      key={key}
                      type="button"
                      title={t(key)}
                      aria-label={t(key)}
                      aria-pressed={direction === null ? !noteProperties.placed : undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onMoveRests(direction)}
                      className={`h-8 min-w-9 rounded-md border px-2.5 text-sm font-medium ${direction === null && !noteProperties.placed ? 'border-transparent bg-nex-accent-muted text-nex-accent' : 'border-nex-border text-nex-ink hover:bg-nex-surface'}`}
                    >
                      {glyph}
                    </button>
                  ))}
                </dd>
              </>
            )}
            <dt className={propertyName}>{t('inspector.visible')}</dt>
            <dd data-property="visible" className="flex">
              <input
                type="checkbox"
                className="nex-switch"
                aria-label={t('inspector.visible')}
                checked={!noteProperties.hidden}
                onMouseDown={(event) => event.preventDefault()}
                onChange={(event) => onApplyCommands([noteProperties.styleCommand({ hidden: !event.target.checked })], t('inspector.visible'))}
              />
            </dd>
          </dl>
        )}
        {colorTargets.length > 0 && (
          <div data-property="color" role="group" aria-label={t('inspector.color')} className="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
            <span className={`${propertyName} mr-2`}>{t('inspector.color')}</span>
            {NOTE_COLORS.map(({ key, color }) => (
              <button
                key={key}
                type="button"
                title={t(key)}
                aria-label={t(key)}
                aria-pressed={noteColor === color}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onApplyCommands([{ type: 'setNoteColor', eventIds: colorTargets, color }], t('inspector.color'))}
                className={`flex h-8 w-8 items-center justify-center rounded-md border ${noteColor === color ? 'border-nex-accent' : 'border-transparent hover:border-nex-border'}`}
              >
                <span aria-hidden className="h-4 w-4 rounded-full" style={{ backgroundColor: color ?? '#000000' }} />
              </button>
            ))}
          </div>
        )}
        {tuplets.length > 0 && (
          <div data-property="tuplet" role="group" aria-label={t('inspector.tuplet')} className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <span className="col-span-2 font-medium text-nex-ink">{t('inspector.tuplet')}</span>
            <label>
              <span className={propertyName}>{t('inspector.tupletBracket')}</span>
              <select className="nex-panel-field mt-1 w-full" value={tupletValue((tuplet) => String(tuplet.bracket ?? 'auto'))}
                onChange={(event) => onApplyCommands([{ type: 'setTupletStyle', eventIds: colorTargets, bracket: event.target.value === 'auto' ? null : event.target.value === 'true' }], t('inspector.tupletBracket'))}>
                <option value="" disabled hidden />
                <option value="auto">{t('inspector.tupletBracket.auto')}</option>
                <option value="true">{t('inspector.tupletBracket.shown')}</option>
                <option value="false">{t('inspector.tupletBracket.hidden')}</option>
              </select>
            </label>
            <label>
              <span className={propertyName}>{t('inspector.tupletNumber')}</span>
              <select className="nex-panel-field mt-1 w-full" value={tupletValue((tuplet) => tuplet.showNumber ?? 'actual')}
                onChange={(event) => onApplyCommands([{ type: 'setTupletStyle', eventIds: colorTargets, showNumber: event.target.value as 'actual' | 'both' | 'none' }], t('inspector.tupletNumber'))}>
                <option value="" disabled hidden />
                <option value="actual">{tuplets[0]!.actualNotes ?? 3}</option>
                <option value="both">{`${tuplets[0]!.actualNotes ?? 3}:${tuplets[0]!.normalNotes ?? 2}`}</option>
                <option value="none">{t('inspector.tupletNumber.none')}</option>
              </select>
            </label>
          </div>
        )}
        {range && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => onApplyCommands([{ type: 'transposeRangeChromatic', semitones: -2, range }], 'Transpose selected range -2')}
              className="nex-panel-button"
            >
              {t('insp.transpose', { steps: '−2' })}
            </button>
            <button
              onClick={() => onApplyCommands([{ type: 'transposeRangeChromatic', semitones: 2, range }], 'Transpose selected range +2')}
              className="nex-panel-button"
            >
              {t('insp.transpose', { steps: '+2' })}
            </button>
            <button
              onClick={() => onApplyCommands([{ type: 'transposeRangeChromatic', semitones: 12, range }], 'Transpose selected range +12')}
              className="nex-panel-button"
            >
              {t('insp.octaveUp')}
            </button>
            <button
              onClick={() => onApplyCommands([{ type: 'transposeRangeChromatic', semitones: -12, range }], 'Transpose selected range -12')}
              className="nex-panel-button"
            >
              {t('insp.octaveDown')}
            </button>
            <button
              onClick={() => onApplyCommands([{ type: 'clearRangeArticulations', range }], 'Clear selected articulations')}
              className="nex-panel-button"
            >
              {t('insp.clearArticulations')}
            </button>
            <button
              onClick={() => onApplyCommands(buildPerNoteCommands(selectedNotes, (note) => ({
                type: 'toggleArticulation',
                ...partScope(note),
                articulation: 'staccato',
                measureNumber: note.measureNumber,
                staffIndex: note.staffIndex,
                voiceId: note.voiceId,
                timestampNum: note.timestampNum,
                timestampDen: note.timestampDen,
              })), 'Toggle staccato on selection')}
              className="nex-panel-button"
            >
              {t('insp.toggleStaccato')}
            </button>
            <button
              onClick={() => onApplyCommands(buildPerNoteCommands(selectedNotes, (note) => ({
                type: 'toggleArticulation',
                ...partScope(note),
                articulation: 'accent',
                measureNumber: note.measureNumber,
                staffIndex: note.staffIndex,
                voiceId: note.voiceId,
                timestampNum: note.timestampNum,
                timestampDen: note.timestampDen,
              })), 'Toggle accents on selection')}
              className="nex-panel-button"
            >
              {t('insp.toggleAccent')}
            </button>
            <button
              onClick={() => onApplyCommands(buildPerNoteCommands(pitchedSelection, (note) => ({
                type: 'addDynamic',
                dynamic: 'mf',
                corePartId: note.corePartId ?? null,
                measureNumber: note.measureNumber,
                staffIndex: note.staffIndex,
                voiceId: note.voiceId,
                timestampNum: note.timestampNum,
                timestampDen: note.timestampDen,
              })), 'Add mf to selection')}
              disabled={pitchedSelection.length === 0}
              className="nex-panel-button"
            >
              {t('insp.addMf')}
            </button>
            <button
              onClick={() => {
                if (pitchedSelection.length < 2) return;
                const first = pitchedSelection[0];
                const last = pitchedSelection[pitchedSelection.length - 1];
                onApplyCommands([{
                  type: 'toggleSlur',
                  ...partScope(first),
                  measureNumber: first.measureNumber,
                  staffIndex: first.staffIndex,
                  voiceId: first.voiceId,
                  timestampNum: first.timestampNum,
                  timestampDen: first.timestampDen,
                  stopLocator: {
                    ...partScope(last),
                    measureNumber: last.measureNumber,
                    staffIndex: last.staffIndex,
                    voiceId: last.voiceId,
                    timestampNum: last.timestampNum,
                    timestampDen: last.timestampDen,
                  },
                }], 'Toggle slur across selection');
              }}
              disabled={pitchedSelection.length < 2}
              className="nex-panel-button"
            >
              {t('insp.toggleSlur')}
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-nex-border">
        <PanelSection id="score-inspector-section-accidentals" title={t('insp.groupAccidentals')} open={isOpen('accidentals')} onToggle={() => toggleSection('accidentals')}>
          <div data-testid="inspector-accidental-display">
            <p className="text-xs leading-5 text-slate-600">{t('insp.courtesyHint')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-nex-ink">
                <input
                  type="checkbox"
                  aria-label={t('insp.markCautionary')}
                  checked={Boolean(accidentalDisplayAnchor?.accidentalCautionary)}
                  disabled={accidentalDisplayTargets.length === 0}
                  onChange={(event) => onApplyCommands(
                    buildAccidentalDisplayCommands(
                      accidentalDisplayTargets,
                      event.target.checked,
                      accidentalDisplayAnchor?.accidentalEnclosure ?? 'none',
                    ),
                    event.target.checked ? 'Mark cautionary accidental' : 'Clear cautionary accidental',
                  )}
                />
                {t('insp.cautionary')}
              </label>
              <label className="sr-only" htmlFor="inspector-accidental-enclosure">{t('insp.enclosure')}</label>
              <select
                id="inspector-accidental-enclosure"
                aria-label={t('insp.enclosure')}
                value={accidentalDisplayAnchor?.accidentalEnclosure ?? 'none'}
                disabled={accidentalDisplayTargets.length === 0}
                onChange={(event) => {
                  const enclosure = event.target.value as AccidentalEnclosure;
                  onApplyCommands(
                    buildAccidentalDisplayCommands(
                      accidentalDisplayTargets,
                      Boolean(accidentalDisplayAnchor?.accidentalCautionary),
                      enclosure,
                    ),
                    `Set accidental enclosure ${enclosure}`,
                  );
                }}
                className="nex-panel-field min-w-0"
              >
                <option value="none">{t('insp.enclosureNone')}</option>
                <option value="round">{t('insp.enclosureRound')}</option>
                <option value="square">{t('insp.enclosureSquare')}</option>
              </select>
              {accidentalDisplayTargets.length === 0 ? (
                <span className="text-xs text-slate-600">{t('insp.selectAccidental')}</span>
              ) : (
                <span className="text-xs text-slate-600">{t('insp.accidentalCount', { count: accidentalDisplayTargets.length })}</span>
              )}
            </div>
          </div>
        </PanelSection>

        <PanelSection id="score-inspector-section-appearance" title={t('insp.groupAppearance')} open={isOpen('appearance')} onToggle={() => toggleSection('appearance')}>
          {!hasPlacement && <p className="text-xs leading-5 text-slate-600">{t('insp.placementHint')}</p>}
          {selectedSlur ? (
            <div className="mt-2 flex flex-wrap gap-2">
                  <label className="sr-only" htmlFor="inspector-slur-placement">{t('insp.slurPlacement')}</label>
                  <select
                    id="inspector-slur-placement"
                    value={slurPlacement}
                    onChange={(event) => setSlurPlacement(event.target.value === 'below' ? 'below' : 'above')}
                    className="nex-panel-field min-w-0"
                  >
                    <option value="above">{t('insp.slurAbove')}</option>
                    <option value="below">{t('insp.slurBelow')}</option>
                  </select>
                  <button
                    onClick={() => onApplyCommands([{
                      type: 'setSlurPlacement',
                      ...partScope(selectedSlur.start),
                      placement: slurPlacement,
                      measureNumber: selectedSlur.start.measureNumber,
                      staffIndex: selectedSlur.start.staffIndex,
                      voiceId: selectedSlur.start.voiceId,
                      timestampNum: selectedSlur.start.timestampNum,
                      timestampDen: selectedSlur.start.timestampDen,
                      stopLocator: {
                        measureNumber: selectedSlur.stop.measureNumber,
                        staffIndex: selectedSlur.stop.staffIndex,
                        voiceId: selectedSlur.stop.voiceId,
                        timestampNum: selectedSlur.stop.timestampNum,
                        timestampDen: selectedSlur.stop.timestampDen,
                      },
                    }], `Set slur ${slurPlacement}`)}
                    className="nex-panel-button"
                  >
                    {t('insp.applySlur')}
                  </button>
            </div>
          ) : null}
          {selectedNote && selectedArticulations.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="inspector-articulation-kind">{t('insp.articulation')}</label>
              <select
                id="inspector-articulation-kind"
                value={articulationPlacementKind}
                onChange={(event) => {
                  const nextKind = event.target.value as ArticulationKind;
                  const nextArticulation = selectedArticulations.find((entry) => entry.kind === nextKind);
                  setArticulationPlacementKind(nextKind);
                  setArticulationPlacement(nextArticulation?.placement ?? 'above');
                }}
                className="nex-panel-field min-w-0"
              >
                {selectedArticulations.map((entry) => (
                  <option key={entry.kind} value={entry.kind}>{t(`insp.artic.${entry.kind}` as TranslationKey)}</option>
                ))}
              </select>
              <label className="sr-only" htmlFor="inspector-articulation-placement">{t('insp.articulationPlacement')}</label>
              <select
                id="inspector-articulation-placement"
                value={articulationPlacement}
                onChange={(event) => setArticulationPlacement(event.target.value === 'below' ? 'below' : 'above')}
                className="nex-panel-field min-w-0"
              >
                <option value="above">{t('insp.articulationAbove')}</option>
                <option value="below">{t('insp.articulationBelow')}</option>
              </select>
              <button
                onClick={() => {
                  if (!articulationPlacementKind) return;
                  onApplyCommands([{
                    type: 'setArticulationPlacement',
                    ...partScope(selectedNote),
                    articulation: articulationPlacementKind,
                    placement: articulationPlacement,
                    measureNumber: selectedNote.measureNumber,
                    staffIndex: selectedNote.staffIndex,
                    voiceId: selectedNote.voiceId,
                    timestampNum: selectedNote.timestampNum,
                    timestampDen: selectedNote.timestampDen,
                  }], `Set ${ARTICULATION_LABELS[articulationPlacementKind] ?? articulationPlacementKind} ${articulationPlacement}`);
                }}
                className="nex-panel-button"
              >
                {t('insp.applyArticulation')}
              </button>
            </div>
          ) : null}
          {selectedTie ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="inspector-tie-placement">{t('insp.tiePlacement')}</label>
              <select
                id="inspector-tie-placement"
                value={tiePlacement}
                onChange={(event) => setTiePlacement(event.target.value === 'below' ? 'below' : 'above')}
                className="nex-panel-field min-w-0"
              >
                <option value="above">{t('insp.tieAbove')}</option>
                <option value="below">{t('insp.tieBelow')}</option>
              </select>
              <button
                onClick={() => onApplyCommands([{
                  type: 'setTiePlacement',
                  ...partScope(selectedTie.note),
                  placement: tiePlacement,
                  measureNumber: selectedTie.note.measureNumber,
                  staffIndex: selectedTie.note.staffIndex,
                  voiceId: selectedTie.note.voiceId,
                  timestampNum: selectedTie.note.timestampNum,
                  timestampDen: selectedTie.note.timestampDen,
                }], `Set tie ${tiePlacement}`)}
                className="nex-panel-button"
              >
                {t('insp.applyTie')}
              </button>
            </div>
          ) : null}
          <p className="mb-2 mt-4 text-sm font-medium text-nex-ink">{t('insp.fromBar', { bar: shownBar(coreDocument, targetMeasure) })}</p>
          <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => onApplyCommands([{ type: 'setSystemBreak', measureNumber: targetMeasure }], 'System break')}
            className="nex-panel-button"
          >
            {t('insp.systemBreak')}
          </button>
          <button
            onClick={() => onApplyCommands([{ type: 'setPageBreak', measureNumber: targetMeasure }], 'Page break')}
            className="nex-panel-button"
          >
            {t('insp.pageBreak')}
          </button>
          </div>
        <div className="mt-3 flex gap-2">
          <input
            value={staffSpacing}
            onChange={(event) => setStaffSpacing(event.target.value)}
            placeholder={t('insp.staffSpacing')}
            className="nex-panel-field min-w-0 flex-1"
          />
          <button
            onClick={() => {
              const spacing = Number(staffSpacing);
              if (!Number.isFinite(spacing) || spacing <= 0) return;
              onApplyCommands([{ type: 'setMeasureLayoutHint', measureNumber: targetMeasure, hint: 'staffSpacing', value: spacing, staffIndex: selectedNote?.staffIndex ?? 1 }], 'Staff spacing');
              setStaffSpacing('');
            }}
            className="nex-panel-button"
          >
            {t('insp.applySpacing')}
          </button>
        </div>
        <div className="mt-3">
          <div className="mb-2 text-xs font-medium text-nex-ink">{t('insp.collision')}</div>
          <div className="grid grid-cols-3 gap-2">
            {COLLISION_POLICIES.map(([policy, label]) => (
              <button
                key={policy}
                type="button"
                title={`${t('insp.collision')}: ${t(label)}`}
                onClick={() => onApplyCommands([{
                  type: 'setMeasureLayoutHint',
                  measureNumber: targetMeasure,
                  hint: 'collisionPolicy',
                  value: policy,
                  staffIndex: selectedNote?.staffIndex ?? 1,
                }], `${policy[0]!.toUpperCase()}${policy.slice(1)} collision spacing`)}
                className="nex-panel-button !px-1"
              >
                {t(label)}
              </button>
            ))}
          </div>
        </div>
        </PanelSection>

        <PanelSection id="score-inspector-section-score" title={t('insp.groupScore')} open={isOpen('score')} onToggle={() => toggleSection('score')}>
          <SubSection id="score-setup" title={t(SCORE_SECTION_LABELS['score-setup'])} open={isOpen('score-setup')} onToggle={() => toggleSection('score-setup')}>
        <div className="space-y-2">
          <input ref={scoreSetupTitleRef} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('insp.title')} aria-label={t('insp.title')} className="nex-panel-field w-full" />
          <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} placeholder={t('insp.subtitle')} aria-label={t('insp.subtitle')} className="nex-panel-field w-full" />
          <div className="grid grid-cols-2 gap-2">
            <input value={composer} onChange={(event) => setComposer(event.target.value)} placeholder={t('insp.composer')} aria-label={t('insp.composer')} className="nex-panel-field min-w-0" />
            <input value={arranger} onChange={(event) => setArranger(event.target.value)} placeholder={t('insp.arranger')} aria-label={t('insp.arranger')} className="nex-panel-field min-w-0" />
            <input value={lyricist} onChange={(event) => setLyricist(event.target.value)} placeholder={t('insp.lyricist')} aria-label={t('insp.lyricist')} className="nex-panel-field min-w-0" />
            <input value={copyright} onChange={(event) => setCopyright(event.target.value)} placeholder={t('newScore.field.copyright')} aria-label={t('newScore.field.copyright')} className="nex-panel-field min-w-0" />
          </div>
          <button
            onClick={() => {
              const commands: ScoreCommand[] = [];
              const nextTitle = title.trim();
              const nextSubtitle = subtitle.trim();
              const nextComposer = composer.trim();
              const nextArranger = arranger.trim();
              if ((summary.title ?? '') !== nextTitle) commands.push({ type: 'setTitle', title: nextTitle });
              if ((summary.subtitle ?? '') !== nextSubtitle) commands.push({ type: 'setSubtitle', subtitle: nextSubtitle });
              if ((summary.composer ?? '') !== nextComposer) commands.push({ type: 'setComposer', composer: nextComposer });
              if ((summary.arranger ?? '') !== nextArranger) commands.push({ type: 'setArranger', arranger: nextArranger });
              if (coreDocument && (coreDocument.metadata.lyricist ?? '') !== lyricist.trim()) commands.push({ type: 'setLyricist', lyricist: lyricist.trim() });
              if (coreDocument && (coreDocument.metadata.copyright ?? '') !== copyright.trim()) commands.push({ type: 'setCopyright', copyright: copyright.trim() });
              if (commands.length) onApplyCommands(commands, 'Score setup');
            }}
            className="nex-panel-button"
          >
            {t('insp.applyMetadata')}
          </button>
        </div>
          </SubSection>
          <SubSection id="key" title={t(SCORE_SECTION_LABELS['key'])} open={isOpen('key')} onToggle={() => toggleSection('key')}>
        <div className="flex flex-wrap gap-2">
          {KEY_PRESETS.map((preset) => (
            <button
              key={preset.label}
              ref={preset.label === KEY_PRESETS[0]?.label ? keyPresetRef : undefined}
              onClick={() => onApplyCommands([{ type: 'setKey', fifths: preset.fifths }], `Key ${preset.label}`)}
              className="nex-panel-button"
            >
              {t('insp.majorKey', { key: t(`insp.keyName.${preset.label}` as TranslationKey) })}
            </button>
          ))}
        </div>
          </SubSection>
          <SubSection id="repeats-endings" title={t(SCORE_SECTION_LABELS['repeats-endings'])} open={isOpen('repeats-endings')} onToggle={() => toggleSection('repeats-endings')}>
        <div className="grid grid-cols-2 gap-2">
          <button
            ref={repeatActionRef}
            onClick={() => onApplyCommands([{ type: 'addStartRepeat', measureNumber: targetMeasure }], 'Start repeat')}
            className="nex-panel-button"
          >
            {t('insp.startRepeat')}
          </button>
          <button
            onClick={() => onApplyCommands([{ type: 'addEndRepeat', measureNumber: targetMeasure }], 'End repeat')}
            className="nex-panel-button"
          >
            {t('insp.endRepeatOn')}{shownBar(coreDocument, targetMeasure)}
          </button>
          <button
            onClick={() => writeEnding('1')}
            className="nex-panel-button"
          >
            {t('insp.ending1')}
          </button>
          <button
            onClick={() => writeEnding('2')}
            className="nex-panel-button"
          >
            {t('insp.ending2')}
          </button>
        </div>
          </SubSection>
          <SubSection id="time-clef" title={t(SCORE_SECTION_LABELS['time-clef'])} open={isOpen('time-clef')} onToggle={() => toggleSection('time-clef')}>
        <div className="flex flex-wrap gap-2">
          {TIME_PRESETS.map((preset) => (
            <button
              key={preset.label}
              ref={preset.label === TIME_PRESETS[0]?.label ? timePresetRef : undefined}
              onClick={() => onApplyCommands([{ type: 'setTimeSignature', ...preset, measureNumber: targetMeasure }], `Time ${preset.label}`)}
              className="nex-panel-button"
            >
              {preset.label}
            </button>
          ))}
          {CLEF_PRESETS.map((preset) => (
            <button
              key={preset.label}
              onClick={() => onApplyCommands([{ type: 'setClef', sign: preset.sign, line: preset.line, measureNumber: targetMeasure, staffIndex: selectedNote?.staffIndex ?? 1, corePartId: selectedNote?.corePartId ?? null }], `Clef ${preset.label}`)}
              className="nex-panel-button"
            >
              {t(preset.title)}
            </button>
          ))}
        </div>
          </SubSection>
          <SubSection id="measure" title={t(SCORE_SECTION_LABELS['measure'])} open={isOpen('measure')} onToggle={() => toggleSection('measure')}>
        <div className="grid grid-cols-2 gap-2">
          <button
            ref={measureActionRef}
            onClick={() => onApplyCommands([{ type: 'insertMeasureAfter', measureNumber: targetMeasure }], 'Insert measure')}
            className="nex-panel-button"
          >
            {t('insp.insertAfter')}{targetMeasure}
          </button>
          <button
            onClick={() => onApplyCommands([{ type: 'deleteMeasure', measureNumber: targetMeasure }], 'Delete measure')}
            className="nex-panel-button"
          >
            {t('insp.deleteBar')}{targetMeasure}
          </button>
        </div>
          </SubSection>
          <SubSection id="text-rehearsal" title={t(SCORE_SECTION_LABELS['text-rehearsal'])} open={isOpen('text-rehearsal')} onToggle={() => toggleSection('text-rehearsal')}>
        <div className="space-y-2">
          <input
            ref={rehearsalTextRef}
            value={rehearsalText}
            onChange={(event) => setRehearsalText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              submitRehearsalMark();
            }}
            placeholder={t('insp.rehearsalMark')}
            className="nex-panel-field w-full"
          />
          <button
            onClick={submitRehearsalMark}
            className="nex-panel-button"
          >
            {t('insp.addRehearsal')}
          </button>
          <input
            ref={staffTextRef}
            value={staffText}
            onChange={(event) => setStaffText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              submitStaffText();
            }}
            placeholder={t('insp.staffText')}
            className="nex-panel-field w-full"
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="sr-only" htmlFor="inspector-text-kind">{t('insp.textKind')}</label>
            <select
              id="inspector-text-kind"
              value={textKind}
              onChange={(event) => setTextKind(event.target.value === 'expression' ? 'expression' : 'words')}
              className="nex-panel-field min-w-0"
            >
              <option value="words">{t('insp.textStaff')}</option>
              <option value="expression">{t('insp.textExpression')}</option>
            </select>
            <label className="sr-only" htmlFor="inspector-text-placement">{t('insp.textPlacement')}</label>
            <select
              id="inspector-text-placement"
              value={textPlacement}
              onChange={(event) => setTextPlacement(event.target.value === 'below' ? 'below' : 'above')}
              className="nex-panel-field min-w-0"
            >
              <option value="above">{t('insp.aboveStaff')}</option>
              <option value="below">{t('insp.belowStaff')}</option>
            </select>
          </div>
          <button
            onClick={submitStaffText}
            className="nex-panel-button"
          >
            {staffTextActionLabel}
          </button>
          <div className="grid grid-cols-[1fr_150px_auto] gap-2">
            <label className="sr-only" htmlFor="inspector-dynamic-marking">{t('insp.dynamicMarking')}</label>
            <select
              id="inspector-dynamic-marking"
              ref={dynamicMarkingRef}
              value={dynamicMarking}
              onChange={(event) => setDynamicMarking(event.target.value as DynamicKind)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                submitDynamic();
              }}
              disabled={!selectedNote}
              aria-label={dynamicMarkingLabel}
              title={dynamicMarkingLabel}
              className="nex-panel-field min-w-0"
            >
              {DYNAMIC_CHOICES.map((choice) => (
                <option key={choice} value={choice}>{choice}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="inspector-dynamic-placement">{t('insp.dynamicPlacement')}</label>
            <select
              id="inspector-dynamic-placement"
              value={dynamicPlacement}
              onChange={(event) => setDynamicPlacement(event.target.value === 'above' ? 'above' : 'below')}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                submitDynamic();
              }}
              disabled={!selectedNote}
              aria-label={selectedNote ? t('insp.dynamicPlacement') : `${t('insp.dynamicPlacement')} - ${noteRequiredReason}`}
              title={selectedNote ? t('insp.dynamicPlacement') : `${t('insp.dynamicPlacement')} - ${noteRequiredReason}`}
              className="nex-panel-field min-w-0"
            >
              <option value="below">{t('insp.belowStaff')}</option>
              <option value="above">{t('insp.aboveStaff')}</option>
            </select>
            <button
              onClick={submitDynamic}
              disabled={!selectedNote}
              aria-label={addDynamicLabel}
              title={addDynamicLabel}
              className="nex-panel-button"
            >
              {t('insp.addDynamic')}
            </button>
          </div>
        </div>
          </SubSection>
          <SubSection id="lyrics" title={t(SCORE_SECTION_LABELS['lyrics'])} open={isOpen('lyrics')} onToggle={() => toggleSection('lyrics')}>
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <input
              ref={lyricTextRef}
              value={lyricText}
              onChange={(event) => setLyricText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                submitLyricLine();
              }}
              placeholder={selectedNote ? t('insp.lyricFor') : noteRequiredReason}
              disabled={!selectedNote}
              aria-label={lyricTextLabel}
              title={lyricTextLabel}
              className="nex-panel-field w-full"
            />
            <input
              value={lyricVerse}
              onChange={(event) => setLyricVerse(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                submitLyricLine();
              }}
              placeholder={t('insp.verse')}
              disabled={!selectedNote}
              aria-label={lyricVerseLabel}
              title={lyricVerseLabel}
              className="nex-panel-field min-w-0"
            />
          </div>
          <button
            onClick={submitLyricLine}
            disabled={!selectedNote}
            aria-label={attachLyricLabel}
            title={attachLyricLabel}
            className="nex-panel-button"
          >
            {t('insp.attachLyric')}
          </button>
        </div>
          </SubSection>
          <SubSection id="parts" title={t(SCORE_SECTION_LABELS['parts'])} open={isOpen('parts')} onToggle={() => toggleSection('parts')}>
        <div className="space-y-3">
          {summary.parts.map((part) => {
            const draft = partDrafts[part.id] ?? {
              name: part.name ?? '',
              abbreviation: part.abbreviation ?? '',
              instrumentName: part.instrumentName ?? '',
              chromatic: String(part.chromaticTranspose ?? 0),
              diatonic: String(part.diatonicTranspose ?? 0),
            };
            const layoutDraft = partLayoutDrafts[part.id] ?? { staffSpacing: '' };
            const sourcePart = coreDocument?.score.parts.find((entry) => entry.sourcePartId === part.id);
            const partMeasureNumbers = sourcePart ? uniquePartMeasureNumbers(sourcePart) : [targetMeasure];
            return (
              <div key={part.id} className="border-b border-nex-border pb-4 last:border-b-0">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold text-nex-ink">{part.id}</p>
                  <span className="text-xs text-slate-600">{part.name}</span>
                </div>
                <div className="space-y-2">
                  <label className="block min-w-0 text-xs text-slate-600">
                    {t('insp.partName')}
                    <input
                      ref={(element) => { partNameRefs.current[part.id] = element; }}
                      value={draft.name}
                      onChange={(event) => setPartDrafts((state) => ({ ...state, [part.id]: { ...draft, name: event.target.value } }))}
                      className="nex-panel-field w-full"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block min-w-0 text-xs text-slate-600">
                      {t('insp.abbrev')}
                      <input
                        value={draft.abbreviation}
                        onChange={(event) => setPartDrafts((state) => ({ ...state, [part.id]: { ...draft, abbreviation: event.target.value } }))}
                        className="nex-panel-field w-full"
                      />
                    </label>
                    <label className="block min-w-0 text-xs text-slate-600">
                      {t('insp.instrument')}
                      <input
                        value={draft.instrumentName}
                        onChange={(event) => setPartDrafts((state) => ({ ...state, [part.id]: { ...draft, instrumentName: event.target.value } }))}
                        className="nex-panel-field w-full"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block min-w-0 text-xs text-slate-600">
                      {t('insp.chromatic')}
                      <input
                        value={draft.chromatic}
                        onChange={(event) => setPartDrafts((state) => ({ ...state, [part.id]: { ...draft, chromatic: event.target.value } }))}
                        className="nex-panel-field w-full"
                      />
                    </label>
                    <label className="block min-w-0 text-xs text-slate-600">
                      {t('insp.diatonic')}
                      <input
                        value={draft.diatonic}
                        onChange={(event) => setPartDrafts((state) => ({ ...state, [part.id]: { ...draft, diatonic: event.target.value } }))}
                        className="nex-panel-field w-full"
                      />
                    </label>
                  </div>
                  <button
                    onClick={() => {
                      const commands: ScoreCommand[] = [
                        { type: 'setPartName', partId: part.id, name: draft.name.trim() || part.name },
                        { type: 'setPartAbbreviation', partId: part.id, abbreviation: draft.abbreviation.trim() },
                        { type: 'setInstrumentName', partId: part.id, instrumentName: draft.instrumentName.trim() || draft.name.trim() || part.name },
                        {
                          type: 'setPartTranspose',
                          partId: part.id,
                          chromatic: Number(draft.chromatic) || 0,
                          diatonic: Number(draft.diatonic) || 0,
                        },
                      ];
                      onApplyCommands(commands, `Update ${part.id}`);
                    }}
                    className="nex-panel-button"
                  >
                    {t('insp.applyPart')}
                  </button>
                  <button
                    onClick={() => onOpenExtractedPart(part.id, draft.name.trim() || part.name)}
                    className="nex-panel-button"
                  >
                    {t('insp.openPart')}
                  </button>
                  <div className="pt-2">
                    <p className="text-xs font-medium text-nex-ink">
                      {t('insp.printAt')}{targetMeasure}
                    </p>
                    <div className="mt-2">
                      <p className="text-xs text-slate-600">{t('insp.presetPage')}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {PRINT_LAYOUT_PRESETS.map((preset) => (
                          <button
                            key={`${part.id}-${preset.label}`}
                            onClick={() => onApplyCommands(
                              partMeasureNumbers.map((measureNumber) => ({
                                type: 'setMeasureLayoutHint',
                                measureNumber,
                                partId: part.id,
                                hint: 'staffSpacing',
                                value: preset.spacing,
                              })),
                              `${preset.label} print ${part.id}`,
                            )}
                            className="nex-panel-button"
                            title={t(preset.hint)}
                          >
                            {t(preset.title)}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs leading-5 text-slate-600">
                        {t('insp.presetHint')}
                      </p>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        onClick={() => onApplyCommands([{
                          type: 'setMeasureLayoutHint',
                          measureNumber: targetMeasure,
                          partId: part.id,
                          hint: 'newSystem',
                          value: true,
                        }], `System break ${part.id}`)}
                        className="nex-panel-button"
                      >
                        {t('insp.systemBreakHere')}
                      </button>
                      <button
                        onClick={() => onApplyCommands([{
                          type: 'setMeasureLayoutHint',
                          measureNumber: targetMeasure,
                          partId: part.id,
                          hint: 'newPage',
                          value: true,
                        }], `Page break ${part.id}`)}
                        className="nex-panel-button"
                      >
                        {t('insp.pageBreakHere')}
                      </button>
                      <button
                        onClick={() => onApplyCommands([
                          {
                            type: 'setMeasureLayoutHint',
                            measureNumber: targetMeasure,
                            partId: part.id,
                            hint: 'newSystem',
                            value: false,
                          },
                          {
                            type: 'setMeasureLayoutHint',
                            measureNumber: targetMeasure,
                            partId: part.id,
                            hint: 'newPage',
                            value: false,
                          },
                        ], `Clear breaks ${part.id}`)}
                        className="nex-panel-button"
                      >
                        {t('insp.clearBreaks')}
                      </button>
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={layoutDraft.staffSpacing}
                        onChange={(event) => setPartLayoutDrafts((state) => ({ ...state, [part.id]: { staffSpacing: event.target.value } }))}
                        placeholder={t('insp.staffSpacing')}
                        className="nex-panel-field min-w-0 flex-1"
                      />
                      <button
                        onClick={() => {
                          const spacing = Number(layoutDraft.staffSpacing);
                          if (!Number.isFinite(spacing) || spacing <= 0) return;
                          onApplyCommands([{
                            type: 'setMeasureLayoutHint',
                            measureNumber: targetMeasure,
                            partId: part.id,
                            staffIndex: selectedNote?.staffIndex ?? 1,
                            hint: 'staffSpacing',
                            value: spacing,
                          }], `Staff spacing ${part.id}`);
                          setPartLayoutDrafts((state) => ({ ...state, [part.id]: { staffSpacing: '' } }));
                        }}
                        className="nex-panel-button"
                      >
                        {t('insp.applySpacing')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
          </SubSection>
        </PanelSection>
      </div>
    </div>
  );
}
