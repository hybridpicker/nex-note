'use client';

import type { SelectedNote } from '@/hooks/useNoteEditor';
import { useI18n, type PitchText } from '@/lib/i18n';

type Props = {
  selectedNote: SelectedNote | null;
  /** What a selected mark says ("mf"), empty for a sign without text, null when no mark is selected. */
  selectedMark?: string | null;
  onDeleteNote: () => void;
  /** The next touch selects up to there; without a keyboard there is no Shift for it. */
  onSelectUpTo?: () => void;
};

export function formatIpadSelectedNote(selectedNote: SelectedNote, restName: string, pitchText: PitchText) {
  if (selectedNote.isRest) return restName;
  return pitchText(selectedNote);
}

export default function IpadSelectionActions({ selectedNote, selectedMark = null, onDeleteNote, onSelectUpTo }: Props) {
  const { t, pitch } = useI18n();
  if (!selectedNote && selectedMark == null) return null;

  const noteLabel = selectedNote ? formatIpadSelectedNote(selectedNote, t('note.rest'), pitch) : selectedMark ?? '';
  const deleteLabel = selectedNote ? t('ipad.deleteNote') : t('palette.delete');

  return (
    <div
      className="nex-ipad-selection-actions"
      data-testid="ipad-selection-actions"
      role="toolbar"
      aria-label={t('ipad.actions')}
    >
      <span className="nex-ipad-selection-label" aria-live="polite">
        {t('ipad.selectedMark', { name: noteLabel })}
      </span>
      {selectedNote && onSelectUpTo && (
        <button type="button" className="nex-ipad-select-up-to" data-testid="ipad-select-up-to" onClick={onSelectUpTo}>{t('selectUpTo.title')}</button>
      )}
      <button
        type="button"
        className="nex-ipad-delete-note"
        data-testid="ipad-delete-note"
        onClick={onDeleteNote}
        aria-label={selectedNote ? `${t(selectedNote.isRest ? 'ipad.deleteSelectedRest' : 'ipad.deleteSelectedNote')} ${noteLabel}` : `${t('command.delete.mark')} ${noteLabel}`.trim()}
        title={selectedNote ? t(selectedNote.isRest ? 'ipad.deleteSelectedRest' : 'ipad.deleteSelectedNote') : t('command.delete.mark')}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 7h14M10 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M7 7l1 13a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2l1-13" />
          <path strokeLinecap="round" d="M10 11v7M14 11v7" />
        </svg>
        <span>{deleteLabel}</span>
      </button>
    </div>
  );
}
