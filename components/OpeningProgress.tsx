import { useEffect, useRef, useState } from 'react';
import { openingBarDelay, type OpeningProgressState } from '@/hooks/useOpeningProgress';
import { openingFraction, remainingSeconds } from '@/lib/opening-estimate';
import { useI18n } from '@/lib/i18n';

const TICK_MS = 250;

/** The bar under "Opening …". Drawing blocks the page, so the last stretch runs as one long transition. */
export default function OpeningProgress({ progress }: { progress: OpeningProgressState }) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => performance.now());
  const farthestRef = useRef({ startedAt: progress.startedAt, fraction: 0 });

  useEffect(() => {
    if (progress.phase === 'done') return;
    const timer = window.setInterval(() => setNow(performance.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, [progress.phase]);

  const elapsed = Math.max(0, now - progress.startedAt);
  if (farthestRef.current.startedAt !== progress.startedAt) farthestRef.current = { startedAt: progress.startedAt, fraction: 0 };
  const reached = progress.phase === 'done' ? 1 : progress.phase === 'drawing' ? 0.97 : openingFraction(elapsed, progress.estimateMs);
  const fraction = Math.max(farthestRef.current.fraction, reached);
  farthestRef.current.fraction = fraction;
  if (elapsed < openingBarDelay(progress.estimateMs) && progress.phase !== 'done') return null;

  const seconds = remainingSeconds(elapsed, progress.estimateMs);
  const text = progress.phase === 'done' ? ''
    : seconds === null ? t(progress.phase === 'drawing' ? 'opening.almost' : 'opening.longer')
      : seconds === 1 ? t('opening.oneSecond') : t('opening.seconds', { count: seconds });
  const transition = progress.phase === 'done' ? 150
    : progress.phase === 'drawing' ? Math.min(20_000, Math.max(800, progress.estimateMs - elapsed)) : TICK_MS;
  return (
    <div className="mt-2 w-64 max-w-[70vw]">
      <div
        role="progressbar"
        aria-label={t('opening.progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
        aria-valuetext={text || undefined}
        className="h-1.5 overflow-hidden rounded-full bg-slate-200"
      >
        <div className="h-full origin-left rounded-full bg-nex-accent ease-out" style={{ transform: `scaleX(${fraction})`, transitionProperty: 'transform', transitionDuration: `${transition}ms` }} />
      </div>
      {/* Not read out at every step; the bar carries the text for those who ask for it. */}
      <p className="mt-1 text-xs tabular-nums text-slate-600" aria-hidden="true" data-testid="opening-remaining">{text || '\u00a0'}</p>
    </div>
  );
}
