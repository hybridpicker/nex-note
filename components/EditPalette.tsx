'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PaletteGroup } from '@/components/PaletteGroup';
import type { SelectedNote, ArticulationKind, DynamicKind, BarlineKind } from '@/hooks/useNoteEditor';
import { ARTICULATION_GLYPHS, BarlineGlyph, HairpinGlyph } from '@/components/NotationGlyphs';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { NOTE_MARKS, PLAYING_MARKS, noteMarkTitleKey, type NoteMark } from '@/lib/note-marks';
import { PALETTE_LINES, type PaletteLine } from '@/lib/palette-lines';
import type { BeamMode } from '@/src/score-core/beaming';
import NoteMarkGlyph from './NoteMarkGlyph';
import BeamGlyph, { BEAM_MODES } from './BeamGlyph';
import { formatShortcutHint } from '@/lib/shortcut-hints';
import type { AccidentalEnclosure } from '@/src/shared/music/accidentals';

interface Props {
  selectedNote: SelectedNote | null;
  selectedNotes: SelectedNote[];
  noteInputMode?: boolean;
  selectedBarlineMeasureNumber?: number | null;
  onToggleArticulation: (a: ArticulationKind) => void;
  onToggleNoteMark: (mark: NoteMark) => void;
  onSetBeam: (mode: BeamMode) => void;
  onSetAccidentalDisplay: (cautionary: boolean, enclosure: AccidentalEnclosure) => void;
  onClearArticulations: () => void;
  onAddDynamic: (d: DynamicKind) => void;
  onToggleTie: () => void;
  onToggleSlur: () => void;
  onTransposeSemitones: (n: number) => void;
  onSetBarline: (b: BarlineKind) => void;
  onDuplicateSelection: () => void;
  onDeleteSelection: () => void;
  /** Something that Delete takes away is selected: a note, a mark or bars. */
  canDelete?: boolean;
  onClearSelection: () => void;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPasteClipboard: () => void;
  clipboardCount: number;
  onAddHairpin?: (kind: 'crescendo' | 'diminuendo') => void;
  /** An octave line or a pedal line over the selection. */
  onAddLine?: (kind: PaletteLine) => void;
  /** Only these sections, in this order; without it all of them. */
  only?: readonly EditPaletteSectionId[];
  /** The sections that start open; without it all of them. */
  openFirst?: readonly EditPaletteSectionId[];
}

export type EditPaletteSectionId = 'selection' | 'transpose' | 'accidentals' | 'articulations' | 'ornaments' | 'playing' | 'dynamics' | 'ties' | 'beams' | 'barlines';

type SectionId = EditPaletteSectionId;

const SECTION_TITLES: Record<SectionId, TranslationKey> = {
  selection: 'palette.selection',
  transpose: 'palette.transpose',
  accidentals: 'palette.accidentals',
  articulations: 'palette.articulations',
  ornaments: 'palette.ornaments',
  playing: 'palette.playing',
  dynamics: 'palette.dynamics',
  ties: 'palette.ties',
  beams: 'palette.beams',
  barlines: 'palette.barlines',
};
const ALL_SECTIONS = Object.keys(SECTION_TITLES) as SectionId[];

const ARTICULATIONS: { kind: ArticulationKind & keyof typeof ARTICULATION_GLYPHS; titleKey: TranslationKey }[] = [
  { kind: 'staccato', titleKey: 'tool.staccato' },
  { kind: 'staccatissimo', titleKey: 'tool.staccatissimo' },
  { kind: 'accent', titleKey: 'tool.accent' },
  { kind: 'strong-accent', titleKey: 'tool.marcatoPlain' },
  { kind: 'tenuto', titleKey: 'tool.tenuto' },
  { kind: 'fermata', titleKey: 'tool.fermata' },
];

const DYNAMICS: { kind: DynamicKind; label: string; name: string }[] = [
  { kind: 'pp',  label: 'pp', name: 'Pianissimo' },
  { kind: 'p',   label: 'p', name: 'Piano' },
  { kind: 'mp',  label: 'mp', name: 'Mezzo piano' },
  { kind: 'mf',  label: 'mf', name: 'Mezzo forte' },
  { kind: 'f',   label: 'f', name: 'Forte' },
  { kind: 'ff',  label: 'ff', name: 'Fortissimo' },
  { kind: 'fff', label: 'fff', name: 'Fortississimo' },
  { kind: 'sfz', label: 'sfz', name: 'Sforzando' },
];

const BARLINES: { kind: BarlineKind; label: React.ReactNode; titleKey: TranslationKey }[] = [
  { kind: 'regular',      label: <BarlineGlyph barline="regular" />,      titleKey: 'tool.barRegular' },
  { kind: 'double',       label: <BarlineGlyph barline="double" />,       titleKey: 'tool.barDouble' },
  { kind: 'final',        label: <BarlineGlyph barline="final" />,        titleKey: 'tool.barFinal' },
  { kind: 'repeat-start', label: <BarlineGlyph barline="repeat-start" />, titleKey: 'tool.barRepeatStart' },
  { kind: 'repeat-end',   label: <BarlineGlyph barline="repeat-end" />,   titleKey: 'tool.barRepeatEnd' },
];

const PALETTE_SHORTCUTS = {
  copy: 'Cmd/Ctrl+C',
  cut: 'Cmd/Ctrl+X',
  paste: 'Cmd/Ctrl+V',
  duplicate: 'Cmd/Ctrl+D',
  delete: 'Delete / Backspace',
  clearSelection: 'Escape',
  tie: 'T',
  slur: 'S',
} as const;

function withShortcut(label: string, shortcut: string) {
  return `${label} (${formatShortcutHint(shortcut)})`;
}

/** Everything that changes notes which are already there, one group per kind of sign, for the palette beside the score. */
export default function EditPalette({
  only = ALL_SECTIONS, openFirst = ALL_SECTIONS, selectedNote, selectedNotes, noteInputMode = false, selectedBarlineMeasureNumber = null, clipboardCount, ...actions
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState<Partial<Record<SectionId, boolean>>>(() => Object.fromEntries(openFirst.map((id) => [id, true])));
  const contents = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>({});
  const sections = useRef(only);
  sections.current = only;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const focusTarget = (event: Event) => {
      const section = event instanceof CustomEvent ? (event.detail as { section?: SectionId } | null)?.section : undefined;
      if (!section || !sections.current.includes(section)) return;
      // Acknowledge: the sender repeats the request until a mounted palette has taken it.
      event.preventDefault();
      setOpen((current) => ({ ...current, [section]: true }));
      window.setTimeout(() => {
        const content = contents.current[section];
        content?.scrollIntoView?.({ block: 'nearest' });
        content?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
      }, 0);
    };
    window.addEventListener('nex-note:focus-edit-palette-section', focusTarget);
    return () => window.removeEventListener('nex-note:focus-edit-palette-section', focusTarget);
  }, []);

  return (
    <>
      {only.map((id) => (
        <PaletteGroup
          key={id}
          id={id}
          title={t(SECTION_TITLES[id])}
          open={Boolean(open[id])}
          onToggle={() => setOpen((current) => ({ ...current, [id]: !current[id] }))}
          contentRef={(element) => { contents.current[id] = element; }}
        >
          <PanelSectionContent
            section={id}
            disabled={!selectedNote}
            isRest={selectedNote?.isRest ?? false}
            selectedNote={selectedNote}
            noteInputMode={noteInputMode}
            clipboardCount={clipboardCount}
            selectionCount={selectedNotes.length || (selectedNote ? 1 : 0)}
            barlineDisabled={!selectedNote && !selectedBarlineMeasureNumber}
            {...actions}
          />
        </PaletteGroup>
      ))}
    </>
  );
}

function PanelSectionContent({
  section,
  disabled,
  isRest,
  selectedNote,
  noteInputMode,
  clipboardCount,
  onCopySelection,
  onCutSelection,
  onPasteClipboard,
  onDuplicateSelection,
  onDeleteSelection,
  canDelete = !disabled,
  onClearSelection,
  onTransposeSemitones,
  onToggleArticulation,
  onToggleNoteMark,
  onSetBeam,
  onSetAccidentalDisplay,
  onClearArticulations,
  onAddDynamic,
  onToggleTie,
  onToggleSlur,
  onSetBarline,
  onAddHairpin,
  onAddLine,
  barlineDisabled = disabled,
}: {
  section: SectionId;
  disabled: boolean;
  isRest: boolean;
  selectedNote: SelectedNote | null;
  noteInputMode: boolean;
  clipboardCount: number;
  selectionCount: number;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPasteClipboard: () => void;
  onDuplicateSelection: () => void;
  onDeleteSelection: () => void;
  /** Something that Delete takes away is selected: a note, a mark or bars. */
  canDelete?: boolean;
  onClearSelection: () => void;
  onTransposeSemitones: (n: number) => void;
  onToggleArticulation: (a: ArticulationKind) => void;
  onToggleNoteMark: (mark: NoteMark) => void;
  onSetBeam: (mode: BeamMode) => void;
  onSetAccidentalDisplay: (cautionary: boolean, enclosure: AccidentalEnclosure) => void;
  onClearArticulations: () => void;
  onAddDynamic: (d: DynamicKind) => void;
  onToggleTie: () => void;
  onToggleSlur: () => void;
  onSetBarline: (b: BarlineKind) => void;
  onAddHairpin?: (kind: 'crescendo' | 'diminuendo') => void;
  /** An octave line or a pedal line over the selection. */
  onAddLine?: (kind: PaletteLine) => void;
  barlineDisabled?: boolean;
}) {
  const { t } = useI18n();
  const noteRequiredReason = t('command.disabled.noteRequired');
  const clipboardEmptyReason = t('command.disabled.clipboardEmpty');
  const pitchedNoteRequiredReason = t('command.disabled.pitchedNoteRequired');
  const pasteDisabledReason = disabled
    ? noteRequiredReason
    : clipboardCount === 0
      ? clipboardEmptyReason
      : undefined;
  const pitchedActionDisabledReason = disabled
    ? noteRequiredReason
    : isRest
      ? pitchedNoteRequiredReason
      : undefined;

  if (section === 'selection') {
    return (
      <div>
        {!disabled ? null : <p className="text-[11px] text-slate-500 mb-2">{t('palette.clickNote')}</p>}
        <div className="grid grid-cols-2 gap-1">
          <PaletteButton title={withShortcut(t('command.copy.title'), PALETTE_SHORTCUTS.copy)} disabled={disabled} disabledReason={disabled ? noteRequiredReason : undefined} onClick={onCopySelection}>{t('palette.copy')}</PaletteButton>
          <PaletteButton title={withShortcut(t('command.cut.title'), PALETTE_SHORTCUTS.cut)} disabled={disabled} disabledReason={disabled ? noteRequiredReason : undefined} onClick={onCutSelection}>{t('palette.cut')}</PaletteButton>
          <PaletteButton title={withShortcut(t('command.paste.title'), PALETTE_SHORTCUTS.paste)} disabled={disabled || clipboardCount === 0} disabledReason={pasteDisabledReason} onClick={onPasteClipboard}>{t('palette.paste')}</PaletteButton>
          <PaletteButton title={withShortcut(t('palette.duplicate'), PALETTE_SHORTCUTS.duplicate)} disabled={disabled} disabledReason={disabled ? noteRequiredReason : undefined} onClick={onDuplicateSelection}>{t('palette.duplicate')}</PaletteButton>
          <PaletteButton title={withShortcut(t('palette.delete'), PALETTE_SHORTCUTS.delete)} disabled={!canDelete} disabledReason={canDelete ? undefined : noteRequiredReason} onClick={onDeleteSelection}>{t('palette.delete')}</PaletteButton>
        </div>
        <button
          disabled={disabled}
          title={disabled ? `${withShortcut(t('palette.clearSelection'), PALETTE_SHORTCUTS.clearSelection)} - ${noteRequiredReason}` : withShortcut(t('palette.clearSelection'), PALETTE_SHORTCUTS.clearSelection)}
          aria-label={disabled ? `${withShortcut(t('palette.clearSelection'), PALETTE_SHORTCUTS.clearSelection)} - ${noteRequiredReason}` : withShortcut(t('palette.clearSelection'), PALETTE_SHORTCUTS.clearSelection)}
          onClick={onClearSelection}
          className="mt-2 w-full text-[11px] text-slate-500 hover:text-slate-700 disabled:text-slate-200 transition-colors text-left px-1"
        >
          {t('palette.clearSelection')}
        </button>
        <p className="mt-1 px-1 text-[11px] text-slate-500">{t('palette.clipboard')}: {clipboardCount}</p>
      </div>
    );
  }

  if (section === 'transpose') {
    return (
      <div>
        <div className="grid grid-cols-4 gap-1">
          <PaletteButton title={t('palette.octaveDown')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(-12)}>⤓8</PaletteButton>
          <PaletteButton title={t('palette.semitoneDown')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(-1)}>♭</PaletteButton>
          <PaletteButton title={t('palette.semitoneUp')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(1)}>♯</PaletteButton>
          <PaletteButton title={t('palette.octaveUp')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(12)}>⤒8</PaletteButton>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1">
          <PaletteButton title={t('palette.toneDown')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(-2)}>−M2</PaletteButton>
          <PaletteButton title={t('palette.toneUp')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(2)}>+M2</PaletteButton>
          <PaletteButton title={t('palette.fifthDown')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(-7)}>−P5</PaletteButton>
          <PaletteButton title={t('palette.fifthUp')} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onTransposeSemitones(7)}>+P5</PaletteButton>
        </div>
      </div>
    );
  }

  if (section === 'accidentals') {
    return (
      <AccidentalDisplayControls
        selectedNote={selectedNote}
        onSetAccidentalDisplay={onSetAccidentalDisplay}
      />
    );
  }

  if (section === 'articulations') {
    return (
      <div>
        <div className="grid grid-cols-6 gap-1">
          {ARTICULATIONS.map(a => (
            <PaletteButton key={a.kind} title={t(a.titleKey)} disabled={disabled || (isRest && a.kind !== 'fermata')} disabledReason={a.kind === 'fermata' && !disabled ? undefined : pitchedActionDisabledReason} onClick={() => onToggleArticulation(a.kind)}>
              {ARTICULATION_GLYPHS[a.kind]}
            </PaletteButton>
          ))}
        </div>
        <button
          disabled={disabled}
          title={disabled ? `${t('palette.clearArticulations')} - ${noteRequiredReason}` : t('palette.clearArticulations')}
          aria-label={disabled ? `${t('palette.clearArticulations')} - ${noteRequiredReason}` : t('palette.clearArticulations')}
          onClick={onClearArticulations}
          className="mt-2 w-full text-[11px] text-slate-500 hover:text-red-500 disabled:text-slate-200 transition-colors text-left px-1"
        >
          {t('palette.clearArticulations')}
        </button>
      </div>
    );
  }

  if (section === 'ornaments' || section === 'playing') {
    return (
      <div className="grid grid-cols-4 gap-1">
        {(section === 'ornaments' ? NOTE_MARKS : PLAYING_MARKS).map((mark) => (
          <PaletteButton key={mark} title={t(noteMarkTitleKey(mark))} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onToggleNoteMark(mark)}>
            <NoteMarkGlyph mark={mark} />
          </PaletteButton>
        ))}
        {section === 'playing' && onAddLine && PALETTE_LINES.map((kind) => (
          <PaletteButton key={kind} title={t(`line.${kind}`)} disabled={disabled} disabledReason={disabled ? noteRequiredReason : undefined} onClick={() => onAddLine(kind)}>
            <span className="font-serif text-[13px] font-bold italic leading-none">{kind === 'pedal' ? 'Ped.' : kind}</span>
          </PaletteButton>
        ))}
      </div>
    );
  }

  if (section === 'dynamics') {
    return (
      <div className="grid grid-cols-4 gap-1">
        {DYNAMICS.map(d => (
          <PaletteButton key={d.kind} title={`${d.name} (${d.kind})`} disabled={disabled} disabledReason={disabled ? noteRequiredReason : undefined} focusableWhenDisabled onClick={() => onAddDynamic(d.kind)}>
            <span className="font-serif text-[17px] font-bold italic leading-none">{d.label}</span>
          </PaletteButton>
        ))}
        {onAddHairpin && (['crescendo', 'diminuendo'] as const).map((kind) => (
          <div key={kind} className="col-span-2 grid">
            <PaletteButton title={`${t(`command.hairpin.${kind}`)} (${kind === 'crescendo' ? '<' : '>'})`} disabled={disabled} disabledReason={disabled ? noteRequiredReason : undefined} onClick={() => onAddHairpin(kind)}>
              <HairpinGlyph kind={kind} />
            </PaletteButton>
          </div>
        ))}
      </div>
    );
  }

  if (section === 'ties') {
    return (
      <div>
        <div className="grid grid-cols-2 gap-1">
          <PaletteButton title={withShortcut(noteInputMode ? t('tool.addTied') : t('command.tie.title'), PALETTE_SHORTCUTS.tie)} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={onToggleTie}>
            <span className="tracking-tight">⌣ {t('palette.tie')}</span>
          </PaletteButton>
          <PaletteButton title={withShortcut(t('command.slur.title'), PALETTE_SHORTCUTS.slur)} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={onToggleSlur}>
            <span className="tracking-tight">︵ {t('palette.slur')}</span>
          </PaletteButton>
        </div>
        <p className="mt-2 text-[11px] text-slate-500 leading-snug">
          {t('palette.tieHelp')}
        </p>
      </div>
    );
  }

  if (section === 'beams') {
    return (
      <div className="grid grid-cols-4 gap-1">
        {BEAM_MODES.map((mode) => (
          <PaletteButton key={mode} title={t(`beam.${mode}`)} disabled={disabled || isRest} disabledReason={pitchedActionDisabledReason} onClick={() => onSetBeam(mode)}>
            <BeamGlyph mode={mode} />
          </PaletteButton>
        ))}
      </div>
    );
  }

  if (section === 'barlines') {
    return (
      <div>
        <div className="grid grid-cols-5 gap-1">
          {BARLINES.map(b => (
            <PaletteButton key={b.kind} title={t(b.titleKey)} disabled={barlineDisabled} disabledReason={barlineDisabled ? noteRequiredReason : undefined} onClick={() => onSetBarline(b.kind)}>
              {b.label}
            </PaletteButton>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500 leading-snug">{t('palette.barlinesHelp')}</p>
      </div>
    );
  }

  return null;
}

function AccidentalDisplayControls({
  selectedNote,
  onSetAccidentalDisplay,
}: {
  selectedNote: SelectedNote | null;
  onSetAccidentalDisplay: (cautionary: boolean, enclosure: AccidentalEnclosure) => void;
}) {
  const { t } = useI18n();
  const hasWrittenAccidental = Boolean(selectedNote && !selectedNote.isRest && selectedNote.writtenAccidental);
  const cautionary = Boolean(selectedNote?.accidentalCautionary);
  const enclosure: AccidentalEnclosure = selectedNote?.accidentalEnclosure ?? 'none';
  const disabledReason = selectedNote
    ? t('tool.accidentalWrittenRequired')
    : t('command.disabled.noteRequired');

  return (
    <div data-testid="accidental-display-controls">
      <PaletteButton
        title={t('tool.courtesy')}
        disabled={!hasWrittenAccidental}
        disabledReason={disabledReason}
        pressed={cautionary}
        onClick={() => onSetAccidentalDisplay(!cautionary, enclosure)}
      >
        <span>{t('tool.courtesyShort')}</span>
      </PaletteButton>
      <div className="mt-1 grid grid-cols-3 gap-1" role="group" aria-label={t('tool.enclosure')}>
        {([
          ['none', '♯', t('tool.enclosureNone')],
          ['round', '(♯)', t('tool.enclosureRound')],
          ['square', '[♯]', t('tool.enclosureSquare')],
        ] as const).map(([value, label, title]) => (
          <PaletteButton
            key={value}
            title={title}
            disabled={!hasWrittenAccidental}
            disabledReason={disabledReason}
            pressed={enclosure === value}
            onClick={() => onSetAccidentalDisplay(cautionary, value)}
          >
            <span className={enclosure === value ? 'font-bold text-nex-accent' : undefined}>{label}</span>
          </PaletteButton>
        ))}
      </div>
    </div>
  );
}

// ─── Subcomponents ───────────────────────────────────────────────────────────

function PaletteButton({
  children, onClick, disabled, title, full, disabledReason, focusableWhenDisabled, pressed,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  full?: boolean;
  disabledReason?: string;
  focusableWhenDisabled?: boolean;
  pressed?: boolean;
}) {
  const resolvedTitle = title && disabled && disabledReason ? `${title} - ${disabledReason}` : title;
  const nativeDisabled = Boolean(disabled && !focusableWhenDisabled);
  return (
    <button
      onClick={() => {
        if (disabled) return;
        onClick();
      }}
      disabled={nativeDisabled}
      aria-disabled={disabled || undefined}
      aria-pressed={pressed}
      title={resolvedTitle}
      aria-label={resolvedTitle}
      className={`${full ? 'w-full' : ''} h-9 flex items-center justify-center rounded-md text-xs font-medium transition-colors ${
        disabled
          ? 'text-slate-300 cursor-not-allowed'
          : 'text-slate-700 hover:bg-nex-surface hover:text-nex-accent'
      }`}
    >
      {children}
    </button>
  );
}
