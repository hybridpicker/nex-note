'use client';

import { useEffect } from 'react';

import { useI18n } from '@/lib/i18n';

/** While the next click selects up to where it lands (MO1): says so, and lets go again. Escape does too, any other key goes on to the score. */
export default function SelectUpToHint({ onCancel }: { onCancel: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (['Shift', 'Meta', 'Control', 'Alt'].includes(event.key)) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); }
      onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return (
    <div role="status" data-testid="select-up-to-hint" data-takes-escape className="fixed bottom-16 left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-nex-border bg-white py-1 pl-4 pr-1 text-sm text-slate-700 shadow-lg">
      <span>{t('selectUpTo.hint')}</span>
      <button type="button" className="nex-brand-button min-h-9 rounded-lg px-3 font-semibold" onClick={onCancel}>{t('selectUpTo.cancel')}</button>
    </div>
  );
}
