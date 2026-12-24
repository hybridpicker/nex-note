'use client';

import type { ReactNode } from 'react';
import { AccidentalGlyph, NoteDurationGlyph, RestGlyph } from '@/components/NotationGlyphs';
import type { AccidentalChoice, NoteDuration } from '@/hooks/useNoteEditor';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { formatShortcutHint } from '@/lib/shortcut-hints';

/** The note values and signs that are always at hand in the toolbar (board screen 02). */
const VALUES: Array<{ duration: NoteDuration; titleKey: TranslationKey }> = [
  { duration: '1', titleKey: 'note.duration.1' },
  { duration: '2', titleKey: 'note.duration.2' },
  { duration: '4', titleKey: 'note.duration.4' },
  { duration: '8', titleKey: 'note.duration.8' },
  { duration: '16', titleKey: 'note.duration.16' },
  { duration: '32', titleKey: 'note.duration.32' },
];

const ACCIDENTALS: Array<{ value: Exclude<AccidentalChoice, null>; titleKey: TranslationKey; shortcut: string }> = [
  { value: 'sharp', titleKey: 'noteInputBar.sharp', shortcut: '+' },
  { value: 'flat', titleKey: 'noteInputBar.flat', shortcut: '-' },
  { value: 'natural', titleKey: 'noteInputBar.natural', shortcut: '=' },
];

/** `Toggle slur (S)` as `Toggle slur: S`, so that a title names one button only, not that of the palette too. */
const withKey = (title: string) => formatShortcutHint(title).replace(/\s*\(([^()]+)\)$/, ': $1');

interface Props {
  selectedDuration: NoteDuration;
  isDotted: boolean;
  selectedAccidental: AccidentalChoice;
  canEditNote: boolean;
  isRest: boolean;
  onDurationChange: (duration: NoteDuration) => void;
  onToggleDotted: () => void;
  onAccidentalChange: (accidental: AccidentalChoice) => void;
  onInsertRest: () => void;
  onToggleSlur: () => void;
}

function Tool({ title, tool, active, disabled, onClick, children }: {
  title: string; tool: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      data-quick-tool={tool}
      disabled={disabled}
      // Keep the keyboard focus on the score: the next key is a note.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors ${
        disabled ? 'cursor-not-allowed text-slate-300' : active ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-nex-surface'
      }`}
    >
      {children}
    </button>
  );
}

export default function QuickNoteTools({
  selectedDuration, isDotted, selectedAccidental, canEditNote, isRest,
  onDurationChange, onToggleDotted, onAccidentalChange, onInsertRest, onToggleSlur,
}: Props) {
  const { t } = useI18n();
  const divider = <div className="nex-brand-divider mx-1 h-5 w-px shrink-0" aria-hidden />;
  return (
    <div role="group" aria-label={t('note.section.notes')} data-testid="quick-note-tools" className="nex-quick-note-tools shrink-0 items-center gap-0.5">
      {VALUES.map((value) => (
        <Tool key={value.duration} tool={`value-${value.duration}`} title={formatShortcutHint(t(value.titleKey))}
          active={selectedDuration === value.duration} onClick={() => onDurationChange(value.duration)}>
          <NoteDurationGlyph duration={value.duration} className="h-[22px] w-[22px]" />
        </Tool>
      ))}
      {divider}
      <Tool tool="rest" title={t('tool.insertRest')} disabled={!canEditNote} onClick={onInsertRest}><RestGlyph className="h-6 w-6" /></Tool>
      <Tool tool="dot" title={withKey(t('note.dotted'))} active={isDotted} onClick={onToggleDotted}>
        <svg width="6" height="6" viewBox="0 0 6 6" fill="currentColor" aria-hidden><circle cx="3" cy="3" r="2.4" /></svg>
      </Tool>
      <Tool tool="slur" title={withKey(t('note.slur'))} disabled={!canEditNote || isRest} onClick={onToggleSlur}>
        <svg width="22" height="10" viewBox="0 0 22 10" fill="none" aria-hidden><path d="M1.2 8C5 2.4 17 2.4 20.8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </Tool>
      {divider}
      {ACCIDENTALS.map((entry) => (
        <Tool key={entry.value} tool={entry.value} title={`${t(entry.titleKey)}: ${formatShortcutHint(entry.shortcut)}`}
          active={selectedAccidental === entry.value} onClick={() => onAccidentalChange(selectedAccidental === entry.value ? null : entry.value)}>
          <AccidentalGlyph accidental={entry.value} className="h-5 w-5" />
        </Tool>
      ))}
    </div>
  );
}
