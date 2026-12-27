'use client';

import type { ReactNode } from 'react';
import { AccidentalGlyph, NoteDurationGlyph, RestGlyph } from '@/components/NotationGlyphs';
import type { AccidentalChoice, NoteDuration, NoteEntryMode } from '@/hooks/useNoteEditor';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { formatShortcutHint } from '@/lib/shortcut-hints';

/*
 * The note values and signs that are always at hand in the toolbar (board screen 02), and with note
 * input on, the armed state: value, dot, accidental, voice, entry mode and the tuplet the cursor
 * stands in. Every field is a control, and switching note input on moves nothing (F2 and O2 in
 * docs/note-entry-mastery-ledger.md).
 *
 * Tests read the state from `data-armed-field` / `data-armed-value` and act through `data-armed-set`.
 */
const VALUE_NAMES: Record<NoteDuration, string> = {
  long: 'long', breve: 'breve', '1': 'whole', '2': 'half', '4': 'quarter', '8': 'eighth', '16': '16th', '32': '32nd', '64': '64th', '128': '128th',
};
const VALUES: NoteDuration[] = ['1', '2', '4', '8', '16', '32'];

/** Voice colours, shared with the caret: the four MuseScore voice colours. */
export const VOICE_COLOURS: Record<number, string> = { 1: '#4f46ff', 2: '#16a34a', 3: '#ea580c', 4: '#9333ea' };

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
  noteInputMode: boolean;
  selectedVoice: number;
  entryMode: NoteEntryMode;
  tupletLabel: string | null;
  onVoiceChange: (voice: number) => void;
  onToggleEntryMode: () => void;
  /** More fields of the row, before the entry mode. */
  children?: ReactNode;
}

function Tool({ title, tool, set, active, disabled, onClick, children }: {
  title: string; tool: string; set?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      data-quick-tool={tool}
      data-armed-set={set}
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
  selectedDuration, isDotted, selectedAccidental, canEditNote, isRest, noteInputMode, selectedVoice, entryMode, tupletLabel,
  onDurationChange, onToggleDotted, onAccidentalChange, onInsertRest, onToggleSlur, onVoiceChange, onToggleEntryMode, children,
}: Props) {
  const { t } = useI18n();
  const divider = <div className="nex-brand-divider mx-1.5 h-6 w-px shrink-0" aria-hidden />;
  // Values and signs without a button of their own still show, as the armed one.
  const values = VALUES.includes(selectedDuration) ? VALUES : [selectedDuration, ...VALUES];
  const otherAccidental = selectedAccidental && !ACCIDENTALS.some((entry) => entry.value === selectedAccidental) ? selectedAccidental : null;
  const modeLabel = t(entryMode === 'overwrite' ? 'noteInputBar.modeReplace' : 'noteInputBar.modeStandard');
  return (
    <div role="group" aria-label={t('note.section.notes')} data-testid="quick-note-tools" className="nex-quick-note-tools flex shrink-0 items-center">
      <div data-testid={noteInputMode ? 'note-input-bar' : undefined} className="flex shrink-0 items-center gap-0.5">
        <div className="flex items-center gap-0.5" data-armed-field="value" data-armed-value={VALUE_NAMES[selectedDuration]}>
          {values.map((value) => (
            <Tool key={value} tool={`value-${value}`} set={`value:${VALUE_NAMES[value]}`} title={formatShortcutHint(t(`note.duration.${value}`))}
              active={selectedDuration === value} onClick={() => onDurationChange(value)}>
              <NoteDurationGlyph duration={value} className="h-6 w-6" />
            </Tool>
          ))}
        </div>
        {divider}
        <Tool tool="rest" title={t('tool.insertRest')} disabled={!canEditNote} onClick={onInsertRest}><RestGlyph className="h-6 w-6" /></Tool>
        <div data-armed-field="dot" data-armed-value={isDotted ? 'on' : 'off'}>
          <Tool tool="dot" set="dot:toggle" title={withKey(t('note.dotted'))} active={isDotted} onClick={onToggleDotted}>
            <svg width="6" height="6" viewBox="0 0 6 6" fill="currentColor" aria-hidden><circle cx="3" cy="3" r="2.6" /></svg>
          </Tool>
        </div>
        <Tool tool="slur" title={withKey(t('note.slur'))} disabled={!canEditNote || isRest} onClick={onToggleSlur}>
          <svg width="26" height="10" viewBox="0 0 22 10" fill="none" aria-hidden><path d="M1.2 8C5 2.4 17 2.4 20.8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </Tool>
        {divider}
        <div className="flex items-center gap-0.5" data-armed-field="accidental" data-armed-value={selectedAccidental ?? 'none'}>
          {otherAccidental && (
            <Tool tool={otherAccidental} set={`accidental:${otherAccidental}`} title={otherAccidental} active onClick={() => onAccidentalChange(null)}>
              <AccidentalGlyph accidental={otherAccidental} className="h-5 w-5" />
            </Tool>
          )}
          {ACCIDENTALS.map((entry) => (
            <Tool key={entry.value} tool={entry.value} set={`accidental:${entry.value}`} title={`${t(entry.titleKey)}: ${formatShortcutHint(entry.shortcut)}`}
              active={selectedAccidental === entry.value} onClick={() => onAccidentalChange(selectedAccidental === entry.value ? null : entry.value)}>
              <AccidentalGlyph accidental={entry.value} className="h-6 w-6" />
            </Tool>
          ))}
        </div>
        {divider}
        <div className="relative shrink-0" data-armed-field="voice" data-armed-value={String(selectedVoice)}>
          <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full" style={{ backgroundColor: VOICE_COLOURS[selectedVoice] }} />
          <select
            className="nex-select nex-toolbar-voice"
            data-armed-set="voice"
            aria-label={t('note.voice')}
            title={`${t('note.voice')} (${formatShortcutHint('Cmd/Ctrl+Alt/Option+1–4')})`}
            value={selectedVoice}
            onChange={(event) => {
              onVoiceChange(Number(event.target.value));
              // The next key is a note again.
              document.querySelector<HTMLElement>('[data-testid="score-viewport"]')?.focus({ preventScroll: true });
            }}
          >
            {[1, 2, 3, 4].map((voice) => <option key={voice} value={voice}>{`${t('note.voice')} ${voice}`}</option>)}
          </select>
        </div>
        {children}
        {noteInputMode && (
          <>
            <div data-armed-field="mode" data-armed-value={entryMode}>
              <button type="button" data-armed-set="mode:toggle" title={formatShortcutHint(`${t('noteInputBar.modeTitle')}: ${modeLabel} (I)`)} aria-pressed={entryMode === 'overwrite'}
                onMouseDown={(event) => event.preventDefault()} onClick={onToggleEntryMode}
                className={`nex-toolbar-field ${entryMode === 'overwrite' ? 'nex-toolbar-field--on' : ''}`}>
                {modeLabel}
              </button>
            </div>
            <div className="min-h-4 min-w-4 px-1 text-xs font-semibold text-slate-600" data-armed-field="tuplet" data-armed-value={tupletLabel ?? 'none'}
              title={tupletLabel ? `${t('noteInputBar.tuplet')} ${tupletLabel}` : t('noteInputBar.noTuplet')}>
              {tupletLabel}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
