'use client';

import type { AppDialogRequest } from '@/components/AppDialog';
import type { ScoreSync } from '@/hooks/useScoreSync';
import { useI18n } from '@/lib/i18n';

interface Props {
  sync: ScoreSync;
  ask: (request: AppDialogRequest) => Promise<{ action: string } | null>;
}

/** The same scores on every device: the line in the library that turns it on and says how it stands. */
export default function LibrarySync({ sync, ask }: Props) {
  const { t, locale } = useI18n();
  const { folder, state, lastRunAt } = sync;

  async function start() {
    const answer = await ask({
      title: t('sync.title'),
      body: t('sync.body'),
      actions: [{ id: 'cancel', label: t('dialog.cancel') }, { id: 'choose', label: t('sync.choose'), kind: 'primary' }],
    });
    if (answer?.action === 'choose') await sync.start().catch(() => {});
  }

  async function stop() {
    const answer = await ask({
      title: t('sync.stopTitle'),
      body: t('sync.stopBody'),
      actions: [{ id: 'cancel', label: t('dialog.cancel') }, { id: 'stop', label: t('sync.stop'), kind: 'primary' }],
    });
    if (answer?.action === 'stop') await sync.stop();
  }

  const link = 'min-h-11 text-xs font-medium text-nex-accent hover:underline';
  if (!folder) {
    return (
      <button type="button" data-testid="library-sync-start" onClick={() => { void start(); }} className={link}>
        {t('sync.start')}
      </button>
    );
  }
  const status = state === 'failed'
    ? t('sync.failed', { name: folder })
    : lastRunAt
      ? t('sync.done', { time: new Date(lastRunAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })
      : t('sync.running');
  return (
    <div className="flex flex-wrap items-center gap-x-4" data-testid="library-sync" data-sync-state={state}>
      <p role="status" className={`text-xs ${state === 'failed' ? 'text-red-700' : 'text-slate-600'}`}>{status}</p>
      <button type="button" onClick={sync.runNow} className={link}>{t('sync.now')}</button>
      <button type="button" onClick={() => { void stop(); }} className={link}>{t('sync.stop')}</button>
    </div>
  );
}
