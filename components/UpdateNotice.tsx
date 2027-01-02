'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import {
  UPDATE_DISMISSAL_KEY, dismissUpdate, parseDismissal, releasePageUrl, showsUpdate,
  type UpdateAction, type UpdateDismissal, type UpdateState,
} from '@/lib/update-notice';

type ReleaseUpdateBridge = {
  get: () => Promise<UpdateState | null>;
  act: (action: UpdateAction) => Promise<{ ok: boolean }>;
  onState: (callback: (state: UpdateState) => void) => () => void;
};

const bridge = () => (window as { nexNoteReleaseUpdate?: ReleaseUpdateBridge }).nexNoteReleaseUpdate;

function readDismissal() {
  try {
    return parseDismissal(window.localStorage.getItem(UPDATE_DISMISSAL_KEY));
  } catch {
    return null;
  }
}

/** Only the desktop app has the bridge: in the browser and on the iPad this stays empty. */
export default function UpdateNotice() {
  const { t } = useI18n();
  const [state, setState] = useState<UpdateState | null>(null);
  const [dismissal, setDismissal] = useState<UpdateDismissal | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    const updates = bridge();
    if (!updates) return;
    let heard = false;
    let mounted = true;
    const take = (next: UpdateState) => {
      setNow(Date.now());
      setState(next);
      if (next.status !== 'ready') setRestarting(false);
    };
    const stop = updates.onState((next) => { heard = true; take(next); });
    void updates.get().then((first) => {
      if (!mounted) return;
      setDismissal(readDismissal());
      if (first && !heard) take(first);
    });
    // "Later" ends after a day, also in an app that stays open.
    const clock = window.setInterval(() => setNow(Date.now()), 10 * 60 * 1000);
    return () => {
      mounted = false;
      stop();
      window.clearInterval(clock);
    };
  }, []);

  if (!state?.version || !showsUpdate(state, dismissal, now)) return null;

  const { status, version } = state;
  const packaged = state.mode === 'package-manager';
  const later = () => {
    const next = dismissUpdate(state, Date.now());
    setNow(next.at);
    setDismissal(next);
    try {
      window.localStorage.setItem(UPDATE_DISMISSAL_KEY, JSON.stringify(next));
    } catch {
      // Without storage it stays hidden as long as the window is open.
    }
  };
  const restart = async () => {
    setRestarting(true);
    const answer = await bridge()?.act('restart');
    if (!answer?.ok) setRestarting(false);
  };

  const message = {
    available: t('update.available', { version, current: state.currentVersion }),
    downloading: t('update.downloading', { version }),
    ready: t('update.ready', { version }),
    error: t('update.failed', { version, current: state.currentVersion }),
    none: '',
  }[status];
  const button = 'min-h-11! shrink-0';

  return (
    <section
      aria-label={t('update.label')}
      data-testid="update-notice"
      data-status={status}
      className="nex-update-notice flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-nex-border bg-nex-accent-muted px-5 py-1.5 text-sm text-nex-ink print:hidden"
    >
      <p role="status" className="min-w-48 flex-1 leading-5">
        <span className="font-semibold">{message}</span>
        {packaged && <span> {t('update.packageManager')}</span>}
        {status === 'ready' && <span> {t('update.readyDetail')}</span>}
      </p>
      {status === 'downloading' && (
        <span className="flex items-center gap-2">
          <progress className="h-2 w-40 accent-nex-accent" max={100} value={state.percent} aria-label={message} />
          <span aria-hidden="true" className="w-10 text-right tabular-nums">{state.percent} %</span>
        </span>
      )}
      <a
        href={releasePageUrl(version)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center font-medium text-nex-accent-hover underline underline-offset-2"
      >
        {t('update.whatsNew')}
      </a>
      {status !== 'downloading' && (
        <button type="button" className={`nex-panel-button ${button}`} onClick={later}>{t('update.later')}</button>
      )}
      {(status === 'available' || status === 'error') && !packaged && (
        <button type="button" className={`nex-panel-primary ${button}`} onClick={() => void bridge()?.act('download')}>
          {t(status === 'error' ? 'update.retry' : 'update.download')}
        </button>
      )}
      {status === 'ready' && (
        <button type="button" className={`nex-panel-primary ${button} disabled:opacity-60`} disabled={restarting} onClick={() => void restart()}>
          {t('update.restart')}
        </button>
      )}
    </section>
  );
}
