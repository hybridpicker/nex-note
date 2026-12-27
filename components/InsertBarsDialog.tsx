'use client';

import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';
import ModalPanel from './ModalPanel';

interface Props {
  /** The bars of the selection. */
  first: number;
  last: number;
  barCount: number;
  /** The number a musician gives a bar. */
  nameOf: (measureNumber: number) => number;
  onClose: () => void;
  onInsert: (commands: ScoreCommand[]) => void;
}

const MOST = 200;

/** Several empty bars at once: before or after the selected ones, or at the end. */
export default function InsertBarsDialog({ first, last, barCount, nameOf, onClose, onInsert }: Props) {
  const { t } = useI18n();
  const [count, setCount] = useState('4');
  const [where, setWhere] = useState<'before' | 'after' | 'end'>('after');
  const number = Number(count);
  const valid = Number.isInteger(number) && number >= 1 && number <= MOST;
  const accept = () => {
    if (!valid) return;
    onInsert(Array.from({ length: number }, (): ScoreCommand => (
      where === 'before' ? { type: 'insertMeasureBefore', measureNumber: first } : { type: 'insertMeasureAfter', measureNumber: where === 'after' ? last : barCount }
    )));
  };
  return (
    <ModalPanel
      title={t('insertBars.title')}
      testId="insert-bars-dialog"
      width="max-w-sm"
      onClose={onClose}
      onSubmit={accept}
      footer={(
        <>
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t('dialog.cancel')}</button>
          <button type="button" disabled={!valid} onClick={accept} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40">{t('insertBars.apply')}</button>
        </>
      )}
    >
      <label className="block text-sm font-semibold text-nex-ink">
        {t('insertBars.count')}
        <input
          type="number" min={1} max={MOST} value={count} aria-invalid={!valid}
          onChange={(event) => setCount(event.target.value)} onFocus={(event) => event.target.select()}
          className="mt-2 h-10 w-full rounded-lg border border-nex-border bg-white px-3 text-sm font-normal text-nex-ink outline-none focus:border-nex-accent aria-[invalid=true]:border-red-400"
        />
      </label>
      <div role="group" aria-label={t('insertBars.where')} className="mt-3 grid grid-cols-3 gap-2">
        {(['before', 'after', 'end'] as const).map((place) => (
          <button key={place} type="button" aria-pressed={where === place} onClick={() => setWhere(place)}
            className={`min-h-10 rounded-lg px-2 py-1 text-sm font-medium ${where === place ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-nex-surface'}`}>
            {t(`insertBars.${place}`, { bar: String(nameOf(place === 'before' ? first : last)) })}
          </button>
        ))}
      </div>
    </ModalPanel>
  );
}
