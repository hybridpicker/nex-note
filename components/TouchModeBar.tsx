'use client';

import { useI18n } from '@/lib/i18n';

interface Props {
  /** Notes are entered; otherwise the score is marked and edited. */
  writing: boolean;
  /** A pencil is in use: it writes, and fingers only move the page. */
  pencilInUse: boolean;
  onWrite: () => void;
  onMark: () => void;
  onWriteWithFingers: () => void;
}

/** What a touch on the score does, on every touch screen: write notes or place markings, and with what. */
export default function TouchModeBar({ writing, pencilInUse, onWrite, onMark, onWriteWithFingers }: Props) {
  const { t } = useI18n();
  const button = (active: boolean) => `min-h-12 shrink-0 rounded-lg px-4 text-sm font-semibold ${active ? 'nex-brand-active' : 'nex-brand-button'}`;
  return (
    <div className="nex-pencil-focus-bar flex items-center gap-3 border-b border-nex-border bg-white px-3 py-1">
      <button type="button" data-testid="pencil-focus-toggle" aria-pressed={writing} className={button(writing)} onClick={onWrite}>{t('touch.notes')}</button>
      <button type="button" data-testid="finger-mode-toggle" aria-pressed={!writing} className={button(!writing)} onClick={onMark}>{t('touch.markings')}</button>
      {writing && (
        <span className="min-w-0 truncate text-xs text-slate-500" data-testid="touch-mode-hint">
          {t(pencilInUse ? 'touch.hint.pencil' : 'touch.hint.fingers')}
        </span>
      )}
      {writing && pencilInUse && (
        <button type="button" data-testid="write-with-fingers" className={`ml-auto ${button(false)}`} onClick={onWriteWithFingers}>{t('touch.writeWithFingers')}</button>
      )}
    </div>
  );
}
